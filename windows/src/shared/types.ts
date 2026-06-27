export type Level = 'fully' | 'wandering' | 'distracted' | 'idle'

export interface AIProvider {
  id: string
  nickname: string
  family: 'openaiCompatible'
  baseURL: string
  model: string
  /** Text model used for the end-of-session review. Falls back to `model` when empty. */
  summaryModel?: string
  enabled: boolean
}

export interface Verdict {
  level: Exclude<Level, 'idle'>
  reasoning: string
  reminder: string
}

export interface FrameContext {
  appName: string
  windowTitles: string
}

export type SessionPhase = 'idle' | 'running' | 'analyzing' | 'completed'

export interface CapsuleState {
  level: Level
  phase: SessionPhase
  remainingSec: number
  /** planned session length (sec) — lets the capsule draw a time progress bar. */
  totalSec?: number
  promise?: string
  reasoning?: string
  reminder?: string
  flash?: boolean
  expandMs?: number
}

/** Live per-tick state pushed to the main window so the running view can mirror the capsule. */
export interface SessionTick {
  remainingSec: number
  elapsedSec: number
  level: Level
  reasoning: string
  reminder: string
  frontApp: string
  windowTitle: string
  dhashDistance: number | null
  reused: boolean
  latencyMs: number | null
  analyzedAt: number | null
  error: string
  buckets: { fully: number; wandering: number; distracted: number; idle: number }
}

export interface OverlayPayload {
  promise: string
  reminder: string
  alertCount: number
  allowSuppress: boolean
}

export interface SessionRow {
  id: string; promise: string; plannedDuration: number; actualDuration: number | null
  status: string; startedAt: number; endedAt: number | null
  fullyRatio: number; wanderingRatio: number; distractedRatio: number; idleRatio: number
  summary: string | null
  /** 'focus' (AI-watched) or 'study' (immersive study mode). */
  kind?: string
}


export interface RecordRow {
  id: string; sessionId: string; screenshotPath: string | null
  frontAppName: string; level: Level; reasoning: string; reminder: string
  createdAt: number; fromAI: number
}

export interface ReviewResult {
  sessionId: string
  ratios: { fully: number; wandering: number; distracted: number; idle: number }
  summary: string
  actualDuration: number
}

export interface ProviderTestResult {
  ok: boolean
  message: string
  latencyMs?: number
}

export interface PromiseCheck {
  ok: boolean
  suggestion: string
  offline?: boolean
}

export type InboxMode = 'new' | 'append' | 'rewrite'

/** Editable task draft shown in the inbox review card before it is written to the vault. */
export interface TaskDraft {
  title: string
  project: string
  status: string
  priority: string
  scheduled: string
  timeEstimate: number
  tags: string[]
  body: string
  mode: InboxMode
  /** for append/rewrite: the existing task this targets */
  targetPath?: string
  targetTitle?: string
}

export interface InboxItem {
  id: string
  raw: string
  imagePath: string | null
  draft: TaskDraft
  status: 'pending' | 'written' | 'dropped'
  createdAt: number
  writtenPath?: string
  /** AI's note about why it chose the project / supplement target */
  aiNote?: string
}

/** Compact existing-task record used as context for project / supplement detection. */
export interface TaskBrief { title: string; project: string; path: string; status?: string; scheduled?: string }

/** AI's classification of a free-typed focus promise: which project + (maybe) which existing task. */
export interface FocusClassify { project: string; taskTitle: string; taskPath: string }

/** Result of writing/mutating a task .md in the vault. */
export interface TaskWriteResult { ok: boolean; path?: string; error?: string }

export type DeclutterAction = 'skip' | 'freeze' | 'close'

/** A background app eligible for declutter, grouped across its processes. */
export interface DeclutterApp {
  name: string
  title: string
  pids: number[]
  memMB: number
  exePath: string
}

/** A scanned app plus the AI's relevance verdict and a pre-selected action. */
export interface DeclutterCandidate extends DeclutterApp {
  relevance: 'related' | 'unrelated' | 'unsure'
  action: DeclutterAction
  reason: string
}

export interface DeclutterResult {
  frozen: number
  closed: number
  freedMB: number
}

export interface BrowserTab {
  id: string
  title: string
  url: string
}

export interface RankedTab extends BrowserTab {
  relevance: 'related' | 'unrelated' | 'unsure'
  reason: string
}

