const DAY = 86400000
export interface Streak { currentStreak: number; longestStreak: number; currentStreakStart: number | null; lastActiveDate: number | null }
export const emptyStreak = (): Streak => ({ currentStreak: 0, longestStreak: 0, currentStreakStart: null, lastActiveDate: null })

export function applySession(s: Streak, dayMidnight: number, durationSec: number): Streak {
  if (durationSec < 300) return s
  if (s.lastActiveDate === dayMidnight) return s
  let currentStreak: number, currentStreakStart: number | null
  if (s.lastActiveDate !== null && dayMidnight - s.lastActiveDate === DAY) {
    currentStreak = s.currentStreak + 1; currentStreakStart = s.currentStreakStart
  } else {
    currentStreak = 1; currentStreakStart = dayMidnight
  }
  return { currentStreak, currentStreakStart, lastActiveDate: dayMidnight, longestStreak: Math.max(s.longestStreak, currentStreak) }
}
