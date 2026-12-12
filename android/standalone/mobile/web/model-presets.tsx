import React from 'react'
import { GEMINI_API_BASE, GEMINI_API_MODELS } from '../../../../extension/gemini-api.js'

export const GPT_API_BASE = 'https://api.openai.com/v1'
export const GPT_API_MODELS = ['gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-6-astra'] as const
export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
type GeminiPreset = { id: string; label: string; efforts: ReasoningEffort[]; initial: ReasoningEffort }
const geminiPresets: GeminiPreset[] = GEMINI_API_MODELS.filter(entry => entry.efforts.length)
  .map(entry => ({ id: entry.id, label: entry.label, efforts: [...entry.efforts] as ReasoningEffort[],
    initial: entry.defaultEffort as ReasoningEffort }))
export function geminiPreset(profile: { baseUrl: string; model: string }) {
  if (profile.baseUrl.replace(/\/+$/, '') !== GEMINI_API_BASE) return undefined
  return geminiPresets.find((entry) => entry.id === profile.model.replace(/^models\//, ''))
}
export function gptEfforts(model: string): ReasoningEffort[] {
  if (!(GPT_API_MODELS as readonly string[]).includes(model)) return []
  return [
    ...(['gpt-6.1-terra', 'gpt-6-luna'].includes(model) ? ['none' as const] : []),
    'low',
    'medium',
    'high',
    'xhigh',
    'max',
  ]
}
export type ModelProfile = {
  baseUrl: string
  protocol: string
  model: string
  effort?: string
  sendReasoning: boolean
  gptServiceTier?: 'default' | 'priority' | 'ultrafast'
  apiKey?: string
  hasKey?: boolean
  maxOutputTokens?: number
  savedProfiles?: ModelProfile[]
}
export function ModelPresetPicker({
  value,
  onChange,
}: {
  value: ModelProfile
  onChange: (value: ModelProfile) => void
}) {
  const selected = value.baseUrl.replace(/\/+$/, '') === GPT_API_BASE && gptEfforts(value.model).length > 0
  const gemini = geminiPreset(value)
  const chooseGemini = (model?: GeminiPreset) => {
    const current = value.baseUrl.replace(/\/+$/, '') === GEMINI_API_BASE
    const saved = current ? value : value.savedProfiles?.find((p) => p.baseUrl === GEMINI_API_BASE)
    const entry = model || (saved && geminiPreset(saved)) || geminiPresets[0]
    onChange({
      ...value,
      ...saved,
      savedProfiles: value.savedProfiles,
      baseUrl: GEMINI_API_BASE,
      protocol: 'chat',
      model: entry.id,
      apiKey: current ? value.apiKey || '' : '',
      hasKey: !!saved?.hasKey,
      sendReasoning: true,
      effort: entry.efforts.includes(saved?.effort as ReasoningEffort) ? saved!.effort : entry.initial,
    })
  }
  const chooseGpt = () => {
    const saved = value.baseUrl === GPT_API_BASE ? value : value.savedProfiles?.find((p) => p.baseUrl === GPT_API_BASE)
    onChange({
      ...value,
      ...saved,
      savedProfiles: value.savedProfiles,
      baseUrl: GPT_API_BASE,
      protocol: 'responses',
      gptServiceTier: saved?.gptServiceTier || 'default',
      model: saved?.model && gptEfforts(saved.model).length ? saved.model : GPT_API_MODELS[0],
      apiKey: value.baseUrl === GPT_API_BASE ? value.apiKey || '' : '',
      effort: saved?.effort || 'medium',
      sendReasoning: true,
    })
  }
  return (
    <div>
      <button type="button" aria-pressed={selected} onClick={chooseGpt}>
        GPT_API · 四个模型
      </button>
      <button type="button" aria-pressed={!!gemini} onClick={() => chooseGemini()}>
        Google Gemini API
      </button>
      {gemini && (
        <>
          <label>
            Gemini API 模型
            <select aria-label="Gemini API 模型" value={gemini.id}
              onChange={(e) => chooseGemini(geminiPresets.find((p) => p.id === e.target.value))}>
              {geminiPresets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              <option disabled value="gemini-decision-1">Gemini Decision 1（仅分类）</option>
            </select>
          </label>
          <label>
            思考程度
            <select aria-label="Gemini API 思考程度" value={value.effort || gemini.initial}
              onChange={(e) => onChange({ ...value, effort: e.target.value, sendReasoning: true })}>
              {gemini.efforts.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
        </>
      )}
      {(value.savedProfiles || [])
        .filter((p) => p.baseUrl !== value.baseUrl)
        .map((p) => (
          <button key={p.baseUrl} type="button" onClick={() => onChange({ ...value, ...p, savedProfiles: value.savedProfiles, apiKey: '' })}>
            编辑已保存接口 · {p.model}
          </button>
        ))}
      {selected && (
        <>
          <label>
            GPT_API 模型
            <select
              aria-label="GPT_API 模型"
              value={value.model}
              onChange={(e) => {
                const model = e.target.value
                onChange({
                  ...value,
                  model,
                  sendReasoning: true,
                  effort: gptEfforts(model).includes(value.effort as ReasoningEffort) ? value.effort : 'medium',
                })
              }}
            >
              {GPT_API_MODELS.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label>
            思考程度
            <select
              aria-label="GPT_API 思考程度"
              value={value.effort || 'medium'}
              onChange={(e) => onChange({ ...value, effort: e.target.value, sendReasoning: true })}
            >
              {gptEfforts(value.model).map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <p className="m-hint">
            与 magpie 的 GPT_API 使用相同模型和 OpenAI API；各模型只显示支持的思考程度。选择后保存生效。
          </p>
        </>
      )}
    </div>
  )
}