/** One declutter scan: background apps (ranked) + browser tabs (ranked, if the debug port is reachable). */
export interface DeclutterScan {
  apps: DeclutterCandidate[]
  tabConnected: boolean
  tabs: RankedTab[]
}

export interface VigilApi {
  // main-window actions
  startSession: (promise: string, durationSec: number, project?: string, taskPath?: string) => Promise<void>
  stopSession: () => Promise<void>
  getHistory: () => Promise<SessionRow[]>
  getSession: (id: string) => Promise<{ session: SessionRow; records: RecordRow[] } | null>
  getSettings: () => Promise<Record<string, unknown>>
  setSetting: (key: string, value: unknown) => Promise<void>
  getProviders: () => Promise<AIProvider[]>
  upsertProvider: (p: AIProvider, apiKey?: string) => Promise<void>
  removeProvider: (id: string) => Promise<void>
  selectProvider: (id: string) => Promise<void>
  getStreak: () => Promise<{ currentStreak: number; longestStreak: number; lastActiveDate: number | null } | null>
  getScreenshot: (relPath: string) => Promise<string | null>
  testProvider: (p: AIProvider, apiKey: string | undefined, withImage: boolean) => Promise<ProviderTestResult>
  validatePromise: (promise: string) => Promise<PromiseCheck>
  getTimers: () => Promise<number[]>
  setTimers: (mins: number[]) => Promise<void>
  getLastPromise: () => Promise<{ promise: string; minutes: number }>
  setLastPromise: (promise: string, minutes: number) => Promise<void>
  openLogsDir: () => void
  capsuleHover: (expanded: boolean) => void
  // inbox / quick-capture
  openCapture: () => void
  captureAdd: (raw: string, imageDataUrl?: string) => Promise<InboxItem | null>
  inboxList: () => Promise<InboxItem[]>
  inboxUpdate: (id: string, draft: TaskDraft) => Promise<void>
  inboxConfirm: (id: string) => Promise<{ ok: boolean; path?: string; error?: string }>
  inboxDelete: (id: string) => Promise<void>
  getProjects: () => Promise<string[]>
  getTodayTasks: () => Promise<TaskBrief[]>
  getTaskSuggest: () => Promise<TaskBrief[]>
  /** Live session snapshot so a reopened main window re-syncs (and any stray capsule is hidden when idle). */
  getSessionState: () => Promise<{ running: boolean; promise: string; remainingSec: number; plannedSec: number }>
  classifyPromise: (promise: string) => Promise<FocusClassify>
  /** Mark an Obsidian task done (status: done + completedDate/Time). Reversible via reopenTask. */
  completeTask: (path: string) => Promise<TaskWriteResult>
  /** Undo completion: status → open, strip completedDate/Time. */
  reopenTask: (path: string) => Promise<TaskWriteResult>
  captureClose: () => void
  // focus declutter (free RAM by freezing/closing irrelevant background apps)
  declutterScan: (promise: string) => Promise<DeclutterScan>
  declutterApply: (items: { pids: number[]; action: DeclutterAction }[]) => Promise<DeclutterResult>
  declutterRestore: () => Promise<void>
  memPercent: () => Promise<number>
  tabsConnected: () => Promise<boolean>
  tabsList: () => Promise<BrowserTab[]>
  tabsClose: (ids: string[]) => Promise<number>
  tabsConnect: () => Promise<{ ok: boolean; error?: string }>
  // overlay actions
  imBack: () => void
  suppress: () => void
  overlayInteractive: (on: boolean) => void
  // subscriptions (return an unsubscribe fn)
  onCapsuleState: (cb: (s: CapsuleState) => void) => () => void
  onCapsuleExpand: (cb: (expanded: boolean) => void) => () => void
  onOverlayShow: (cb: (p: OverlayPayload) => void) => () => void
  onOverlayHide: (cb: () => void) => () => void
  onSessionPhase: (cb: (phase: SessionPhase, payload?: ReviewResult) => void) => () => void
  onSessionTick: (cb: (tick: SessionTick) => void) => () => void
  onPlaySound: (cb: (p: { src: string; volume: number }) => void) => () => void
  onOpenPromise: (cb: () => void) => () => void
  onOpenSettings: (cb: () => void) => () => void
  /** Fired when a focus session is appended on any device (cloud DO push) — re-fetch history/streak. */
  onFocusUpdated: (cb: () => void) => () => void
  onOpenInbox: (cb: () => void) => () => void
  onInboxChanged: (cb: () => void) => () => void
}

declare global {
  interface Window { vigil: VigilApi }
}
