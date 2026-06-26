import { Notification, app } from 'electron'
import { appendFileSync } from 'fs'
import { join } from 'path'
import type { Effect } from './sessionManager'
import type { CapsuleState, OverlayPayload, SessionPhase } from '../../shared/types'
import { getCapsule, setCapsuleExpanded, showCapsule } from '../windows/capsuleWindow'
import { createOverlayWindow, showOverlay, getOverlay, hideOverlay } from '../windows/overlayWindow'
import { playCue } from './sound'

export function applyEffects(
  effects: Effect[],
  phase: SessionPhase,
  remainingSec: number,
  promise: string,
  reasoning = '',
  totalSec = 0
): void {
  for (const e of effects) {
    if (e.type === 'sound') {
      playCue(e.cue)
    } else if (e.type === 'notification') {
      new Notification({ title: e.title, body: e.body }).show()
    } else if (e.type === 'overlay') {
      createOverlayWindow()
      showOverlay()
      const payload: OverlayPayload = {
        promise,
        reminder: e.reminder,
        alertCount: e.alertCount,
        allowSuppress: e.allowSuppress
      }
      setTimeout(() => sendOverlay(payload), 0)
      trace(`overlay-fired count=${e.alertCount}`)
    } else if (e.type === 'capsule') {
      const expanded = (e.expandMs ?? 0) > 0 || e.mode === 'idle'
      setCapsuleExpanded(expanded)
      showCapsule()
      const state: CapsuleState = {
        level: e.mode,
        phase,
        remainingSec,
        totalSec,
        promise,
        reasoning,
        reminder: e.reminder,
        flash: e.flash,
        expandMs: e.expandMs
      }
      pushCapsule(state)
    }
  }
}

export function pushCapsule(state: CapsuleState): void {
  getCapsule()?.webContents.send('capsule-state', state)
}

function trace(stage: string): void {
  try { appendFileSync(join(app.getPath('userData'), 'vigil-error.log'), `${new Date().toISOString()} TRACE ${stage}\n`) } catch { /* ignore */ }
}

function sendOverlay(p: OverlayPayload): void {
  const w = getOverlay()
  if (!w) { trace('overlay-send-skip: no window'); return }
  // if the overlay window was just created, its renderer may not have subscribed yet — wait for load,
  // otherwise the message is lost and the card never appears (which used to leave an invisible blocker)
  if (w.webContents.isLoading()) {
    trace('overlay-send-wait-load')
    w.webContents.once('did-finish-load', () => { if (!w.isDestroyed()) { w.webContents.send('overlay-show', p); trace('overlay-sent-after-load') } })
  } else {
    w.webContents.send('overlay-show', p)
    trace('overlay-sent-now')
  }
}

export function hideOverlayWindow(): void {
  getOverlay()?.webContents.send('overlay-hide')
  hideOverlay()
}
