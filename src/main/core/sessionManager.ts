import type { Level } from '../../shared/types'

export interface AlertCfg {
  distractIntervalEnabled: boolean; distractIntervalSec: number; overlayEnabled: boolean; soundEnabled: boolean
  idleEnabled: boolean; idleAlertThresholdSec: number; idleRepeatSec: number
  wanderingEnabled: boolean; wanderingThresholdSec: number; wanderingIntervalSec: number
}
export const defaultAlertCfg = (): AlertCfg => ({
  distractIntervalEnabled: true, distractIntervalSec: 30, overlayEnabled: true, soundEnabled: true,
  idleEnabled: true, idleAlertThresholdSec: 120, idleRepeatSec: 30,
  wanderingEnabled: true, wanderingThresholdSec: 120, wanderingIntervalSec: 60,
})

export interface AlertState {
  level: Level | null
  distractCooldownUntil: number | null
  lastDistractReminder: string
  distractAlertCount: number
  distractSuppressedInStreak: boolean
  idleStreakStartedAt: number | null; idleNextSoundAt: number | null
  wanderingStreakStartedAt: number | null; wanderingNextAlertAt: number | null
}
export const initAlertState = (): AlertState => ({
  level: null, distractCooldownUntil: null, lastDistractReminder: '', distractAlertCount: 0,
  distractSuppressedInStreak: false, idleStreakStartedAt: null, idleNextSoundAt: null,
  wanderingStreakStartedAt: null, wanderingNextAlertAt: null,
})

export type Effect =
  | { type: 'capsule'; mode: Level; flash?: boolean; expandMs?: number; reminder?: string }
  | { type: 'sound'; cue: 'distract' | 'idle' }
  | { type: 'overlay'; show: true; alertCount: number; allowSuppress: boolean; reminder: string }
  | { type: 'notification'; title: string; body: string }

export function closeOverlay(s: AlertState, now: number, cfg: AlertCfg): AlertState {
  return { ...s, distractCooldownUntil: now + cfg.distractIntervalSec * 1000 }
}
export function suppressDistract(s: AlertState): AlertState { return { ...s, distractSuppressedInStreak: true } }

export function onVerdict(prev: AlertState, level: Level, reminderText: string, now: number, cfg: AlertCfg): { state: AlertState; effects: Effect[] } {
  let s: AlertState = { ...prev }
  const effects: Effect[] = []
  const changed = prev.level !== level
  if (changed) {
    if (prev.level === 'distracted') { s.distractCooldownUntil = null; s.lastDistractReminder = ''; s.distractAlertCount = 0; s.distractSuppressedInStreak = false }
    if (prev.level === 'wandering') { s.wanderingStreakStartedAt = null; s.wanderingNextAlertAt = null }
    if (prev.level === 'idle') { s.idleStreakStartedAt = null; s.idleNextSoundAt = null }
  }
  s.level = level

  if (level === 'fully') { effects.push({ type: 'capsule', mode: 'fully' }) }

  if (level === 'wandering') {
    if (s.wanderingStreakStartedAt === null) s.wanderingStreakStartedAt = now
    let flash = false
    if (cfg.wanderingEnabled) {
      const elapsed = now - s.wanderingStreakStartedAt
      if (s.wanderingNextAlertAt === null && elapsed >= cfg.wanderingThresholdSec * 1000) { flash = true; s.wanderingNextAlertAt = now + cfg.wanderingIntervalSec * 1000 }
      else if (s.wanderingNextAlertAt !== null && now >= s.wanderingNextAlertAt) { flash = true; s.wanderingNextAlertAt = now + cfg.wanderingIntervalSec * 1000 }
    }
    effects.push({ type: 'capsule', mode: 'wandering', flash, expandMs: flash ? 12000 : undefined })
  }

  if (level === 'idle') {
    if (s.idleStreakStartedAt === null) s.idleStreakStartedAt = now
    let flash = false
    if (cfg.idleEnabled) {
      const elapsed = now - s.idleStreakStartedAt
      if (s.idleNextSoundAt === null && elapsed >= cfg.idleAlertThresholdSec * 1000) { flash = true; if (cfg.soundEnabled) effects.push({ type: 'sound', cue: 'idle' }); s.idleNextSoundAt = now + cfg.idleRepeatSec * 1000 }
      else if (s.idleNextSoundAt !== null && now >= s.idleNextSoundAt) { flash = true; if (cfg.soundEnabled) effects.push({ type: 'sound', cue: 'idle' }); s.idleNextSoundAt = now + cfg.idleRepeatSec * 1000 }
    }
    effects.push({ type: 'capsule', mode: 'idle', flash, expandMs: Number.POSITIVE_INFINITY })
  }

  if (level === 'distracted') {
    if (reminderText) s.lastDistractReminder = reminderText
    const r = s.lastDistractReminder
    const firstThisStreak = changed
    const fire = () => {
      s.distractAlertCount += 1
      if (cfg.soundEnabled) effects.push({ type: 'sound', cue: 'distract' })
      effects.push({ type: 'notification', title: 'Vigil · 拉你回来一下', body: r })
      if (cfg.overlayEnabled) effects.push({ type: 'overlay', show: true, alertCount: s.distractAlertCount, allowSuppress: s.distractAlertCount >= 3, reminder: r })
      effects.push({ type: 'capsule', mode: 'distracted', flash: true, expandMs: 18000, reminder: r })
      s.distractCooldownUntil = Number.POSITIVE_INFINITY
    }
    if (firstThisStreak) { fire() }
    else if (!s.distractSuppressedInStreak && cfg.distractIntervalEnabled && s.distractCooldownUntil !== null && s.distractCooldownUntil !== Number.POSITIVE_INFINITY && now >= s.distractCooldownUntil) { fire() }
    else { effects.push({ type: 'capsule', mode: 'distracted', reminder: r }) }
  }
  return { state: s, effects }
}
