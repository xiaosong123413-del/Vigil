import { spawn, type ChildProcess } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'

let proc: ChildProcess | null = null
let weStarted = false

function ollamaExe(): string {
  const local = join(
    process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'),
    'Programs',
    'Ollama',
    'ollama.exe'
  )
  return existsSync(local) ? local : 'ollama'
}

export function isLocalOllama(baseURL: string): boolean {
  return /(?:127\.0\.0\.1|localhost):11434/i.test(baseURL)
}

async function isUp(): Promise<boolean> {
  try {
    const res = await fetch('http://127.0.0.1:11434/api/version', { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

/**
 * Start a local Ollama server when the app opens, if the selected provider points at it.
 * Sets OLLAMA_KEEP_ALIVE=-1 so the model stays resident in RAM for the whole app session
 * (no repeated cold-start). Only takes ownership if we actually started it.
 */
export async function ensureOllama(baseURL: string): Promise<void> {
  if (!isLocalOllama(baseURL)) return
  if (await isUp()) return // already running (possibly the user's own) — leave it alone
  try {
    proc = spawn(ollamaExe(), ['serve'], {
      detached: false,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, OLLAMA_KEEP_ALIVE: '-1' }
    })
    weStarted = true
    proc.on('exit', () => {
      proc = null
      weStarted = false
    })
  } catch {
    proc = null
    weStarted = false
    return
  }
  for (let i = 0; i < 30; i++) {
    if (await isUp()) return
    await new Promise((r) => setTimeout(r, 500))
  }
}

/** Stop the Ollama server (and its model-runner children) — only if we started it. */
export function stopOllama(): void {
  if (!weStarted || !proc || proc.pid == null) return
  const pid = proc.pid
  try {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  } catch {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
  }
  weStarted = false
  proc = null
}
