import type { AIProvider, Verdict, FrameContext } from '../../../shared/types'
import { analyzeFrameSystem, analyzeFrameUser, summarySystem, summaryUser, type Buckets } from '../prompts'
import { extractFirstJsonObject } from '../jsonExtract'

export interface ChatResponseLike {
  ok: boolean
  status?: number
  json: () => Promise<unknown>
}

type FetchLike = (url: string, init?: RequestInit) => Promise<ChatResponseLike>

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504])

async function postWithRetry(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit
): Promise<ChatResponseLike> {
  // up to 3 attempts; retry on transient HTTP status AND on network throws (e.g. "fetch failed"
  // from a flaky proxy), with exponential backoff. Re-throws / returns the last result when exhausted.
  let delay = 600
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchFn(url, init)
      if (res.ok || !RETRYABLE_STATUS.has(res.status ?? 0) || attempt >= 2) return res
    } catch (e) {
      if (attempt >= 2) throw e
    }
    await new Promise((r) => setTimeout(r, delay))
    delay *= 2
  }
}

function isLocal(baseURL: string): boolean {
  return /127\.0\.0\.1|localhost/i.test(baseURL)
}

export function providerNeedsApiKey(baseURL: string): boolean {
  return !isLocal(baseURL)
}

export function chatCompletionsUrl(baseURL: string): string {
  return `${baseURL.replace(/\/+$/, '')}/chat/completions`
}

export function jsonHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const key = apiKey.trim()
  if (key) headers.Authorization = `Bearer ${key}`
  return headers
}

function getErrorText(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const root = value as { error?: unknown; message?: unknown }
  if (typeof root.message === 'string') return root.message
  if (!root.error || typeof root.error !== 'object') return ''
  const error = root.error as { message?: unknown; code?: unknown }
  return [error.message, error.code].filter((x): x is string => typeof x === 'string').join(' · ')
}

export async function httpErrorMessage(label: string, res: ChatResponseLike): Promise<string> {
  const status = res.status ?? 0
  const hint = status === 401 ? ' · API Key 缺失或无效，请重新粘贴并保存' : ''
  try {
    const detail = getErrorText(await res.json())
    return detail ? `${label} ${status}${hint} · ${detail}` : `${label} ${status}${hint}`
  } catch {
    return `${label} ${status}${hint}`
  }
}

export interface AnalyzeArgs {
  provider: AIProvider
  promise: string
  ctx: FrameContext
  jpegBase64: string
  /** Previous keyframe (the last AI-judged frame) for change-aware reasoning. Omit for single-frame. */
  prevJpegBase64?: string
  apiKey: string
  lang?: string
  /** Recent-activity digest (trajectory) fed for contextual reasoning. Empty = single-frame. */
  recentContext?: string
  /** '宽松' | '标准' | '严格' — how readily off-task content is flagged distracted. */
  sensitivity?: string
  timeoutMs?: number
  fetchFn?: FetchLike
}

export async function analyzeFrame(args: AnalyzeArgs): Promise<Verdict> {
  const {
    provider,
    promise,
    ctx,
    jpegBase64,
    prevJpegBase64,
    apiKey,
    lang = '简体中文',
    recentContext = '',
    sensitivity = '标准',
    timeoutMs = 30000,
    fetchFn = fetch as unknown as FetchLike,
  } = args

  if (providerNeedsApiKey(provider.baseURL) && !apiKey.trim()) {
    throw new Error('AI 缺少 API Key，请在设置里重新粘贴并保存')
  }

  // 'high' lets the model read fine on-screen text (file names, page titles) for specific reasoning
  const detail = isLocal(provider.baseURL) ? undefined : 'high'
  const curUrl = { url: `data:image/jpeg;base64,${jpegBase64}`, ...(detail ? { detail } : {}) }

  type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: string } }
  const content: Part[] = [
    { type: 'text', text: analyzeFrameUser(promise, ctx.appName, ctx.windowTitles, recentContext) }
  ]
  // change-aware: when a previous keyframe exists, show it first so the model can diff old→new
  if (prevJpegBase64) {
    const prevUrl = { url: `data:image/jpeg;base64,${prevJpegBase64}`, ...(detail ? { detail } : {}) }
    content.push(
      { type: 'text', text: '【上一帧 · 几秒前】' }, { type: 'image_url', image_url: prevUrl },
      { type: 'text', text: '【当前帧 · 最新，以此为准】' }, { type: 'image_url', image_url: curUrl }
    )
  } else {
    content.push({ type: 'image_url', image_url: curUrl })
  }

  const body = {
    model: provider.model,
    messages: [
      { role: 'system', content: analyzeFrameSystem(lang, sensitivity) },
      { role: 'user', content },
    ],
    temperature: 0.3,
  }

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await postWithRetry(fetchFn, chatCompletionsUrl(provider.baseURL), {
      method: 'POST',
      headers: jsonHeaders(apiKey),
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (!res.ok) throw new Error(await httpErrorMessage('AI HTTP', res))
    const json = await res.json()
    const content = (json as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
    const parsed = extractFirstJsonObject(content)
    if (!parsed) throw new Error('AI returned unparseable content')
    const level = parsed.level
    if (level !== 'fully' && level !== 'wandering' && level !== 'distracted') {
      return { level: 'wandering', reasoning: parsed.reasoning ?? '', reminder: '' }
    }
    return { level, reasoning: parsed.reasoning ?? '', reminder: parsed.reminder ?? '' }
  } finally {
    clearTimeout(timer)
  }
}

export interface SummaryArgs {
  provider: AIProvider
  promise: string
  sessionSeconds: number
  buckets: Buckets
  notes: string[]
  activities?: string[]
  apiKey: string
  lang?: string
  timeoutMs?: number
  fetchFn?: FetchLike
}

export async function summarizeSession(args: SummaryArgs): Promise<string> {
  const {
    provider,
    promise,
    sessionSeconds,
    buckets,
    notes,
    activities = [],
    apiKey,
    lang = '简体中文',
    timeoutMs = 45000,
    fetchFn = fetch as unknown as FetchLike,
  } = args

  if (providerNeedsApiKey(provider.baseURL) && !apiKey.trim()) return ''

  const body = {
    model: provider.model,
    messages: [
      { role: 'system', content: summarySystem(lang) },
      { role: 'user', content: summaryUser(promise, sessionSeconds, buckets, notes, activities) },
    ],
    temperature: 0.7,
  }

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await postWithRetry(fetchFn, chatCompletionsUrl(provider.baseURL), {
      method: 'POST',
      headers: jsonHeaders(apiKey),
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (!res.ok) return ''
    const json = await res.json()
    return (json as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
  } finally {
    clearTimeout(timer)
  }
}
