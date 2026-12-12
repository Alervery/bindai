import { AppearanceProvider, useAppearance, CharacterImage, AppearanceSettings } from '../../shared/appearance'
import { DEFAULT_CODEX_MODEL, defaultCodexEffort } from '../../../extension/codex-defaults.js'
import { ModelPresetPicker, gptEfforts } from './model-presets'
import { gptServiceTier, supportsGptFast, supportsGptUltrafast } from '../../../extension/gpt-api.js'
import { geminiModel, isGeminiBase } from '../../../extension/gemini-api.js'
import { SummaryTemplateEditor } from './summary-template-editor'
import { CommentSummary } from './comment-summary'
import { AiTrace } from './ai-diagnostics'
import { commentSampleSchema, analyzeComments, type CommentSample } from '../../lib/comment-study'
import { SettingsHome, AboutApp, settingsTitles, type SettingsSection, type AppInfo } from './settings-menu'
import {
  TEMPLATE_STORAGE,
  loadTemplateLibrary,
  selectSummaryTemplate,
  type TemplateLibrary,
  type SelectedSummaryTemplate,
} from './summary-templates'
import { AccountQuotaPanel } from './account-quota'
import { CurrentModelButton, ModelRoutePicker, SummaryAccountPanel } from '../../shared/summary-settings'
import { createSummary, type SummaryInput, type SummaryProgress } from './summary-generation'
import { locateTranscript, type TranscriptHit } from './transcript-locator'
import { CloudAsrPanel, defaultCloudAsr, type CloudAsrSettings } from './cloud-asr'
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'marked-react'
import {
  BookOpen,
  Plus,
  Settings as Gear,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Home,
  ListChecks,
  MoreHorizontal,
  Star,
  Lock,
  Trash2,
  RotateCcw,
  Share2,
  Download,
  ChevronUp,
  LayoutGrid,
  List,
  FileText,
  ClipboardPaste,
  Brain,
  MessageCircle,
  Eye,
  EyeOff,
  RefreshCw,
  ArrowUp,
  X,
  Play,
  ExternalLink,
  Upload,
  Search,
  Check,
  Sun,
  Moon,
} from 'lucide-react'
import { splitTranscript, type SavedStudy } from '../../lib/local-study'
import StudyMindMap from '../../components/StudyMindMap'
import { call, isNative, type Settings, type RecordItem, type Fold } from './bridge'
import {
  boundary,
  supportedLink,
  youtubeVideoId,
  sourceReference,
  summaryPrompt,
  featurePrompt,
  parseFeature,
  actionPlanPrompt,
  parseActionPlan,
  quickTakePrompt,
  parseQuickTake,
  timelinePrompt,
  parseTimeline,
} from './study-flow'
import './style.css'
import './embedded.css'
import {
  buildExport,
  batchExportFiles,
  exportZip,
  availableSections,
  exportFilename,
  exportSections,
  type ExportSection,
  type ExportRecord,
} from './export-study'

const browserExtension = location.protocol === 'chrome-extension:'
type BackgroundSummary = {
  id: string
  url: string
  revision: number
  updated: number
  state: 'running' | 'done' | 'failed' | 'cancelled'
  message: string
  code?: string
  recordId?: string
  preferred?: 'summary' | 'quick' | 'map' | 'timeline'
  progress: Partial<SummaryProgress>
}

