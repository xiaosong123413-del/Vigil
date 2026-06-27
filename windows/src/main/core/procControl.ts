// procControl.ts — freeze / resume / trim / gracefully-close Windows processes via koffi.
//
// Freeze = NtSuspendProcess (stop all threads) + EmptyWorkingSet (page its RAM out to the pagefile),
// fully reversible with NtResumeProcess. Verified: a frozen process's working set drops to ~0 MB and
// resumes cleanly. Every call is guarded — if koffi/ntdll is unavailable, declutter just no-ops.
//
// Frozen pids are persisted to disk so a crash or quit can never leave a process stuck suspended:
// recoverFrozenOnStartup() resumes any leftover on the next launch.

import { app } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { execFile } from 'child_process'

const PROCESS_SUSPEND_RESUME = 0x0800
const PROCESS_SET_QUOTA = 0x0100
const PROCESS_QUERY_INFORMATION = 0x0400
const ACCESS = PROCESS_SUSPEND_RESUME | PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION

interface Ffi {
  open: (pid: number) => unknown
  suspend: (h: unknown) => number
  resume: (h: unknown) => number
  emptyWS: (h: unknown) => boolean
  memMB: (h: unknown) => number
  close: (h: unknown) => void
}

let _ffi: Ffi | null = null
let _tried = false
function getFfi(): Ffi | null {
  if (_tried) return _ffi
  _tried = true
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi')
    const k32 = koffi.load('kernel32.dll')
    const ntdll = koffi.load('ntdll.dll')
    const psapi = koffi.load('psapi.dll')
    const OpenProcess = k32.func('void* __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)')
    const CloseHandle = k32.func('bool __stdcall CloseHandle(void* h)')
    const NtSuspend = ntdll.func('long __stdcall NtSuspendProcess(void* h)')
    const NtResume = ntdll.func('long __stdcall NtResumeProcess(void* h)')
    const EmptyWS = psapi.func('bool __stdcall EmptyWorkingSet(void* h)')
    const PMC = koffi.struct('PROCESS_MEMORY_COUNTERS', {
      cb: 'uint32', PageFaultCount: 'uint32', PeakWorkingSetSize: 'size_t', WorkingSetSize: 'size_t',
      QuotaPeakPagedPoolUsage: 'size_t', QuotaPagedPoolUsage: 'size_t', QuotaPeakNonPagedPoolUsage: 'size_t',
      QuotaNonPagedPoolUsage: 'size_t', PagefileUsage: 'size_t', PeakPagefileUsage: 'size_t'
    })
    const GetMem = psapi.func('bool __stdcall GetProcessMemoryInfo(void* h, _Out_ PROCESS_MEMORY_COUNTERS* c, uint32 cb)')
    const pmcSize = koffi.sizeof(PMC)
    _ffi = {
      open: (pid) => OpenProcess(ACCESS, false, pid),
      suspend: (h) => NtSuspend(h),
      resume: (h) => NtResume(h),
      emptyWS: (h) => EmptyWS(h),
      memMB: (h) => { const c: Record<string, number> = {}; return GetMem(h, c, pmcSize) ? Math.round((c.WorkingSetSize || 0) / 1048576) : 0 },
      close: (h) => { try { CloseHandle(h) } catch { /* ignore */ } }
    }
  } catch {
    _ffi = null
  }
  return _ffi
}

function isNull(h: unknown): boolean {
  // koffi returns null / 0n / 0 for a NULL handle
  return h == null || h === 0 || (typeof h === 'bigint' && h === 0n)
}

const frozenFile = (): string => join(app.getPath('userData'), 'frozen-pids.json')
let frozen = new Set<number>()
let loaded = false
function ensureLoaded(): void {
  if (loaded) return
  loaded = true
  try { frozen = new Set(JSON.parse(readFileSync(frozenFile(), 'utf8'))) } catch { frozen = new Set() }
}
function persist(): void {
  try { writeFileSync(frozenFile(), JSON.stringify([...frozen])) } catch { /* ignore */ }
}

export interface FreezeResult { frozen: number; freedMB: number }

/** Suspend + trim each pid's working set. Returns count frozen + total RAM reclaimed. */
export function freezePids(pids: number[]): FreezeResult {
  ensureLoaded()
  const f = getFfi()
  if (!f) return { frozen: 0, freedMB: 0 }
  let n = 0
  let freed = 0
  for (const pid of pids) {
    let h: unknown = undefined
    try {
      h = f.open(pid)
      if (isNull(h)) continue
      const before = f.memMB(h)
      const st = f.suspend(h)
      if (st !== 0) { f.close(h); continue }
      f.emptyWS(h)
      const after = f.memMB(h)
      freed += Math.max(0, before - after)
      frozen.add(pid)
      n++
    } catch { /* skip this pid */ } finally {
      if (h !== undefined && !isNull(h)) f.close(h)
    }
  }
  persist()
  return { frozen: n, freedMB: freed }
}

/** Resume each pid (no-op if not actually suspended). */
export function resumePids(pids: number[]): void {
  ensureLoaded()
  const f = getFfi()
  if (!f) return
  for (const pid of pids) {
    let h: unknown = undefined
    try {
      h = f.open(pid)
      if (isNull(h)) { frozen.delete(pid); continue }
      f.resume(h)
      frozen.delete(pid)
    } catch { /* ignore */ } finally {
      if (h !== undefined && !isNull(h)) f.close(h)
    }
  }
  persist()
}

export function resumeAllFrozen(): void {
  ensureLoaded()
  if (frozen.size) resumePids([...frozen])
}

export function frozenPids(): number[] {
  ensureLoaded()
  return [...frozen]
}

/** Resume anything left frozen by a previous (possibly crashed) run. Call on app startup. */
export function recoverFrozenOnStartup(): void {
  ensureLoaded()
  if (frozen.size) resumeAllFrozen()
}

/** Gracefully close each pid (taskkill without /F → sends WM_CLOSE so the app can prompt to save). */
export function gracefulClose(pids: number[]): void {
  for (const pid of pids) {
    try { execFile('taskkill', ['/PID', String(pid)], () => { /* ignore */ }) } catch { /* ignore */ }
  }
}
