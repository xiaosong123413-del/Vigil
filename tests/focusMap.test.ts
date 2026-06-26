import { describe, it, expect } from 'vitest'
import {
  buildFromBuckets,
  buildFromStudy,
  focusToSessionRow,
  streakFromSessions,
  FOCUS_SCHEMA_VERSION,
  type FocusSession
} from '../src/main/core/focusMap'

const baseOpts = { device: 'pc-test', goal: 'g', startMs: 1_000_000, endMs: 1_600_000 }

describe('buildFromBuckets', () => {
  it('maps four Vigil levels to the canonical four buckets (seconds, rounded)', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 300, wandering: 60, distracted: 40, idle: 20 },
      elapsedSec: 420,
      samples: 7,
      endedReason: 'manual'
    })
    expect(s.schemaVersion).toBe(FOCUS_SCHEMA_VERSION)
    expect(s.source).toBe('pc-screen')
    expect(s.focusSec).toBe(300)
    expect(s.wanderSec).toBe(60)
    expect(s.distractedSec).toBe(40)
    expect(s.awaySec).toBe(20) // idle -> away
    expect(s.samples).toBe(7)
    expect(s.endedReason).toBe('manual')
    expect(typeof s.id).toBe('string')
    expect(s.id.length).toBeGreaterThan(0)
  })

  it('score = focus / (focus + wander + distracted) * 100, away excluded from denominator', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 300, wandering: 60, distracted: 40, idle: 600 },
      elapsedSec: 1000,
      samples: 10,
      endedReason: 'manual'
    })
    // 300 / (300+60+40) = 0.75 -> 75
    expect(s.score).toBe(75)
  })

  it('score is 0 (not NaN) when denominator is zero (all away / empty)', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 0, wandering: 0, distracted: 0, idle: 120 },
      elapsedSec: 120,
      samples: 0,
      endedReason: 'manual'
    })
    expect(s.score).toBe(0)
    expect(Number.isNaN(s.score)).toBe(false)
  })

  it('durationMin is elapsed rounded to minutes', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 100, wandering: 0, distracted: 0, idle: 0 },
      elapsedSec: 150, // 2.5 min -> 3
      samples: 1,
      endedReason: 'manual'
    })
    expect(s.durationMin).toBe(3)
  })

  it("maps Vigil 'time-up' reason to canonical 'timeout'", () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 100, wandering: 0, distracted: 0, idle: 0 },
      elapsedSec: 100,
      samples: 1,
      endedReason: 'time-up'
    })
    expect(s.endedReason).toBe('timeout')
  })

  it('maps any non-time-up reason to manual', () => {
    expect(
      buildFromBuckets({ ...baseOpts, buckets: { fully: 1, wandering: 0, distracted: 0, idle: 0 }, elapsedSec: 1, samples: 1, endedReason: 'manual' }).endedReason
    ).toBe('manual')
    expect(
      buildFromBuckets({ ...baseOpts, buckets: { fully: 1, wandering: 0, distracted: 0, idle: 0 }, elapsedSec: 1, samples: 1, endedReason: 'whatever' }).endedReason
    ).toBe('manual')
  })

  it('reuses a provided id (so the DO row maps back to the local session record)', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      id: 'local-uuid-123',
      buckets: { fully: 1, wandering: 0, distracted: 0, idle: 0 },
      elapsedSec: 1,
      samples: 1,
      endedReason: 'manual'
    })
    expect(s.id).toBe('local-uuid-123')
  })

  it('generates a uuid when no id is provided', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 1, wandering: 0, distracted: 0, idle: 0 },
      elapsedSec: 1,
      samples: 1,
      endedReason: 'manual'
    })
    expect(typeof s.id).toBe('string')
    expect(s.id.length).toBeGreaterThan(0)
    expect(s.id).not.toBe('local-uuid-123')
  })

  it('rounds fractional bucket seconds (ticks are TICK_MS/1000)', () => {
    const s = buildFromBuckets({
      ...baseOpts,
      buckets: { fully: 12.5, wandering: 7.5, distracted: 0, idle: 0 },
      elapsedSec: 20,
      samples: 4,
      endedReason: 'manual'
    })
    expect(s.focusSec).toBe(13)
    expect(s.wanderSec).toBe(8)
  })
})

describe('buildFromStudy', () => {
  it('all studied time counts as focus; full score; samples 0', () => {
    const s = buildFromStudy({ device: 'pc-test', goal: '背单词', startMs: 1_000_000, endMs: 1_900_000, studiedSec: 900 })
    expect(s.source).toBe('pc-screen')
    expect(s.focusSec).toBe(900)
    expect(s.wanderSec).toBe(0)
    expect(s.distractedSec).toBe(0)
    expect(s.awaySec).toBe(0)
    expect(s.score).toBe(100)
    expect(s.samples).toBe(0)
    expect(s.durationMin).toBe(15)
    expect(s.endedReason).toBe('manual')
  })

  it('reuses a provided id', () => {
    const s = buildFromStudy({ id: 'study-local-9', device: 'd', goal: 'x', startMs: 0, endMs: 1000, studiedSec: 600 })
    expect(s.id).toBe('study-local-9')
  })

  it('study with zero studied seconds yields score 0 not NaN', () => {
    const s = buildFromStudy({ device: 'pc-test', goal: 'x', startMs: 0, endMs: 0, studiedSec: 0 })
    expect(s.score).toBe(0)
    expect(Number.isNaN(s.score)).toBe(false)
  })
})

