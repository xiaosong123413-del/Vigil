// focusMap.ts — pure mapping between Vigil's local session shape and the canonical FocusSession
// contract (see bujo-realtime/src/focus-session.js). No Electron / IO imports so it stays unit-testable.
//
// Canonical four buckets (口径与手机端一致): focus 专注 / wander 走神 / distracted 分心 / away 离开.
// Vigil's local levels map straight across: fully→focus, wandering→wander, distracted→distracted, idle→away.

import { randomUUID } from 'crypto'
import type { SessionRow } from '../../shared/types'

export const FOCUS_SCHEMA_VERSION = 1

export type FocusSource = 'phone-cam' | 'pc-screen'
export type FocusEndedReason = 'manual' | 'timeout'

/** Canonical cross-device focus-session record. Mirrors bujo-realtime's validateFocusSession exactly. */
export interface FocusSession {
  schemaVersion: number
  id: string
  source: FocusSource
  device: string
  goal: string
  startMs: number
  endMs: number
  durationMin: number
  focusSec: number
  wanderSec: number
  distractedSec: number
  awaySec: number
  score: number
  samples: number
  endedReason: FocusEndedReason
}

export interface VigilBuckets {
  fully: number
  wandering: number
  distracted: number
  idle: number
}

export interface BuildFromBucketsOpts {
  device: string
  goal: string
  startMs: number
  endMs: number
  buckets: VigilBuckets
  elapsedSec: number
  samples: number
  /** Vigil's stopReason; 'time-up' → 'timeout', anything else → 'manual'. */
  endedReason: string
  /** Reuse the local vigil.db session id so the history row maps back to its local record timeline. */
  id?: string
}

export interface BuildFromStudyOpts {
  device: string
  goal: string
  startMs: number
  endMs: number
  studiedSec: number
  /** Reuse the local vigil.db session id (see BuildFromBucketsOpts.id). */
  id?: string
}

/** focus / (focus + wander + distracted) * 100; away excluded from denominator; 0 when denom is 0. */
export function focusScore(focusSec: number, wanderSec: number, distractedSec: number): number {
  const denom = focusSec + wanderSec + distractedSec
  if (denom <= 0) return 0
  return Math.round((focusSec / denom) * 100)
}

function normalizeReason(reason: string): FocusEndedReason {
  return reason === 'time-up' || reason === 'timeout' ? 'timeout' : 'manual'
}

/** Build a FocusSession from an AI-watched (focus) session's accumulated buckets. */
export function buildFromBuckets(opts: BuildFromBucketsOpts): FocusSession {
  const focusSec = Math.round(opts.buckets.fully)
  const wanderSec = Math.round(opts.buckets.wandering)
  const distractedSec = Math.round(opts.buckets.distracted)
  const awaySec = Math.round(opts.buckets.idle)
  return {
    schemaVersion: FOCUS_SCHEMA_VERSION,
    id: opts.id || randomUUID(),
    source: 'pc-screen',
    device: opts.device,
    goal: opts.goal,
    startMs: opts.startMs,
    endMs: opts.endMs,
    durationMin: Math.round(opts.elapsedSec / 60),
    focusSec,
    wanderSec,
    distractedSec,
    awaySec,
    score: focusScore(focusSec, wanderSec, distractedSec),
    samples: Math.max(0, Math.round(opts.samples)),
    endedReason: normalizeReason(opts.endedReason)
  }
}

/** Build a FocusSession from an immersive study session — all studied time counts as focus. */
export function buildFromStudy(opts: BuildFromStudyOpts): FocusSession {
  const focusSec = Math.max(0, Math.round(opts.studiedSec))
  return {
    schemaVersion: FOCUS_SCHEMA_VERSION,
    id: opts.id || randomUUID(),
    source: 'pc-screen',
    device: opts.device,
    goal: opts.goal,
    startMs: opts.startMs,
    endMs: opts.endMs,
    durationMin: Math.round(focusSec / 60),
    focusSec,
    wanderSec: 0,
    distractedSec: 0,
    awaySec: 0,
    score: focusScore(focusSec, 0, 0),
    samples: 0,
    endedReason: 'manual'
  }
}

/**
 * Map a DO FocusSession into the renderer's SessionRow shape so the existing history UI renders
 * unchanged. `kind`: 'phone' for phone-cam (so the UI can show a device marker), 'focus' for pc-screen.
 */
export function focusToSessionRow(fs: FocusSession): SessionRow {
  // defensive: tolerate a malformed DO record (missing/NaN numbers) without poisoning the UI with NaN.
  const num = (v: unknown): number => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  const focusSec = num(fs.focusSec)
  const wanderSec = num(fs.wanderSec)
  const distractedSec = num(fs.distractedSec)
  const awaySec = num(fs.awaySec)
  const total = focusSec + wanderSec + distractedSec + awaySec
  const r = (n: number): number => (total > 0 ? n / total : 0)
  return {
    id: String(fs.id ?? ''),
    promise: typeof fs.goal === 'string' ? fs.goal : '',
    plannedDuration: num(fs.durationMin) * 60,
    actualDuration: total,
    status: 'completed',
    startedAt: num(fs.startMs),
    endedAt: num(fs.endMs),
    fullyRatio: r(focusSec),
    wanderingRatio: r(wanderSec),
    distractedRatio: r(distractedSec),
    idleRatio: r(awaySec),
    summary: null,
    kind: fs.source === 'phone-cam' ? 'phone' : 'focus'
  }
}

const DAY = 86400000

export interface ComputedStreak {
  currentStreak: number
  longestStreak: number
  currentStreakStart: number | null
  lastActiveDate: number | null
}

function localMidnight(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * Recompute streak from the merged DO session list (phone + pc). A day counts as active if any
 * single session that day has ≥300s focus. Mirrors streak.ts's ≥300s threshold and consecutive-day
 * rule, but derived purely from the session list so DO stays the single source of truth.
 */
export function streakFromSessions(sessions: FocusSession[]): ComputedStreak {
  const activeDays = new Set<number>()
  for (const s of sessions) {
    if (s.focusSec >= 300) activeDays.add(localMidnight(s.startMs))
  }
  if (activeDays.size === 0) {
    return { currentStreak: 0, longestStreak: 0, currentStreakStart: null, lastActiveDate: null }
  }
  const days = [...activeDays].sort((a, b) => a - b)
  let longest = 1
  let run = 1
  let runStart = days[0]
  let bestRunStart = days[0]
  for (let i = 1; i < days.length; i++) {
    if (days[i] - days[i - 1] === DAY) {
      run++
    } else {
      run = 1
      runStart = days[i]
    }
    if (run > longest) {
      longest = run
      bestRunStart = runStart
    }
  }
  // current streak = trailing consecutive run ending at the most recent active day
  let current = 1
  let currentStart = days[days.length - 1]
  for (let i = days.length - 1; i > 0; i--) {
    if (days[i] - days[i - 1] === DAY) {
      current++
      currentStart = days[i - 1]
    } else {
      break
    }
  }
  const lastActiveDate = days[days.length - 1]
  return {
    currentStreak: current,
    longestStreak: Math.max(longest, current),
    currentStreakStart: currentStart,
    lastActiveDate
  }
}
