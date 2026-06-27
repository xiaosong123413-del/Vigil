import { app } from 'electron'
import { appendFileSync } from 'fs'
import { join } from 'path'
import { startLoop, type LoopHandle } from './captureLoop'
import { summarizeSession } from './ai/openaiCompatible'
import { getDao } from './database'
import { listProviders, getSelectedId, loadKey } from './secrets'
import { getSetting } from './settings'
import { applySession, emptyStreak, type Streak } from './streak'
import { createCapsuleWindow, showCapsule, hideCapsule } from '../windows/capsuleWindow'
import { getMainWindow } from '../windows/mainWindow'
import { hideOverlayWindow } from './reminders'
import { closeOverlay, defaultAlertCfg, suppressDistract } from './sessionManager'
import { clearTaskbar } from '../windows/taskbar'
import { resumeAllFrozen } from './procControl'
import { ensureOllama } from './ollama'
import { setLastPromise } from './appstate'
import type { ReviewResult, SessionPhase } from '../../shared/types'

let loop: LoopHandle | null = null
let current: { id: string; promise: string; startedAt: number; plannedSec: number } | null = null
// guards against re-entrant startSession (double-click / rapid IPC) creating two loops + two timers,
// which would make the capsule countdown jump between the two sessions' remaining time.
let starting = false

function emitPhase(phase: SessionPhase, payload?: ReviewResult): void {
  getMainWindow()?.webContents.send('session-phase', phase, payload)
}

function logErr(stage: string, e: unknown): void {
  const msg = e instanceof Error ? (e.stack ?? e.message) : String(e)
  console.error('[stopSession]', stage, msg)
  try {
    appendFileSync(join(app.getPath('userData'), 'vigil-error.log'), `${new Date().toISOString()} ${stage}: ${msg}\n`)
  } catch {
    /* ignore */
  }
}

// Always-on breadcrumb so we can see exactly how far stopSession got, even when nothing throws.
function trace(stage: string): void {
  try {
    appendFileSync(join(app.getPath('userData'), 'vigil-error.log'), `${new Date().toISOString()} TRACE ${stage}\n`)
  } catch {
    /* ignore */
  }
}

export async function startSession(promise: string, durationSec: number, project = '', taskPath = ''): Promise<void> {
  if (loop || starting) return
  starting = true
  try {
    const providers = listProviders()
    const selId = getSelectedId()
    const provider = providers.find(p => p.id === selId) ?? providers[0]
    if (!provider) {
      getMainWindow()?.webContents.send('session-phase', 'idle')
      throw new Error('no provider configured')
    }
    const apiKey = loadKey(provider.id) ?? ''
    await ensureOllama(provider.baseURL)
    const dao = getDao()
    const startedAt = Date.now()
    const id = dao.createSession({
      promise,
      plannedDuration: durationSec,
      startedAt,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      project,
      taskPath
    })
    current = { id, promise, startedAt, plannedSec: durationSec }
    setLastPromise(promise, Math.round(durationSec / 60))
    createCapsuleWindow()
    showCapsule()
    const lang = getSetting('general.responseLanguage') as string
    loop = startLoop({ sessionId: id, promise, provider, apiKey, plannedSec: durationSec, startedAt, lang })
    loop.onTimeUp(() => { void stopSession('time-up') })
    emitPhase('running')
  } finally {
    starting = false
  }
}

export async function stopSession(reason = 'manual'): Promise<void> {
  if (!loop || !current) return
  const { buckets, notes, elapsedSec } = loop.stop()
  loop = null
  const { id, promise } = current
  current = null
  emitPhase('analyzing')
  trace('analyzing-emitted')
  const total = buckets.fully + buckets.wandering + buckets.distracted + buckets.idle || 1
  const ratios = {
    fully: buckets.fully / total,
    wandering: buckets.wandering / total,
    distracted: buckets.distracted / total,
    idle: buckets.idle / total
  }
  let summary = ''
  try {
    // window cleanup must never block the review — guard each call
    try { hideOverlayWindow() } catch (e) { logErr('hideOverlay', e) }
    try { hideCapsule() } catch (e) { logErr('hideCapsule', e) }
    try { clearTaskbar() } catch (e) { logErr('clearTaskbar', e) }
    try { resumeAllFrozen() } catch (e) { logErr('resumeFrozen', e) }
    trace('windows-hidden')

    try {
      const providers = listProviders()
      const provider = providers.find((p) => p.id === getSelectedId()) ?? providers[0]
      if (provider) {
        const model = provider.summaryModel || provider.model
        // digest of what actually happened this session, so the review can be specific not generic
        let activities: string[] = []
        try {
          const LBL: Record<string, string> = { fully: '专注', wandering: '走神', distracted: '分心', idle: '闲置' }
          const recs = getDao().getRecords(id) as Array<{ level: string; reasoning: string; frontAppName: string; fromAI: number }>
          activities = recs
            .filter((r) => r.fromAI && (r.reasoning || '').trim())
            .map((r) => `[${LBL[r.level] ?? r.level}] ${r.reasoning}${r.frontAppName ? ' · ' + r.frontAppName : ''}`)
        } catch (e) { logErr('activities', e) }
        trace('summarize-begin ' + model + ' acts=' + activities.length)
        const work = summarizeSession({
          provider: { ...provider, model },
          promise,
          sessionSeconds: elapsedSec,
          buckets,
          notes,
          activities,
          apiKey: loadKey(provider.id) ?? '',
          lang: getSetting('general.responseLanguage') as string
        }).catch((e) => {
          logErr('summarize', e)
          return ''
        })
        // hard cap so the review never hangs even if the request stalls
        const cap = new Promise<string>((r) => setTimeout(() => r(''), 30000))
        summary = await Promise.race([work, cap])
        trace('summarize-done len=' + summary.length)
      }
    } catch (e) {
      logErr('summary-block', e)
    }

    try {
      getDao().endSession(id, {
        actualDuration: elapsedSec,
        endedAt: Date.now(),
        ratios,
        summary,
        stopReason: reason,
        status: 'completed'
      })
      trace('endSession-done')
    } catch (e) {
      logErr('endSession', e)
    }

    try {
      const dao = getDao()
      const prev = (dao.getStreak() as Streak | undefined) ?? emptyStreak()
      const midnight = new Date()
      midnight.setHours(0, 0, 0, 0)
      dao.saveStreak(applySession(prev, midnight.getTime(), elapsedSec))
      trace('streak-done')
    } catch (e) {
      logErr('streak', e)
    }

  } finally {
    // ALWAYS leave the analyzing screen — even if everything above failed
    emitPhase('completed', { sessionId: id, ratios, summary, actualDuration: elapsedSec })
    trace('completed-emitted')
  }
}

/**
 * Snapshot of the live session for the main window to re-sync after it was closed & reopened
 * (the renderer remounts at idle and would otherwise show "home" while a session is still running).
 */
export function sessionState(): { running: boolean; promise: string; remainingSec: number; plannedSec: number } {
  if (!loop || !current) return { running: false, promise: '', remainingSec: 0, plannedSec: 0 }
  const elapsed = Math.floor((Date.now() - current.startedAt) / 1000)
  return { running: true, promise: current.promise, remainingSec: Math.max(0, current.plannedSec - elapsed), plannedSec: current.plannedSec }
}

export function overlayImBack(): void {
  if (loop) loop.setAlertState(closeOverlay(loop.alertStateRef(), Date.now(), defaultAlertCfg()))
  hideOverlayWindow()
}

export function overlaySuppress(): void {
  if (loop) loop.setAlertState(suppressDistract(loop.alertStateRef()))
  hideOverlayWindow()
}
