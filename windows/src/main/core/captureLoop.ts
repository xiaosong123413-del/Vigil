import { decide } from './captureDecision'
import { captureActiveDisplay } from './screenCapture'
import { hamming, toHex } from './dhash'
import { idleSeconds } from './idle'
import { getFrontApp } from './frontApp'
import { analyzeFrame } from './ai/openaiCompatible'
import { initAlertState, onVerdict, type AlertState, type AlertCfg } from './sessionManager'
import { applyEffects, pushCapsule } from './reminders'
import { getSetting } from './settings'
import type { Level, AIProvider, SessionPhase, SessionTick } from '../../shared/types'
import { getDao } from './database'
import { saveScreenshot } from './persistence/screenshots'
import { logPrompt, logDiagnostic } from './debugSink'
import { getMainWindow } from '../windows/mainWindow'
import { updateTaskbar } from '../windows/taskbar'

export interface LoopCtx {
  sessionId: string
  promise: string
  provider: AIProvider
  apiKey: string
  plannedSec: number
  startedAt: number
  lang: string
}

export interface LoopHandle {
  stop: () => { buckets: { fully: number; wandering: number; distracted: number; idle: number }; notes: string[]; elapsedSec: number }
  alertStateRef: () => AlertState
  setAlertState: (s: AlertState) => void
  onTimeUp: (cb: () => void) => void
}

function alertCfgFromSettings(): AlertCfg {
  return {
    distractIntervalEnabled: getSetting('alert.distract.intervalEnabled') as boolean,
    distractIntervalSec: getSetting('alert.distract.intervalSec') as number,
    overlayEnabled: getSetting('overlay.enabled') as boolean,
    soundEnabled: getSetting('sound.enabled') as boolean,
    idleEnabled: getSetting('alert.idle.enabled') as boolean,
    idleAlertThresholdSec: getSetting('alert.idle.thresholdSec') as number,
    idleRepeatSec: getSetting('alert.idle.repeatSec') as number,
    wanderingEnabled: getSetting('alert.wandering.enabled') as boolean,
    wanderingThresholdSec: getSetting('alert.wandering.thresholdSec') as number,
    wanderingIntervalSec: getSetting('alert.wandering.intervalSec') as number
  }
}

