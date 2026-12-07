import { AccountQuotaPanel } from './account-quota'
import { useState } from 'react'
import { call, isNative } from './bridge'

export type CloudAsrSettings = {
  provider: 'dashscope' | 'groq' | 'elevenlabs' | 'deepgram' | 'custom'
  baseUrl: string
  model: string
  enabled: boolean
  hasKey?: boolean
  apiKey?: string
}
export const cloudPresets: Record<CloudAsrSettings['provider'], { label: string; baseUrl: string; model: string }> = {
  dashscope: {
    label: '阿里云百炼 · Paraformer（强烈推荐）',
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    model: 'paraformer-v2',
  },
  groq: { label: 'Groq · Whisper 云转写', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3' },
  elevenlabs: { label: 'ElevenLabs · Scribe', baseUrl: 'https://api.elevenlabs.io/v1', model: 'scribe_v2' },
  deepgram: { label: 'Deepgram · Nova', baseUrl: 'https://api.deepgram.com/v1', model: 'nova-3' },
  custom: { label: '其他 · OpenAI 兼容转写 API', baseUrl: 'https://your-provider.example/v1', model: 'whisper-1' },
}
export const defaultCloudAsr: CloudAsrSettings = {
  provider: 'dashscope',
  ...cloudPresets.dashscope,
  enabled: false,
  hasKey: false,
}
// Provider offers are informational, not this app's quotas. Review against official pages before changing.
export const asrOffers = [
  {
    name: 'Paraformer-v2',
    quota: '北京区每月 10 小时',
    kind: '每月更新',
    note: '每月 1 日发放，当月有效。',
    register: 'https://bailian.console.aliyun.com/',
    source: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  },
  {
    name: '通义 Audio 3.0 文件转写',
    quota: '北京区试用 10 小时',
    kind: '限期试用',
    note: '90 天内有效，不是每月赠送。',
    register: 'https://bailian.console.aliyun.com/',
    source: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  },
  {
    name: '通义 Audio 3.1 文件转写',
    quota: '北京区试用 100 万 Token',
    kind: '限期试用',
    note: '90 天内有效，不能直接换算成 10 小时。',
    register: 'https://bailian.console.aliyun.com/',
    source: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  },
  {
    name: 'Fun-ASR',
    quota: '北京区部分型号试用 10 小时',
    kind: '限期试用',
    note: '相关型号有效期 90 天，其他地域不能照搬。',
    register: 'https://bailian.console.aliyun.com/',
    source: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  },
  {
    name: 'Groq Whisper Large V3 / Turbo',
    quota: '免费档音频上限 8 小时/天',
    kind: '每日限额',
    note: '另限每小时 2 小时音频、20 请求/分钟；免费上传限 25MB。以账号 Limits 为准。',
    register: 'https://console.groq.com/',
    source: 'https://console.groq.com/docs/rate-limits',
  },
  {
    name: 'ElevenLabs Scribe',
    quota: '有免费 API 试用额度',
    kind: '需核对账号',
    note: '官方提供免费 credits；价格表 Free / Pay as you go 列含 4.5 小时，不保证独立月赠额度。网页转写额度不同。',
    register: 'https://elevenlabs.io/app/sign-up',
    source: 'https://elevenlabs.io/pricing/api?price.section=speech_to_text',
  },
  {
    name: 'Deepgram',
    quota: '新账号 $200 试用金',
    kind: '一次性',
    note: '官方说明不失效、不按月补充；时长取决于模型和附加功能。',
    register: 'https://console.deepgram.com/signup',
    source: 'https://deepgram.com/pricing',
  },
  {
    name: '腾讯云录音文件识别',
    quota: 'FAQ：10 小时/月，极速版 5 小时/月',
    kind: '每月更新',
    note: '具体新大模型版本须单独核对。当前 App 未内置腾讯鉴权协议。',
    register: 'https://console.cloud.tencent.com/asr',
    source: 'https://cloud.tencent.com/document/product/1093/35693',
  },
  {
    name: 'Azure Speech F0',
    quota: '实时转写 5 小时/月',
    kind: '每月更新',
    note: '不支持免费批量转写。当前 App 未内置 Azure 协议。',
    register: 'https://portal.azure.com/',
    source: 'https://azure.microsoft.com/en-us/pricing/details/speech/',
  },
  {
    name: 'Google Speech-to-Text V1',
    quota: '60 分钟/月',
    kind: '每月更新',
    note: '须启用结算，不能套用到 V2。当前 App 未内置 Google 协议。',
    register: 'https://console.cloud.google.com/',
    source: 'https://cloud.google.com/speech-to-text/pricing',
  },
  {
    name: 'AssemblyAI',
    quota: '新账号 $50 试用金',
    kind: '一次性',
    note: '不失效、不按月补充。当前 App 未内置此协议。',
    register: 'https://www.assemblyai.com/dashboard/signup',
    source: 'https://www.assemblyai.com/docs/faq/how-to-get-your-api-key',
  },
  {
    name: 'Speechmatics',
    quota: '当前价格页：$100 试用金',
    kind: '试用金',
    note: '无需信用卡；不把旧页面每月 8 小时当成当前确定权益。当前 App 未内置此协议。',
    register: 'https://portal.speechmatics.com/',
    source: 'https://www.speechmatics.com/pricing',
  },
  {
    name: 'Gladia',
    quota: '新免费账号 €50 试用金',
    kind: '一次性',
    note: '不按月补充；原每月 10 小时已调整。当前 App 未内置此协议。',
    register: 'https://app.gladia.io/',
    source: 'https://support.gladia.io/article/credit-based-billing',
  },
  {
    name: '百度音频文件转写',
    quota: '实名认证试用 10 小时',
    kind: '一次性',
    note: '按认证信息发放，官方说明永久有效。当前 App 未内置此协议。',
    register: 'https://console.bce.baidu.com/ai/',
    source: 'https://cloud.baidu.com/discover/price-speech-cost.html',
  },
  {
    name: '火山音视频字幕生成',
    quota: '试用 20 小时，有效期半年',
    kind: '一次性',
    note: '仅该字幕生成服务，不代表所有豆包 ASR。当前 App 未内置此协议。',
    register: 'https://console.volcengine.com/',
    source: 'https://www.volcengine.com/docs/6561/114291?lang=zh',
  },
  {
    name: 'StepAudio 3 ASR Max',
    quota: '未确认固定免费额度',
    kind: '需核对账号',
    note: 'ASR Max 为付费型号，不能套用 Realtime / Chat Preview 的限时免费权益。当前 App 未内置此协议。',
    register: 'https://platform.stepfun.com/',
    source: 'https://platform.stepfun.ai/docs/en/guides/pricing/details',
  },
]

export function CloudAsrPanel({
  saved,
  onSaved,
}: {
  saved: CloudAsrSettings
  onSaved: (value: CloudAsrSettings) => void
}) {
  const [draft, setDraft] = useState<CloudAsrSettings>({ ...saved, apiKey: '' })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const select = (provider: CloudAsrSettings['provider']) =>
    setDraft(
      provider === saved.provider
        ? { ...saved, apiKey: '' }
        : { provider, ...cloudPresets[provider], enabled: false, apiKey: '', hasKey: false },
    )
  return (
    <section className="m-cloud-asr">
      <div className="m-cloud-heading">
        <h3>云端语音转写</h3>
        <span>{saved.enabled && saved.hasKey ? '已开启' : '按需开启'}</span>
      </div>
      <p className="m-hint">有字幕时直接读取；没有字幕时，可将音轨发送到你选择的转写服务，再生成总结。</p>
      <AccountQuotaPanel kind="aliyun" profile={saved} />
      <aside className="m-asr-recommendation">
        <strong>强烈推荐：阿里 Paraformer-v2</strong>
        <p>北京区每月 10 小时免费转写，每月更新，适合日常视频学习。</p>
        <small>开通百炼北京区后使用自己的 API Key；额度当月有效，超出部分可能收费，以官方账号额度为准。</small>
      </aside>
      <label>
        转写服务
        <select
          aria-label="转写服务"
          value={draft.provider}
          disabled={busy}
          onChange={(e) => select(e.target.value as CloudAsrSettings['provider'])}
        >
          {Object.entries(cloudPresets).map(([id, p]) => (
            <option key={id} value={id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {draft.provider === 'dashscope' && (
        <label>
          百炼文件转写模型
          <select
            aria-label="百炼文件转写模型"
            value={draft.model}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          >
            <option value="paraformer-v2">Paraformer-v2 · 强烈推荐 · 每月免费 10 小时</option>
            <option value="qwen-audio-3.0-asr-flash-filetrans">通义 Audio 3.0 · 限期试用</option>
            <option value="qwen-audio-3.1-asr-flash-filetrans">通义 Audio 3.1 · Token 试用额度</option>
            <option value="fun-asr">Fun-ASR · 限期试用</option>
          </select>
        </label>
      )}
      {draft.provider !== 'dashscope' && (
        <label>
          转写模型名称
          <input
            aria-label="转写模型名称"
            value={draft.model}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          />
        </label>
      )}
      <details className="m-cloud-advanced">
        <summary>接口地址</summary>
        <label>
          转写接口根地址
          <input
            aria-label="转写接口根地址"
            value={draft.baseUrl}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value, apiKey: '', hasKey: false })}
            autoCapitalize="none"
            autoCorrect="off"
          />
        </label>
        <p className="m-hint">
          北京区默认地址可用；其他地区或业务空间请填写对应地址和密钥。兼容接口需支持文件上传及 /audio/transcriptions。
        </p>
      </details>
      <label>
        转写 API 密钥
        <input
          aria-label="转写 API 密钥"
          type="password"
          value={draft.apiKey || ''}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={draft.hasKey ? '已保存，留空保持' : '填写此转写服务的密钥'}
        />
      </label>
      <label className="m-checkbox">
        <input
          type="checkbox"
          checked={draft.enabled}
          disabled={busy}
          onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
        />
        允许无字幕时上传音轨进行云转写
      </label>
      <p className="m-hint">
        免费额度属于你的供应商账号，用完后可能收费。音轨会上传，平台 Cookie 不上传；总结仍使用上面的总结
        API。百炼临时文件约48小时后自动清理，正式高并发服务需使用稳定存储。
      </p>
      <button
        className="m-primary"
        disabled={busy || !isNative}
        onClick={async () => {
          setBusy(true)
          setMessage('')
          try {
            const value = await call<CloudAsrSettings>('cloudAsrSettings', draft as unknown as Record<string, unknown>)
            onSaved(value)
            setDraft({ ...value, apiKey: '' })
            setMessage('云转写配置已保存')
          } catch (e) {
            setMessage(e instanceof Error ? e.message : '保存失败')
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? '正在保存…' : '保存云转写设置'}
      </button>
      {message && (
        <p role="status" className="m-hint">
          {message}
        </p>
      )}
      {!isNative && <p className="m-hint">预览可查看配置和注册入口；实际保存密钥、上传与转写在安卓安装版进行。</p>}
      <details className="m-asr-offers">
        <summary>
          查看免费额度与注册入口 <span>16 项参考</span>
        </summary>
        <p className="m-hint">
          核查日期：2026-10-08。额度按供应商账号计算，不保证永久不变，也不代表本 App
          已支持所有协议。注册后请核对地区、剩余额度及收费开关。
        </p>
        {asrOffers.map((offer) => (
          <article key={offer.name}>
            <div>
              <strong>{offer.name}</strong>
              <small>{offer.kind}</small>
            </div>
            <p>{offer.quota}</p>
            <p className="m-hint">{offer.note}</p>
            <nav>
              <a
                onClick={(e) => {
                  if (isNative) {
                    e.preventDefault()
                    void call('openExternal', { url: offer.register }).catch((error) => setMessage(error.message))
                  }
                }}
                href={offer.register}
                target="_blank"
                rel="noreferrer"
              >
                去官网注册 / 开通 ↗
              </a>
              <a
                onClick={(e) => {
                  if (isNative) {
                    e.preventDefault()
                    void call('openExternal', { url: offer.source }).catch((error) => setMessage(error.message))
                  }
                }}
                href={offer.source}
                target="_blank"
                rel="noreferrer"
              >
                官方额度说明 ↗
              </a>
            </nav>
          </article>
        ))}
      </details>
    </section>
  )
}