describe('focusToSessionRow (DO FocusSession -> renderer SessionRow shape)', () => {
  const fs: FocusSession = {
    schemaVersion: 1,
    id: 'abc',
    source: 'pc-screen',
    device: 'pc-test',
    goal: '写报告',
    startMs: 1_000_000,
    endMs: 1_600_000,
    durationMin: 10,
    focusSec: 300,
    wanderSec: 60,
    distractedSec: 40,
    awaySec: 20,
    score: 75,
    samples: 7,
    endedReason: 'manual'
  }

  it('maps buckets back to ratios summing ~1', () => {
    const row = focusToSessionRow(fs)
    expect(row.id).toBe('abc')
    expect(row.promise).toBe('写报告')
    expect(row.startedAt).toBe(1_000_000)
    expect(row.actualDuration).toBe(420) // 300+60+40+20
    const sum = row.fullyRatio + row.wanderingRatio + row.distractedRatio + row.idleRatio
    expect(sum).toBeCloseTo(1, 5)
    expect(row.fullyRatio).toBeCloseTo(0.714, 2)
  })

  it('phone-cam sessions are tagged so the UI can distinguish device', () => {
    const phone = focusToSessionRow({ ...fs, source: 'phone-cam', goal: '看书' })
    expect(phone.kind).toBe('phone')
  })

  it('pc-screen sessions map to focus kind', () => {
    expect(focusToSessionRow(fs).kind).toBe('focus')
  })

  it('zero-duration session yields zero ratios, not NaN', () => {
    const row = focusToSessionRow({ ...fs, focusSec: 0, wanderSec: 0, distractedSec: 0, awaySec: 0 })
    expect(row.fullyRatio).toBe(0)
    expect(Number.isNaN(row.fullyRatio)).toBe(false)
  })

  it('tolerates a malformed DO record (missing/NaN numbers) without producing NaN', () => {
    const bad = { schemaVersion: 1, id: 'x', source: 'pc-screen', goal: 'g' } as unknown as FocusSession
    const row = focusToSessionRow(bad)
    expect(Number.isNaN(row.fullyRatio)).toBe(false)
    expect(Number.isNaN(row.actualDuration)).toBe(false)
    expect(Number.isNaN(row.startedAt)).toBe(false)
    expect(row.actualDuration).toBe(0)
  })
})

describe('streakFromSessions (recompute streak across merged DO sessions)', () => {
  const DAY = 86400000
  function fsAt(startMs: number, focusSec: number, source: 'pc-screen' | 'phone-cam' = 'pc-screen'): FocusSession {
    return {
      schemaVersion: 1, id: String(startMs) + source, source, device: 'd', goal: '',
      startMs, endMs: startMs + focusSec * 1000, durationMin: Math.round(focusSec / 60),
      focusSec, wanderSec: 0, distractedSec: 0, awaySec: 0, score: 100, samples: 0, endedReason: 'manual'
    }
  }
  // midnight helper: pick a startMs that lands on day N at local noon to avoid TZ edge flakiness
  const noon = (dayIndex: number): number => {
    const d = new Date(2026, 0, 1 + dayIndex, 12, 0, 0, 0)
    return d.getTime()
  }

  it('empty list -> empty streak', () => {
    const st = streakFromSessions([])
    expect(st.currentStreak).toBe(0)
    expect(st.longestStreak).toBe(0)
    expect(st.lastActiveDate).toBeNull()
  })

  it('single qualifying day -> streak 1', () => {
    const st = streakFromSessions([fsAt(noon(0), 600)])
    expect(st.currentStreak).toBe(1)
    expect(st.longestStreak).toBe(1)
  })

  it('sessions under 300s do not count toward a day', () => {
    const st = streakFromSessions([fsAt(noon(0), 120)])
    expect(st.currentStreak).toBe(0)
  })

  it('two consecutive days -> streak 2', () => {
    const st = streakFromSessions([fsAt(noon(0), 600), fsAt(noon(1), 600)])
    expect(st.currentStreak).toBe(2)
    expect(st.longestStreak).toBe(2)
  })

  it('merges phone + pc on the same day as one active day (no double count)', () => {
    const st = streakFromSessions([fsAt(noon(0), 600, 'pc-screen'), fsAt(noon(0), 600, 'phone-cam')])
    expect(st.currentStreak).toBe(1)
  })

  it('cross-device consecutive days count (pc day0, phone day1)', () => {
    const st = streakFromSessions([fsAt(noon(0), 600, 'pc-screen'), fsAt(noon(1), 600, 'phone-cam')])
    expect(st.currentStreak).toBe(2)
  })

  it('gap resets current but keeps longest', () => {
    const st = streakFromSessions([fsAt(noon(0), 600), fsAt(noon(1), 600), fsAt(noon(10), 600)])
    expect(st.currentStreak).toBe(1)
    expect(st.longestStreak).toBe(2)
  })

  it('unordered input is handled (sorted internally)', () => {
    const st = streakFromSessions([fsAt(noon(2), 600), fsAt(noon(0), 600), fsAt(noon(1), 600)])
    expect(st.currentStreak).toBe(3)
    expect(st.lastActiveDate).not.toBeNull()
  })
})