export function startLoop(ctx: LoopCtx): LoopHandle {
  const dao = getDao()
  const cfg = alertCfgFromSettings()
  const captureCfg = {
    idleThresholdSec: getSetting('capture.idleThresholdSec') as number,
    maxAIIntervalSec: getSetting('capture.maxAIIntervalSec') as number,
    dhashThreshold: getSetting('capture.dhashThreshold') as number
  }
  const TICK_MS = Math.max(2, Number(getSetting('capture.tickSec')) || 5) * 1000
  let alert: AlertState = initAlertState()
  let aiBusy = false
  let pendingTickWanted = false
  let prevHash: bigint | null = null
  let prevJpeg: Buffer | null = null // last AI-judged frame, fed alongside the current one for change-aware reasoning
  let lastAIat = 0
  let lastLevel: Level = 'fully'
  let lastReminder = ''
  let lastReasoning = ''
  let lastFrontApp = ''
  let lastWindowTitle = ''
  let lastDhash: number | null = null
  let lastLatency: number | null = null
  let lastAnalyzedAt: number | null = null
  let lastError = ''
  let lastReused = false
  const buckets: { fully: number; wandering: number; distracted: number; idle: number } = {
    fully: 0, wandering: 0, distracted: 0, idle: 0
  }
  const notes: string[] = []
  let timeUpCb: (() => void) | null = null

  // ---- trajectory context: fed back into each frame's prompt so reasoning can consider history ----
  const contextMode = String(getSetting('capture.contextMode') || 'recent')
  const sensitivity = String(getSetting('capture.sensitivity') || '标准')
  const LVT: Record<Level, string> = { fully: '专注', wandering: '走神', distracted: '分心', idle: '闲置' }
  type Judg = { ts: number; level: Level; reasoning: string }
  const rawRing: Judg[] = [] // last few raw AI judgments (for 'recent')
  const segments: { level: Level; reasoning: string; startTs: number; endTs: number }[] = [] // merged whole-session (for 'summary')
  function pushTrajectory(ts: number, lvl: Level, reason: string): void {
    const lastSeg = segments[segments.length - 1]
    if (lastSeg && lastSeg.level === lvl) { lastSeg.endTs = ts; if (reason) lastSeg.reasoning = reason }
    else { segments.push({ level: lvl, reasoning: reason, startTs: ts, endTs: ts }); if (segments.length > 12) segments.shift() }
    const lastRaw = rawRing[rawRing.length - 1]
    if (lvl === 'idle' && lastRaw && lastRaw.level === 'idle') return // don't flood with repeated idle
    rawRing.push({ ts, level: lvl, reasoning: reason })
    if (rawRing.length > 8) rawRing.shift()
  }
  function buildContext(): string {
    if (contextMode === 'off') return ''
    if (contextMode === 'summary') {
      if (!segments.length) return ''
      return segments.slice(-10).map((s) => `- [${LVT[s.level]}] ${s.reasoning}（约${Math.max(1, Math.round((s.endTs - s.startTs) / 60000))}分钟）`).join('\n')
    }
    if (!rawRing.length) return ''
    return rawRing.slice(-6).map((j) => `- [${LVT[j.level]}] ${j.reasoning}`).join('\n')
  }

  function emitTick(remainingSec: number, elapsedSec: number): void {
    const tick: SessionTick = {
      remainingSec,
      elapsedSec,
      level: lastLevel,
      reasoning: lastReasoning,
      reminder: lastReminder,
      frontApp: lastFrontApp,
      windowTitle: lastWindowTitle,
      dhashDistance: lastDhash,
      reused: lastReused,
      latencyMs: lastLatency,
      analyzedAt: lastAnalyzedAt,
      error: lastError,
      buckets: { ...buckets }
    }
    getMainWindow()?.webContents.send('session-tick', tick)
    updateTaskbar(lastLevel, elapsedSec, ctx.plannedSec)
  }

  async function tick(now: number): Promise<void> {
    const idleSec = idleSeconds()
    if (aiBusy) { pendingTickWanted = true; return }

    const fg = await getFrontApp()
    const cap = await captureActiveDisplay(fg.bounds)
    const dist = cap && prevHash !== null ? hamming(prevHash, cap.dhash) : 9999
    const d = decide({
      idleSec,
      aiBusy,
      captureOk: !!cap,
      dhashDistance: dist,
      msSinceLastAI: now - lastAIat,
      cfg: captureCfg
    })

    let level: Level = lastLevel
    let reminder = lastReminder

    if (d.kind === 'skippedIdle') {
      level = 'idle'
      reminder = ''
      pushTrajectory(now, 'idle', '离开电脑或无操作')
    } else if (d.kind === 'analyze' && cap) {
      aiBusy = true
      const t0 = Date.now()
      const recentContext = buildContext()
      try {
        const v = await analyzeFrame({
          provider: ctx.provider,
          promise: ctx.promise,
          ctx: { appName: fg.appName, windowTitles: fg.windowTitles },
          jpegBase64: cap.jpeg.toString('base64'),
          prevJpegBase64: prevJpeg ? prevJpeg.toString('base64') : undefined,
          apiKey: ctx.apiKey,
          lang: ctx.lang,
          recentContext,
          sensitivity
        })
        const latencyMs = Date.now() - t0
        level = v.level
        reminder = v.reminder
        lastReasoning = v.reasoning
        prevHash = cap.dhash
        prevJpeg = cap.jpeg // this judged frame becomes the "previous" for the next comparison
        lastAIat = now
        const shot = saveScreenshot(ctx.sessionId, cap.jpeg, now)
        dao.addRecord({
          sessionId: ctx.sessionId,
          level,
          reasoning: v.reasoning,
          reminder,
          fromAI: true,
          hasChanged: true,
          screenshotPath: shot,
          frontAppName: fg.appName,
          frontWindowTitles: fg.windowTitles,
          dhashHex: toHex(cap.dhash),
          dhashDistance: dist === 9999 ? null : dist,
          createdAt: now,
          latencyMs
        })
        logPrompt(ctx.sessionId, { ts: now, level, reasoning: v.reasoning, reminder, appName: fg.appName, windowTitles: fg.windowTitles, latencyMs })
        if (level === 'distracted' && reminder) {
          if (!notes.includes(reminder)) notes.push(reminder)
        }
        lastDhash = dist === 9999 ? null : dist
        lastLatency = latencyMs
        lastAnalyzedAt = now
        lastError = ''
        lastReused = false
        pushTrajectory(now, level, v.reasoning)
      } catch (e) {
        level = lastLevel
        reminder = lastReminder
        lastError = e instanceof Error ? e.message : String(e)
      } finally {
        aiBusy = false
      }
    }

    // keep the running view's foreground app current even on reuse / idle ticks
    lastFrontApp = fg.appName
    lastWindowTitle = fg.windowTitles
    if (d.kind !== 'analyze') lastReused = true

    logDiagnostic(ctx.sessionId, { ts: now, decision: d.kind, distance: dist === 9999 ? null : dist, level, app: fg.appName })

    // accumulate time bucket for this tick
    buckets[level] += TICK_MS / 1000
    lastLevel = level
    lastReminder = reminder

    const elapsed = Math.floor((now - ctx.startedAt) / 1000)
    const remainingSec = Math.max(0, ctx.plannedSec - elapsed)
    const res = onVerdict(alert, level, reminder, now, cfg)
    alert = res.state
    applyEffects(res.effects, 'running' as SessionPhase, remainingSec, ctx.promise, lastReasoning, ctx.plannedSec)
    emitTick(remainingSec, elapsed)

    if (pendingTickWanted && !aiBusy) {
      pendingTickWanted = false
      void tick(Date.now())
    }
  }

  const capTimer = setInterval(() => { void tick(Date.now()) }, TICK_MS)

  // 1s countdown for the capsule + time-up detection
  const secTimer = setInterval(() => {
    const elapsed = Math.floor((Date.now() - ctx.startedAt) / 1000)
    const remainingSec = Math.max(0, ctx.plannedSec - elapsed)
    pushCapsule({ level: lastLevel, phase: 'running', remainingSec, totalSec: ctx.plannedSec, promise: ctx.promise, reminder: lastReminder, reasoning: lastReasoning })
    emitTick(remainingSec, elapsed)
    if (remainingSec <= 0) {
      if (timeUpCb) timeUpCb()
    }
  }, 1000)

  void tick(Date.now())

  return {
    stop() {
      clearInterval(capTimer)
      clearInterval(secTimer)
      const elapsedSec = Math.floor((Date.now() - ctx.startedAt) / 1000)
      return { buckets, notes, elapsedSec }
    },
    alertStateRef: () => alert,
    setAlertState: (s) => { alert = s },
    onTimeUp: (cb) => { timeUpCb = cb }
  }
}
