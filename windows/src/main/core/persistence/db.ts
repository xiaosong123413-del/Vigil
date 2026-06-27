import type Database from 'better-sqlite3'

export function migrate(db: Database.Database): void {
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      promise TEXT NOT NULL,
      plannedDuration INTEGER NOT NULL,
      actualDuration INTEGER,
      status TEXT NOT NULL DEFAULT 'running',
      stopReason TEXT,
      startedAt INTEGER NOT NULL,
      endedAt INTEGER,
      timezone TEXT NOT NULL DEFAULT '',
      fullyRatio REAL DEFAULT 0,
      wanderingRatio REAL DEFAULT 0,
      distractedRatio REAL DEFAULT 0,
      idleRatio REAL DEFAULT 0,
      summary TEXT
    );
    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY,
      sessionId TEXT NOT NULL,
      screenshotPath TEXT,
      frontAppName TEXT DEFAULT '',
      frontWindowTitles TEXT DEFAULT '',
      level TEXT NOT NULL,
      reasoning TEXT DEFAULT '',
      reminder TEXT DEFAULT '',
      fromAI INTEGER DEFAULT 0,
      hasChanged INTEGER DEFAULT 0,
      dhashHex TEXT,
      dhashDistance INTEGER,
      createdAt INTEGER NOT NULL,
      latencyMs INTEGER DEFAULT 0,
      FOREIGN KEY (sessionId) REFERENCES sessions(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS streak (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      currentStreak INTEGER DEFAULT 0,
      longestStreak INTEGER DEFAULT 0,
      currentStreakStart INTEGER,
      lastActiveDate INTEGER
    );
    CREATE TABLE IF NOT EXISTS timers (
      slot INTEGER PRIMARY KEY,
      seconds INTEGER NOT NULL,
      createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inbox (
      id TEXT PRIMARY KEY,
      raw TEXT NOT NULL,
      imagePath TEXT,
      draft TEXT NOT NULL,
      aiNote TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      createdAt INTEGER NOT NULL,
      writtenPath TEXT
    );
  `)
  // additive migration: distinguish focus sessions from study sessions
  try { db.exec("ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'focus'") } catch { /* column exists */ }
  // orphan cleanup: any 'running' session left from a previous app instance (e.g. hard-killed mid-session)
  // never reached stopSession — mark it abandoned so it doesn't linger forever or clutter history.
  try { db.exec("UPDATE sessions SET status='abandoned' WHERE status='running'") } catch { /* ignore */ }
  // additive: link a focus session to its Obsidian project / task (set at start from the promise panel)
  try { db.exec("ALTER TABLE sessions ADD COLUMN project TEXT DEFAULT ''") } catch { /* exists */ }
  try { db.exec("ALTER TABLE sessions ADD COLUMN taskPath TEXT DEFAULT ''") } catch { /* exists */ }
}
