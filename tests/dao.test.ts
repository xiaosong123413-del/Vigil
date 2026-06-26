import { describe, it, expect } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '../src/main/core/persistence/db'
import { makeDao } from '../src/main/core/persistence/sessionsDao'

describe('sessionsDao', () => {
  it('creates session, appends records, cascade deletes, reads ratios', () => {
    const db = new Database(':memory:'); migrate(db); const dao = makeDao(db)
    const id = dao.createSession({ promise: 'p', plannedDuration: 1500, startedAt: 1, timezone: 'X' })
    dao.addRecord({ sessionId: id, level: 'fully', reasoning: 'r', reminder: '', fromAI: true, hasChanged: true, createdAt: 2 })
    dao.endSession(id, { actualDuration: 60, endedAt: 61, ratios: { fully: 1, wandering: 0, distracted: 0, idle: 0 }, summary: 's' })
    const s = dao.getSession(id) as any
    expect(s.fullyRatio).toBe(1)
    expect(dao.getRecords(id).length).toBe(1)
    dao.deleteSession(id)
    expect(dao.getRecords(id).length).toBe(0)
  })
  it('streak round-trips', () => {
    const db = new Database(':memory:'); migrate(db); const dao = makeDao(db)
    dao.saveStreak({ currentStreak: 3, longestStreak: 5, currentStreakStart: 100, lastActiveDate: 200 })
    const st = dao.getStreak() as any
    expect(st.currentStreak).toBe(3); expect(st.longestStreak).toBe(5)
  })
})
