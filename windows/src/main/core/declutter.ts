// declutter.ts — inventory user-facing background apps + their memory, so a focus session can free
// RAM by freezing/closing the ones unrelated to the task. Read-only; never touches anything.

import { execFile } from 'child_process'
import type { DeclutterApp } from '../../shared/types'

// Never offer to touch these — system shell, Vigil itself, the local AI runtime.
const EXCLUDE = new Set([
  'system', 'idle', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'fontdrvhost',
  'dwm', 'explorer', 'sihost', 'ctfmon', 'taskhostw', 'runtimebroker', 'applicationframehost', 'dllhost',
  'shellexperiencehost', 'searchhost', 'searchapp', 'startmenuexperiencehost', 'textinputhost', 'systemsettings',
  'lockapp', 'audiodg', 'conhost', 'spoolsv', 'wudfhost', 'taskmgr', 'powershell', 'pwsh', 'cmd', 'wininit',
  'vigil', 'electron', 'ollama', 'ollama app'
])

const SCAN_PS =
  "$ErrorActionPreference='SilentlyContinue';" +
  'Get-Process | ForEach-Object { [pscustomobject]@{ Id=$_.Id; Name=$_.ProcessName; Mem=$_.WorkingSet64; ' +
  'Win=[int]($_.MainWindowHandle -ne 0); Title=$_.MainWindowTitle; Path=$_.Path } } | ConvertTo-Json -Compress'

interface Row { Id: number; Name: string; Mem: number; Win: number; Title: string; Path: string }

function runScan(): Promise<Row[]> {
  return new Promise((resolve) => {
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', SCAN_PS], { maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) { resolve([]); return }
      try {
        const parsed = JSON.parse(stdout)
        resolve(Array.isArray(parsed) ? parsed : [parsed])
      } catch { resolve([]) }
    })
  })
}

async function foregroundName(): Promise<string> {
  try {
    const mod = await import('get-windows')
    const w = await mod.activeWindow()
    const p = w?.owner?.path || ''
    const base = p.split(/[\\/]/).pop() || ''
    return base.replace(/\.exe$/i, '').toLowerCase()
  } catch { return '' }
}

/** All user-facing apps (have a visible window) grouped by process, with summed memory.
 * Excludes system shell, Vigil, the local AI runtime, and the current foreground app. */
export async function scanApps(): Promise<DeclutterApp[]> {
  const [rows, fg] = await Promise.all([runScan(), foregroundName()])
  const byName = new Map<string, { name: string; pids: number[]; mem: number; win: boolean; title: string; path: string }>()
  for (const r of rows) {
    if (!r || !r.Name) continue
    const key = r.Name.toLowerCase()
    let g = byName.get(key)
    if (!g) { g = { name: r.Name, pids: [], mem: 0, win: false, title: '', path: '' }; byName.set(key, g) }
    g.pids.push(r.Id)
    g.mem += r.Mem || 0
    if (r.Win) g.win = true
    if (r.Title && !g.title) g.title = r.Title
    if (r.Path && !g.path) g.path = r.Path
  }
  const apps: DeclutterApp[] = []
  for (const [key, g] of byName) {
    if (!g.win) continue
    if (EXCLUDE.has(key)) continue
    if (fg && key === fg) continue
    apps.push({ name: g.name, title: g.title || g.name, pids: g.pids, memMB: Math.round(g.mem / 1048576), exePath: g.path })
  }
  apps.sort((a, b) => b.memMB - a.memMB)
  return apps
}
