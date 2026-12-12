import { actionPlanSchema, type SavedStudy, type ActionPlan } from '../../lib/local-study'
import type { CloudAsrSettings } from './cloud-asr'
declare global {
  interface Window {
    AndroidBridge?: { postMessage: (text: string) => void; getBootstrap?: () => string; onmessage: ((event: { data: string }) => void) | null }
    __bindaiBootstrap?: { settings?: any; cloudAsr?: CloudAsrSettings; web?: Record<string, string>; webSettings?: Record<string, string> }
    __fold?: Fold
  }
}
export type Fold = {
  separating: boolean
  orientation?: 'vertical' | 'horizontal'
  x?: number
  y?: number
  width?: number
  height?: number
}
type RecordItem = {
  coverUrl?: string
  id: string
  title: string
  createdAt: string
  model: string
  favorite?: boolean
  private?: boolean
  deletedAt?: string
}
export type Settings = {
  baseUrl: string
  protocol: 'chat' | 'responses' | 'anthropic' | 'deepseek' | 'codex'
  model: string
  apiKey?: string
  effort?: string
  maxOutputTokens?: number
  supportedReasoningLevels?: string[]
  hasKey?: boolean
  sendReasoning: boolean
  gptServiceTier?: 'default' | 'priority' | 'ultrafast'
  codexFast?: boolean
  savedProfiles?: Settings[]
  routeChoices?: Settings[]
  label?: string
  disabled?: boolean
  reason?: string
}
export const isNative = Boolean(window.AndroidBridge)
let sequence = 0
const pending = new Map<
  string,
  {
    resolve: (data: any) => void
    reject: (error: Error) => void
    onDelta?: (text: string) => void
    onProgress?: (progress: { message: string }) => void
  }
>()
if (window.AndroidBridge)
  window.AndroidBridge.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data)
      if (typeof data.result?.systemDark === 'boolean') window.dispatchEvent(new CustomEvent('bindai-system-theme', {detail:{dark:data.result.systemDark}}))
      const request = pending.get(data.id)
      if (!request) return
      if (data.progress) {
        request.onProgress?.(data.progress)
        return
      }
      if (typeof data.delta === 'string') {
        request.onDelta?.(data.delta)
        return
      }
      pending.delete(data.id)
      if (data.error) request.reject(Object.assign(new Error(data.error), { diagnostic: data.diagnostic, code: data.code }))
      else request.resolve(data.result)
    } catch {}
  }
