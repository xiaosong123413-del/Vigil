import { describe, it, expect } from 'vitest'
import { applySession, emptyStreak } from '../src/main/core/streak'
const DAY = 86400000
const d = (n: number) => n * DAY // 第 n 天 0 点

describe('streak', () => {
  it('first qualifying session sets streak 1', () => {
    const s = applySession(emptyStreak(), d(10), 600)
    expect(s.currentStreak).toBe(1); expect(s.longestStreak).toBe(1)
  })
  it('short session (<300s) does not count', () => {
    expect(applySession(emptyStreak(), d(10), 120).currentStreak).toBe(0)
  })
  it('same-day second session does not double-count', () => {
    let s = applySession(emptyStreak(), d(10), 600); s = applySession(s, d(10), 600)
    expect(s.currentStreak).toBe(1)
  })
  it('consecutive day increments', () => {
    let s = applySession(emptyStreak(), d(10), 600); s = applySession(s, d(11), 600)
    expect(s.currentStreak).toBe(2); expect(s.longestStreak).toBe(2)
  })
  it('gap resets current but keeps longest', () => {
    let s = applySession(emptyStreak(), d(10), 600); s = applySession(s, d(11), 600); s = applySession(s, d(20), 600)
    expect(s.currentStreak).toBe(1); expect(s.longestStreak).toBe(2)
  })
})
