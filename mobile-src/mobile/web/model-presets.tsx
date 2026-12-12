import React from 'react'
import {
  GEMINI_API_BASE, GEMINI_API_MODELS, GEMINI_DECISION_HINT, geminiModel, geminiEffortLabel, isGeminiBase,
} from '../../../extension/gemini-api.js'

export const GPT_API_BASE = 'https://api.openai.com/v1'
export const GPT_API_MODELS = ['gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-6-astra'] as const
export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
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
  apiKey?: string
  hasKey?: boolean
  gptServiceTier?: 'default' | 'priority' | 'ultrafast'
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
  const google = isGeminiBase(value.baseUrl) ? geminiModel(value.model) : undefined
  const selectedGemini = !!google?.efforts.length
  const chooseGpt = () => {
    const saved = value.savedProfiles?.find((p) => p.baseUrl === GPT_API_BASE)
    onChange({
      ...value,
      ...saved,
      baseUrl: GPT_API_BASE,
      protocol: 'responses',
      model: saved?.model && gptEfforts(saved.model).length ? saved.model : GPT_API_MODELS[0],
      apiKey: value.baseUrl === GPT_API_BASE ? value.apiKey || '' : '',
      gptServiceTier: selected ? value.gptServiceTier : saved?.gptServiceTier || 'default',
      effort: saved?.effort || 'medium',
      sendReasoning: true,
    })
  }
  const chooseGemini = () => {
    const saved = value.savedProfiles?.find((p) => isGeminiBase(p.baseUrl))
    const current = selectedGemini ? value : saved
    const entry = geminiModel(current?.model) || GEMINI_API_MODELS[0]
    const model = entry.efforts.length ? entry : GEMINI_API_MODELS[0]
    onChange({
      ...value, ...current, baseUrl: GEMINI_API_BASE, protocol: 'chat', model: model.id,
      apiKey: selectedGemini ? value.apiKey || '' : '',
      hasKey: !!current?.hasKey,
      maxOutputTokens: current?.maxOutputTokens || 0,
      effort: model.efforts.includes(current?.effort) ? current?.effort : model.defaultEffort,
      sendReasoning: true,
    })
  }
  return (
    <div>
      <button type="button" aria-pressed={selected} onClick={chooseGpt}>
        GPT_API · 四个模型
      </button>
      <button type="button" aria-pressed={selectedGemini} onClick={chooseGemini}>
        Google Gemini API
      </button>
      {(value.savedProfiles || [])
        .filter((p) => p.baseUrl !== value.baseUrl && !isGeminiBase(p.baseUrl))
        .map((p) => (
          <button key={p.baseUrl} type="button" onClick={() => onChange({ ...value, ...p, apiKey: '' })}>
            切换已保存接口 · {p.model}
          </button>
        ))}
      {selectedGemini && google && (
        <>
          <label>
            Gemini 模型
            <select aria-label="Gemini 模型" value={google.id} onChange={(e) => {
              const next = geminiModel(e.target.value)
              if (!next?.efforts.length) return
              onChange({ ...value, model: next.id, sendReasoning: true,
                effort: next.efforts.includes(value.effort) ? value.effort : next.defaultEffort,
                maxOutputTokens: Math.min(value.maxOutputTokens || 0, next.outputLimit) })
            }}>
              {GEMINI_API_MODELS.map(row => (
                <option key={row.id} value={row.id} disabled={!row.efforts.length}>
                  {row.label}{row.efforts.length ? '' : ' · 不支持总结'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gemini 思考程度
            <select aria-label="Gemini 思考程度" value={google.efforts.includes(value.effort) ? value.effort : google.defaultEffort}
              onChange={(e) => onChange({ ...value, effort: e.target.value, sendReasoning: true })}>
              {google.efforts.map(level => <option value={level} key={level}>{geminiEffortLabel(level)}</option>)}
            </select>
          </label>
          <p className="m-hint">Gemini Decision 1 {GEMINI_DECISION_HINT}。其他模型请选择 Google 支持的档位。</p>
        </>
      )}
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
