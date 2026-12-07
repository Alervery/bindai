import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { RefreshCw, ExternalLink } from 'lucide-react'
import { call, isNative, type Settings } from './bridge'
import type { CloudAsrSettings } from './cloud-asr'
import { ALIYUN_FUNDS_URL, ALIYUN_QUOTA_URL, isBeijingParaformer, isOfficialDeepSeek } from '../../../../extension/provider-account.js'

type MoneyRow = { currency: 'CNY' | 'USD'; total: string; granted: string; paid: string }
type Quota = {
  checkedAt: number
  rows?: MoneyRow[]
  available?: boolean
  remainingSeconds?: number
  totalSeconds?: number
  approximate?: boolean
  validity?: string
  expiresAt?: number
}
function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return minutes >= 60
    ? `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`
    : minutes > 0
    ? `${minutes} 分钟`
    : `${Math.floor(seconds)} 秒`
}
export function AccountQuotaPanel({
  kind,
  profile,
}: {
  kind: 'deepseek' | 'aliyun'
  profile: Settings | CloudAsrSettings
}) {
  const supported = kind === 'deepseek'
    ? 'protocol' in profile && isOfficialDeepSeek(profile)
    : 'provider' in profile && isBeijingParaformer(profile)
  const [snapshot, setSnapshot] = useState<{ profile: typeof profile; data: Quota } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const data = snapshot?.profile === profile ? snapshot.data : null
  const revision = useRef(0)
  const refresh = async (token = revision.current) => {
    if (!isNative) return
    setBusy(true)
    setError('')
    try {
      const result = await call(kind === 'deepseek' ? 'deepseekBalance' : 'aliQuotaOpen')
      if (token !== revision.current || result.cancelled) return
      setSnapshot({ profile, data: result })
    } catch (failure) {
      if (token === revision.current) setError(failure instanceof Error ? failure.message : '查询失败')
    } finally {
      if (token === revision.current) setBusy(false)
    }
  }
  useEffect(() => {
    const token = ++revision.current
    setSnapshot(null)
    setError('')
    setBusy(false)
    if (isNative && supported)
      void call('quotaCache')
        .then((result) => {
          if (token !== revision.current) return
          if (result[kind]) setSnapshot({ profile, data: result[kind] })
          if (kind === 'deepseek' && profile.hasKey) void refresh(token)
        })
        .catch(() => {
          if (token === revision.current && kind === 'deepseek' && profile.hasKey) void refresh(token)
        })
    return () => {
      revision.current++
    }
  }, [profile, kind, supported])
  if (!supported) return null
  const expired = Boolean(data?.expiresAt && Date.now() >= data.expiresAt)
  const percent = data?.totalSeconds
    ? Math.min(100, Math.max(0, ((data.remainingSeconds || 0) / data.totalSeconds) * 100))
    : 0
  const openOfficial = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isNative) {
      event.preventDefault()
      void call('openExternal', { url: event.currentTarget.href }).catch(failure => setError(failure instanceof Error ? failure.message : '无法打开网页'))
    }
  }
  const money = (value: string, currency: string) =>
    new Intl.NumberFormat('zh-CN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value))
  return (
    <section className="m-account-quota" aria-label={kind === 'deepseek' ? 'DeepSeek 余额' : 'Paraformer-v2 免费额度'}>
      <header>
        <strong>{kind === 'deepseek' ? 'DeepSeek 可用余额' : 'Paraformer-v2 免费额度'}</strong>
        <button
          aria-label={kind === 'deepseek' ? '刷新 DeepSeek 余额' : '打开阿里百炼控制台'}
          onClick={() => void refresh()}
          disabled={busy || !isNative || (kind === 'deepseek' && !profile.hasKey)}
        >
          <RefreshCw size={15} />
          {busy ? '查询中…' : kind === 'deepseek' ? '刷新' : '登录并读取时长'}
        </button>
      </header>
      {kind === 'deepseek' ? (
        data?.rows?.length ? (
          data.rows.map((row) => {
            const sum = Number(row.granted) + Number(row.paid),
              grantPercent = sum ? (Number(row.granted) / sum) * 100 : 0
            return (
              <div key={row.currency}>
                <p className="m-quota-value">{money(row.total, row.currency)}</p>
                <span className="m-hint">余额构成</span>
                <div className="m-money-bar" aria-label="赠送与充值余额构成">
                  <span style={{ width: grantPercent + '%' }} />
                  <span style={{ width: sum ? 100 - grantPercent + '%' : '0%' }} />
                </div>
                <div className="m-quota-legend">
                  <span>赠送 {money(row.granted, row.currency)}</span>
                  <span>充值 {money(row.paid, row.currency)}</span>
                </div>
              </div>
            )
          })
        ) : (
          <p className="m-hint">{!profile.hasKey ? '保存 DeepSeek 密钥后可查询' : '尚未取得余额'}</p>
        )
      ) : data && !expired ? (
        <>
          <p className="m-quota-value">
            {data.approximate ? '约 ' : ''}
            {duration(data.remainingSeconds || 0)}
          </p>
          <div
            className="m-quota-bar"
            role="progressbar"
            aria-label="阿里剩余免费时长"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Number(percent.toFixed(1))}
          >
            <span style={{ width: percent + '%' }} />
          </div>
          <div className="m-quota-legend">
            <span>剩余 {percent.toFixed(1)}%</span>
            <span>总计 {duration(data.totalSeconds || 0)}</span>
          </div>
          <p className="m-hint">{data.validity}</p>
        </>
      ) : (
        <p className="m-hint">
          {expired ? '上次额度已跨重置日期，请登录控制台重新读取' : '尚未读取实际额度，请登录官方控制台'}
        </p>
      )}
      {data?.checkedAt && <p className="m-hint">上次查询：{new Date(data.checkedAt).toLocaleString()}</p>}
      {kind === 'deepseek' && data?.available === false && <p className="m-error">账号当前余额不足以调用 API。</p>}
      {kind === 'aliyun' && (
        <>
          <p className="m-hint">免费额度是转写时长，不是现金。转写密钥不能查询财务余额；请用同一阿里云账号核对。</p>
          <p className="m-hint">登录百炼后点「读取本页额度」，可在此显示上次读取的官方时长。</p>
          <a href={ALIYUN_FUNDS_URL} target="_blank" rel="noreferrer" onClick={openOfficial}>去阿里云费用与成本查看现金余额 <ExternalLink size={13} /></a>
        </>
      )}
      {!isNative && <p className="m-hint">账户额度查询请在安装版使用。</p>}
      {error && (
        <p role="alert" className="m-error">
          {error}
          {data ? '（上方为上次查询记录）' : ''}
        </p>
      )}
      <a
        href={
          kind === 'deepseek'
            ? 'https://platform.deepseek.com/usage'
            : ALIYUN_QUOTA_URL
        }
        target="_blank"
        rel="noreferrer"
        onClick={openOfficial}
      >
        {kind === 'deepseek' ? 'DeepSeek 官方账户' : '查看阿里官方免费额度'} <ExternalLink size={13} />
      </a>
    </section>
  )
}
