import { app } from 'electron'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs'
import { join } from 'path'

function pad(n: number, w = 2): string { return String(n).padStart(w, '0') }
function formatTs(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${pad(d.getMilliseconds(), 3)}`
}

/** Writes the jpeg under {userData}/Screenshots/{sessionId}/, returns the relative path stored in the DB. */
export function saveScreenshot(sessionId: string, jpeg: Buffer, ts: number): string {
  const dir = join(app.getPath('userData'), 'Screenshots', sessionId)
  mkdirSync(dir, { recursive: true })
  const name = `${formatTs(ts)}.jpg`
  writeFileSync(join(dir, name), jpeg)
  return `${sessionId}/${name}`
}

/** Reads a stored screenshot by its DB-relative path and returns a data: URL, or null. */
export function readScreenshotDataUrl(relPath: string): string | null {
  try {
    const p = join(app.getPath('userData'), 'Screenshots', relPath)
    if (!existsSync(p)) return null
    return 'data:image/jpeg;base64,' + readFileSync(p).toString('base64')
  } catch {
    return null
  }
}

