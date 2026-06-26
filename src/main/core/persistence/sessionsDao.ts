import type Database from 'better-sqlite3'
import { randomUUID } from 'crypto'
import type { Level } from '../../../shared/types'

export interface NewSession { promise: string; plannedDuration: number; startedAt: number; timezone: string }
export interface NewRecord {
  sessionId: string; screenshotPath?: string | null; frontAppName?: string; frontWindowTitles?: string
  level: Level; reasoning?: string; reminder?: string; fromAI?: boolean; hasChanged?: boolean
  dhashHex?: string | null; dhashDistance?: number | null; createdAt: number; latencyMs?: number
}
export interface Ratios { fully: number; wandering: number; distracted: number; idle: number }
export interface EndSession { actualDuration: number; endedAt: number; ratios: Ratios; summary: string; stopReason?: string; status?: string }
export interface NewStudySession { promise: string; plannedDuration: number; actualDuration: number; startedAt: number; endedAt: number; timezone: string; summary: string }
export interface StreakRow { currentStreak: number; longestStreak: number; currentStreakStart: number | null; lastActiveDate: number | null }

export function makeDao(db: Database.Database) {
  return {
    createSession(s: NewSession): string {
      const id = randomUUID()
      db.prepare("INSERT INTO sessions (id, promise, plannedDuration, startedAt, timezone, status) VALUES (?,?,?,?,?, 'running')")
        .run(id, s.promise, s.plannedDuration, s.startedAt, s.timezone)
      return id
    },
    addRecord(r: NewRecord): string {
      const id = randomUUID()
      db.prepare(`INSERT INTO records
        (id, sessionId, screenshotPath, frontAppName, frontWindowTitles, level, reasoning, reminder, fromAI, hasChanged, dhashHex, dhashDistance, createdAt, latencyMs)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, r.sessionId, r.screenshotPath ?? null, r.frontAppName ?? '', r.frontWindowTitles ?? '', r.level,
          r.reasoning ?? '', r.reminder ?? '', r.fromAI ? 1 : 0, r.hasChanged ? 1 : 0,
          r.dhashHex ?? null, r.dhashDistance ?? null, r.createdAt, r.latencyMs ?? 0)
      return id
    },
    recordStudy(s: NewStudySession): string {
      const id = randomUUID()
      db.prepare(`INSERT INTO sessions (id, promise, plannedDuration, actualDuration, status, startedAt, endedAt, timezone, summary, kind)
        VALUES (?,?,?,?, 'completed', ?,?,?,?, 'study')`)
        .run(id, s.promise, s.plannedDuration, s.actualDuration, s.startedAt, s.endedAt, s.timezone, s.summary)
      return id
    },
    endSession(id: string, e: EndSession): void {
      db.prepare(`UPDATE sessions SET actualDuration=?, endedAt=?, fullyRatio=?, wanderingRatio=?, distractedRatio=?, idleRatio=?, summary=?, status=?, stopReason=? WHERE id=?`)
        .run(e.actualDuration, e.endedAt, e.ratios.fully, e.ratios.wandering, e.ratios.distracted, e.ratios.idle, e.summary, e.status ?? 'completed', e.stopReason ?? null, id)
    },
    getSession(id: string): unknown { return db.prepare('SELECT * FROM sessions WHERE id=?').get(id) },
    listSessions(limit = 50): unknown[] { return db.prepare("SELECT * FROM sessions WHERE status='completed' ORDER BY startedAt DESC LIMIT ?").all(limit) },
    getRecords(sessionId: string): unknown[] { return db.prepare('SELECT * FROM records WHERE sessionId=? ORDER BY createdAt ASC').all(sessionId) },
    deleteSession(id: string): void { db.prepare('DELETE FROM sessions WHERE id=?').run(id) },
    getStreak(): unknown { return db.prepare('SELECT * FROM streak WHERE id=1').get() },
    saveStreak(s: StreakRow): void {
      db.prepare(`INSERT INTO streak (id, currentStreak, longestStreak, currentStreakStart, lastActiveDate)
        VALUES (1, @currentStreak, @longestStreak, @currentStreakStart, @lastActiveDate)
        ON CONFLICT(id) DO UPDATE SET currentStreak=@currentStreak, longestStreak=@longestStreak, currentStreakStart=@currentStreakStart, lastActiveDate=@lastActiveDate`)
        .run(s)
    },
    getTimers(): number[] {
      const rows = db.prepare('SELECT seconds FROM timers ORDER BY slot ASC').all() as { seconds: number }[]
      return rows.map((r) => Math.round(r.seconds / 60))
    },
    setTimers(mins: number[]): void {
      const tx = db.transaction((arr: number[]) => {
        db.prepare('DELETE FROM timers').run()
        const ins = db.prepare('INSERT INTO timers (slot, seconds, createdAt) VALUES (?,?,?)')
        const now = Date.now()
        arr.forEach((m, i) => ins.run(i, Math.round(m * 60), now))
      })
      tx(mins)
    },
    addInbox(r: { id: string; raw: string; imagePath: string | null; draft: string; aiNote: string; createdAt: number }): void {
      db.prepare('INSERT INTO inbox (id, raw, imagePath, draft, aiNote, status, createdAt) VALUES (?,?,?,?,?, ?, ?)')
        .run(r.id, r.raw, r.imagePath ?? null, r.draft, r.aiNote ?? '', 'pending', r.createdAt)
    },
    listInbox(): unknown[] {
      return db.prepare("SELECT * FROM inbox WHERE status='pending' ORDER BY createdAt DESC LIMIT 100").all()
    },
    getInbox(id: string): unknown { return db.prepare('SELECT * FROM inbox WHERE id=?').get(id) },
    updateInboxDraft(id: string, draft: string): void { db.prepare('UPDATE inbox SET draft=? WHERE id=?').run(draft, id) },
    setInboxWritten(id: string, path: string): void { db.prepare("UPDATE inbox SET status='written', writtenPath=? WHERE id=?").run(path, id) },
    deleteInbox(id: string): void { db.prepare('DELETE FROM inbox WHERE id=?').run(id) }
  }
}
