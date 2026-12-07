import { useEffect, useState } from 'react'
import { call } from './bridge'

type Status = { enabled: boolean; installed: boolean; authorized: boolean; message: string }
export function LocalSharingSettings() {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { void call<Status>('localSharingStatus').then(setStatus).catch(e => setError(e.message)) }, [])
  async function change(enabled: boolean) {
    setBusy(true); setError('')
    try { setStatus(await call<Status>('localSharingSet', { enabled })) }
    catch (e) { setError(e instanceof Error ? e.message : '共享设置保存失败，请重试') }
    finally { setBusy(false) }
  }
  return <section className="m-settings-page">
    <h3>同机学习库共享</h3>
    <p className="m-hint">默认关闭。开启后，本应用与你在同一台手机安装的 B 站整合版交换学习资料，不需要联网或同步服务器。</p>
    <label className="m-character-skin-toggle">
      <input type="checkbox" aria-label="开启同机学习库共享" checked={status?.enabled ?? false} disabled={!status || busy} onChange={e => void change(e.target.checked)} />
      <span><strong>开启同机学习库共享</strong><small>{busy ? '正在保存…' : status?.message || '正在读取设置…'}</small></span>
    </label>
    <p role="status" className="m-hint">{status?.enabled ? '开启后重新打开嵌入版学习库即可交换资料。' : '两个 App 各自保存，不会自动交换已有记录。'}</p>
    <p className="m-hint">共享总结、原文、问答、收藏与回收站。两端都保留本地副本，冲突保留副本。输入草稿、模型密钥和账号配置各自保存。</p>
    <p className="m-hint">关闭后停止交换，已经保存在两个 App 中的资料会保留。整合版换用其他签名时，需要重新确认授权。</p>
    {status && !status.installed && <p className="m-hint">尚未检测到 B 站整合版。公开仓库只提供嵌入设计说明，不分发宿主 APK。</p>}
    {error && <p className="m-error" role="alert">{error}</p>}
  </section>
}