function nativeCall<T = any>(
  method: string,
  args: Record<string, unknown> = {},
  onDelta?: (text: string) => void,
  onProgress?: (progress: { message: string }) => void,
): Promise<T> {
  if (!window.AndroidBridge) return Promise.reject(new Error('原生总结接口未连接，请重新打开测试包'))
  const id = String(++sequence)
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onDelta, onProgress })
    window.AndroidBridge!.postMessage(JSON.stringify({ id, method, args: { ...args, ...(window.__biliVideo ? { video: (args as any).video || window.__biliVideo } : {}) } }))
  })
}
let activeSession = ''
export function call<T = any>(method: string, args: Record<string, unknown> = {}, onDelta?: (text: string) => void, onProgress?: (progress: { message: string }) => void): Promise<T> {
  if (method === 'cancel') activeSession = String(args.session || '')
  if (['infer', 'featureInfer', 'subtitles', 'readComments', 'cloudTranscribeVideo', 'save', 'draft', 'chat'].includes(method) && !args.session) args = { ...args, session: activeSession }
  if (['save', 'draft', 'chat'].includes(method) && (!args.session || String(args.session) !== activeSession)) return Promise.reject(new Error('当前任务已失效，请重新打开记录'))
  if (method === 'init') return nativeCall<any>(method, args).then(data => ({ ...data, settings: { ...data.settings, apiKey: undefined }, cloudAsr: data.cloudAsr ? { ...data.cloudAsr, apiKey: undefined } : undefined })) as Promise<T>
  return nativeCall<T>(method, args, onDelta, onProgress)
}
const preferenceKeys = ['bindai-summary-templates', 'mobile-summary-prompt', 'mobile-preferred-view', 'mobile-theme', 'mobile-skin']
const storageSet = Storage.prototype.setItem
let preferenceScheduled = false
Storage.prototype.setItem = function (key: string, value: string) {
  storageSet.call(this, key, value)
  if (this !== window.localStorage || !preferenceKeys.includes(key) || preferenceScheduled) return
  preferenceScheduled = true
  Promise.resolve().then(() => {
    preferenceScheduled = false
    const web: Record<string, string> = {}
    preferenceKeys.forEach(key => { const value = localStorage.getItem(key); if (value !== null) web[key] = value })
    return call('webPreferences', { web })
  }).catch(() => window.dispatchEvent(new Event('bili-preference-error')))
}
const demo: SavedStudy = {
  coverUrl: 'bindai-library-banner.png',
  id: '00000000-0000-4000-8000-000000000001',
  title: '主动回忆：让学习从“看过”变成“记住”（界面示例）',
  summary:
    '## 摘要\n视频介绍主动回忆：先独立回答，再对照原文，并用闪记卡检查理解。核心是主动提取知识、找出理解差异，让学习从熟悉内容变成能够独立解释。\n\n## 亮点\n- [00:00](#?t=0) 🧠 **先回忆，再核对。** 熟悉感不等于能够独立回答。\n- [01:00](#?t=60) 🗂 **一张卡只问一件事。** 复杂问题拆开，答案保留条件。\n- [02:00](#?t=120) 🔄 **错题回到原文。** 找出理解差异，而不是只背句子。\n\n## 思考\n1. **为什么重读不等于记住？** 重读产生熟悉感，回忆检验独立提取能力。\n\n## 术语解释\n- **主动回忆**：先从记忆提取信息，再核对资料。\n\n*本记录仅用于界面预览，不是实际视频总结。*',
  chapters: [
    { title: '理解主动回忆', summary: '先回答，再查看原文。', time: 0 },
    { title: '制作闪记卡', summary: '每张卡只考一个知识点。', time: 60 },
  ],
  mindmap: [
    { topic: '主动回忆', points: ['先独立思考', '再核对原文', '用自己的话解释'], time: 0 },
    { topic: '闪记卡', points: ['每张卡一个知识点', '问题具体，答案完整', '错题优先复习'], time: 60 },
    { topic: '知识结构', points: ['导图呈现整体关系', '卡片检验局部知识', '将两种方法结合'], time: 120 },
  ],
  flashcards: [
    {
      question: '什么是主动回忆？',
      answer: '先尝试从记忆中提取答案，再核对原文。',
      difficulty: '简单',
      kind: '概念理解',
      time: 0,
    },
    {
      question: '为什么每张卡只考一个知识点？',
      answer: '让问题具体，便于定位理解上的差异。',
      difficulty: '中等',
      kind: '方法理解',
      time: 60,
    },
  ],
  sourceUrl: '',
  effort: 'low',
  model: '界面示例',
  createdAt: '2026-10-06T00:00:00Z',
}
async function preview(method: string, args: Record<string, unknown>) {
  const enabled = new URLSearchParams(location.search).get('demo') === '1'
  let flags: { favorite?: boolean; private?: boolean; deletedAt?: string } = {}
  try {
    flags = JSON.parse(localStorage.getItem('bindai-demo-record-flags') || '{}')
  } catch {}
  const demoItem = {
    id: demo.id,
    title: demo.title,
    createdAt: demo.createdAt,
    model: demo.model,
    coverUrl: demo.coverUrl,
    ...flags,
  }
  const demoRecords = flags.deletedAt ? [] : [demoItem]
  const demoTrash = flags.deletedAt ? [demoItem] : []
  if (method === 'init')
    return {
      settings: {
        baseUrl: 'http://127.0.0.1:48795',
        protocol: 'codex',
        model: 'gpt-6.1-sol',
        hasKey: true,
        effort: 'low',
        sendReasoning: true,
      },
      records: enabled ? demoRecords : [],
      trash: enabled ? demoTrash : [],
      draft: {},
      biliLoggedIn: false,
      shareText: '',
    }
  if (method === 'load')
    return {
      study: { ...demo, ...flags, actionPlan: loadDemoActionPlan(), quickTake: loadDemoQuickTake() },
      transcript:
        '[00:00:00] 先从记忆中尝试回答，再核对原文。\n[00:01:00] 每张闪记卡只考一个知识点。\n[00:02:00] 错题回到原文，找出理解差异。',
      chat: [],
    }
  if (method === 'keepAwake' || method === 'cancel' || method === 'finish') return { ok: true }
  if (method === 'duplicates') return { matches: [] }
  if (enabled && method === 'recordAction' && args.id === demo.id) {
    if (args.action === 'favorite') flags.favorite = !flags.favorite
    else if (args.action === 'private') flags.private = !flags.private
    else if (args.action === 'trash') flags.deletedAt = new Date().toISOString()
    else if (args.action === 'restore') delete flags.deletedAt
    else throw new Error('不支持的记录操作')
    localStorage.setItem('bindai-demo-record-flags', JSON.stringify(flags))
    const item = { ...demoItem, ...flags, deletedAt: flags.deletedAt }
    return { records: flags.deletedAt ? [] : [item], trash: flags.deletedAt ? [item] : [] }
  }
  if (enabled && method === 'infer' && String(args.prompt).includes('只生成落地行动清单'))
    return { text: JSON.stringify(demoActionPlan), model: '界面示例' }
  if (enabled && method === 'infer' && String(args.prompt).includes('只生成省流总结'))
    return {
      text: JSON.stringify({ answer: '先回忆，再核对。', evidence: '先从记忆中尝试回答，再核对原文。', time: 0 }),
      model: '界面示例',
    }
  if (enabled && method === 'save' && (args.study as SavedStudy)?.id === demo.id) {
    if ((args.study as SavedStudy).actionPlan) {
      const plan = actionPlanSchema.parse((args.study as SavedStudy).actionPlan)
      localStorage.setItem('bindai-demo-action-plan', JSON.stringify(plan))
    }
    if ((args.study as SavedStudy).quickTake)
      localStorage.setItem('bindai-demo-quick-take', JSON.stringify((args.study as SavedStudy).quickTake))
    return { records: demoRecords, trash: demoTrash }
  }
  throw new Error('这里是界面预览。字幕、密钥保存和模型调用请在安卓安装版中使用。')
}
function loadDemoActionPlan(): ActionPlan | undefined {
  try {
    const result = actionPlanSchema.safeParse(JSON.parse(localStorage.getItem('bindai-demo-action-plan') || 'null'))
    return result.success ? result.data : undefined
  } catch {
    return undefined
  }
}
function loadDemoQuickTake(): SavedStudy['quickTake'] {
  try {
    const value = JSON.parse(localStorage.getItem('bindai-demo-quick-take') || 'null')
    return value &&
      typeof value.answer === 'string' &&
      typeof value.evidence === 'string' &&
      (value.time === null || typeof value.time === 'number')
      ? value
      : undefined
  } catch {
    return undefined
  }
}
const demoActionPlan: ActionPlan = {
  principle: '先尝试独立回忆，再核对原文。下面的训练频次和检验标准是练习建议。',
  phases: [
    {
      name: '启动：先回忆，再核对',
      items: [
        {
          title: '把看过的内容说给自己听',
          steps: ['暂停视频，先不看笔记，用自己的话说出一个重点。', '打开原文核对，记录漏掉的条件和例子。'],
          frequency: '建议每次学习结束后练习1次，用时约3分钟。',
          criterion: '建议能够指出1个遗漏，并用自己的话修正。',
          basis: '练习建议',
          evidence: '先从记忆中尝试回答，再核对原文。',
          time: 0,
          done: false,
        },
      ],
    },
    {
      name: '实践：把知识拆成卡片',
      items: [
        {
          title: '一张卡只问一个知识点',
          steps: ['将复杂问题拆开，每张卡保留一个具体问题。', '核对答案，保留原文条件和例子。'],
          frequency: '制作卡片时执行；建议先从3张开始。',
          criterion: '建议检查每张卡能否定位到一个明确知识点。',
          basis: '原文行动',
          evidence: '每张闪记卡只考一个知识点。',
          time: 60,
          done: false,
        },
      ],
    },
    {
      name: '巩固：用错题复盘',
      items: [
        {
          title: '把差异补回笔记',
          steps: ['先答卡片，再比较答案。', '答错时回到原文，写出理解差异，而不是只背句子。'],
          frequency: '建议次日复习1次；时间可按实际情况调整。',
          criterion: '建议能够解释1次答错的原因并完成修正。',
          basis: '练习建议',
          evidence: '错题回到原文，找出理解差异。',
          time: 120,
          done: false,
        },
      ],
    },
  ],
  pitfalls: [{ risk: '把熟悉感当成已经掌握', practice: '先独立尝试回答，再打开资料核对。' }],
  resources: [],
}
export type { RecordItem }
