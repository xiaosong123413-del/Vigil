// browserTabs.ts — tab-level declutter for Chrome via the DevTools HTTP endpoints (no WebSocket).
//   GET /json            → list tabs   GET /json/close/<id> → close one tab
// These only work when Chrome was launched with --remote-debugging-port. connectBrowser() relaunches
// Chrome with the port + session restore so the tabs come back. All calls are guarded.

import { execFile, spawn } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

const PORT = 9222
const BASE = `http://127.0.0.1:${PORT}`

export interface BrowserTab { id: string; title: string; url: string }

export async function listTabs(): Promise<BrowserTab[] | null> {
  try {
    const res = await fetch(`${BASE}/json`, { signal: AbortSignal.timeout(2500) })
    if (!res.ok) return null
    const arr = (await res.json()) as Array<{ id: string; title: string; url: string; type: string }>
    return arr
      .filter((t) => t.type === 'page' && t.url && !/^(devtools|chrome|edge):/i.test(t.url))
      .map((t) => ({ id: t.id, title: t.title || t.url, url: t.url }))
  } catch {
    return null // port not open → not connected
  }
}

export async function closeTab(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/json/close/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(2500) })
    return res.ok
  } catch {
    return false
  }
}

export async function isConnected(): Promise<boolean> {
  return (await listTabs()) !== null
}

function chromePath(): string | null {
  const cands = [
    join(process.env['PROGRAMFILES'] || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    join(process.env['LOCALAPPDATA'] || '', 'Google\\Chrome\\Application\\chrome.exe')
  ]
  for (const c of cands) if (c && existsSync(c)) return c
  return null
}

/** Close the running Chrome gracefully, then relaunch it with the debug port + session restore so
 * tabs come back and become controllable. Returns once the port is reachable (or times out). */
export async function connectBrowser(): Promise<{ ok: boolean; error?: string }> {
  if (await isConnected()) return { ok: true }
  const exe = chromePath()
  if (!exe) return { ok: false, error: '找不到 Chrome 安装路径' }
  // graceful close (no /F → WM_CLOSE, lets Chrome save session)
  await new Promise<void>((r) => execFile('taskkill', ['/IM', 'chrome.exe'], () => r()))
  await new Promise((r) => setTimeout(r, 2500))
  try {
    const child = spawn(exe, [`--remote-debugging-port=${PORT}`, '--restore-last-session'], { detached: true, stdio: 'ignore' })
    child.unref()
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '启动 Chrome 失败' }
  }
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    if (await isConnected()) return { ok: true }
  }
  return { ok: false, error: '重开后未连上调试端口（可能 Chrome 没完全关闭）' }
}
