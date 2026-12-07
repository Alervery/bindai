import { useState, type ReactNode } from 'react'
import { GEMINI_API_MODELS, GEMINI_DECISION_HINT, RETIRED_GEMINI_HINT, geminiModel, isGeminiBase, isRetiredGemini } from '../../extension/gemini-api.js'
import { summaryAccount, summaryModelLabel } from '../../extension/provider-account.js'
import { GPT_API_MODELS } from '../../extension/gpt-api.js'
import './summary-settings.css'

type Profile = {
  baseUrl: string
  protocol: string
  model: string
  hasKey?: boolean
  label?: string
  disabled?: boolean
  reason?: string
}
type SavedSettings = Profile & { savedProfiles?: Profile[]; routeChoices?: Profile[] }

function selectableRoutes(settings: SavedSettings, expandGpt: boolean): Profile[] {
  if (settings.routeChoices) return settings.routeChoices
  const seen = new Set<string>()
  return [settings, ...(settings.savedProfiles || [])].flatMap(profile => {
    if (!profile.hasKey || seen.has(profile.baseUrl)) return []
    seen.add(profile.baseUrl)
    if (expandGpt && profile.baseUrl.replace(/\/+$/, '') === 'https://api.openai.com/v1' && GPT_API_MODELS.includes(profile.model))
      return GPT_API_MODELS.map(model => ({ ...profile, model }))
    if (!isGeminiBase(profile.baseUrl)) return [profile]
    const presets = GEMINI_API_MODELS.map(model => ({ ...profile, model: model.id,
      disabled: !model.efforts.length, reason: !model.efforts.length ? GEMINI_DECISION_HINT : undefined }))
    return geminiModel(profile.model) || isRetiredGemini(profile.baseUrl, profile.model) ? presets : [profile, ...presets]
  })
}
export function CurrentModelButton({ settings, onClick }: { settings: Profile; onClick: () => void }) {
  return (
    <button type="button" className="m-current-model" aria-label="切换模型" title="切换总结模型" onClick={onClick}>
      <small>{settings.hasKey ? summaryModelLabel(settings) : '先配置供应商 API'}</small>
      <span aria-hidden="true">▾</span>
    </button>
  )
}
export function ModelRoutePicker({
  settings, disabled, onSelect, onCodex, onEditApi, error, expandGpt = false,
}: {
  settings: SavedSettings; disabled: boolean; onSelect: (baseUrl: string, model: string) => void
  onCodex?: () => void; onEditApi?: () => void; error?: string
  expandGpt?: boolean
}) {
  const routes = selectableRoutes(settings, expandGpt)
  return (
    <fieldset disabled={disabled} className="m-embedded-generation-settings m-model-route-picker">
      <h3>切换总结模型</h3>
      <p className="m-hint">当前：{settings.hasKey ? summaryModelLabel(settings) : '未配置'}</p>
      {isRetiredGemini(settings.baseUrl, settings.model) &&
        <p className="m-error" role="status">{RETIRED_GEMINI_HINT} 可以沿用原密钥。</p>}
      <div className="m-form-buttons">
        {onCodex && settings.protocol !== 'codex' && <button type="button" onClick={onCodex}>使用本机 Codex</button>}
        {routes.map(profile => {
          const active = profile.baseUrl === settings.baseUrl &&
            profile.model.replace(/^models\//, '') === settings.model.replace(/^models\//, '')
          return (
            <button type="button" key={`${profile.baseUrl}|${profile.model}`} disabled={profile.disabled || active}
              aria-pressed={active} title={profile.reason} onClick={() => onSelect(profile.baseUrl, profile.model)}>
              {profile.label || summaryModelLabel(profile)}{profile.disabled ? ' · 不支持总结' : active ? ' · 使用中' : ''}
            </button>
          )
        })}
        {onEditApi && <button type="button" onClick={onEditApi}>添加或编辑 API</button>}
      </div>
      {!routes.length && <p className="m-hint">还没有已保存的 API。在下方配置后就能一键切换。</p>}
      {error && <p role="alert" className="m-error">{error}</p>}
    </fieldset>
  )
}
export function SummaryAccountPanel({ settings, deepSeek, openExternal }: {
  settings: Profile; deepSeek: ReactNode; openExternal: (url: string) => Promise<unknown>
}) {
  const account = summaryAccount(settings)
  const [failure, setFailure] = useState<{title: string; message: string} | null>(null)
  if (account.balance) return deepSeek
  const href = account.href
  return (
    <section className="m-account-quota" aria-label={account.title}>
      <header><strong>{account.title}</strong></header>
      <p className="m-hint">{account.hint}</p>
      {href && <a href={href} target="_blank" rel="noreferrer" onClick={event => {
        if (event.defaultPrevented) return
        event.preventDefault()
        setFailure(null)
        void openExternal(href).catch(() => setFailure({title: account.title, message:'无法打开网页，请在浏览器中访问该服务商。'}))
      }}>{account.link}</a>}
      {failure?.title === account.title && <p role="alert" className="m-error">{failure.message}</p>}
    </section>
  )
}
