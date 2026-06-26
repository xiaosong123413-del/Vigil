import { ipcMain, shell, app } from 'electron'
import { join } from 'path'
import { startSession, stopSession, overlayImBack, overlaySuppress } from './core/session'
import { getDao } from './core/database'
import { allSettings, setSetting } from './core/settings'
import { listProviders, getSelectedId, setSelectedId, upsertProvider, removeProvider, saveKey, loadKey } from './core/secrets'
import { readScreenshotDataUrl } from './core/persistence/screenshots'
import { getLastPromise, setLastPromise } from './core/appstate'
import {
  analyzeFrame,
  chatCompletionsUrl,
  httpErrorMessage,
  jsonHeaders,
  providerNeedsApiKey
} from './core/ai/openaiCompatible'
import { extractFirstJsonObject } from './core/jsonExtract'
import { captureActiveDisplay } from './core/screenCapture'
import { getFrontApp } from './core/frontApp'
import { setCapsuleHoverExpanded } from './windows/capsuleWindow'
import { setOverlayInteractive } from './windows/overlayWindow'
import { setStudyFullscreen } from './windows/mainWindow'
import { openCaptureWindow, closeCaptureWindow } from './windows/captureWindow'
import { draftTask } from './core/ai/draftTask'
import { writeTask, appendTask, rewriteTask, listProjects } from './core/vaultTasks'
import { getSetting } from './core/settings'
import { randomUUID } from 'crypto'
import { mkdirSync, writeFileSync } from 'fs'
import type { TaskDraft, InboxItem } from '../shared/types'
import { applySession, emptyStreak, type Streak } from './core/streak'
import { buildFromStudy, focusToSessionRow, type FocusSession } from './core/focusMap'
import { appendSession, deviceId, listSessions, subscribe } from './core/focusSync'
import { applyAutostart } from './tray'
import { getMainWindow } from './windows/mainWindow'
import type { AIProvider, ProviderTestResult, StudySessionInput } from '../shared/types'

// Short-lived cache so a single UI refresh (getHistory + getStreak back to back) only does one
// WebSocket round-trip to the DO. Invalidated whenever a focus_added push arrives.
let _focusCache: { at: number; sessions: FocusSession[] } | null = null
let _focusInflight: Promise<FocusSession[]> | null = null
const FOCUS_CACHE_MS = 2500
async function cachedFocusList(): Promise<FocusSession[]> {
  const now = Date.now()
  if (_focusCache && now - _focusCache.at < FOCUS_CACHE_MS) return _focusCache.sessions
  if (_focusInflight) return _focusInflight
  const p: Promise<FocusSession[]> = listSessions({ limit: 500 })
    .then((sessions) => {
      _focusCache = { at: Date.now(), sessions }
      return sessions
    })
    .finally(() => {
      // only clear if we're still the current in-flight request (invalidate may have replaced us)
      if (_focusInflight === p) _focusInflight = null
    })
  _focusInflight = p
  return p
}
function invalidateFocusCache(): void {
  _focusCache = null
  // also drop any in-flight snapshot: it may have been captured before the event that invalidated
  // us, so the next caller should re-fetch rather than reuse a possibly-stale pending result.
  _focusInflight = null
}

