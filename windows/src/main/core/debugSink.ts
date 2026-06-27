import { app } from 'electron'
import { appendFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { getSetting } from './settings'

function sessionDir(sessionId: string): string {
  const d = join(app.getPath('userData'), 'Screenshots', sessionId)
  mkdirSync(d, { recursive: true })
  return d
}

function append(sessionId: string, file: string, entry: Record<string, unknown>): void {
  if (!getSetting('debug.enabled')) return
  try {
    appendFileSync(join(sessionDir(sessionId), file), JSON.stringify(entry) + '\n')
  } catch {
    /* ignore logging failures */
  }
}

/** Full AI call record (prompt context + response + latency), one JSON line per call. */
export function logPrompt(sessionId: string, entry: Record<string, unknown>): void {
  append(sessionId, 'prompts.jsonl', entry)
}

/** Per-frame gate decision (dHash distance, decision kind, level), one JSON line per tick. */
export function logDiagnostic(sessionId: string, entry: Record<string, unknown>): void {
  append(sessionId, 'diagnostic.jsonl', entry)
}