type EmbeddedVideo = { aid: number; cid: number; bvid?: string; part: number; title: string; url: string; selected: boolean }
declare global { interface Window { __biliVideo?: EmbeddedVideo; __biliRequestSummary?: boolean; __biliOpenSettings?: boolean; BiliEmbedded?: { setVideo(video: EmbeddedVideo): void; requestSummary(): void; openSettings(): void; settingsChanged(): void } } }
type Message = { role: 'user' | 'assistant'; text: string }
type Tab = 'quick' | 'summary' | 'map' | 'timeline' | 'cards' | 'actions' | 'comments' | 'transcript' | 'chat'
type DuplicateRecord = { id: string; title: string; createdAt: string; reason: string }
type LibraryView = 'large' | 'medium' | 'small' | 'list'
function clipboardHistory(): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem('bindai-clipboard-links') || '[]')
    return new Set(
      Array.isArray(saved) ? saved.filter((link) => typeof link === 'string' && supportedLink(link) === link) : [],
    )
  } catch {
    return new Set()
  }
}
function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
function sourceAt(url: string, seconds: number) {
  if (!url) return ''
  const target = new URL(url)
  target.searchParams.set('t', String(seconds))
  return target.href
}
function App() {
  const [embeddedVideo, setEmbeddedVideo] = useState<EmbeddedVideo | null>(window.__biliVideo || null)
  const videoRef = useRef<EmbeddedVideo | null>(window.__biliVideo || null)
  const embeddedActions = useRef<any>(null)
  const autoAttempt = useRef('')
  const pendingStart = useRef('')
  const initReady = useRef<Promise<void> | null>(null)
  const [autoSummary, setAutoSummary] = useState(() => window.__bindaiBootstrap?.web?.['bindai-auto-summary'] === 'true')
  const autoSummaryRef = useRef(autoSummary)
  const savingAutoSummary = useRef(false)
  const [autoSummaryBusy, setAutoSummaryBusy] = useState(false)
  const updateAutoSummary = (enabled: boolean) => { autoSummaryRef.current = enabled; setAutoSummary(enabled) }
  const saveAutoSummary = async (enabled: boolean) => {
    if (savingAutoSummary.current) return
    savingAutoSummary.current = true
    setAutoSummaryBusy(true)
    try {
      await call('autoSummaryPreference', { enabled })
      updateAutoSummary(enabled)
      localStorage.setItem('bindai-auto-summary', String(enabled))
      notify(enabled ? '已开启自动总结，下次进入总结页时生效' : '已关闭自动总结')
    } catch (e) {
      notify(e instanceof Error ? e.message : '保存自动总结设置失败，请重试')
    } finally {
      savingAutoSummary.current = false
      setAutoSummaryBusy(false)
    }
  }
  const [records, setRecords] = useState<RecordItem[]>([])
  const [settings, setSettings] = useState<Settings>({
    baseUrl: 'http://127.0.0.1:48795',
    protocol: 'codex',
    model: 'gpt-6.1-sol',
    hasKey: true,
    effort: 'low',
    sendReasoning: true,
    ...(window.__bindaiBootstrap?.settings || {}),
  })
  const [cloudAsr, setCloudAsr] = useState<CloudAsrSettings>(window.__bindaiBootstrap?.cloudAsr || defaultCloudAsr)

  const [transcribing, setTranscribing] = useState(false)
  const [asrSource, setAsrSource] = useState<Partial<SummaryInput>>({})
  const [provider, setProviderState] = useState<Settings>(settings)
  const setProvider = (next: Settings) => {
    setProviderState({ ...next, gptServiceTier: gptServiceTier(next) })
  }
  const [study, setStudy] = useState<SavedStudy | null>(null)
  const [surface, setSurface] = useState<'home' | 'library'>('home')
  const surfaceRef = useRef(surface)
  surfaceRef.current = surface
  const [libraryError, setLibraryError] = useState('')
  const [libraryMode, setLibraryMode] = useState<'local' | 'shared'>('local')
  const libraryReady = useRef(false)
  const [sharedDraft, setSharedDraft] = useState<Partial<SummaryInput>>({})
  const currentResult = useRef<{ study: SavedStudy; transcript: string; chat: Message[] } | null>(null)
  const [raw, setRaw] = useState('')
  const [chat, setChat] = useState<Message[]>([])
  const [tab, setTab] = useState<Tab>('summary')
  const [templateLibrary, setTemplateLibrary] = useState<TemplateLibrary>(() => loadTemplateLibrary(localStorage))
  const saveTemplateLibrary = (next: TemplateLibrary) => {
    try {
      localStorage.setItem(TEMPLATE_STORAGE, JSON.stringify(next))
      if (next.selected === 'A' || next.selected === 'B') localStorage.setItem('mobile-summary-prompt', next.selected)
    } catch {
      throw new Error('本机模板保存失败，请释放存储空间后重试')
    }
    setTemplateLibrary(next)
  }
  const [preferredView, setPreferredView] = useState<'summary' | 'quick' | 'timeline' | 'map'>(() => {
    const value = localStorage.getItem('mobile-preferred-view')
    return value === 'quick' || value === 'timeline' || value === 'map' ? value : 'summary'
  })
  const [card, setCard] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [modal, setModal] = useState<'new' | 'settings' | 'duplicate' | 'save-choice' | 'export' | null>(null)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('home')
  const [routeError, setRouteError] = useState('')
  const settingsSectionRef = useRef(settingsSection)
  settingsSectionRef.current = settingsSection
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    if (modal === 'settings') document.querySelector('.m-sheet-body')?.scrollTo(0, 0)
  }, [modal, settingsSection])
  const [exportRecord, setExportRecord] = useState<ExportRecord | null>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [batchSelected, setBatchSelected] = useState<string[]>([])
  const [batchExportRecords, setBatchExportRecords] = useState<ExportRecord[] | null>(null)
  const [exportPurpose, setExportPurpose] = useState<'share' | 'export'>('export')
  const [exportOrder, setExportOrder] = useState<ExportSection[]>([
    'summary',
    'chapters',
    'info',
    'quick',
    'map',
    'cards',
    'actions',
    'transcript',
    'chat',
  ])
  const [exportSelected, setExportSelected] = useState<ExportSection[]>(['summary'])
  const [trash, setTrash] = useState<RecordItem[]>([])
  const [librarySection, setLibrarySection] = useState<'all' | 'favorites' | 'private' | 'trash'>('all')
  const [libraryView, setLibraryView] = useState<LibraryView>(() => {
    const saved = localStorage.getItem('bindai-library-view')
    return ['large', 'medium', 'small', 'list'].includes(saved || '') ? (saved as LibraryView) : 'large'
  })
  const [menuRecord, setMenuRecord] = useState<RecordItem | null>(null)
  const [confirmTrash, setConfirmTrash] = useState(false)
  const cardHold = useRef<{
    id: string
    x: number
    y: number
    timer: ReturnType<typeof setTimeout>
    fired: boolean
    moved: boolean
  } | null>(null)
  const stopCardHold = () => {
    if (cardHold.current) clearTimeout(cardHold.current.timer)
  }
  useEffect(() => () => stopCardHold(), [libraryView, surface, study])
  useEffect(() => {
    if (!menuRecord) return
    const dismiss = (event: PointerEvent) => {
      if ((event.target as Element).closest('.m-record')?.getAttribute('data-record-id') !== menuRecord.id)
        setMenuRecord(null)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [menuRecord])
  const [duplicate, setDuplicate] = useState<{
    matches: DuplicateRecord[]
    input: SummaryInput
    prepared: boolean
  } | null>(null)
  const [duplicateTarget, setDuplicateTarget] = useState('')
  const [saveDecision, setSaveDecision] = useState<{
    study: SavedStudy
    transcript: string
    target: string
    previous: SavedStudy
    trace: AiTrace
  } | null>(null)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [transcript, setTranscript] = useState('')
  const [question, setQuestion] = useState('')
  const [search, setSearch] = useState('')
  const [localBusy, setBusy] = useState(false)
  const [backgroundBusy, setBackgroundBusy] = useState(false)
  const busy = localBusy || backgroundBusy
  const backgroundView = useRef<BackgroundSummary | null>(null)
  const [manualAudio, setManualAudio] = useState(false)
  const [providerBusy, setProviderBusy] = useState(false)
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [providerTestBusy, setProviderTestBusy] = useState(false)
  const providerRevision = useRef(0)
  const [status, setStatus] = useState('')
  const [sourceNotice, setSourceNotice] = useState('')
  const [subtitleHint, setSubtitleHint] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [clipboardBusy, setClipboardBusy] = useState(false)
  const [featureBusy, setFeatureBusy] = useState<'mindmap' | 'flashcards' | 'actions' | 'quick' | 'comments' | null>(
    null,
  )
  const [commentPending, setCommentPending] = useState<{ id: string; sample: CommentSample } | null>(null)
  const [generating, setGenerating] = useState<SummaryProgress | null>(null)
  const generatingRef = useRef(generating)
  generatingRef.current = generating
  const [portrait, setPortrait] = useState(false)
  const session = useRef('')
  const operation = useRef(false)
  const clipboardReading = useRef(false)
  const [clipboardOffer, setClipboardOffer] = useState<{ text: string; link: string } | null>(null)
  const clipboardOfferRef = useRef(clipboardOffer)
  clipboardOfferRef.current = clipboardOffer
  const offeredLinks = useRef(new Set<string>())
  const inputDraft = useRef({ url, title, transcript, question })
  inputDraft.current = { url, title, transcript, question }
  const recordMenuOpen = useRef(Boolean(menuRecord))
  recordMenuOpen.current = Boolean(menuRecord)
  const batchSelecting = useRef(batchMode)
  batchSelecting.current = batchMode
  const lastAccepted = useRef(new Set<string>())
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const [bili, setBili] = useState(false)
  const [videoTime, setVideoTime] = useState(0)
  const [seekRevision, setSeekRevision] = useState(0)
  const [videoVisible, setVideoVisible] = useState(false)
  const [locatorOpen, setLocatorOpen] = useState(false)
  const [locatorQuery, setLocatorQuery] = useState('')
  const [locatorHits, setLocatorHits] = useState<TranscriptHit[] | null>(null)
  const [titleHidden, setTitleHidden] = useState(false)
  const [outline, setOutline] = useState(false)
  const [effort, setEffort] = useState<'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'>(window.__bindaiBootstrap?.settings?.effort || 'low')
  const appearance = useAppearance()
  const { dark } = appearance
  const [fold, setFold] = useState<Fold>(window.__fold || { separating: false })
  const [foldPosition, setFoldPosition] = useState({ x: 0, y: 0, width: 0, height: 0 })
  const workspace = useRef<HTMLDivElement | null>(null)
  const current = useRef<string | null>(null)
  const modalRef = useRef(modal)
  modalRef.current = modal
  const navigationReport = useRef('')
  const openNavigationMenu = () => {
    const selector = modalRef.current === 'settings' && settingsSectionRef.current === 'ai'
      ? '.m-provider-picker[open]'
      : !modalRef.current ? '.m-embedded-more[open], .m-library-view-picker[open]' : ''
    return selector ? document.querySelector<HTMLDetailsElement>(selector) : null
  }
  const publishNavigation = () => {
    const settingsOpen = modalRef.current === 'settings'
    const state = {
      canHandleBack: Boolean(modalRef.current || clipboardOfferRef.current || openNavigationMenu() || surfaceRef.current === 'library'),
      settingsOpen,
      settingsSection: settingsOpen ? settingsSectionRef.current : 'home',
    }
    const report = JSON.stringify(state)
    if (report === navigationReport.current) return
    navigationReport.current = report
    void call('navigationState', state).catch(() => {})
  }
  const handleNativeBack = () => {
    if (clipboardOfferRef.current) {
      setClipboardOffer(null)
      return
    }
    const menu = openNavigationMenu()
    if (menu) {
      menu.open = false
      publishNavigation()
      return
    }
    if (modalRef.current === 'settings' && settingsSectionRef.current !== 'home') {
      setSettingsSection('home')
      return
    }
    if (modalRef.current === 'settings' || modalRef.current === 'export') {
      setExportRecord(null)
      setBatchExportRecords(null)
      setModal(null)
      return
    }
    if (modalRef.current) {
      setModal(null)
      setDuplicate(null)
      setSaveDecision(null)
      return
    }
    if (surfaceRef.current === 'library') {
      if (current.current) resetInput()
      else showCurrentVideo()
    }
  }
  useEffect(() => {
    publishNavigation()
  }, [modal, settingsSection, clipboardOffer, study?.id, surface])
  useEffect(() => {
    const menuChanged = (event: Event) => {
      if (event.target instanceof Element && event.target.matches('.m-embedded-more, .m-provider-picker, .m-library-view-picker')) publishNavigation()
    }
    document.addEventListener('toggle', menuChanged, true)
    return () => document.removeEventListener('toggle', menuChanged, true)
  }, [])
  current.current = study?.id || null
  const notify = (text: string) => {
    setToast(text)
  }
  const init = async () => {
    try {
      const data = await call('init')
      if (!data.libraryError) {
        setRecords(data.records || [])
        setTrash(data.trash || [])
        setSharedDraft(data.draft || {})
      }
      setLibraryMode(data.libraryMode === 'shared' ? 'shared' : 'local')
      setLibraryError(data.libraryError || '')
      libraryReady.current = !data.libraryError
      if (typeof data.autoSummary === 'boolean' && !savingAutoSummary.current) updateAutoSummary(data.autoSummary)
      settingsRef.current = data.settings
      setSettings(data.settings)
      if (data.settings.effort) setEffort(data.settings.effort)
      if (data.appInfo) setAppInfo(data.appInfo)
      if (data.cloudAsr) setCloudAsr(data.cloudAsr)
      setBili(data.biliLoggedIn)


    } catch (e) {
      const message = e instanceof Error ? e.message : '学习库未能打开'
      libraryReady.current = false
      setLibraryError(message)
    }
  }
  const checkClipboard = async () => {
    const available = () =>
      !operation.current &&
      !generatingRef.current &&
      !modalRef.current &&
      !recordMenuOpen.current &&
      !batchSelecting.current &&
      !clipboardOfferRef.current &&
      !inputDraft.current.url.trim() &&
      !inputDraft.current.transcript.trim() &&
      !inputDraft.current.question.trim()
    if (!isNative || clipboardReading.current || !available()) return
    const token = session.current
    clipboardReading.current = true
    try {
      const data = await call('clipboard')
      if (session.current !== token || !available()) return
      const link = supportedLink(data.text || '')
      if (!link || offeredLinks.current.has(link) || lastAccepted.current.has(link)) return
      offeredLinks.current.add(link)
      try {
        localStorage.setItem('bindai-clipboard-links', JSON.stringify(Array.from(offeredLinks.current)))
      } catch {}
      setClipboardOffer({ text: data.text, link })
    } catch {
    } finally {
      clipboardReading.current = false
    }
  }
  /* embedded-lifecycle */
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    call('keepAwake', { enabled: busy }).catch(() => {})
    return () => {
      call('keepAwake', { enabled: false }).catch(() => {})
    }
  }, [busy])
  useEffect(() => {
    const element = workspace.current
    if (!element) return
    const update = () => {
      const bounds = element.getBoundingClientRect()
      setFoldPosition({
        x: Math.max(0, (fold.x || 0) - bounds.left - 6),
        y: Math.max(0, (fold.y || 0) - bounds.top - 6),
        width: Math.max(12, (fold.width || 0) + 12),
        height: Math.max(12, (fold.height || 0) + 12),
      })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [fold, study?.id])
  useEffect(() => {
    if (isNative) return
    const params = new URLSearchParams(location.search)
    if (params.get('hinge') === 'vertical')
      setFold({ separating: true, orientation: 'vertical', x: innerWidth / 2, width: 16 })
    if (params.get('hinge') === 'horizontal')
      setFold({ separating: true, orientation: 'horizontal', y: innerHeight / 2, height: 16 })
  }, [])
  const open = async (id: string) => {
    if (busy) return
    const token = resetInput()
    surfaceRef.current = 'library'
    setSurface('library')
    try {
      const data = await call('load', { id, session: token })
      if (!active(token)) return
      setStudy(data.study)
      setPortrait(Boolean(data.study.videoPortrait))
      setRaw(data.transcript)
      setChat(data.chat || [])
      setTab('summary')
      setCard(0)
      setReveal(false)
      setVideoTime(0)
      setError('')
    } catch (e) {
      notify(e instanceof Error ? e.message : '读取失败')
    }
  }
  // Invalidate before updating React state. Native queued writes use the same token.
  const resetInput = (forgetLink = false) => {
    backgroundView.current = null
    setBackgroundBusy(false)
    setManualAudio(false)
    setBatchExportRecords(null)
    setExportRecord(null)
    setClipboardOffer(null)
    setBatchMode(false)
    setBatchSelected([])
    setGenerating(null)
    setCommentPending(null)
    setTranscribing(false)
    setAsrSource({})
    const token = `${Date.now()}-${Math.random()}`
    session.current = token
    operation.current = false
    if (forgetLink) lastAccepted.current.clear()
    current.current = null
    setUrl('')
    setTitle('')
    setTranscript('')
    setStudy(null)
    setRaw('')
    setChat([])
    setQuestion('')
    setCard(0)
    setReveal(false)
    setVideoTime(0)
    setVideoVisible(false)
    setSeekRevision(0)
    setTitleHidden(false)
    setPortrait(false)
    setTab('summary')
    setError('')
    setStatus('')
    setSourceNotice('')
    setSubtitleHint('')
    setBusy(false)
    setFeatureBusy(null)
    setDuplicate(null)
    setSaveDecision(null)
    void call('cancel', { session: token }).catch(() => {})
    return token
  }
  const start = () => {
    const video = videoRef.current
    if (!video?.selected || busy) return
    resetInput(true)
    setUrl(video.url)
    setTitle(video.title)
    setModal('new')
  }
  const openSettings = () => {
    setProvider({ ...settings, apiKey: '' })
    setSettingsSection('home')
    setError('')
    setModal('settings')
  }
  const openModelSettings = () => {
    openSettings()
    setSettingsSection('ai')
  }
  const openLibrary = () => {
    if (busy) return
    if (surfaceRef.current === 'home' && study) currentResult.current = { study, transcript: raw, chat }
    resetInput()
    surfaceRef.current = 'library'
    setSurface('library')
    setModal(null)
    void init()
  }
  const showCurrentVideo = () => {
    if (busy) return
    resetInput()
    surfaceRef.current = 'home'
    setSurface('home')
    setModal(null)
    if (browserExtension) void restoreBackgroundSummary()
    const saved = currentResult.current
    if (saved) {
      setStudy(saved.study)
      setRaw(saved.transcript)
      setChat(saved.chat)
    }
  }
  const restoreSharedDraft = () => {
    if (busy) return
    resetInput()
    setUrl(sharedDraft.url || '')
    setTitle(sharedDraft.title || '')
    setTranscript(sharedDraft.transcript || '')
    setAsrSource(sharedDraft)
    setModal('new')
  }
  const discardSharedDraft = async () => {
    await run(async (token) => {
      await call('draft', { url: '', title: '', transcript: '', session: token })
      if (active(token)) setSharedDraft({})
    })
  }
  const activeSession = (token: string) => session.current === token
  const active = activeSession
  const clearSubmittedInput = (_token: string, _aliases: string[] = []) => {
    setUrl(''); setTitle(''); setTranscript('')
  }
  const findDuplicate = async (input: SummaryInput, token: string, prepared: boolean) => {
    setStatus('正在检查学习库中的已有记录…')
    const data = await call('duplicates', {
      url: input.url,
      sourceId: input.sourceId || '',
      transcript: input.transcript,
      session: token,
    })
    if (!active(token)) return true
    if (!data.matches?.length) return false
    setGenerating(null)
    setDuplicate({ matches: data.matches, input, prepared })
    setDuplicateTarget(data.matches[0].id)
    setModal('duplicate')
    setStatus('')
    return true
  }
  const aiTrace = (
    feature: string,
    recordTitle = study?.title,
    sourceUrl = study?.sourceUrl,
    model = settingsRef.current.model,
    protocol: string = settingsRef.current.protocol,
  ) =>
    new AiTrace(
      { feature, title: recordTitle, sourceUrl, studyId: study?.id, model, protocol },
      (record) => call('saveAiDiagnostic', { record }),
      notify,
    )
  const generate = async (
    input: SummaryInput = { url, title, transcript, videoPortrait: portrait, ...asrSource },
    token = session.current,
    target?: string,
    templateOverride?: SelectedSummaryTemplate,
  ) => {
    if (!active(token)) return
    if (input.transcript.trim().length < (input.sourceMode?.startsWith('cloud-asr') ? 1 : 30))
      throw new Error('请提供完整字幕，至少30字')
    if (!target && (await findDuplicate(input, token, true))) return
    if (!settingsRef.current.hasKey) throw new Error('先在设置中保存供应商密钥，再点击生成总结')
    const previous: SavedStudy | undefined = target
      ? study?.id === target ? study : (await call('load', { id: target, session: token })).study
      : undefined
    if (!active(token)) return
    await call('draft', { ...input, session: token })
    if (!active(token)) return
    setGenerating({ title: input.title || '视频学习笔记', text: '', url: input.url, original: input.transcript })
    const selectedTemplate = templateOverride || selectSummaryTemplate(templateLibrary)
    const preferred = preferredView
    setTab(preferred)
    setToast('')
    setModal((previous) => (previous === 'settings' ? previous : null))
    const result = await createSummary(input, {
      settings: settingsRef.current, token, effort, selectedTemplate, preferred, active,
      setStatus, update: setGenerating, call, aiTrace,
    })
    if (!active(token) || !result) return
    const { created, summaryTrace } = result
    if (target && previous) {
      setGenerating(null)
      setSaveDecision({ study: created, transcript: input.transcript, target, previous, trace: summaryTrace })
      setDuplicate(null)
      setModal('save-choice')
      setStatus('')
      return
    }
    const saved = await summaryTrace.run('保存全文总结', '', () =>
      call('save', { study: created, transcript: input.transcript, session: token }),
    )
    if (!active(token)) return
    setRecords(saved.records)
    setGenerating(null)
    clearSubmittedInput(token, created.sourceAliases)
    setStudy(created)
    setRaw(input.transcript)
    setChat([])
    setCard(0)
    setReveal(false)
    setModal((previous) => (previous === 'settings' ? previous : null))
    setStatus('')
    notify('总结已生成；导图和闪记卡可按需生成')
  }
  const regenerateWithTemplate = (next: TemplateLibrary) => {
    if (!study || !raw || operation.current) return
    const record = study,
      input: SummaryInput = {
        url: record.sourceUrl,
        title: record.title,
        transcript: raw,
        videoPortrait: portrait,
        sourceId: record.sourceId,
        coverUrl: record.coverUrl,
        sourceAliases: record.sourceAliases,
        sourceMode: record.sourceMode,
        asrProvider: record.asrProvider,
        asrModel: record.asrModel,
        originalSourceUrl: record.originalSourceUrl,
      }
    void run((token) => generate(input, token, record.id, selectSummaryTemplate(next)), session.current)
  }
  const run = async (job: (token: string) => Promise<void>, token = session.current) => {
    if (operation.current || !active(token)) return
    operation.current = true
    setBusy(true)
    setError('')
    try {
      await job(token)
    } catch (e) {
      if (active(token)) {
        setStatus('')
        setError(e instanceof Error ? e.message : '操作失败')
      }
    } finally {
      if (active(token)) {
        operation.current = false
        setBusy(false)
        setFeatureBusy(null)
      }
    }
  }
  const finishRead = async (data: any, link: string, auto: boolean, token: string, target?: string) => {
    setGenerating((previous) =>
      previous ? { ...previous, title: data.title || previous.title, url: data.sourceUrl || link } : previous,
    )
    if (data.needsTranscription) {
      setSourceNotice('此视频没有可用字幕；可通过云转写继续总结。')
      setUrl(data.sourceUrl)
      setTitle(data.title)
      if (
        !target &&
        (await findDuplicate(
          { url: data.sourceUrl, title: data.title, transcript: '', videoPortrait: false, sourceId: data.sourceId },
          token,
          false,
        ))
      )
        return
      const liveCloud = await call<CloudAsrSettings>('cloudAsrStatus')
      if (!active(token)) return
      setCloudAsr(liveCloud)
      if (!liveCloud.hasKey || !liveCloud.enabled)
        throw new Error('这个视频没有可用字幕。请在设置中配置云转写 API 并开启无字幕转写，或导入完整转写稿。')
      setTranscribing(true)
      setStatus('没有字幕，正在准备云转写…')
      try {
        const trace = aiTrace('云转写', data.title, data.sourceUrl, liveCloud.model, liveCloud.provider)
        data = await trace.run('音轨下载与云转写', '', () =>
          call('cloudTranscribeVideo', { video: data, session: token }, undefined, (p) => {
            if (active(token)) setStatus(p.message)
          }),
        )
      } finally {
        if (active(token)) setTranscribing(false)
      }
    }
    if (!active(token)) return
    setModal((previous) => (previous === 'settings' ? previous : null))
    lastAccepted.current.add(link)
    lastAccepted.current.add(supportedLink(data.sourceUrl) || link)
    setUrl(data.sourceUrl)
    setTitle(data.title)
    setTranscript(data.transcript)
    setAsrSource({
      sourceMode: data.sourceMode,
      asrProvider: data.asrProvider,
      asrModel: data.asrModel,
      originalSourceUrl: data.originalSourceUrl,
      sourceId: data.sourceId,
      coverUrl: data.coverUrl,
      sourceAliases: Array.from(new Set([link, data.sourceUrl, ...(data.sourceAliases || [])])),
    })
    setPortrait(data.width > 0 && data.height > data.width)
    setStatus(`已读取 ${data.transcript.length.toLocaleString()} 字${data.parts > 1 ? '，当前为链接指定分P' : ''}`)
    const input = {
      url: data.sourceUrl,
      title: data.title,
      transcript: data.transcript,
      videoPortrait: data.width > 0 && data.height > data.width,
      sourceId: data.sourceId,
      coverUrl: data.coverUrl,
      sourceAliases: Array.from(new Set([link, data.sourceUrl, ...(data.sourceAliases || [])])),
      originalSourceUrl: data.originalSourceUrl,
      sourceMode: data.sourceMode,
      asrProvider: data.asrProvider,
      asrModel: data.asrModel,
    }
    await call('draft', { ...input, session: token })
    if (auto && active(token)) await generate(input, token, target)
  }
  const read = async (source = url, auto = false, token = session.current, target?: string) => {
    await run(async (token) => {
      const link = supportedLink(source)
      if (!link) throw new Error('未检测到受支持的视频链接；请粘贴B站或YouTube分享链接')
      if (!matchesCurrentVideo(link)) throw new Error('请先打开这个视频，再读取字幕；已有完整原文可直接总结')
      if (auto) lastAccepted.current.add(link)
      if (
        auto &&
        !target &&
        (await findDuplicate({ url: link, title: '', transcript: '', videoPortrait: false }, token, false))
      )
        return
      setStatus('正在读取平台字幕与视频资料…')
      const data = await call('subtitles', { url: link, shareText: source, session: token })
      if (!active(token)) return
      await finishRead(data, link, auto, token, target)
    }, token)
  }
  const receiveLink = async (text: string, home = false, processingPage = false) => {
    const link = supportedLink(text)
    if (link && operation.current && lastAccepted.current.has(link)) {
      notify('这个链接正在处理，请勿重复提交')
      return
    }
    const token = resetInput()
    setModal(home ? null : 'new')
    setUrl(link || text)
    if (!link) {
      setError('未检测到受支持的视频链接；请手动粘贴B站或YouTube链接或导入原文')
      return
    }
    lastAccepted.current.add(link)
    if (processingPage) {
      setGenerating({ title: '正在读取视频…', text: '', url: link, original: '' })
      setTab('summary')
      setStatus('正在检查视频与已有记录…')
    }
    await read(text, true, token)
  }
  const regenerateDuplicate = async () => {
    if (!duplicate || !duplicateTarget || operation.current) return
    const pending = duplicate,
      target = duplicateTarget
    setModal(null)
    setDuplicate(null)
    if (pending.prepared) await run((token) => generate(pending.input, token, target))
    else await read(pending.input.url, true, session.current, target)
  }
  const saveRegenerated = async (overwrite: boolean) => {
    if (!saveDecision || operation.current) return
    const pending = saveDecision
    await run(async (token) => {
      let record = pending.study
      if (overwrite) {
        const previous = pending.previous
        record = {
          ...record,
          id: pending.target,
          coverUrl: record.coverUrl || previous.coverUrl,
          createdAt: previous.createdAt,
          updatedAt: new Date().toISOString(),
          sourceAliases: Array.from(
            new Set(
              [
                ...(previous.sourceAliases || []),
                previous.sourceUrl,
                ...(record.sourceAliases || []),
              ].filter(Boolean),
            ),
          ),
          favorite: previous.favorite,
          private: previous.private,
        }
      }
      const saved = await pending.trace.run('保存重新生成的总结', '', () =>
        call('save', { study: record, transcript: pending.transcript, overwrite, session: token }),
      )
      if (!active(token)) return
      setStudy(record)
      setRecords(saved.records)
      clearSubmittedInput(token, record.sourceAliases)
      setRaw(pending.transcript)
      setChat([])
      setSaveDecision(null)
      setModal(null)
      setTab(preferredView)
      notify(overwrite ? '已覆盖所选旧记录' : '已保存为新记录')
    })
  }
  const pasteLink = async (home = false) => {
    if (clipboardReading.current) return
    clipboardReading.current = true
    setClipboardBusy(true)
    const token = session.current
    try {
      // Only a deliberate tap reads the clipboard. No focus/resume polling.
      const text = isNative && location.protocol !== 'chrome-extension:' ? (await call('clipboard')).text : await navigator.clipboard.readText()
      if (active(token)) {
        if (home) {
          resetInput()
          setModal(null)
          setUrl(text)
          if (!text.trim()) setError('剪贴板为空，请输入或手动粘贴链接。')
        } else {
          resetInput()
          setModal('new')
          setUrl(text)
          if (!supportedLink(text)) setError('未检测到受支持的视频链接；请手动粘贴B站或YouTube链接或导入原文')
        }
      }
    } catch {
      if (active(token)) {
        resetInput()
        setModal(home ? null : 'new')
        setError('无法读取剪贴板。请长按链接输入框手动粘贴，再点击右侧发送按钮。')
      }
    } finally {
      clipboardReading.current = false
      setClipboardBusy(false)
    }
  }
  const importText = async () => {
    const token = session.current
    try {
      const data = await call('import')
      if (!active(token)) return
      if (data.text.length > 120000) throw new Error('原文超过120000字，请分段')
      setTranscript(data.text)
      setAsrSource({})
      setStatus(`已导入 ${data.text.length.toLocaleString()} 字`)
    } catch (e) {
      if (active(token)) setError(e instanceof Error ? e.message : '导入失败')
    }
  }
  const generateFeature = async (kind: 'mindmap' | 'flashcards') => {
    if (!study || operation.current) return
    const record = study
    const token = session.current
    await run(async (token) => {
      if (!settingsRef.current.hasKey) throw new Error('请先保存供应商密钥')
      if (raw.trim().length < 30) throw new Error('没有保存完整原文，无法生成；请重新导入资料')
      setFeatureBusy(kind)
      setStatus(kind === 'mindmap' ? '正在生成思维导图…' : '正在生成闪记卡…')
      const chunks = splitTranscript(raw)
      const results = []
      const trace = aiTrace(kind === 'mindmap' ? '思维导图' : '闪记卡')
      for (const [index, chunk] of Array.from(chunks.entries())) {
        if (!active(token)) return
        const prompt = featurePrompt(kind, record.title, chunk)
        const content = await trace.run(
          `分段生成 ${index + 1}/${chunks.length}`,
          prompt,
          () =>
            call('infer', {
              prompt,
              effort,
              session: token,
            }),
          (response) => parseFeature(response.text, kind),
        )
        if (!active(token)) return
        results.push(content)
      }
      const content =
        kind === 'mindmap'
          ? { mindmap: results.flatMap((item) => ('mindmap' in item ? item.mindmap : [])).slice(0, 12) }
          : { flashcards: results.flatMap((item) => ('flashcards' in item ? item.flashcards : [])).slice(0, 40) }
      const updated = { ...record, ...content }
      if (!active(token)) return
      const saved = await trace.run('保存生成结果', '', () =>
        call('save', { study: updated, transcript: raw, session: token }),
      )
      if (!active(token)) return
      setStudy(updated)
      setRecords(saved.records)
      setStatus('')
      setCard(0)
      setReveal(false)
      notify(kind === 'mindmap' ? '思维导图已生成' : '闪记卡已生成')
    }, token)
  }
  const [codexCatalog, setCodexCatalog] = useState<Array<{id:string,label:string,efforts:string[],defaultEffort:string,supportsFast:boolean}>>([])
  const loadCodex = async (select: boolean) => {
    const revision = providerRevision.current
    setCatalogBusy(true)
    setError('')
    try {
      const rows = await call<typeof codexCatalog>('codexModels')
      setCodexCatalog(rows)
      if (select && revision === providerRevision.current) {
        const preferred = rows.find(row => row.id === DEFAULT_CODEX_MODEL)
        setProvider({ ...provider, protocol: 'codex', baseUrl: 'http://127.0.0.1:48795', apiKey: '', model: preferred?.id || '', effort: preferred ? defaultCodexEffort(preferred) : '', maxOutputTokens: 0, sendReasoning: true })
        if (!preferred) setError('本机 Codex 未提供 gpt-6.1-sol，请手动选择可用模型。')
      }
    } catch (e) {
      if (revision === providerRevision.current) setError(e instanceof Error ? e.message : '无法读取本机 Codex 模型')
    } finally { setCatalogBusy(false) }
  }
  const selectedCodex = codexCatalog.find(row => row.id === provider.model)
  const returnToApi = async () => {
    const revision = ++providerRevision.current
    setError('')
    try {
      const next = await call<Settings>('directProvider')
      if (revision === providerRevision.current) setProvider({ ...next, apiKey: '' })
    }
    catch (e) { setError(e instanceof Error ? e.message : '无法读取原 API 设置') }
  }
  const switchModel = async (kind: 'codex' | 'api', baseUrl?: string, model?: string) => {
    ++providerRevision.current
    setProviderBusy(true)
    setRouteError('')
    try {
      const next = await call<Settings>('switchModelRoute', { kind, baseUrl, model })
      setSettings(next)
      setProvider({ ...next, apiKey: '' })
      if (next.effort) setEffort(next.effort)
      notify('已切换到 ' + (kind === 'codex' ? '本机 Codex' : next.model))
    } catch (e) {
      setRouteError(e instanceof Error ? e.message : '切换模型失败')
    } finally {
      setProviderBusy(false)
    }
  }
  const gemini = isGeminiBase(provider.baseUrl) ? geminiModel(provider.model) : undefined
  const saveSettings = async (saveAsBackup = false) => {
    setProviderBusy(true)
    setError('')
    try {
      const result = await call<Settings>('settings', { ...provider, saveAsBackup })
      setSettings(result)
      if (result.effort) setEffort(result.effort)
      setProvider({ ...result, apiKey: '' })
      notify(saveAsBackup ? 'Gemini 备用接口已保存，当前模型不变' : '供应商设置已保存在此浏览器')
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败')
    } finally {
      setProviderBusy(false)
    }
  }
  const manageRecord = async (action: 'favorite' | 'private' | 'trash' | 'restore') => {
    if (!menuRecord || operation.current) return
    const record = menuRecord
    await run(async (token) => {
      const result = await call('recordAction', { id: record.id, action, session: token })
      if (!active(token)) return
      setRecords(result.records)
      setTrash(result.trash || [])
      if (action === 'trash' || action === 'restore') {
        setMenuRecord(null)
        setConfirmTrash(false)
        notify(action === 'trash' ? '已移入回收站，可恢复' : '已恢复记录')
      } else if (action === 'private') setMenuRecord(null)
      else
        setMenuRecord(
          [...result.records, ...(result.trash || [])].find((item: RecordItem) => item.id === record.id) || null,
        )
    })
  }
  const generateActions = async () => {
    if (!study || study.actionPlan || operation.current) return
    const record = study
    await run(async (token) => {
      if (!settingsRef.current.hasKey && isNative) throw new Error('请先保存供应商密钥')
      if (raw.trim().length < 30) throw new Error('没有保存完整原文，无法生成行动清单')
      setFeatureBusy('actions')
      setStatus('正在从完整原文提炼行动清单…')
      const chunks = splitTranscript(raw)
      const plans = []
      const trace = aiTrace('行动清单')
      for (let i = 0; i < chunks.length; i++) {
        if (!active(token)) return
        if (chunks.length > 1) setStatus(`整理行动依据 ${i + 1}/${chunks.length}…`)
        const prompt = actionPlanPrompt(record.title, chunks[i])
        const content = await trace.run(
          `分段生成 ${i + 1}/${chunks.length}`,
          prompt,
          () =>
            call('infer', {
              prompt,
              effort,
              session: token,
            }),
          (response) => parseActionPlan(response.text, chunks[i]),
        )
        if (!active(token)) return
        plans.push(content)
      }
      let plan = plans[0]
      if (plans.length > 1) {
        setStatus('正在合并分阶段行动清单…')
        const prompt = actionPlanPrompt(record.title, JSON.stringify(plans), true)
        const merged = await trace.run(
          '合并行动清单',
          prompt,
          () =>
            call('infer', {
              prompt,
              effort,
              session: token,
            }),
          (response) => parseActionPlan(response.text, raw),
        )
        if (!active(token)) return
        plan = merged
      }
      const updated = { ...record, actionPlan: plan }
      if (!active(token)) return
      const saved = await trace.run('保存行动清单', '', () =>
        call('save', { study: updated, transcript: raw, session: token }),
      )
      if (!active(token)) return
      setStudy(updated)
      setRecords(saved.records)
      setStatus('')
      notify('行动清单已保存，可勾选执行进度')
    })
  }
  const generateComments = async (
    refresh = false,
    partial = false,
    purpose = '综合提炼评论概要，总正文200至350字，不逐条复述，representativeIds为空。',
  ) => {
    if (!study || operation.current) return
    const record = study
    await run(async (token) => {
      if (!isNative) throw new Error('评论读取请在安装版使用；预览不生成真实评论结论')
      if (!settingsRef.current.hasKey) throw new Error('请先在设置中保存总结模型密钥')
      if ((refresh || (commentPending?.id !== record.id && !record.commentAnalysis)) && !matchesCurrentVideo(record.sourceUrl))
        throw new Error('请先点记录中的时间点打开对应视频，再读取评论')
      setFeatureBusy('comments')
      setStatus('正在读取两组评论及楼中楼…')
      const trace = aiTrace('评论总结')
      const sample =
        !refresh && (commentPending?.id === record.id || record.commentAnalysis)
          ? commentPending?.id === record.id
            ? commentPending.sample
            : record.commentAnalysis!.sample
          : await trace.run(
              '读取评论',
              '',
              () =>
                call('readComments', {
                  url: record.sourceUrl,
                  sourceId: record.sourceId || '',
                  sourceUrl: record.sourceUrl,
                  session: token,
                }, undefined, (p) => {
                  if (active(token)) setStatus(p.message)
                }),
              (response) => commentSampleSchema.parse(response),
            )
      if (!active(token)) return
      setCommentPending({ id: record.id, sample })
      if (!sample.uniqueCount)
        throw new Error(sample.latest.issue || sample.hot.issue || '没有读到可用评论；可能评论关闭或当前账号不可见')
      if (!sample.latest.allRepliesRead && !partial)
        throw new Error(
          '最新评论及其楼中楼未读取完整，尚未调用模型。请稍后重新读取。' +
            (sample.latest.issue || Object.values(sample.threads).find((t) => !t.replyComplete)?.issue || ''),
        )
      const infer = async (prompt: string) => {
        if (!active(token)) throw new Error('已取消')
        const stage = prompt.includes('上一次输出未通过校验')
          ? '自动修正评论总结'
          : prompt.includes('各段独立分析结果')
          ? '合并评论总结'
          : '分段分析评论'
        const result = await trace.run(stage, prompt, () => call('infer', { prompt, effort, session: token }))
        if (!active(token)) throw new Error('已取消')
        return result.text as string
      }
      const combined = await analyzeComments(
        sample,
        'combined',
        infer,
        (text) => {
          if (active(token)) setStatus(text)
        },
        () => active(token),
        purpose,
        async (event, error) => {
          if (event === 'validation-failed') await trace.validationFailure(error)
          else if (event === 'condense-started')
            await trace.retry('comment-condense', error instanceof Error ? error.message : String(error))
          else if (event === 'repair-started')
            await trace.retry('comment-format', error instanceof Error ? error.message : String(error))
          else await trace.recovered()
        },
      ).catch(async (error) => {
        await trace.validationFailure(error)
        throw error
      })
      if (!active(token)) return
      const empty = { sections: [], representativeIds: [] }
      const updated = {
        ...record,
        commentAnalysis: { sample, hot: empty, latest: empty, combined, purpose, createdAt: new Date().toISOString() },
      }
      const saved = await trace.run('保存评论总结', '', () =>
        call('save', { study: updated, transcript: raw, session: token }),
      )
      if (!active(token)) return
      setStudy(updated)
      setRecords(saved.records)
      setCommentPending(null)
      setStatus('')
      notify('评论综合概要已保存')
    })
  }
  const generateQuickTake = async () => {
    if (!study || study.quickTake || operation.current) return
    const record = study
    await run(async (token) => {
      if (isNative && !settingsRef.current.hasKey) throw new Error('请先保存供应商密钥')
      if (!raw.trim()) throw new Error('没有保存原文，无法核对视频结论')
      setFeatureBusy('quick')
      setStatus('正在提取视频的直接结论…')
      const trace = aiTrace('省流总结')
      const prompt = quickTakePrompt(record.title, record.summary, raw)
      const quickTake = await trace.run(
        '生成并校验省流总结',
        prompt,
        () =>
          call('infer', {
            prompt,
            effort,
            session: token,
          }),
        (response) => parseQuickTake(response.text, raw),
      )
      if (!active(token)) return
      const updated = { ...record, quickTake }
      const saved = await trace.run('保存省流总结', '', () =>
        call('save', { study: updated, transcript: raw, session: token }),
      )
      if (!active(token)) return
      setStudy(updated)
      setRecords(saved.records)
      setStatus('')
      notify('省流总结已生成')
    })
  }
  const openExport = async (id: string, purpose: 'share' | 'export') => {
    if (operation.current) return
    await run(async (token) => {
      const data = await call('load', { id, session: token })
      if (!active(token)) return
      setExportRecord({ study: data.study, transcript: data.transcript || '', chat: data.chat || [] })
      setBatchExportRecords(null)
      setExportPurpose(purpose)
      setExportSelected(['summary', ...(data.study.chapters.length ? ['chapters' as const] : [])])
      setExportOrder(['summary', 'chapters', 'info', 'quick', 'map', 'cards', 'actions', 'transcript', 'chat'])
      setMenuRecord(null)
      setModal('export')
      setError('')
    })
  }
  const openBatchExport = async () => {
    const ids = visibleRecords.filter((item) => batchSelected.includes(item.id)).map((item) => item.id)
    if (!ids.length || operation.current) return
    await run(async (token) => {
      if (ids.length > 200) throw new Error('一次最多导出200条，请分批选择')
      const loaded: ExportRecord[] = []
      for (const id of ids) {
        const data = await call('load', { id, session: token })
        if (!active(token)) return
        loaded.push({ study: data.study, transcript: data.transcript || '', chat: data.chat || [] })
      }
      setExportRecord(loaded[0])
      setBatchExportRecords(loaded)
      setExportPurpose('export')
      setExportSelected(['summary', 'chapters'])
      setExportOrder(['summary', 'chapters', 'info', 'quick', 'map', 'cards', 'actions', 'transcript', 'chat'])
      setModal('export')
      setError('')
    })
  }
  const outputRecord = async (action: 'copyText' | 'shareText' | 'exportText', format: 'md' | 'txt') => {
    if (!exportRecord || operation.current) return
    await run(async (token) => {
      if (batchExportRecords) {
        const { files, skipped } = batchExportFiles(
          batchExportRecords,
          exportOrder.filter((id) => exportSelected.includes(id)),
          format,
        )
        const filename = `学习记录-${new Date().toISOString().slice(0, 10)}-${format}.zip`
        if (!isNative) {
          const link = document.createElement('a'),
            url = URL.createObjectURL(new Blob([exportZip(files)], { type: 'application/zip' }))
          link.href = url
          link.download = filename
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          notify(`已下载${files.length}条笔记${skipped.length ? '，跳过' + skipped.length + '条无所选内容的记录' : ''}`)
          return
        }
        const result = await call('exportZip', { files, filename, session: token })
        if (!active(token)) return
        notify(
          result.cancelled
            ? '已取消保存'
            : `已导出${files.length}条笔记${skipped.length ? '，跳过' + skipped.length + '条无所选内容的记录' : ''}`,
        )
        return
      }
      const text = buildExport(
        exportRecord,
        exportOrder.filter((id) => exportSelected.includes(id)),
        format,
      )
      if (!isNative && action === 'exportText') {
        const link = document.createElement('a'),
          address = URL.createObjectURL(
            new Blob([text], { type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' }),
          )
        link.href = address
        link.download = exportFilename(exportRecord.study.title, format)
        link.click()
        setTimeout(() => URL.revokeObjectURL(address), 1000)
        notify('已下载文件')
        return
      }
      if (!isNative && action === 'copyText') {
        await navigator.clipboard.writeText(text)
        notify('已复制所选内容')
        return
      }
      if (!isNative && action === 'shareText') {
        if (!navigator.share) throw new Error('此预览环境不支持系统分享，请复制或导出文件')
        await navigator.share({ title: exportRecord.study.title, text })
        return
      }
      const result = await call(action, {
        text,
        title: exportRecord.study.title,
        filename: exportFilename(exportRecord.study.title, format),
        session: token,
      })
      if (!active(token)) return
      notify(
        result.cancelled
          ? '已取消保存'
          : action === 'copyText'
          ? '已复制所选内容'
          : action === 'shareText'
          ? '已打开系统分享面板'
          : '已交给浏览器下载',
      )
    })
  }
  const toggleAction = async (phaseIndex: number, itemIndex: number) => {
    if (!study?.actionPlan || operation.current) return
    const record = study
    const updated = {
      ...study,
      actionPlan: {
        ...study.actionPlan,
        phases: study.actionPlan.phases.map((phase, p) => ({
          ...phase,
          items: phase.items.map((item, i) =>
            p === phaseIndex && i === itemIndex ? { ...item, done: !item.done } : item,
          ),
        })),
      },
    }
    await run(async (token) => {
      setStudy(updated)
      try {
        const saved = await call('save', { study: updated, transcript: raw, session: token })
        if (!active(token)) return
        setRecords(saved.records)
      } catch (error) {
        if (active(token)) setStudy(record)
        throw error
      }
    })
  }
  const test = async () => {
    const revision = providerRevision.current
    setProviderTestBusy(true)
    setError('')
    try {
      await aiTrace('模型连接测试').run('请求测试正文', 'Reply with exactly OK.', () => call('test'))
      if (revision === providerRevision.current) notify('连接成功，已收到模型正文')
    } catch (e) {
      if (revision === providerRevision.current) setError(e instanceof Error ? e.message : '连接失败')
    } finally {
      setProviderTestBusy(false)
    }
  }
  const ask = async () => {
    if (!study || !question.trim() || busy) return
    if (!settings.hasKey) {
      notify('请先保存供应商密钥')
      return
    }
    const active = study.id
    const token = session.current
    if (operation.current) return
    operation.current = true
    const text = question.trim()
    setQuestion('')
    const messages: Message[] = [...chat, { role: 'user', text }]
    setChat(messages)
    setBusy(true)
    setError('')
    try {
      const source = raw.length <= 36000 ? raw : raw.slice(0, 30000)
      const trace = aiTrace('AI对话')
      const prompt = `${boundary}\n你是当前视频学习助手，只根据下面资料回答，不足时明确说不足。先给结论，再给具体解释和原文例子，保留时间点，控制在600字。${
        raw.length > 36000 ? '这里的原文只是节选，不能声称已核对全部全文。' : ''
      }${!raw ? '没有保存全文，仅参考笔记。' : ''}\n标题：${study.title}\n笔记：${
        study.summary
      }\n原文：${source}\n对话上下文：${JSON.stringify(chat.slice(-6))}\n问题：${text}`
      const result = await trace.run('生成回答', prompt, () =>
        call('infer', {
          prompt,
          effort,
          session: token,
        }),
      )
      if (current.current !== active || !activeSession(token)) return
      const finished: Message[] = [...messages, { role: 'assistant', text: result.text }]
      setChat(finished)
      await trace.run('保存AI对话', '', () => call('chat', { id: active, messages: finished.slice(-40), session: token }))
    } catch (e) {
      if (activeSession(token)) setError(e instanceof Error ? e.message : '回答失败')
    } finally {
      if (activeSession(token)) {
        operation.current = false
        setBusy(false)
      }
    }
  }
  const seekVideo = (seconds: number) => {
    const sourceId = study?.sourceId || ''
    if (Number.isFinite(seconds) && seconds >= 0) void call('seek', { seconds, sourceId, sourceUrl: study?.sourceUrl || '', id: study?.id }).catch((e) => notify(e.message))
  }
  useEffect(() => {
    setLocatorOpen(false)
    setLocatorQuery('')
    setLocatorHits(null)
  }, [study?.id])
  const timestamp = (seconds: number | null) =>
    seconds === null ? null : (
      <button
        className="m-time"
        onClick={() => {
          seekVideo(seconds)
        }}
      >
        {time(seconds)}
      </button>
    )
  const currentSourceUrl = generating?.url || study?.sourceUrl || ''
  const tabSwipe = useRef<{ x: number; y: number; ignore: boolean } | null>(null)
  const startTabSwipe = (e: React.TouchEvent<HTMLElement> | TouchEvent) => {
    if (e.touches.length !== 1) {
      tabSwipe.current = null
      return
    }
    const touch = e.touches[0],
      target = e.target as Element
    let ignore = Boolean(target.closest('input, textarea, select, iframe, .learn-map svg, [data-preserve-swipe]'))
    const code = target.closest('pre') as HTMLElement | null
    const table = target.closest('.m-markdown table') as HTMLElement | null
    if (code && code.scrollWidth > code.clientWidth + 2) ignore = true
    if (table && table.parentElement && table.scrollWidth > table.parentElement.clientWidth + 2) ignore = true
    tabSwipe.current = { x: touch.clientX, y: touch.clientY, ignore }
  }
  const startTabBarSwipe = (e: React.TouchEvent<HTMLElement> | TouchEvent) => {
    e.stopPropagation()
    if (e.touches.length !== 1) {
      tabSwipe.current = null
      return
    }
    const touch = e.touches[0]
    tabSwipe.current = { x: touch.clientX, y: touch.clientY, ignore: false }
  }
  const endTabSwipe = (e: React.TouchEvent<HTMLElement> | TouchEvent) => {
    const start = tabSwipe.current
    tabSwipe.current = null
    if (!start || start.ignore || !e.changedTouches[0]) return
    const dx = e.changedTouches[0].clientX - start.x,
      dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.3) return
    const tabs = ['summary', 'quick', 'map', 'timeline', 'cards', 'actions', 'transcript', 'chat', 'comments'] as const
    const available = tabs
    const next = available[available.indexOf(tab) + (dx < 0 ? 1 : -1)]
    if (next) {
      e.preventDefault()
      setTab(next)
    }
  }
  const previousTab = useRef(tab)
  const tabAnimation = useRef<Animation | null>(null)
  useEffect(() => {
    const previous = previousTab.current
    previousTab.current = tab
    tabAnimation.current?.cancel()
    const host = document.querySelector(
      '.m-reading .m-content, .m-preferred-result, .m-stream-text',
    ) as HTMLElement | null
    if (!host || previous === tab || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const order = ['summary', 'quick', 'map', 'timeline', 'cards', 'actions', 'transcript', 'chat', 'comments']
    const direction = order.indexOf(tab) > order.indexOf(previous) ? 1 : -1
    tabAnimation.current?.cancel()
    tabAnimation.current = host.animate(
      [
        { transform: `translateX(${direction * Math.min(host.clientWidth * 0.75, 420)}px)`, opacity: 0.85 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' },
    )
  }, [tab])
  useEffect(() => {
    const host = document.querySelector('.m-workspace, .m-stream-main')
    if (!host) return
    let dragged: HTMLElement | null = null
    const restore = (snap = false) => {
      if (!dragged) return
      const node = dragged,
        from = node.style.transform
      node.style.transform = ''
      dragged = null
      if (snap && from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        tabAnimation.current = node.animate([{ transform: from }, { transform: 'translateX(0)' }], {
          duration: 160,
          easing: 'ease-out',
        })
    }
    const begin = (event: Event) => {
      restore()
      tabAnimation.current?.cancel()
      const e = event as TouchEvent,
        target = e.target as Element
      if (target.closest('.m-tabs')) {
        tabSwipe.current = null
        return
      }
      startTabSwipe(e)
    }
    const move = (event: Event) => {
      const e = event as TouchEvent,
        start = tabSwipe.current
      if (!start || start.ignore) return
      if (e.touches.length !== 1) {
        tabSwipe.current = null
        restore(true)
        return
      }
      const dx = e.touches[0].clientX - start.x,
        dy = e.touches[0].clientY - start.y
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (e.cancelable) e.preventDefault()
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          dragged = document.querySelector(
            '.m-reading .m-content, .m-preferred-result, .m-stream-text',
          ) as HTMLElement | null
          if (dragged) dragged.style.transform = `translateX(${Math.max(-100, Math.min(100, dx * 0.4))}px)`
        }
      }
    }
    const finish = (event: Event) => {
      restore(true)
      endTabSwipe(event as TouchEvent)
    }
    const cancel = () => {
      tabSwipe.current = null
      restore(true)
    }
    const options = { capture: true, passive: false }
    host.addEventListener('touchstart', begin, options)
    host.addEventListener('touchmove', move, options)
    host.addEventListener('touchend', finish, options)
    host.addEventListener('touchcancel', cancel, options)
    return () => {
      restore()
      host.removeEventListener('touchstart', begin, true)
      host.removeEventListener('touchmove', move, true)
      host.removeEventListener('touchend', finish, true)
      host.removeEventListener('touchcancel', cancel, true)
    }
  }, [study?.id, Boolean(generating), tab, preferredView])
  useEffect(() => {
    const nav = workspace.current?.querySelector('.m-tabs') as HTMLElement | null
    const selected = nav?.querySelector('[aria-pressed="true"]') as HTMLElement | null
    if (nav && selected) {
      const left = selected.offsetLeft - nav.offsetLeft
      if (left < nav.scrollLeft) nav.scrollLeft = left
      else if (left + selected.offsetWidth > nav.scrollLeft + nav.clientWidth)
        nav.scrollLeft = left + selected.offsetWidth - nav.clientWidth
    }
  }, [tab, study?.id])
  const bv = currentSourceUrl.match(/\/video\/(BV[0-9A-Za-z]+)/)?.[1]
  const youtube = youtubeVideoId(currentSourceUrl)
  const playing = bv
    ? `https://player.bilibili.com/player.html?bvid=${bv}&p=${
        new URL(currentSourceUrl).searchParams.get('p') || 1
      }&autoplay=${seekRevision ? 1 : 0}&muted=0&danmaku=0&t=${videoTime}`
    : youtube
    ? `https://www.youtube.com/embed/${youtube}?start=${videoTime}&autoplay=${seekRevision ? 1 : 0}`
    : ''
  const selectedCard = study?.flashcards[card]
  const matchesCurrentVideo = (url: string) => {
    const video = videoRef.current
    if (!video?.selected) return false
    try {
      if (sourceReference(url) === sourceReference(video.url)) return true
      const target = new URL(url)
      const id = target.pathname.match(/\/video\/(av\d+|BV[A-Za-z0-9]+)/i)?.[1]
      return Boolean(id && (id === `av${video.aid}` || id === video.bvid) && Number(target.searchParams.get('p') || 1) === (video.part || 1))
    } catch { return false }
  }
  const visibleRecords = (librarySection === 'trash' ? trash : records)
    .filter((item) => (librarySection === 'private' ? item.private : librarySection === 'trash' ? true : !item.private))
    .filter((item) => librarySection !== 'favorites' || item.favorite)
    .filter((item) => item.title.toLowerCase().includes(search.trim().toLowerCase()))
  const recordTitle = (item: RecordItem) => (item.private && librarySection === 'trash' ? '隐私学习记录' : item.title)
  const embeddedKey = (video: EmbeddedVideo | null) => video ? sourceReference(video.url) || video.url : ''
  const applyBackgroundSummary = async (job: BackgroundSummary | null) => {
    const key = embeddedKey(videoRef.current)
    if (!job || !key || sourceReference(job.url) !== key || surfaceRef.current !== 'home' || operation.current) return
    const last = backgroundView.current
    if (last && (last.id === job.id ? last.revision >= job.revision : last.updated > job.updated)) return
    const token = session.current
    backgroundView.current = job
    setManualAudio(job.code === 'MANUAL_AUDIO')
    if (job.state === 'done' && job.recordId) {
      try {
        const saved = await call('load', { id: job.recordId })
        if (!active(token) || backgroundView.current !== job) return
        setGenerating(null)
        if (!saved.study?.deletedAt) {
          currentResult.current = { study: saved.study, transcript: saved.transcript || '', chat: saved.chat || [] }
          setStudy(saved.study)
          setRaw(saved.transcript || '')
          setChat(saved.chat || [])
          setCard(0)
          setReveal(false)
          if (last?.state === 'running') notify('总结已生成；导图和闪记卡可按需生成')
        }
      } catch (failure) {
        if (active(token) && backgroundView.current === job)
          setError(failure instanceof Error ? failure.message : '总结已保存，可重新打开当前视频查看。')
      } finally {
        if (active(token) && backgroundView.current === job) {
          setBackgroundBusy(false)
          setStatus('')
        }
      }
      return
    }
    setBackgroundBusy(job.state === 'running')
    setStatus(job.state === 'running' ? job.message : '')
    setError(job.state === 'failed' ? job.message : '')
    if (job.state === 'cancelled') setStatus(job.message)
    if (job.state === 'running' || job.progress.text) {
      if (!last || last.id !== job.id) {
        setStudy(null)
        setTab(job.preferred || 'summary')
      }
      setGenerating({ ...job.progress, title: job.progress.title || videoRef.current?.title || '视频学习笔记',
        url: job.url, text: job.progress.text || '' })
    } else setGenerating(null)
  }
  const restoreBackgroundSummary = async () => {
    const next = videoRef.current
    if (!next?.selected) return
    const job = await call<BackgroundSummary | null>('backgroundSummaryState', { url: next.url }).catch(() => null)
    if (job?.state === 'done') {
      // On a new surface the library is authoritative (a record might have been edited or removed).
      const saved = await call('currentStudy', { url: next.url }).catch(() => null)
      if (!saved?.study) return
      await applyBackgroundSummary({ ...job, recordId: saved.study.id })
    } else await applyBackgroundSummary(job)
  }
  const stopEmbeddedSummary = () => {
    const video = videoRef.current
    if (browserExtension && backgroundView.current?.state === 'running' && video) {
      void call('cancelBackgroundSummary', { url: video.url }).catch(e => setError(e.message))
      return
    }
    resetInput()
    setStatus('已停止，可点击重新生成')
  }
  const startEmbeddedBackground = async (video: EmbeddedVideo) => {
    const job = await call<BackgroundSummary>('beginBackgroundSummary', {
      url: video.url, preferred: preferredView, library: templateLibrary, effort,
    })
    await applyBackgroundSummary(job)
  }
  const openManualAudio = () => {
    const video = videoRef.current
    if (!video?.selected || busy) return
    const token = resetInput()
    void embeddedActions.current.read(video.url, true, token)
  }
  const regenerateEmbeddedSummary = () => {
    const video = videoRef.current
    if (operation.current || busy || !libraryReady.current) return
    if (!settingsRef.current.hasKey) { openSettings(); return }
    if (study && raw) { regenerateWithTemplate(templateLibrary); return }
    if (!video?.selected || surfaceRef.current === 'library') return
    const previous = generating
    if (browserExtension && backgroundView.current && surfaceRef.current === 'home') {
      void startEmbeddedBackground(video).catch(e => setError(e.message))
      return
    }
    if (!previous) { void requestEmbeddedSummary(); return }
    const input = previous?.original ? { url: previous.url || video.url, title: previous.title || video.title, transcript: previous.original, videoPortrait: false, sourceId: undefined } : null
    const token = resetInput()
    void call('cancel', { session: token }).then(() => {
      if (!active(token)) return
      if (input) void run(t => generate(input, t), token)
      else void embeddedActions.current.read(video.url, true, token)
    }).catch(e => setError(e.message))
  }
  const requestEmbeddedSummary = async () => {
    const video = videoRef.current
    const key = embeddedKey(video)
    if (surfaceRef.current === 'library') return
    if (generating && !busy && !operation.current) { regenerateEmbeddedSummary(); return }
    if (!video?.selected || operation.current || study || generating || pendingStart.current === key) return
    pendingStart.current = key
    try {
      await initReady.current
      if (!libraryReady.current) return
      if (!settingsRef.current.hasKey) { embeddedActions.current.openSettings(); return }
      const currentVideo = videoRef.current
      if (!currentVideo?.selected || embeddedKey(currentVideo) !== key) return
      const token = session.current || resetInput(true)
      await call('cancel', { session: token })
      if (!active(token)) return
      autoAttempt.current = key
      if (browserExtension) await startEmbeddedBackground(video)
      else void embeddedActions.current.read(video.url, true, token)
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法开始总结，请重试')
    } finally { if (pendingStart.current === key) pendingStart.current = '' }
  }
  const cancelWorkPreservingStudy = () => {
    const token = `${Date.now()}-${Math.random()}`
    session.current = token
    operation.current = false
    setGenerating(null)
    setBusy(false)
    setFeatureBusy(null)
    setStatus('')
    void call('cancel', { session: token }).catch(() => {})
  }
  embeddedActions.current = { read, resetInput, cancelWorkPreservingStudy, openSettings, requestEmbeddedSummary, handleNativeBack, study, generating, busy, notify, applyBackgroundSummary }
  useEffect(() => {
    let disposed = false
    initReady.current = init()
    let restoredVideo = ''
    const acceptVideo = async (next: EmbeddedVideo) => {
      if (!next || !sourceReference(next.url)) {
        videoRef.current = null
        restoredVideo = ''
        setEmbeddedVideo(null)
        if (surfaceRef.current !== 'library') embeddedActions.current.resetInput(true)
        return
      }
      const previous = videoRef.current
      const changed = embeddedKey(previous) !== embeddedKey(next)
      videoRef.current = next
      setEmbeddedVideo(next)
      if (changed) {
        currentResult.current = null
        if (surfaceRef.current === 'library') embeddedActions.current.cancelWorkPreservingStudy()
        else embeddedActions.current.resetInput(true)
        autoAttempt.current = ''
        pendingStart.current = ''
      }
      if (!session.current) embeddedActions.current.resetInput(true)
      await initReady.current
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      if (disposed || surfaceRef.current === 'library' || !videoRef.current?.selected || embeddedKey(videoRef.current) !== embeddedKey(next)) return
      const restoreKey = embeddedKey(next)
      if (restoreKey !== restoredVideo && !operation.current && !modalRef.current) {
        restoredVideo = restoreKey
        const token = session.current
        try {
          if (browserExtension) {
            const job = await call<BackgroundSummary | null>('backgroundSummaryState', { url: next.url })
            if (job && job.state !== 'done' && active(token)) {
              autoAttempt.current = restoreKey
              await embeddedActions.current.applyBackgroundSummary(job)
              return
            }
            if (backgroundView.current || !active(token)) return
          }
          const cached = await call('currentStudy', { url: next.url })
          if (cached?.study && !disposed && active(token) && !operation.current &&
              embeddedKey(videoRef.current) === embeddedKey(next) && surfaceRef.current !== 'library' && !backgroundView.current) {
            currentResult.current = { study: cached.study, transcript: cached.transcript || '', chat: cached.chat || [] }
            setStudy(cached.study)
            setRaw(cached.transcript || '')
            setChat(cached.chat || [])
            setTab('summary')
            return
          }
        } catch {}
      }
      if (document.body.dataset.surface !== 'pinned' && autoSummaryRef.current && settingsRef.current.hasKey && !modalRef.current &&
          !autoAttempt.current && !embeddedActions.current.study && !embeddedActions.current.generating) {
        autoAttempt.current = embeddedKey(next)
        void embeddedActions.current.requestEmbeddedSummary()
      }
    }
    const backgroundChanged = (event: Event) => {
      void embeddedActions.current.applyBackgroundSummary((event as CustomEvent<BackgroundSummary>).detail)
    }
    const videoChanged = (event: Event) => { void acceptVideo((event as CustomEvent<EmbeddedVideo>).detail) }
    const requested = () => { window.__biliRequestSummary = false; void embeddedActions.current.requestEmbeddedSummary() }
    const settingsRequested = () => { window.__biliOpenSettings = false; embeddedActions.current.openSettings() }
    const changedSettings = () => {
      if (surfaceRef.current === 'library') embeddedActions.current.cancelWorkPreservingStudy()
      else { embeddedActions.current.resetInput(); currentResult.current = null }
      autoAttempt.current = embeddedKey(videoRef.current)
      setStatus('设置已更新，点击重新生成开始新的总结')
      void init()
    }
    const preferenceError = () => setError('设置未能保存，请重试')
    const autoPreferenceChanged = (event: StorageEvent) => {
      if (event.key === 'bindai-auto-summary' && !savingAutoSummary.current) updateAutoSummary(event.newValue === 'true')
    }
    const libraryChanged = (event: Event) => {
      const data = (event as CustomEvent).detail || {}
      if (data.error) { libraryReady.current = false; setLibraryError(String(data.error)); return }
      if (Array.isArray(data.records)) setRecords(data.records)
      if (Array.isArray(data.trash)) setTrash(data.trash)
      libraryReady.current = true
      setLibraryError('')
    }
    const nativeBack = () => embeddedActions.current.handleNativeBack()
    const interceptLink = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('a') : null
      if (!target) return
      const href = target.getAttribute('href') || ''
      const stamp = href.match(/[?&]t=(\d+)/)
      if (stamp) { event.preventDefault(); event.stopPropagation(); const record = embeddedActions.current.study; const sourceId = target.closest('[data-source-id]')?.getAttribute('data-source-id') || record?.sourceId || ''; void call('seek', { seconds: Number(stamp[1]), sourceId, sourceUrl: record?.sourceUrl || '', id: record?.id }).catch((e) => setError(e.message)) }
      else if (/^https:\/\//.test(href)) { event.preventDefault(); void call('openExternal', { url: href }).catch((e) => setError(e.message)) }
    }
    window.addEventListener('bindai-background-summary', backgroundChanged)
    window.addEventListener('bili-video', videoChanged)
    window.addEventListener('bili-request-summary', requested)
    window.addEventListener('bili-open-settings', settingsRequested)
    window.addEventListener('bili-settings-changed', changedSettings)
    window.addEventListener('bili-preference-error', preferenceError)
    window.addEventListener('librarychange', libraryChanged)
    window.addEventListener('storage', autoPreferenceChanged)
    window.addEventListener('nativeback', nativeBack)
    document.addEventListener('click', interceptLink, true)
    if (window.__biliVideo) void acceptVideo(window.__biliVideo)
    if (window.__biliOpenSettings) { window.__biliOpenSettings = false; settingsRequested() }
    if (window.__biliRequestSummary) { window.__biliRequestSummary = false; requested() }
    return () => {
      disposed = true
      window.removeEventListener('bindai-background-summary', backgroundChanged)
      window.removeEventListener('bili-video', videoChanged)
      window.removeEventListener('bili-request-summary', requested)
      window.removeEventListener('bili-open-settings', settingsRequested)
      window.removeEventListener('bili-settings-changed', changedSettings)
      window.removeEventListener('bili-preference-error', preferenceError)
      window.removeEventListener('librarychange', libraryChanged)
      window.removeEventListener('storage', autoPreferenceChanged)
      window.removeEventListener('nativeback', nativeBack)
      document.removeEventListener('click', interceptLink, true)
    }
  }, [])

  const style = {
    '--hinge-x': `${foldPosition.x}px`,
    '--hinge-y': `${foldPosition.y}px`,
    '--hinge-width': `${Math.max(12, (fold.width || 0) + 12)}px`,
    '--hinge-height': `${Math.max(12, (fold.height || 0) + 12)}px`,
    '--global-hinge-x': `${fold.x || 0}px`,
    '--global-hinge-y': `${fold.y || 0}px`,
  } as React.CSSProperties
  return (
    <AppearanceProvider value={appearance}>
    <div
      className={`mobile-shell ${study || generating ? 'reading-active' : ''} ${dark ? 'dark' : ''} ${
        fold.separating ? 'fold-' + fold.orientation : ''
      } ${!isNative && new URLSearchParams(location.search).get('preview') === 'fold' ? 'preview-fold' : ''}`}
      style={style}
    >
      <header className="m-header m-embedded-header">
        <CharacterImage className="m-brand-avatar" src="bindai-icon.png" alt="绊代酱" />
        <div className="m-embedded-heading">
          <strong>{study?.title || generating?.title || (surface === 'library' ? (libraryMode === 'shared' ? '共享学习库' : '本机学习库') : embeddedVideo?.title) || '绊代酱总结'}</strong>
          <CurrentModelButton settings={settings} onClick={openModelSettings} />
        </div>
        <button aria-label="学习库" title="学习库" aria-pressed={surface === 'library'} disabled={busy} onClick={openLibrary}><BookOpen size={17} /></button>
        <button aria-label={study || generating ? '重新生成总结' : '生成总结'} title={study || generating ? '重新生成' : '生成总结'} disabled={busy || (!study && (!embeddedVideo?.selected || surface === 'library')) || !libraryReady.current} onClick={regenerateEmbeddedSummary}><RefreshCw size={17} /></button>
        <button aria-label="取消生成" title="取消" disabled={!busy} onClick={stopEmbeddedSummary}><X size={17} /></button>
        <button aria-label="打开设置" title="设置" onClick={openSettings}><Gear size={18} /></button>
        {study && <details className="m-embedded-more"><summary aria-label="更多当前结果操作" title="更多"><MoreHorizontal size={18} /></summary><div className="m-embedded-menu"><button disabled={busy} onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); void openExport(study.id, 'share'); }}><Share2 size={16} />分享当前结果</button><button disabled={busy} onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); void openExport(study.id, 'export'); }}><Download size={16} />导出当前结果</button><button disabled={busy} onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); void open(study.id); }}><RefreshCw size={16} />重新载入记录</button></div></details>}
      </header>
      {!isNative && <div className="m-preview">界面预览 · 模型与字幕功能请在安装版使用</div>}
      {generating ? (
        <main className="m-stream-main" data-source-id={embeddedVideo ? `bilibili:${embeddedVideo.aid}:${embeddedVideo.cid}` : ''}>
          <div className="m-stream-toolbar">
            <nav className="m-tabs" aria-label="学习内容">
              {['全文总结', '省流总结', '思维导图', '时间轴', '闪记卡', '行动清单', '原文', 'AI 对话', '评论总结'].map(
                (label, i) => (
                  <button
                    key={label}
                    aria-pressed={
                      tab ===
                      ['summary', 'quick', 'map', 'timeline', 'cards', 'actions', 'transcript', 'chat', 'comments'][i]
                    }
                    onClick={() =>
                      setTab(
                        ['summary', 'quick', 'map', 'timeline', 'cards', 'actions', 'transcript', 'chat', 'comments'][
                          i
                        ] as Tab,
                      )
                    }
                  >
                    {label}
                  </button>
                ),
              )}
            </nav>
          </div>
          <div className="m-stream-heading">
            <span>
              {
                {
                  summary: '全文总结',
                  quick: '省流总结',
                  map: '思维导图',
                  timeline: '时间轴',
                  cards: '闪记卡',
                  actions: '行动清单',
                  comments: '评论总结',
                  transcript: '原文',
                  chat: 'AI 对话',
                }[tab]
              }
            </span>
            <button
              onClick={stopEmbeddedSummary}
            >
              {busy ? '停止生成' : '重新开始'}
            </button>
          </div>
          <h1>{generating.title}</h1>
          <div className="m-stream-status" role="status">
            {busy ? status : error ? '生成未完成，可重新尝试。' : '正在整理…'}
          </div>
          {sourceNotice && (
            <small className="m-hint" role="note">
              {sourceNotice}
            </small>
          )}
          {transcribing && (
            <button
              onClick={() => {
                resetInput()
                setSurface('home')
              }}
            >
              停止等待转写
            </button>
          )}
          {tab === 'summary' ? (
            <div className="m-markdown m-stream-text" aria-busy={busy}>
              <Markdown>{generating.text}</Markdown>
              {busy && !generating.fullDone && <span className="m-stream-cursor" aria-hidden="true" />}
            </div>
          ) : (
            <section className="m-preferred-result">
              {tab === 'transcript' ? (
                <div className="m-markdown">
                  {generating.original?.split('\n').map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              ) : tab !== preferredView ? (
                <div className="m-preferred-wait">
                  <p>全文总结{generating.fullDone ? '已完成，正在保存' : '正在生成'}。</p>
                  <small>完成后可在此按需生成或查看内容。</small>
                </div>
              ) : (
                !generating.preferred &&
                !generating.preferredError && (
                  <div className="m-preferred-wait" role="status">
                    <RefreshCw className="m-wait-spinner" size={26} />
                    <p>正在生成{tab === 'quick' ? '省流总结' : tab === 'map' ? '思维导图' : '时间轴'}…</p>
                    <small>{generating.fullDone ? '全文总结已完成，正在等待所选内容' : '全文总结正在同时生成'}</small>
                  </div>
                )
              )}
              {tab === preferredView && generating.preferredError && (
                <p role="alert" className="m-error">
                  {generating.preferredError}。全文总结会继续完成，之后可重试。
                </p>
              )}
              {tab === 'quick' && generating.preferred?.quickTake && (
                <>
                  <h2>{generating.preferred.quickTake.answer}</h2>
                  <p className="m-hint">{generating.preferred.quickTake.evidence}</p>
                </>
              )}
              {tab === 'map' && generating.preferred?.mindmap && (
                <StudyMindMap study={{ title: generating.title, ...generating.preferred } as SavedStudy} />
              )}
              {tab === 'timeline' &&
                generating.preferred?.chapters?.map((chapter, i) => (
                  <article key={i}>
                    <h3>
                      {chapter.time !== null ? time(chapter.time) + ' · ' : ''}
                      {chapter.title}
                    </h3>
                    <p>{chapter.summary}</p>
                  </article>
                ))}
            </section>
          )}
          {error && (
            <div className="m-error" role="alert">
              {error}
              <button
                onClick={() => {
                  setGenerating(null)
                  setModal('new')
                }}
              >
                返回编辑
              </button>
            </div>
          )}
        </main>
      ) : !study && surface === 'library' ? (
          <main className="m-library">
            <div className="m-welcome m-library-banner">
              <span>看懂视频，留下知识</span>
              <h1>
                让每一次观看，
                <br />
                都变成自己的积累。
              </h1>
              <p>完整总结 · 思维导图 · 闪记卡</p>
              <div className="m-library-note" aria-hidden="true">
                <BookOpen size={64} strokeWidth={1} />
                <span>
                  收集观点
                  <br />
                  连接知识
                  <br />
                  留给未来的自己
                </span>
              </div>
            </div>
            <div className="m-library-hinge" aria-hidden="true" />
            <section className="m-library-list">
              <div className="m-library-heading">
                <strong>{libraryMode === 'shared' ? '与绊代酱共用学习库' : '记录保存在此应用'}</strong>
                <button onClick={showCurrentVideo}><ChevronLeft size={16} />返回当前视频</button>
              </div>
              {libraryError && <div role="alert" className="m-library-connection m-error"><p>{libraryError}</p><button disabled={busy} onClick={() => void init()}>重新连接学习库</button></div>}
              {(sharedDraft.url || sharedDraft.transcript) && <div className="m-shared-draft"><span>学习库中有未完成的草稿</span><button disabled={busy} onClick={restoreSharedDraft}>恢复草稿</button><button disabled={busy} onClick={() => void discardSharedDraft()}>清除草稿</button></div>}

              <label className="m-search">
                <Search size={18} />
                <input
                  aria-label="搜索记录"
                  placeholder="搜索学习记录"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setBatchSelected([])
                  }}
                />
              </label>
              <div className="m-library-tools">
                <h2>
                  {{ all: '学习记录', favorites: '收藏记录', private: '隐私记录', trash: '回收站' }[librarySection]}{' '}
                  <small>{visibleRecords.length}</small>
                </h2>
                <div className="m-library-controls">
                  <button
                    className="m-bulk-toggle"
                    aria-label="批量导出"
                    title="批量导出"
                    aria-pressed={batchMode}
                    disabled={busy}
                    onClick={() => {
                      setBatchMode(!batchMode)
                      setBatchSelected([])
                      setMenuRecord(null)
                    }}
                  >
                    <Download size={17} />
                  </button>
                  <nav className="m-library-filters" aria-label="记录分类">
                    {(
                      [
                        { id: 'all', label: '全部', icon: BookOpen },
                        { id: 'favorites', label: '收藏', icon: Star },
                        { id: 'private', label: '隐私', icon: Lock },
                        { id: 'trash', label: '回收站', icon: Trash2 },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.id}
                        aria-label={option.label}
                        title={option.label}
                        aria-pressed={librarySection === option.id}
                        onClick={() => {
                          setLibrarySection(option.id)
                          setBatchSelected([])
                          setMenuRecord(null)
                        }}
                      >
                        <option.icon size={17} />
                      </button>
                    ))}
                  </nav>
                  <details
                    className="m-library-view-picker"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') e.currentTarget.open = false
                    }}
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false
                    }}
                  >
                    <summary aria-label="记录显示方式" title="记录显示方式">
                      {libraryView === 'list' ? <List size={18} /> : <LayoutGrid size={18} />}
                      <ChevronDown size={11} />
                    </summary>
                    <nav className="m-library-views" aria-label="选择显示方式">
                      {(
                        [
                          { id: 'large', label: '大卡片' },
                          { id: 'medium', label: '中卡片' },
                          { id: 'small', label: '小卡片' },
                          { id: 'list', label: '列表' },
                        ] as const
                      ).map((option) => (
                        <button
                          key={option.id}
                          aria-pressed={libraryView === option.id}
                          onClick={(e) => {
                            setLibraryView(option.id)
                            localStorage.setItem('bindai-library-view', option.id)
                            const picker = e.currentTarget.closest('details')
                            if (picker) picker.open = false
                          }}
                        >
                          {option.label} {libraryView === option.id && <Check size={15} />}
                        </button>
                      ))}
                    </nav>
                  </details>
                </div>
              </div>
              {batchMode && (
                <div className="m-batch-bar">
                  <span>已选 {batchSelected.length} 条</span>
                  <button
                    disabled={busy}
                    onClick={() =>
                      setBatchSelected(
                        batchSelected.length === visibleRecords.length ? [] : visibleRecords.map((item) => item.id),
                      )
                    }
                  >
                    {visibleRecords.length && batchSelected.length === visibleRecords.length
                      ? '取消全选'
                      : '全选当前结果'}
                  </button>
                  <button
                    className="m-primary"
                    disabled={busy || !batchSelected.length}
                    onClick={() => void openBatchExport()}
                  >
                    {busy ? '正在准备…' : '导出所选'}
                  </button>
                  <button
                    aria-label="退出批量选择"
                    onClick={() => {
                      setBatchMode(false)
                      setBatchSelected([])
                    }}
                    disabled={busy}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {librarySection === 'private' && (
                <p className="m-library-note-text">隐私标记用于从默认列表隐藏记录，不是密码锁；在此分类可查看。</p>
              )}
              {librarySection === 'trash' && (
                <p className="m-library-note-text">删除的记录保留在回收站，可恢复。隐私记录在这里隐藏标题。</p>
              )}
              {error && (
                <p role="alert" className="m-error">
                  {error}
                </p>
              )}
              <div className={`m-library-grid view-${libraryView}`}>
                {visibleRecords.map((item, i) => (
                  <article
                    className={'m-record' + (batchMode && batchSelected.includes(item.id) ? ' batch-selected' : '')}
                    key={item.id}
                    data-record-id={item.id}
                  >
                    <button
                      className="m-record-open"
                      onPointerDown={(e) => {
                        if (batchMode || libraryView !== 'large' || e.button !== 0) return
                        stopCardHold()
                        const hold = {
                          id: item.id,
                          x: e.clientX,
                          y: e.clientY,
                          fired: false,
                          moved: false,
                          timer: setTimeout(() => {
                            hold.fired = true
                            setMenuRecord(item)
                            setConfirmTrash(false)
                            setError('')
                          }, 500),
                        }
                        cardHold.current = hold
                      }}
                      onPointerMove={(e) => {
                        const hold = cardHold.current
                        if (hold?.id === item.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) {
                          hold.moved = true
                          stopCardHold()
                        }
                      }}
                      onPointerUp={stopCardHold}
                      onPointerCancel={() => {
                        if (cardHold.current) cardHold.current.moved = true
                        stopCardHold()
                      }}
                      onPointerLeave={stopCardHold}
                      onContextMenu={(e) => {
                        if (batchMode) {
                          e.preventDefault()
                          return
                        }
                        if (libraryView === 'large') {
                          e.preventDefault()
                          stopCardHold()
                          if (cardHold.current) cardHold.current.fired = true
                          setMenuRecord(item)
                          setConfirmTrash(false)
                        }
                      }}
                      onKeyDown={(e) => {
                        if (
                          !batchMode &&
                          libraryView === 'large' &&
                          (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
                        ) {
                          e.preventDefault()
                          setMenuRecord(item)
                          setConfirmTrash(false)
                        }
                      }}
                      onClick={(e) => {
                        if (batchMode) {
                          setBatchSelected((current) =>
                            current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id],
                          )
                          return
                        }
                        if (
                          libraryView === 'large' &&
                          cardHold.current?.id === item.id &&
                          (cardHold.current.fired || cardHold.current.moved)
                        ) {
                          cardHold.current = null
                          e.preventDefault()
                          return
                        }
                        open(item.id)
                      }}
                      aria-description={
                        batchMode
                          ? '点击勾选或取消选择'
                          : libraryView === 'large'
                          ? '点击打开，长按管理记录'
                          : undefined
                      }
                      role={batchMode ? 'checkbox' : undefined}
                      aria-checked={batchMode ? batchSelected.includes(item.id) : undefined}
                      aria-label={`${batchMode ? '选择记录' : '打开记录'}：${recordTitle(item)}`}
                    >
                      <div className={'m-record-cover color-' + (i % 3)}>
                        <BookOpen size={26} />
                        {item.coverUrl && !(item.private && librarySection === 'trash') && (
                          <img
                            src={isNative ? `/assets/bindai-web/library-cover?url=${encodeURIComponent(item.coverUrl)}` : item.coverUrl}
                            alt="视频封面"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none'
                            }}
                          />
                        )}
                      </div>
                      <h3>{recordTitle(item)}</h3>
                      <p>
                        {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                        <span>{item.model ? ` · ${item.model}` : ''}</span>
                      </p>
                    </button>
                    {batchMode && (
                      <span className="m-record-select" aria-hidden="true">
                        {batchSelected.includes(item.id) && <Check size={16} />}
                      </span>
                    )}
                    <div className="m-record-flags">
                      {item.favorite && <Star size={14} aria-label="已收藏" />}
                      {item.private && <Lock size={14} aria-label="隐私记录" />}
                    </div>
                    {!batchMode && libraryView !== 'large' && (
                      <button
                        className="m-record-menu"
                        aria-label={`管理记录：${recordTitle(item)}`}
                        onClick={() => {
                          setMenuRecord(menuRecord?.id === item.id ? null : item)
                          setConfirmTrash(false)
                          setError('')
                        }}
                      >
                        <MoreHorizontal size={20} />
                      </button>
                    )}
                    {!batchMode && menuRecord?.id === item.id && (
                      <div
                        className="m-record-inline"
                        role="group"
                        aria-label="记录管理"
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setMenuRecord(null)
                        }}
                      >
                        {confirmTrash ? (
                          <div className="m-inline-confirm">
                            <span>移入回收站？可恢复</span>
                            <button
                              aria-label="确认移入回收站"
                              onClick={() => void manageRecord('trash')}
                              disabled={busy}
                            >
                              <Check size={18} />
                            </button>
                            <button aria-label="取消删除" onClick={() => setConfirmTrash(false)}>
                              <X size={18} />
                            </button>
                          </div>
                        ) : (
                          <>
                            {item.deletedAt ? (
                              <button
                                aria-label="恢复记录"
                                title="恢复记录"
                                onClick={() => void manageRecord('restore')}
                                disabled={busy}
                              >
                                <RotateCcw size={18} />
                              </button>
                            ) : (
                              <>
                                <button
                                  aria-label="分享记录"
                                  title="分享"
                                  onClick={() => void openExport(item.id, 'share')}
                                  disabled={busy}
                                >
                                  <Share2 size={18} />
                                </button>
                                <button
                                  aria-label="导出记录"
                                  title="导出"
                                  onClick={() => void openExport(item.id, 'export')}
                                  disabled={busy}
                                >
                                  <Download size={18} />
                                </button>
                                <button
                                  aria-label={item.favorite ? '取消收藏' : '收藏记录'}
                                  title={item.favorite ? '取消收藏' : '收藏记录'}
                                  aria-pressed={Boolean(item.favorite)}
                                  onClick={() => void manageRecord('favorite')}
                                  disabled={busy}
                                >
                                  <Star size={18} />
                                </button>
                                <button
                                  aria-label={item.private ? '取消隐私标记' : '标记为隐私'}
                                  title={item.private ? '取消隐私标记' : '标记为隐私'}
                                  aria-pressed={Boolean(item.private)}
                                  onClick={() => void manageRecord('private')}
                                  disabled={busy}
                                >
                                  <Lock size={18} />
                                </button>
                                <button
                                  aria-label="删除记录"
                                  title="移入回收站"
                                  className="m-record-danger"
                                  onClick={() => setConfirmTrash(true)}
                                  disabled={busy}
                                >
                                  <Trash2 size={18} />
                                </button>
                              </>
                            )}
                            <button aria-label="关闭记录操作" onClick={() => setMenuRecord(null)}>
                              <X size={17} />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
              {visibleRecords.length === 0 && !libraryError && <p className="m-empty">暂无符合条件的记录。</p>}
            </section>
          </main>
      ) : !study ? (
        <main className="m-embedded-empty">
          <div className="m-embedded-portrait"><CharacterImage src="bindai-character.png" alt="绊代酱头肩头像" /></div>
          <h1>{embeddedVideo?.title || '准备好，一起看懂这段视频'}</h1>
          <p role="status">{busy ? status : status || '点击总结，为当前视频生成完整解读。'}</p>
          {!settings.hasKey && <button className="m-primary" onClick={openSettings}>配置模型接口</button>}
          {(error || libraryError) && <p className="m-error" role="alert">{error || libraryError}</p>}
          {error && settings.protocol === 'codex' && /Codex/.test(error) &&
            <button type="button" onClick={openModelSettings}>切换模型</button>}
          {manualAudio && <button className="m-secondary" onClick={openManualAudio}>手动补充音频</button>}
          {settings.hasKey && !busy && <button className="m-primary" disabled={!embeddedVideo?.selected || !libraryReady.current} onClick={requestEmbeddedSummary}>一键总结当前视频</button>}
          {settings.hasKey && !autoSummary && !busy && !error && !libraryError && <p className="m-hint">自动总结已关闭，点「一键总结当前视频」开始，也可以直接打开学习库。</p>}
          {settings.hasKey && !busy && (sourceNotice || error) && !libraryError && (
            <button onClick={start}>导入转写稿</button>
          )}
          {libraryError && <button onClick={() => void init()}>重新连接学习库</button>}
        </main>
      ) : (
        <main
          className={`m-workspace ${videoVisible && playing ? 'm-player-open' : ''} ${
            titleHidden ? 'm-reading-collapsed' : ''
          } ${tab === 'cards' ? 'm-card-workspace' : ''}`}
          ref={workspace}
          data-source-id={study.sourceId}
        >
          <section className="m-reading">
            {surface === 'library' && <div className="m-record-navigation"><button disabled={busy} onClick={() => { resetInput(); setSurface('library') }}><ChevronLeft size={16} />返回学习库</button><button disabled={busy} onClick={showCurrentVideo}>返回当前视频<ChevronRight size={16} /></button></div>}
            {libraryError && <div className="m-library-connection m-error" role="alert"><p>{libraryError}</p><button disabled={busy} onClick={() => void init()}>重新连接学习库</button></div>}
            <div className="m-reader-heading">
              <span>
                {
                  (
                    {
                      summary: '阅读手册',
                      quick: '省流总结',
                      map: '连接知识',
                      timeline: '循序理解',
                      cards: '主动回忆',
                      actions: '行动落地',
                      comments: '讨论与分歧',
                      transcript: '回到原文',
                      chat: '继续探索',
                    } as const
                  )[tab]
                }
              </span>
              <small>{tab === 'cards' ? '先独立回答，再查看答案' : '让信息成为自己的知识'}</small>
            </div>
            <nav className="m-segments" aria-label="内容分组">
              <button
                className={!['cards', 'actions', 'chat'].includes(tab) ? 'active' : ''}
                onClick={() => setTab('summary')}
              >
                总结
              </button>
              <button
                className={['cards', 'actions', 'chat'].includes(tab) ? 'active' : ''}
                onClick={() => setTab('cards')}
              >
                学习
              </button>
            </nav>
            <nav className="m-tabs" aria-label="学习内容">
              {(
                [
                  { id: 'summary', label: '全文总结', icon: FileText },
                  { id: 'quick', label: '省流总结', icon: FileText },
                  { id: 'map', label: '思维导图', icon: Brain },
                  { id: 'timeline', label: '时间轴', icon: RefreshCw },
                  { id: 'cards', label: '闪记卡', icon: BookOpen },
                  { id: 'actions', label: '行动清单', icon: ListChecks },
                  { id: 'transcript', label: '原文', icon: FileText },
                  { id: 'chat', label: 'AI 对话', icon: MessageCircle },
                  { id: 'comments', label: '评论总结', icon: MessageCircle },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                  <Icon size={19} />
                  {label}
                </button>
              ))}
            </nav>
            <div className="m-content">
              {tab === 'quick' && (
                <section className="m-quick-take">
                  {study.quickTake ? (
                    <>
                      <p className="m-quick-label">视频的直接结论</p>
                      <h2>{study.quickTake.answer}</h2>
                      {study.quickTake.time !== null && (
                        <button className="m-time" onClick={() => seekVideo(study.quickTake!.time!)}>
                          回看{' '}
                          {Math.floor(study.quickTake.time / 60)
                            .toString()
                            .padStart(2, '0')}
                          :{(study.quickTake.time % 60).toString().padStart(2, '0')}
                        </button>
                      )}
                      {study.quickTake.evidence && (
                        <details>
                          <summary>查看原文依据</summary>
                          <p>{study.quickTake.evidence}</p>
                        </details>
                      )}
                    </>
                  ) : (
                    <>
                      <h2>一句话，直达结论</h2>
                      <p>根据视频内容回答标题里的疑问或悬念。点击后根据完整原文生成。</p>
                      <button className="m-primary" disabled={busy} onClick={() => void generateQuickTake()}>
                        {featureBusy === 'quick' ? '正在提取结论…' : '生成省流总结'}
                      </button>
                    </>
                  )}
                  {error && (
                    <p className="m-error" role="alert">
                      {error}
                    </p>
                  )}
                </section>
              )}
              {tab === 'comments' && (
                <CommentSummary
                  analysis={study.commentAnalysis}
                  pending={commentPending?.id === study.id ? commentPending.sample : undefined}
                  busy={busy}
                  status={status}
                  error={error}
                  supported={Boolean(study.sourceUrl && /^https:\/\/www\.bilibili\.com\/video\//.test(study.sourceUrl))}
                  onGenerate={(refresh, partial, purpose) => void generateComments(refresh, partial, purpose)}
                  onCancel={() => {
                    resetInput()
                    setSurface('library')
                  }}
                />
              )}
              {tab === 'actions' && (
                <div className="m-action-plan">
                  {!isNative && <p className="m-hint">界面示例：展示清单生成与勾选效果，不是真实视频总结。</p>}
                  {!study.actionPlan ? (
                    <div className="m-feature-action">
                      <p>把视频内容变成分阶段的具体行动。点击后基于当前视频的完整原文生成。</p>
                      <button className="m-primary" onClick={() => void generateActions()} disabled={busy}>
                        <ListChecks size={18} /> {featureBusy === 'actions' ? '正在生成…' : '生成行动清单'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="m-action-principle">
                        <span>行动总则</span>
                        <p>{study.actionPlan.principle}</p>
                      </div>
                      <p className="m-action-progress">
                        已完成 {study.actionPlan.phases.flatMap((p) => p.items).filter((i) => i.done).length} /{' '}
                        {study.actionPlan.phases.flatMap((p) => p.items).length} 项
                      </p>
                      {study.actionPlan.phases.map((phase, p) => (
                        <section className="m-action-phase" key={p}>
                          <h2>
                            <span>{String(p + 1).padStart(2, '0')}</span>
                            {phase.name}
                          </h2>
                          {phase.items.map((item, i) => (
                            <article className={`m-action-item ${item.done ? 'is-done' : ''}`} key={i}>
                              <label className="m-action-check">
                                <input
                                  type="checkbox"
                                  checked={item.done}
                                  disabled={busy}
                                  onChange={() => void toggleAction(p, i)}
                                />
                                <strong>{item.title}</strong>
                              </label>
                              <span className="m-action-basis">{item.basis}</span>
                              <ol>
                                {item.steps.map((step, n) => (
                                  <li key={n}>{step}</li>
                                ))}
                              </ol>
                              <dl>
                                <dt>频次 / 时长</dt>
                                <dd>{item.frequency}</dd>
                                <dt>检验标准</dt>
                                <dd>{item.criterion}</dd>
                              </dl>
                              {item.evidence && (
                                <details className="m-action-evidence">
                                  <summary>查看原文依据</summary>
                                  <p>{item.evidence}</p>
                                  {timestamp(item.time)}
                                </details>
                              )}
                            </article>
                          ))}
                        </section>
                      ))}
                      {study.actionPlan.pitfalls.length > 0 && (
                        <section className="m-action-pitfalls">
                          <h2>避坑提醒</h2>
                          {study.actionPlan.pitfalls.map((item, i) => (
                            <article key={i}>
                              <strong>{item.risk}</strong>
                              <p>{item.practice}</p>
                            </article>
                          ))}
                        </section>
                      )}
                      {study.actionPlan.resources.length > 0 && (
                        <section className="m-action-resources">
                          <h2>原文提到的资源</h2>
                          <ul>
                            {study.actionPlan.resources.map((name, i) => (
                              <li key={i}>{name}</li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </>
                  )}
                  {status && <p role="status">{status}</p>}
                  {error && (
                    <p role="alert" className="m-error">
                      {error}
                    </p>
                  )}
                </div>
              )}
              {tab === 'timeline' && (
                <div className="m-locator">
                  <button
                    className="m-locator-toggle"
                    aria-expanded={locatorOpen}
                    onClick={() => setLocatorOpen((value) => !value)}
                  >
                    <Search size={16} /> 关键词定位
                  </button>
                  {locatorOpen && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault()
                        setLocatorHits(locateTranscript(raw, locatorQuery))
                      }}
                    >
                      <label htmlFor="transcript-locator-query">搜索字幕中的词句</label>
                      <div className="m-locator-input">
                        <input
                          id="transcript-locator-query"
                          value={locatorQuery}
                          onChange={(event) => {
                            setLocatorQuery(event.target.value)
                            setLocatorHits(null)
                          }}
                          placeholder="输入至少两个字，支持少量错别字"
                          maxLength={30}
                          disabled={!raw.trim()}
                        />
                        <button type="submit" disabled={!raw.trim() || locatorQuery.trim().length < 2}>
                          定位
                        </button>
                      </div>
                      {!raw.trim() && <p>当前视频尚未取得字幕，无法定位。</p>}
                      {locatorHits &&
                        (locatorHits.length ? (
                          <div className="m-locator-results" aria-label="字幕定位结果">
                            {locatorHits.map((hit, index) => (
                              <button key={`${hit.time}-${index}`} type="button" onClick={() => seekVideo(hit.time)}>
                                <strong>{time(hit.time)}</strong>
                                <span>{hit.text}</span>
                                {hit.distance > 0 && <small>近似</small>}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p role="status">没有找到对应的带时间点字幕，请换个词试试。</p>
                        ))}
                    </form>
                  )}
                </div>
              )}
              {tab === 'summary' && study.summaryTemplate && (
                <p className="m-template-meta">
                  <FileText size={14} />
                  使用模板：{study.summaryTemplate.name}
                </p>
              )}
              {tab === 'summary' && (
                <div className="m-markdown">
                  <Markdown
                    renderer={{
                      link: (href, text) => {
                        const match = String(href).match(/[?&]t=(\d+)/)
                        return match ? (
                          <button
                            className="m-time"
                            onClick={() => {
                              seekVideo(Number(match[1]))
                            }}
                          >
                            {text}
                          </button>
                        ) : /^https:\/\//.test(String(href)) ? (
                          <a href={String(href)} target="_blank" rel="noreferrer">
                            {text}
                          </a>
                        ) : (
                          <span>{text}</span>
                        )
                      },
                    }}
                  >
                    {study.summary}
                  </Markdown>
                </div>
              )}
              {((tab === 'map' && (study.mindmap.length === 0 || featureBusy || error)) ||
                (tab === 'cards' && (study.flashcards.length === 0 || featureBusy || error))) && (
                <div className="m-feature-action">
                  <p>{tab === 'map' ? '思维导图' : '闪记卡'}按需生成，使用当前视频的完整原文。</p>
                  <button
                    className="m-primary"
                    disabled={busy || (tab === 'map' ? study.mindmap.length > 0 : study.flashcards.length > 0)}
                    onClick={() => void generateFeature(tab === 'map' ? 'mindmap' : 'flashcards')}
                  >
                    {featureBusy
                      ? '正在生成…'
                      : tab === 'map'
                      ? study.mindmap.length
                        ? '已生成思维导图'
                        : '生成思维导图'
                      : study.flashcards.length
                      ? '已生成闪记卡'
                      : '生成闪记卡'}
                  </button>
                  {status && (
                    <p role="status" className="m-status">
                      {status}
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="m-error">
                      {error}
                    </p>
                  )}
                </div>
              )}
              {tab === 'map' && study.mindmap.length > 0 && (
                <>
                  <button className="m-outline-toggle" onClick={() => setOutline(!outline)}>
                    {outline ? '查看连线导图' : '查看文字大纲'}
                  </button>
                  {outline ? (
                    <div className="m-outline">
                      {study.mindmap.map((branch, i) => (
                        <details open key={i}>
                          <summary>{branch.topic}</summary>
                          <ul>
                            {branch.points.map((point, j) => (
                              <li key={j}>{point}</li>
                            ))}
                          </ul>
                        </details>
                      ))}
                    </div>
                  ) : (
                    <StudyMindMap study={study} />
                  )}
                </>
              )}
              {tab === 'timeline' && (
                <div className="m-timeline">
                  {study.chapters.map((chapter, i) => (
                    <article key={i}>
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <h3>
                          {chapter.title} {timestamp(chapter.time)}
                        </h3>
                        <p>{chapter.summary}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {tab === 'cards' && selectedCard && (
                <div className="m-cards">
                  <div className="m-card-progress">
                    <span>先思考，再翻卡</span>
                    <span>
                      {card + 1} / {study.flashcards.length}
                    </span>
                  </div>
                  <progress max={study.flashcards.length} value={card + 1} />
                  <article
                    className={`m-card ${reveal ? 'is-flipped' : ''}`}
                    key={card}
                    aria-label={reveal ? '闪记卡答案面' : '闪记卡问题面'}
                  >
                    <div className="m-card-turn">
                      <section className="m-card-face m-card-front" aria-hidden={reveal}>
                        <div className="m-card-meta">
                          <span>问题</span>
                          <div>
                            <em>{selectedCard.difficulty}</em>
                            <span>{selectedCard.kind}</span>
                          </div>
                        </div>
                        <div className="m-question">
                          <h2>{selectedCard.question}</h2>
                        </div>
                        <button className="m-reveal" onClick={() => setReveal(true)} tabIndex={reveal ? -1 : 0}>
                          <EyeOff size={18} /> 点击翻面查看答案
                        </button>
                      </section>
                      <section className="m-card-face m-card-back" aria-hidden={!reveal}>
                        <div className="m-card-meta">
                          <strong>答案</strong>
                          <span>
                            {card + 1} / {study.flashcards.length}
                          </span>
                        </div>
                        <div className="m-answer" key={`answer-${card}`}>
                          <p>{selectedCard.answer}</p>
                          {reveal && timestamp(selectedCard.time)}
                        </div>
                      </section>
                    </div>
                  </article>
                  <div className="m-card-controls">
                    <button
                      disabled={card === 0}
                      onClick={() => {
                        setCard(card - 1)
                        setReveal(false)
                      }}
                    >
                      <ChevronLeft size={20} />
                      上一张
                    </button>
                    <button className="pink" onClick={() => setReveal(!reveal)}>
                      <Eye size={19} />
                      {reveal ? '隐藏答案' : '显示答案'}
                    </button>
                    <button
                      disabled={card === study.flashcards.length - 1}
                      onClick={() => {
                        setCard(card + 1)
                        setReveal(false)
                      }}
                    >
                      下一张
                      <ChevronRight size={20} />
                    </button>
                  </div>
                  <button
                    className="m-restart"
                    onClick={() => {
                      setCard(0)
                      setReveal(false)
                    }}
                  >
                    <RefreshCw size={16} />
                    重新开始
                  </button>
                </div>
              )}
              {tab === 'transcript' && (
                <div className="m-transcript">
                  {study?.sourceMode === 'bilibili-reuse' && (
                    <p className="m-hint">
                      已确认跨平台同视频，使用B站字幕与时间点。
                      <a href={study.originalSourceUrl} target="_blank" rel="noreferrer">
                        查看原分享
                      </a>
                    </p>
                  )}
                  {study?.sourceMode?.startsWith('cloud-asr') && (
                    <p className="m-hint">
                      {study.sourceMode === 'cloud-asr-file' ? '所选文件云转写' : '云转写'}：{study.asrProvider} /{' '}
                      {study.asrModel}。自动识别可能有误，可对照视频核对。
                    </p>
                  )}
                  {raw ? (
                    raw
                      .split('\n')
                      .filter(Boolean)
                      .map((line, i) => {
                        const match = line.match(/^\[(\d+):(\d+):(\d+)\]\s*(.*)$/)
                        return (
                          <p key={i}>
                            {match
                              ? timestamp(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]))
                              : null}
                            <span>{match ? match[4] : line}</span>
                          </p>
                        )
                      })
                  ) : (
                    <p>没有保存原文。</p>
                  )}
                </div>
              )}
              {tab === 'chat' && (
                <div className="m-chat">
                  {chat.length === 0 && <p className="m-empty">可以围绕当前视频提问。我会参考完整原文回答。</p>}
                  {chat.map((message, i) => (
                    <article className={'m-message ' + message.role} key={i}>
                      <Markdown>{message.text}</Markdown>
                    </article>
                  ))}
                  {busy && <p className="m-empty">正在结合原文思考…</p>}
                  <div className="m-chat-compose">
                    <textarea
                      aria-label="视频问题"
                      placeholder="这段视频有哪些适用条件？"
                      value={question}
                      maxLength={2000}
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                    <button aria-label="发送问题" onClick={ask} disabled={!question.trim() || busy}>
                      <ArrowUp size={23} />
                    </button>
                  </div>
                  {error && (
                    <p role="alert" className="m-error">
                      {error}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </main>
      )}
      {toast && (
        <div className="m-toast" role="status">
          {toast}
        </div>
      )}
      {Boolean(modal) && (
        <div className="m-modal-backdrop">
          <section
            className="m-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === 'export'
                ? batchExportRecords
                  ? '批量导出'
                  : exportPurpose === 'share'
                  ? '分享记录'
                  : '按需导出'
                : modal === 'new'
                ? '新总结'
                : modal === 'duplicate'
                ? '重复视频提醒'
                : modal === 'save-choice'
                ? '保存重新总结'
                : settingsTitles[settingsSection]
            }
          >
            <header>
              {modal === 'settings' && settingsSection !== 'home' && (
                <button
                  className="m-settings-back"
                  aria-label="返回设置"
                  onClick={() => setSettingsSection('home')}
                  disabled={providerBusy}
                >
                  <ChevronLeft size={23} />
                </button>
              )}
              <div>
                <h2>
                  {modal === 'export'
                    ? batchExportRecords
                      ? '批量导出'
                      : exportPurpose === 'share'
                      ? '分享记录'
                      : '按需导出'
                    : modal === 'new'
                    ? '新总结'
                    : modal === 'duplicate'
                    ? '这个视频之前总结过了'
                    : modal === 'save-choice'
                    ? '新总结已生成，如何保存？'
                    : settingsTitles[settingsSection]}
                </h2>
                <p>
                  {modal === 'export'
                    ? '勾选内容，调整输出顺序'
                    : modal === 'new'
                    ? '完整原文，才有可信的学习结果'
                    : modal === 'duplicate'
                    ? '打开学习库记录，或主动重新总结'
                    : modal === 'save-choice'
                    ? '保存前旧记录保持原样'
                    : settingsSection === 'home'
                    ? '服务与账户 · 学习与显示'
                    : '设置 / ' + settingsTitles[settingsSection]}
                </p>
              </div>
              <button
                aria-label="关闭窗口"
                onClick={() => {
                  if (modal === 'new') resetInput()
                  if (modal === 'export') {
                    setExportRecord(null)
                    setBatchExportRecords(null)
                  }
                  setDuplicate(null)
                  setSaveDecision(null)
                  setModal(null)
                }}
                disabled={providerBusy || (busy && modal !== 'settings')}
              >
                <X size={23} />
              </button>
            </header>
            <div className={'m-sheet-body' + (modal === 'export' ? ' m-export-body' : '')}>
              {modal === 'export' && exportRecord ? (
                <div className="m-export-panel">
                  <div className="m-export-list">
                    <p className="m-export-title">
                      {batchExportRecords
                        ? `已选${batchExportRecords.length}条学习记录 · ZIP文件`
                        : exportRecord.study.title}
                    </p>
                    <p className="m-hint">勾选要带出的部分，上下箭头调整顺序。只使用已保存的内容。</p>
                    {batchExportRecords && (
                      <p className="m-hint">每条笔记单独一个文件，只选择一次保存位置。所选部分没有内容的记录会跳过。</p>
                    )}
                    {exportRecord.study.private && <p className="m-hint">隐私记录：仅带出你勾选的内容。</p>}
                    {exportOrder.map((id, index) => {
                      const option = exportSections.find((option) => option.id === id)!,
                        available = (batchExportRecords || [exportRecord]).some((record) =>
                          availableSections(record).includes(id),
                        )
                      return (
                        <div className="m-export-option" key={id}>
                          <label>
                            <input
                              type="checkbox"
                              aria-label={option.label}
                              disabled={!available || busy}
                              checked={available && exportSelected.includes(id)}
                              onChange={(e) =>
                                setExportSelected((current) =>
                                  e.target.checked ? [...current, id] : current.filter((value) => value !== id),
                                )
                              }
                            />
                            <span>
                              {option.label}
                              {!available && <small>暂无内容</small>}
                            </span>
                          </label>
                          <button
                            aria-label={'上移' + option.label}
                            disabled={index === 0 || busy}
                            onClick={() =>
                              setExportOrder((current) => {
                                const next = [...current]
                                ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                                return next
                              })
                            }
                          >
                            <ChevronUp size={16} />
                          </button>
                          <button
                            aria-label={'下移' + option.label}
                            disabled={index === exportOrder.length - 1 || busy}
                            onClick={() =>
                              setExportOrder((current) => {
                                const next = [...current]
                                ;[next[index + 1], next[index]] = [next[index], next[index + 1]]
                                return next
                              })
                            }
                          >
                            <ChevronDown size={16} />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                  {error && (
                    <p className="m-error" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="m-export-actions">
                    {!batchExportRecords && (
                      <button
                        disabled={busy || !exportSelected.length}
                        onClick={() => void outputRecord('copyText', 'txt')}
                      >
                        复制
                      </button>
                    )}
                    {exportPurpose === 'share' ? (
                      <button
                        className="m-primary"
                        disabled={busy || !exportSelected.length}
                        onClick={() => void outputRecord('shareText', 'txt')}
                      >
                        分享所选内容
                      </button>
                    ) : (
                      <>
                        <button
                          disabled={busy || !exportSelected.length}
                          onClick={() => void outputRecord('exportText', 'md')}
                        >
                          {batchExportRecords ? '导出 ZIP（.md）' : '导出 .md'}
                        </button>
                        <button
                          disabled={busy || !exportSelected.length}
                          onClick={() => void outputRecord('exportText', 'txt')}
                        >
                          {batchExportRecords ? '导出 ZIP（.txt）' : '导出 .txt'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : modal === 'duplicate' && duplicate ? (
                <div className="m-duplicate">
                  {duplicate.matches.map((record) => (
                    <button
                      className="m-duplicate-record"
                      data-record-id={record.id}
                      key={record.id}
                      aria-pressed={duplicateTarget === record.id}
                      onClick={() => setDuplicateTarget(record.id)}
                    >
                      <strong>{record.title}</strong>
                      <small>
                        {record.reason} · {new Date(record.createdAt).toLocaleDateString('zh-CN')}
                      </small>
                    </button>
                  ))}
                  <p className="m-hint">
                    内容一致只表示可能同一视频，不会仅凭相似标题自动合并。重新总结会调用模型；生成后再选择覆盖或新建。
                  </p>
                  <div className="m-form-buttons">
                    <button
                      onClick={() => {
                        setModal(null)
                        setSurface('library')
                        void open(duplicateTarget)
                      }}
                    >
                      打开学习库记录
                    </button>
                    <button className="m-primary" onClick={() => void regenerateDuplicate()} disabled={busy}>
                      重新总结
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setDuplicate(null)
                      setModal(null)
                    }}
                  >
                    稍后处理
                  </button>
                  {error && (
                    <p role="alert" className="m-error">
                      {error}
                    </p>
                  )}
                </div>
              ) : modal === 'save-choice' && saveDecision ? (
                <div className="m-duplicate">
                  <h3>{saveDecision.study.title}</h3>
                  <div className="m-regenerated-preview">
                    <Markdown renderer={{ link: (_href, text) => <span>{text}</span> }}>
                      {saveDecision.study.summary}
                    </Markdown>
                  </div>
                  <p className="m-hint">
                    覆盖会替换所选旧记录，并清空旧导图、闪记卡、行动清单、评论总结、省流总结和对话。新建会保留两份记录。取消只放弃这次新结果，旧记录不变。
                  </p>
                  <div className="m-form-buttons">
                    <button onClick={() => void saveRegenerated(true)} disabled={busy}>
                      覆盖旧记录
                    </button>
                    <button className="m-primary" onClick={() => void saveRegenerated(false)} disabled={busy}>
                      新建记录
                    </button>
                  </div>
                  {error && (
                    <p role="alert" className="m-error">
                      {error}
                    </p>
                  )}
                </div>
              ) : modal === 'settings' ? (
                <>
                  {busy && (
                    <p className="m-hint" role="note">
                      任务仍在进行，可查看设置；服务配置将在任务结束后开放修改。
                    </p>
                  )}
                  {settingsSection === 'home' && (
                    <SettingsHome
                      settings={settings}
                      cloud={cloudAsr}
                      bili={bili}
                      template={selectSummaryTemplate(templateLibrary).name}
                      dark={dark}
                      info={appInfo}
                      onOpen={setSettingsSection}
                      onLogin={() => call('login').then((v) => { if (location.protocol === 'chrome-extension:') { setBili(v.biliLoggedIn); notify(v.biliLoggedIn ? '当前 B 站网页已登录' : '请在 B 站网页核对登录') } }).catch((e) => notify(e.message))}
                    />
                  )}
                  <section className="m-settings-page" hidden={settingsSection !== 'ai'}>
                    <ModelRoutePicker settings={settings} disabled={busy || providerBusy} error={routeError}
                      onSelect={(base, model) => void switchModel('api', base, model)} onCodex={() => void switchModel('codex')}
                      onEditApi={provider.protocol === 'codex' ? () => void returnToApi() : undefined} />
                    {provider.protocol === 'codex' ? (
                      <fieldset disabled={busy || providerBusy} className="m-embedded-generation-settings">
                        <h3>本机 Codex</h3>
                        <p className="m-hint">沿用电脑上已登录的 Codex。默认 gpt-6.1-sol、low（轻度）；可手动调整推理档位并保存。模型由 Codex 账户在线调用。</p>
                        <button type="button" disabled={catalogBusy} onClick={() => void loadCodex(false)}>刷新可选模型</button>
                        {codexCatalog.some(row => row.id === DEFAULT_CODEX_MODEL && row.efforts.includes('low')) &&
                          <button type="button" aria-pressed={provider.model === DEFAULT_CODEX_MODEL && provider.effort === 'low'}
                            onClick={() => setProvider({...provider,model:DEFAULT_CODEX_MODEL,effort:'low'})}>Sol / low</button>}

                        <label>Codex 模型<select aria-label="Codex 模型" value={provider.model} onChange={e => {
                          const next=codexCatalog.find(row => row.id===e.target.value)
                          setProvider({...provider,model:e.target.value,effort:defaultCodexEffort(next),codexFast:next?.supportsFast && provider.codexFast})
                        }}>
                          <option value="">请选择模型</option>
                          {provider.model&&!selectedCodex&&<option value={provider.model}>{provider.model}</option>}
                          {codexCatalog.map(row=><option key={row.id} value={row.id}>{row.label}（{row.id}）</option>)}
                        </select></label>
                        <label>Codex 推理档位<select aria-label="Codex 推理档位" value={provider.effort||''}
                          onChange={e=>setProvider({...provider,effort:e.target.value})}>
                          <option value="">请选择档位</option>
                          {(selectedCodex?.efforts||[provider.effort||''].filter(Boolean)).map(level=><option key={level} value={level}>{level}</option>)}
                        </select></label>
                        <label className="m-checkbox">
                          <input type="checkbox" aria-label="Codex Fast" checked={provider.codexFast === true}
                            disabled={selectedCodex?.supportsFast === false && !provider.codexFast}
                            onChange={e => setProvider({ ...provider, codexFast: e.target.checked })} />
                          本机 Codex 加速 · Fast
                        </label>
                        <p className="m-hint">{selectedCodex?.supportsFast === false
                          ? '当前模型或本机代理不支持 Fast，可更新代理后刷新模型。'
                          : 'Fast 可能消耗更多 Codex 额度。保存时会检查本机代理和模型。'}</p>
                        <div className="m-form-buttons">
                          <button className="m-primary" onClick={() => void saveSettings()} disabled={!provider.model||!provider.effort}>保存 Codex 设置</button>
                          <button onClick={test} disabled={providerTestBusy || settings.protocol!=='codex'}>测试已保存设置</button>
                        </div>
                      </fieldset>
                    ) : <button type="button" className="m-primary" disabled={busy||providerBusy||catalogBusy} onClick={() => void loadCodex(true)}>切换到本机 Codex</button>}
                  </section>
                  <fieldset className="m-settings-page m-embedded-generation-settings" hidden={settingsSection !== 'ai' || provider.protocol === 'codex'} disabled={busy || providerBusy}>
                    <h3>API 生成参数</h3>
                    <p className="m-hint">当前 API 模型：{provider.model}。上方按钮用于切换到本机 Codex。</p>
                    {!gemini && <label>推理档位<select aria-label="推理档位" value={provider.effort || settings.effort || 'low'} onChange={e => setProvider({ ...provider, effort: e.target.value, sendReasoning: e.target.value !== 'none' })}>
                      {(gptEfforts(provider.model).length ? gptEfforts(provider.model) : provider.protocol === 'deepseek' || /api\.deepseek\.com/.test(provider.baseUrl) ? ['none', 'low', 'high', 'max'] : settings.supportedReasoningLevels || ['low', 'medium']).map(level => <option value={level} key={level}>{level === 'none' ? '关闭思考' : level}</option>)}
                    </select></label>}
                    {supportsGptFast(provider) && (
                      <label>
                        GPT API 速度
                        <select aria-label="GPT API 速度" value={gptServiceTier(provider)}
                          onChange={e => setProvider({ ...provider, gptServiceTier: e.target.value as Settings['gptServiceTier'] })}>
                          <option value="default">默认（不申请加速）</option>
                          <option value="priority">Fast</option>
                          <option value="ultrafast" disabled={!supportsGptUltrafast(provider)}>Ultra Fast</option>
                        </select>
                        <small>加速可能额外收费。Ultra Fast 需要支持该档位的模型和 Responses 接口。</small>
                      </label>
                    )}
                    <label>输出额度上限<input aria-label="输出额度上限" type="number" min="0" max={gemini?.outputLimit || 393216} step="1" value={provider.maxOutputTokens ?? settings.maxOutputTokens ?? 0} onChange={e => setProvider({ ...provider, maxOutputTokens: Number(e.target.value) })} /><small>0 使用当前功能的默认额度。非零值按所填额度请求，实际可用上限由供应商和模型决定。</small></label>
                    <p className="m-hint">{gemini ? 'Gemini 的思考程度在下方设置，不提供关闭思考。' : '档位按当前供应商显示，不会自动更换你选择的模型。DeepSeek 的 medium 兼容值按 high 使用。'}</p>
                    <button className="m-primary" onClick={() => void saveSettings()} disabled={providerBusy}>保存生成参数</button>
                  </fieldset>
                  <fieldset className="m-settings-page" hidden={settingsSection !== 'ai' || provider.protocol === 'codex'} disabled={busy}>
                    <h3>总结模型接口与密钥</h3>
                    <ModelPresetPicker value={provider} onChange={next => setProvider(next as Settings)} />
                    <p className="m-provider-label">接口类型</p>
                    <details
                      className="m-provider-picker"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.currentTarget.open = false
                          e.currentTarget.querySelector('summary')?.focus()
                        }
                      }}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false
                      }}
                    >
                      <summary aria-label="接口类型">
                        <span>
                          {provider.protocol === 'chat'
                            ? 'OpenAI 兼容 · 常见供应商'
                            : provider.protocol === 'responses'
                            ? 'OpenAI Responses · GPT 系列'
                            : provider.protocol === 'anthropic'
                            ? 'Anthropic Messages · Claude'
                            : 'DeepSeek 官方 · 只需填写密钥'}
                        </span>
                        <ChevronDown size={18} />
                      </summary>
                      <div className="m-provider-options" role="group" aria-label="可选接口">
                        {(
                          [
                            { protocol: 'chat', title: 'OpenAI 兼容', detail: '常见供应商 · Chat Completions' },
                            { protocol: 'responses', title: 'OpenAI Responses', detail: 'GPT 系列 · Responses API' },
                            { protocol: 'anthropic', title: 'Anthropic Messages', detail: 'Claude · Messages API' },
                            { protocol: 'deepseek', title: 'DeepSeek 官方', detail: '只需填写密钥' },
                          ] as const
                        ).map(({ protocol, title, detail }) => (
                          <button
                            key={protocol}
                            type="button"
                            aria-pressed={provider.protocol === protocol}
                            disabled={providerBusy}
                            onClick={(e) => {
                              e.currentTarget.closest('details')?.removeAttribute('open')
                              e.currentTarget.closest('details')?.querySelector('summary')?.focus()
                              if (provider.protocol === protocol) return
                              setProvider({
                                ...provider,
                                protocol,
                                apiKey: '',
                                ...(protocol === 'deepseek'
                                  ? {
                                      baseUrl: 'https://api.deepseek.com',
                                      model: provider.model.trim() || 'deepseek-flash',
                                      sendReasoning: false,
                                    }
                                  : provider.protocol === 'deepseek'
                                  ? { baseUrl: 'https://api.openai.com/v1', sendReasoning: false }
                                  : {}),
                              })
                            }}
                          >
                            <span>
                              {title} · {detail.split(' · ')[0]}
                            </span>
                            <span className="m-provider-mark" aria-hidden="true">
                              {provider.protocol === protocol && <Check size={15} />}
                            </span>
                          </button>
                        ))}
                      </div>
                    </details>
                    {provider.protocol === 'deepseek' ? (
                      <p className="m-hint">
                        沿用你选择的 DeepSeek 模型：{provider.model}。推理档位和输出额度可在上方调整；不会自动切换模型。完整性校验未通过会明确提示，恢复请求可能增加用量。
                      </p>
                    ) : (
                      <label>
                        接口根地址
                        <input
                          aria-label="接口根地址"
                          value={provider.baseUrl}
                          onChange={(e) => setProvider({ ...provider, baseUrl: e.target.value, gptServiceTier: 'default' })}
                          autoCapitalize="none"
                          autoCorrect="off"
                          placeholder="https://供应商地址/v1"
                        />
                      </label>
                    )}
                    <label>
                      API 密钥
                      <input
                        aria-label="API 密钥"
                        type="password"
                        value={provider.apiKey || ''}
                        onChange={(e) => setProvider({ ...provider, apiKey: e.target.value })}
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder={(gemini ? provider.hasKey : settings.hasKey) ? '已保存，留空保持；输入新密钥替换' : '粘贴供应商给你的密钥'}
                      />
                    </label>
                    {(
                      <label>
                        模型名称
                        <input
                          aria-label="模型名称"
                          value={provider.model}
                          onChange={(e) => setProvider({ ...provider, model: e.target.value })}
                          autoCapitalize="none"
                          autoCorrect="off"
                        />
                      </label>
                    )}
                    {provider.protocol !== 'deepseek' && !gemini && (
                      <label className="m-checkbox">
                        <input
                          type="checkbox"
                          checked={provider.sendReasoning}
                          onChange={(e) => setProvider({ ...provider, sendReasoning: e.target.checked })}
                        />
                        发送当前选择的推理档位，仅在供应商支持时启用
                      </label>
                    )}
                    <p className="m-hint">
                      密钥保存在当前浏览器的扩展存储中。不会放进学习笔记，模型设置页也不会回显完整密钥。
                    </p>
                    <div className="m-form-buttons">
                      <button className="m-primary" onClick={() => void saveSettings()} disabled={providerBusy}>
                        保存设置
                      </button>
                      {gemini?.efforts.length && !isGeminiBase(settings.baseUrl) && location.protocol === 'chrome-extension:' ? (
                        <button onClick={() => void saveSettings(true)} disabled={providerBusy}>保存 Gemini 备用接口</button>
                      ) : null}
                      <button onClick={test} disabled={!settings.hasKey || providerBusy || providerTestBusy}>
                        测试已保存设置
                      </button>
                    </div>
                    <p className="m-hint">测试会发起短请求，可能消耗供应商额度。需先保存配置。</p>
                  </fieldset>
                  {settingsSection === 'ai' && <SummaryAccountPanel settings={settings}
                    openExternal={url => call('openExternal', {url})}
                    deepSeek={<AccountQuotaPanel kind="deepseek" profile={settings} />} />}
                  <section className="m-settings-page" hidden={settingsSection !== 'summary'}>
                    <label className="m-checkbox">
                      <input type="checkbox" checked={autoSummary} disabled={autoSummaryBusy} onChange={(e) => void saveAutoSummary(e.target.checked)} />
                      进入总结页时自动开始总结
                    </label>
                    <p className="m-hint">默认关闭。关闭后可以直接看学习库，点「一键总结」才会读取字幕并调用模型。</p>
                    <div className="m-setting-divider" />
                    <SummaryTemplateEditor
                      library={templateLibrary}
                      onChange={saveTemplateLibrary}
                      onRegenerate={regenerateWithTemplate}
                      canRegenerate={Boolean(study && raw)}
                      busy={busy}
                    />
                    <div className="m-setting-divider" />
                    <label>
                      总结后优先展示
                      <select
                        aria-label="总结后优先展示"
                        value={preferredView}
                        onChange={(e) => {
                          const value = e.target.value as typeof preferredView
                          setPreferredView(value)
                          localStorage.setItem('mobile-preferred-view', value)
                        }}
                      >
                        <option value="summary">全文总结（流式文字）</option>
                        <option value="quick">省流总结</option>
                        <option value="timeline">时间轴</option>
                        <option value="map">思维导图</option>
                      </select>
                    </label>
                    <p className="m-hint">
                      每次都会生成全文总结。选择其他项时，会同时从原文生成该内容，使用额外的模型请求及额度。
                    </p>
                  </section>
                  <fieldset className="m-settings-page" hidden={settingsSection !== 'ai' || provider.protocol === 'codex'} disabled={busy}>
                    <div className="m-setting-divider" />
                    <h3>云转写接口与密钥</h3>
                    <CloudAsrPanel key={cloudAsr.provider + cloudAsr.model} saved={cloudAsr} onSaved={setCloudAsr} />
                  </fieldset>
                  <section className="m-settings-page" hidden={settingsSection !== 'appearance'}><AppearanceSettings /></section>
                  {settingsSection === 'about' && (
                    <AboutApp
                      info={appInfo}
                      onExportDiagnostics={() => {
                        void call('exportAiDiagnostics')
                          .then((result) => {
                            if (result.empty) notify('暂无AI失败记录')
                            else if (result.saved) notify('AI失败记录已导出')
                          })
                          .catch((error) => notify(error.message))
                      }}
                    />
                  )}
                </>
              ) : (
                <>
                  {transcribing && (
                    <div className="m-cloud-progress">
                      <p role="status">{status}</p>
                      <button
                        onClick={() => {
                          resetInput()
                          setModal('new')
                        }}
                      >
                        停止等待转写
                      </button>
                      <small>停止等待不会保证取消已提交的云任务，可能仍计费。</small>
                    </div>
                  )}
                  <label>
                    视频链接
                    <input
                      aria-label="视频链接"
                      value={url}
                      onChange={(e) => {
                        resetInput(true)
                        setUrl(e.target.value)
                      }}
                      onPaste={(e) => {
                        e.preventDefault()
                        const text = e.clipboardData.getData('text')
                        const link = supportedLink(text)
                        if (operation.current && link && lastAccepted.current.has(link)) return
                        resetInput(true)
                        setUrl(text)
                        if (!supportedLink(text))
                          setError('未检测到受支持的视频链接；请手动粘贴B站或YouTube链接或导入原文')
                      }}
                      placeholder="粘贴 B站或YouTube分享链接"
                    />
                  </label>
                  {subtitleHint && (
                    <small className="m-hint" role="note">
                      {subtitleHint}
                    </small>
                  )}
                  <div className="m-form-buttons">
                    <button onClick={() => void pasteLink()} disabled={clipboardBusy}>
                      粘贴链接
                    </button>
                    <button onClick={() => resetInput(true)}>一键清空</button>
                  </div>
                  <div className="m-form-buttons">
                    <button onClick={() => void read()} disabled={!url || busy}>
                      <FileText size={17} />
                      读取字幕
                    </button>
                    <button onClick={importText} disabled={busy}>
                      <Upload size={17} />
                      导入文件
                    </button>
                  </div>
                  <label>
                    学习标题
                    <input
                      aria-label="学习标题"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={200}
                      placeholder="给这次学习起个名字"
                      disabled={busy}
                    />
                  </label>
                  <label>
                    完整字幕 / 转写稿 <small>{transcript.length.toLocaleString()} 字</small>
                    <textarea
                      aria-label="完整原文"
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      maxLength={120000}
                      placeholder="可直接粘贴原文，支持 TXT / SRT / VTT 导入"
                      disabled={busy}
                    />
                  </label>
                  {settings.sendReasoning && (
                    <label>
                      推理档位
                      <select
                        value={effort}
                        onChange={(e) => setEffort(e.target.value as 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max')}
                        disabled={busy}
                      >
                        <option value="low">Light</option>
                        <option value="medium">Medium</option>
                      </select>
                    </label>
                  )}
                  <p className="m-hint">
                    支持B站和YouTube视频；优先读取字幕，无字幕时尝试已配置的云转写。其他内容可以导入完整原文。
                  </p>
                  <button
                    className="m-primary m-generate"
                    onClick={() =>
                      void (url.trim() && !transcript.trim()
                        ? read(url, true)
                        : run((token) =>
                            generate({ url, title, transcript, videoPortrait: portrait, sourceId: undefined, ...asrSource }, token),
                          ))
                    }
                    disabled={
                      busy ||
                      (!supportedLink(url) &&
                        transcript.trim().length < (asrSource.sourceMode?.startsWith('cloud-asr') ? 1 : 30))
                    }
                  >
                    {busy ? '正在生成…' : '生成总结'}
                  </button>
                  {busy && (
                    <button
                      className="m-cancel"
                      onClick={() => {
                        resetInput(true)
                        setStatus('已取消并清空当前输入，历史记录保留')
                      }}
                    >
                      取消并清空当前输入
                    </button>
                  )}
                  {sourceNotice && (
                    <small className="m-hint" role="note">
                      {sourceNotice}
                    </small>
                  )}
                  {status && (
                    <p role="status" className="m-status">
                      {status}
                    </p>
                  )}
                </>
              )}
              {error && (
                <p role="alert" className="m-error">
                  {error}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      {clipboardOffer && (
        <div className="m-modal-backdrop">
          <section className="m-sheet m-clipboard-offer" role="dialog" aria-modal="true" aria-label="检测到视频链接">
            <header>
              <h2>检测到视频链接</h2>
              <button aria-label="忽略剪贴板链接" onClick={() => setClipboardOffer(null)}>
                <X size={22} />
              </button>
            </header>
            <div className="m-sheet-body">
              <p>剪贴板中有可总结的链接，是否立即总结？</p>
              <p className="m-clipboard-link">{clipboardOffer.link}</p>
              <div className="m-form-buttons">
                <button onClick={() => setClipboardOffer(null)}>忽略</button>
                <button
                  className="m-primary"
                  onClick={() => {
                    const text = clipboardOffer.text
                    setClipboardOffer(null)
                    void receiveLink(text, true, true)
                  }}
                >
                  去总结
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
    </AppearanceProvider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