export function registerIpc(): void {
  ipcMain.handle('start-session', (_e, promise: string, durationSec: number) =>
    startSession(promise, durationSec)
  )
  ipcMain.handle('stop-session', () => stopSession('manual'))
  // History now reads from the DO (merged phone + pc), mapped into the renderer's SessionRow shape.
  // History reads the LOCAL db (rich per-frame records + screenshots live here). The cloud DO is
  // mirrored on completion for future cross-device use, but is NOT the desktop history source —
  // sourcing from the half-built DO room showed stale test sessions and hid real local history.
  ipcMain.handle('get-history', () => getDao().listSessions(100))
  ipcMain.handle('get-session', async (_e, id: string) => {
    // Prefer local: pc sessions still have the rich per-frame record timeline + screenshots in vigil.db.
    const dao = getDao()
    const local = dao.getSession(id)
    if (local) return { session: local, records: dao.getRecords(id) }
    // DO-only session (e.g. from the phone, or this pc's session keyed by its DO uuid): summary only.
    const fs = (await cachedFocusList()).find((s) => s.id === id)
    return fs ? { session: focusToSessionRow(fs), records: [] } : null
  })
  ipcMain.handle('get-settings', () => allSettings())
  ipcMain.handle('set-setting', (_e, key: string, value: unknown) => {
    setSetting(key as Parameters<typeof setSetting>[0], value as never)
    if (key === 'general.launchAtLogin') applyAutostart(Boolean(value))
  })
  ipcMain.handle('get-providers', () => listProviders())
  ipcMain.handle('get-selected-provider', () => getSelectedId())
  ipcMain.handle('upsert-provider', (_e, p: AIProvider, apiKey?: string) => {
    upsertProvider(p)
    if (apiKey) saveKey(p.id, apiKey)
  })
  ipcMain.handle('remove-provider', (_e, id: string) => removeProvider(id))
  ipcMain.handle('select-provider', (_e, id: string) => setSelectedId(id))
  ipcMain.handle('get-streak', () => getDao().getStreak() ?? { currentStreak: 0, longestStreak: 0, lastActiveDate: null })
  ipcMain.handle('get-screenshot', (_e, relPath: string) => readScreenshotDataUrl(relPath))
  ipcMain.handle('get-timers', () => {
    const t = getDao().getTimers()
    return t.length ? t : [10, 15, 25, 45, 60]
  })
  ipcMain.handle('set-timers', (_e, mins: number[]) => getDao().setTimers(mins))
  ipcMain.handle('get-last-promise', () => getLastPromise())
  ipcMain.handle('set-last-promise', (_e, promise: string, minutes: number) => setLastPromise(promise, minutes))
  ipcMain.handle(
    'test-provider',
    async (_e, p: AIProvider, apiKey: string | undefined, withImage: boolean): Promise<ProviderTestResult> => {
      const key = apiKey && apiKey.trim() ? apiKey.trim() : (loadKey(p.id) ?? '')
      const t0 = Date.now()
      try {
        if (providerNeedsApiKey(p.baseURL) && !key.trim()) {
          return { ok: false, message: '缺少 API Key，请编辑后重新粘贴并保存' }
        }
        if (withImage) {
          const fg = await getFrontApp()
          const cap = await captureActiveDisplay(fg.bounds)
          if (!cap) return { ok: false, message: '截屏失败' }
          const v = await analyzeFrame({
            provider: p,
            promise: '测试',
            ctx: { appName: fg.appName, windowTitles: fg.windowTitles },
            jpegBase64: cap.jpeg.toString('base64'),
            apiKey: key,
            timeoutMs: 30000
          })
          return { ok: true, message: ('视觉OK · ' + v.level + ' · ' + v.reasoning).slice(0, 60), latencyMs: Date.now() - t0 }
        }
        const retryableStatus = [408, 429, 500, 502, 503, 504]
        let ok = false
        let lastStatus = 0
        let lastMessage = ''
        for (let i = 0; i < 3; i++) {
          try {
            const res = await fetch(chatCompletionsUrl(p.baseURL), {
              method: 'POST',
              headers: jsonHeaders(key),
              body: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
              signal: AbortSignal.timeout(15000)
            })
            lastStatus = res.status
            if (res.ok) { ok = true; break }
            lastMessage = await httpErrorMessage('HTTP', res)
            if (!retryableStatus.includes(res.status)) break
          } catch (e) {
            if (i >= 2) throw e
          }
          await new Promise((r) => setTimeout(r, 600 * (i + 1)))
        }
        if (!ok) return { ok: false, message: lastMessage || 'HTTP ' + lastStatus }
        return { ok: true, message: '连通 OK', latencyMs: Date.now() - t0 }
      } catch (e) {
        const msg = e instanceof Error ? e.message : '失败'
        return { ok: false, message: msg }
      }
    }
  )
  ipcMain.handle('validate-promise', async (_e, promise: string) => {
    const provider = listProviders().find((p) => p.id === getSelectedId()) ?? listProviders()[0]
    if (!provider) return { ok: true, suggestion: '' }
    const key = loadKey(provider.id) ?? ''
    const model = provider.summaryModel || provider.model
    if (providerNeedsApiKey(provider.baseURL) && !key.trim()) return { offline: true, ok: true, suggestion: '' }
    try {
      const res = await fetch(chatCompletionsUrl(provider.baseURL), {
        method: 'POST',
        headers: jsonHeaders(key),
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: '你在帮用户把"专注目标"说得更具体可执行。只返回一个 JSON：{"ok":true或false,"suggestion":"若目标够具体则 ok=true、suggestion 空字符串；若偏笼统则 ok=false、suggestion 写一句温和的反问引导用户细化（例：请问您具体关注哪些类型？是否有特定功能点要重点做？）"}。只输出 JSON。' },
            { role: 'user', content: String(promise) }
          ],
          temperature: 0.3
        }),
        signal: AbortSignal.timeout(8000)
      })
      if (!res.ok) return { offline: true, ok: true, suggestion: '' }
      const j = await res.json()
      const parsed = extractFirstJsonObject(j?.choices?.[0]?.message?.content ?? '')
      if (!parsed) return { ok: true, suggestion: '' }
      return { ok: parsed.ok !== false, suggestion: typeof parsed.suggestion === 'string' ? parsed.suggestion : '' }
    } catch {
      return { offline: true, ok: true, suggestion: '' }
    }
  })
  ipcMain.on('open-logs-dir', () => {
    void shell.openPath(join(app.getPath('userData'), 'Screenshots'))
  })
  ipcMain.on('capsule-hover', (_e, expanded: boolean) => setCapsuleHoverExpanded(Boolean(expanded)))
  ipcMain.on('enter-study', (_e, on: boolean) => setStudyFullscreen(Boolean(on)))
  ipcMain.handle('study-checkin', (_e, s: StudySessionInput) => {
    try {
      const studied = Math.max(0, Math.floor(s?.studiedSec || 0))
      if (studied < 60) return // ignore trivially short sessions
      const dao = getDao()
      const now = Date.now()
      const localId = dao.recordStudy({
        promise: (s.goal || '自习').slice(0, 200),
        plannedDuration: Math.max(0, Math.floor(s.plannedSec || 0)),
        actualDuration: studied,
        startedAt: s.startedAt || now - studied * 1000,
        endedAt: now,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        summary: `${s.sceneName || '自习'} · ${s.pomodoros || 1} 段番茄 · ${Math.round(studied / 60)} 分钟`
      })
      const prev = (dao.getStreak() as Streak | undefined) ?? emptyStreak()
      const midnight = new Date()
      midnight.setHours(0, 0, 0, 0)
      dao.saveStreak(applySession(prev, midnight.getTime(), studied))
      // immersive study time is all focus — push to the cloud DO (fire-and-forget).
      // reuse local id so this study row maps back to its local record on the same machine.
      const fs = buildFromStudy({
        id: localId,
        device: deviceId(),
        goal: (s.goal || '自习').slice(0, 200),
        startMs: s.startedAt || now - studied * 1000,
        endMs: now,
        studiedSec: studied
      })
      void appendSession(fs)
    } catch {
      /* ignore */
    }
  })
  ipcMain.on('open-capture', () => openCaptureWindow())
  ipcMain.on('capture-close', () => closeCaptureWindow())
  ipcMain.handle('get-projects', () => listProjects())
  ipcMain.handle('capture-add', async (_e, raw: string, imageDataUrl?: string): Promise<InboxItem | null> => {
    try {
      const id = randomUUID()
      const now = Date.now()
      let imagePath: string | null = null
      if (imageDataUrl && imageDataUrl.includes(',')) {
        try {
          const dir = join(app.getPath('userData'), 'InboxImages')
          mkdirSync(dir, { recursive: true })
          imagePath = join(dir, id + '.png')
          writeFileSync(imagePath, Buffer.from(imageDataUrl.split(',')[1], 'base64'))
        } catch { imagePath = null }
      }
      const provider = listProviders().find((p) => p.id === getSelectedId()) ?? listProviders()[0]
      const apiKey = provider ? (loadKey(provider.id) ?? '') : ''
      const aiEnabled = Boolean(getSetting('capture.aiDraft')) && !!provider
      const stub = { id: '', nickname: '', family: 'openaiCompatible' as const, baseURL: '', model: '', enabled: false }
      const { draft, aiNote } = await draftTask({ raw, imageBase64: imageDataUrl, provider: provider ?? stub, apiKey, aiEnabled })
      getDao().addInbox({ id, raw, imagePath, draft: JSON.stringify(draft), aiNote, createdAt: now })
      getMainWindow()?.webContents.send('inbox-changed')
      return { id, raw, imagePath, draft, status: 'pending', createdAt: now, aiNote }
    } catch (e) {
      console.error('[capture-add]', e)
      return null
    }
  })
  ipcMain.handle('inbox-list', (): InboxItem[] => {
    return (getDao().listInbox() as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id), raw: String(r.raw), imagePath: (r.imagePath as string) ?? null,
      draft: JSON.parse(String(r.draft)) as TaskDraft, status: r.status as InboxItem['status'],
      createdAt: Number(r.createdAt), writtenPath: (r.writtenPath as string) ?? undefined, aiNote: (r.aiNote as string) ?? ''
    }))
  })
  ipcMain.handle('inbox-update', (_e, id: string, draft: TaskDraft) => getDao().updateInboxDraft(id, JSON.stringify(draft)))
  ipcMain.handle('inbox-delete', (_e, id: string) => getDao().deleteInbox(id))
  ipcMain.handle('inbox-confirm', (_e, id: string): { ok: boolean; path?: string; error?: string } => {
    const row = getDao().getInbox(id) as Record<string, unknown> | undefined
    if (!row) return { ok: false, error: '找不到该条目' }
    const draft = JSON.parse(String(row.draft)) as TaskDraft
    let res: { ok: boolean; path?: string; error?: string }
    if (draft.mode === 'append' && draft.targetPath) res = appendTask(draft.targetPath, draft.body || draft.title)
    else if (draft.mode === 'rewrite' && draft.targetPath) res = rewriteTask(draft.targetPath, draft)
    else res = writeTask(draft)
    if (res.ok && res.path) getDao().setInboxWritten(id, res.path)
    getMainWindow()?.webContents.send('inbox-changed')
    return res
  })
  ipcMain.on('overlay-im-back', () => overlayImBack())
  ipcMain.on('overlay-suppress', () => overlaySuppress())
  ipcMain.on('overlay-interactive', (_e, on: boolean) => setOverlayInteractive(Boolean(on)))

  // Live-refresh the history/streak view when any device (this pc or the phone) appends a session.
  // The DO broadcasts focus_added to all subscribers including the one that POSTed, so this also
  // covers "the session I just finished now shows up" without blocking the review screen.
  subscribe(() => {
    invalidateFocusCache()
    try {
      getMainWindow()?.webContents.send('focus-updated')
    } catch {
      /* window may be gone */
    }
  })
}
