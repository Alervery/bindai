import { summaryOutputBudget } from '../../../extension/model-budget.js'
import { splitTranscript, type SavedStudy } from '../../lib/local-study'
import { AiTrace } from './ai-diagnostics'
import type { Settings, call as bridgeCall } from './bridge'
import { templatePrompt, type SelectedSummaryTemplate } from './summary-templates'
import { prepareSummaryNotes, isOutputLimit } from './summary-recovery'
import {
  sourceReference, featurePrompt, parseSummary, validateBuiltinSummary, parseFeature, streamingSummary,
  quickTakePrompt, parseQuickTake, timelinePrompt, parseTimeline,
} from './study-flow'

export type SummaryInput = {
  originalSourceUrl?: string
  sourceMode?: string
  asrProvider?: string
  asrModel?: string
  coverUrl?: string
  url: string
  title: string
  transcript: string
  videoPortrait: boolean
  sourceId?: string
  sourceAliases?: string[]
}

export type SummaryProgress = {
  title: string
  text: string
  url: string
  preferred?: Partial<SavedStudy>
  preferredError?: string
  fullDone?: boolean
  original?: string
}

export type PreferredSummary = 'summary' | 'quick' | 'map' | 'timeline'
function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export async function createSummary(input: SummaryInput, options: {
  settings: Settings
  token: string
  effort: SavedStudy['effort']
  selectedTemplate: SelectedSummaryTemplate
  preferred: PreferredSummary
  active: (token: string) => boolean
  setStatus: (status: string) => void
  update: (fn: (previous: SummaryProgress | null) => SummaryProgress | null) => void
  call: typeof bridgeCall
  aiTrace: (feature: string, title: string, url: string) => AiTrace
}) {
  const { settings, token, effort, selectedTemplate, preferred, active, setStatus, update, call, aiTrace } = options
  const promptVersion = selectedTemplate.kind === 'builtin' ? selectedTemplate.id : undefined
  const summaryTrace = aiTrace('全文总结', input.title, input.url)
  const preferredTrace = aiTrace(
    '优先展示：' + (preferred === 'quick' ? '省流总结' : preferred === 'map' ? '思维导图' : '时间轴'),
    input.title,
    input.url,
  )
  const chunks = splitTranscript(input.transcript)
  let preferredResult: Partial<SavedStudy> | undefined
  const preferredJob = (async () => {
    if (preferred === 'summary') return
    try {
      const results: any[] = []
      // Each task reads every transcript chunk; no title-only shortcut.
      for (const chunk of chunks) {
        if (!active(token)) return
        const prompt =
          preferred === 'quick'
            ? quickTakePrompt(input.title, '', chunk)
            : preferred === 'map'
            ? featurePrompt('mindmap', input.title, chunk)
            : timelinePrompt(input.title, chunk)
        const content = await preferredTrace.run(
          '分段生成',
          prompt,
          () => call('featureInfer', { prompt, effort, session: token }),
          (response) =>
            preferred === 'quick'
              ? parseQuickTake(response.text, chunk)
              : preferred === 'map'
              ? parseFeature(response.text, 'mindmap')
              : parseTimeline(response.text, chunk),
        )
        if (!active(token)) return
        results.push(content)
      }
      if (preferred === 'quick') {
        // Merge long-video evidence before producing one concise answer.
        if (results.length > 1) {
          const prompt =
            quickTakePrompt(
              input.title,
              '',
              results
                .map((r) =>
                  r.evidence ? (r.time !== null ? `[${time(r.time)}] ${r.evidence}` : r.evidence) : r.answer,
                )
                .join('\n'),
            ) + '\n这里只是原文分段证据，若存在冲突或限定必须保留。'
          const quickTake = await preferredTrace.run(
            '合并省流总结',
            prompt,
            () => call('featureInfer', { prompt, effort, session: token }),
            (response) => parseQuickTake(response.text, input.transcript),
          )
          if (!active(token)) return
          preferredResult = { quickTake }
        } else preferredResult = { quickTake: results[0] }
      } else if (preferred === 'map') preferredResult = { mindmap: results.flatMap((r) => r.mindmap).slice(0, 12) }
      else preferredResult = { chapters: results.flatMap((r) => r.chapters).slice(0, 30) }
      if (active(token))
        update((previous) => (previous ? { ...previous, preferred: preferredResult } : previous))
    } catch (failure) {
      if (active(token))
        update((previous) =>
          previous
            ? { ...previous, preferredError: failure instanceof Error ? failure.message : '生成失败，可稍后重试' }
            : previous,
        )
    }
  })()
  const deepseekFallback =
    settings.protocol === 'deepseek' ||
    (settings.protocol === 'chat' &&
      /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/.test(settings.baseUrl))
  const alreadyThinking = deepseekFallback && settings.sendReasoning && effort !== "none"
  let thinkingFallbackUsed = false
  const notes = await prepareSummaryNotes(
    input.transcript,
    async (prompt, thinking) => {
      if (thinking) thinkingFallbackUsed = true
      if (thinking) await summaryTrace.retry('thinking-fallback', '原文分段输出达到额度')
      const result = await summaryTrace.run(
        '原文分段整理',
        prompt,
        () =>
          call('infer', {
            prompt,
            effort,
            session: token,
            deepseekThinking: thinking ? true : undefined,
            maxOutputTokens: summaryOutputBudget(settings, effort, thinking),
          }),
        (response) => {
          if (!response.text.trim()) throw new Error('未取得整理内容')
          return response
        },
      )
      if (thinking) await summaryTrace.recovered()
      return result.text
    },
    setStatus,
    () => active(token),
    deepseekFallback,
  )
  if (!active(token)) return
  setStatus('正在生成总结…')
  const sourceUrl = input.url ? sourceReference(input.url) : ''
  if (input.url && !sourceUrl) throw new Error('来源链接仅支持B站或YouTube；其他来源可只提供原文')
  let wire = ''
  let result: any
  let parsed: ReturnType<typeof parseSummary> | undefined
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const prompt = templatePrompt(
        selectedTemplate,
        input.title || '视频学习笔记',
        sourceUrl || '',
        notes.length ? notes.join('\n\n') : input.transcript,
      )
      result = await summaryTrace.run(
        '生成并校验全文总结',
        prompt,
        () =>
          call(
            'infer',
            {
              prompt,
              effort,
              session: token,
              stream: true,
              deepseekThinking: attempt === 1 ? true : undefined,
              maxOutputTokens: summaryOutputBudget(settings, effort, attempt === 1),
            },
            (delta) => {
              if (!active(token)) return
              wire += delta
              update((previous) => (previous ? { ...previous, text: streamingSummary(wire) } : previous))
            },
          ),
        (response) => {
          parsed = parseSummary(response.text, {
            transcript: input.transcript,
            sourceUrl: sourceUrl || '',
            preserveFormat: selectedTemplate.kind === 'custom',
            showTimestamps: selectedTemplate.kind === 'custom' ? selectedTemplate.showTimestamps : true,
          })
          if (selectedTemplate.kind === 'builtin') validateBuiltinSummary(parsed.summary)
          return response
        },
      )
      if (!active(token)) return
      if (attempt) await summaryTrace.recovered()
      break
    } catch (failure) {
      if (!active(token)) return
      if (
        attempt === 0 &&
        deepseekFallback &&
        (isOutputLimit(failure) || String(failure).includes('总结内容不完整'))
      ) {
        wire = ''
        update((previous) => (previous ? { ...previous, text: '' } : previous))
        thinkingFallbackUsed ||= !alreadyThinking
        await summaryTrace.retry(alreadyThinking ? 'format-retry' : 'thinking-fallback', failure instanceof Error ? failure.message : String(failure))
        setStatus(alreadyThinking ? '全文总结不完整，正在按当前思考档位重试…' : '全文总结不完整，正在开启思考重新生成…')
        continue
      }
      throw new Error(`全文总结失败：${failure instanceof Error ? failure.message : '请求失败'}`)
    }
  }
  if (!active(token)) return
  if (!parsed) throw new Error('全文总结失败：模型没有返回完整结果')
  update((previous) => (previous ? { ...previous, fullDone: true } : previous))
  if (preferred !== 'summary') setStatus('全文总结已完成，正在完成所选内容…')
  await preferredJob
  if (!active(token)) return
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
  const created: SavedStudy & { videoPortrait: boolean } = {
    ...parsed,
    ...preferredResult,
    summaryPromptVersion: promptVersion,
    summaryTemplate:
      selectedTemplate.kind === 'custom'
        ? {
            id: selectedTemplate.id,
            name: selectedTemplate.name,
            prompt: selectedTemplate.prompt,
            showTimestamps: selectedTemplate.showTimestamps,
          }
        : { id: selectedTemplate.id, name: selectedTemplate.name },
    title: parsed.title,
    id,
    sourceUrl: sourceUrl || '',
    sourceId: input.sourceId,
    coverUrl: input.coverUrl,
    sourceAliases: input.sourceAliases || [input.url].filter(Boolean),
    effort,
    model: result.model,
    reasoningApplied: settings.sendReasoning || thinkingFallbackUsed,
    thinkingFallbackUsed,
    sourceMode: input.sourceMode,
    asrProvider: input.asrProvider,
    asrModel: input.asrModel,
    originalSourceUrl: input.originalSourceUrl,
    createdAt: new Date().toISOString(),
    videoPortrait: input.videoPortrait,
  }
  return { created, summaryTrace }
}
