import { ipcMain, shell, app } from 'electron'
import { join } from 'path'
import { startSession, stopSession, overlayImBack, overlaySuppress, sessionState } from './core/session'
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
import { setCapsuleHoverExpanded, hideCapsule } from './windows/capsuleWindow'
import { setOverlayInteractive } from './windows/overlayWindow'
import { openCaptureWindow, closeCaptureWindow } from './windows/captureWindow'
import { draftTask } from './core/ai/draftTask'
import { scanApps } from './core/declutter'
import { declutterRank, rankTabs } from './core/ai/declutterRank'
import { freezePids, gracefulClose, resumeAllFrozen } from './core/procControl'
import { listTabs, closeTab, isConnected, connectBrowser } from './core/browserTabs'
import { totalmem, freemem } from 'os'
import type { DeclutterAction } from '../shared/types'
import { writeTask, appendTask, rewriteTask, listProjects, getTodayTasks, listOpenTasks, completeTask, reopenTask } from './core/vaultTasks'
import { getSetting } from './core/settings'
import { randomUUID } from 'crypto'
import { mkdirSync, writeFileSync } from 'fs'
import type { TaskDraft, InboxItem } from '../shared/types'
import { applyAutostart } from './tray'
import { getMainWindow } from './windows/mainWindow'
import type { AIProvider, ProviderTestResult } from '../shared/types'

export function registerIpc(): void {
  ipcMain.handle('start-session', (_e, promise: string, durationSec: number, project?: string, taskPath?: string) =>
    startSession(promise, durationSec, project, taskPath)
  )
  ipcMain.handle('stop-session', () => stopSession('manual'))
  // History + per-session detail read the LOCAL db (rich per-frame records + screenshots).
  ipcMain.handle('get-history', () => getDao().listSessions(100))
  ipcMain.handle('get-session', (_e, id: string) => {
    const dao = getDao()
    const local = dao.getSession(id)
    if (local) return { session: local, records: dao.getRecords(id) }
    return null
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
  ipcMain.on('open-capture', () => openCaptureWindow())
  ipcMain.on('capture-close', () => closeCaptureWindow())
  ipcMain.handle('get-projects', () => listProjects())
  ipcMain.handle('get-today-tasks', () => getTodayTasks())
  ipcMain.handle('get-task-suggest', () => listOpenTasks().slice(0, 500))
  // main window re-syncs to this after being closed & reopened; when no session is live we also
  // defensively hide any stray capsule left over from an earlier session (self-heals a stuck bar).
  ipcMain.handle('get-session-state', () => {
    const s = sessionState()
    if (!s.running) { try { hideCapsule() } catch { /* ignore */ } }
    return s
  })
  ipcMain.handle('complete-task', (_e, path: string) => completeTask(path))
  ipcMain.handle('reopen-task', (_e, path: string) => reopenTask(path))
  ipcMain.handle('classify-promise', async (_e, promise: string) => {
    const p = String(promise || '').trim()
    if (!p) return { project: '', taskTitle: '', taskPath: '' }
    const provider = listProviders().find((pr) => pr.id === getSelectedId()) ?? listProviders()[0]
    const aiEnabled = !!provider && Boolean(getSetting('capture.aiDraft'))
    if (!aiEnabled || !provider) return { project: '', taskTitle: '', taskPath: '' }
    const apiKey = loadKey(provider.id) ?? ''
    const { draft } = await draftTask({ raw: p, provider, apiKey, aiEnabled })
    return { project: draft.project || '', taskTitle: draft.targetTitle || '', taskPath: draft.targetPath || '' }
  })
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
  ipcMain.handle('mem-percent', () => { const t = totalmem(); const f = freemem(); return t ? Math.round(((t - f) / t) * 100) : 0 })
  ipcMain.handle('declutter-scan', async (_e, promise: string) => {
    const p = String(promise || '')
    const provider = listProviders().find((pr) => pr.id === getSelectedId()) ?? listProviders()[0]
    const apiKey = provider ? (loadKey(provider.id) ?? '') : ''
    const aiEnabled = !!provider && Boolean(getSetting('capture.aiDraft'))
    const stub = { id: '', nickname: '', family: 'openaiCompatible' as const, baseURL: '', model: '', enabled: false }
    const prov = provider ?? stub
    const [apps, rawTabs] = await Promise.all([scanApps(), listTabs()])
    const tabConnected = rawTabs !== null
    const [rankedApps, tabs] = await Promise.all([
      declutterRank({ apps, promise: p, provider: prov, apiKey, aiEnabled }),
      rawTabs && rawTabs.length ? rankTabs({ tabs: rawTabs, promise: p, provider: prov, apiKey, aiEnabled }) : Promise.resolve([])
    ])
    return { apps: rankedApps, tabConnected, tabs }
  })
  ipcMain.handle('declutter-apply', (_e, items: { pids: number[]; action: DeclutterAction }[]) => {
    let frozen = 0, closed = 0, freedMB = 0
    for (const it of items || []) {
      if (it.action === 'freeze') { const r = freezePids(it.pids); frozen += r.frozen; freedMB += r.freedMB }
      else if (it.action === 'close') { gracefulClose(it.pids); closed++ }
    }
    return { frozen, closed, freedMB }
  })
  ipcMain.handle('declutter-restore', () => resumeAllFrozen())
  ipcMain.handle('tabs-connected', () => isConnected())
  ipcMain.handle('tabs-list', async () => (await listTabs()) ?? [])
  ipcMain.handle('tabs-close', async (_e, ids: string[]) => { let n = 0; for (const id of ids || []) { if (await closeTab(id)) n++ } return n })
  ipcMain.handle('tabs-connect', () => connectBrowser())
  ipcMain.on('overlay-im-back', () => overlayImBack())
  ipcMain.on('overlay-suppress', () => overlaySuppress())
  ipcMain.on('overlay-interactive', (_e, on: boolean) => setOverlayInteractive(Boolean(on)))
}
