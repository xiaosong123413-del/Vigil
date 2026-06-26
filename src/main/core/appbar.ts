// appbar.ts — reserve a strip at the top of the primary display via the Windows Shell AppBar API
// (SHAppBarMessage), so maximized windows are pushed below the focus bar instead of overlapping it.
//
// Win32 is reached through koffi (an N-API FFI — ABI-stable across Node/Electron, no native rebuild).
// Everything is lazily initialised and fully guarded: if koffi or shell32 is unavailable the focus bar
// still shows, it just won't reserve desktop space.

import { screen, type BrowserWindow } from 'electron'

const ABM_NEW = 0
const ABM_REMOVE = 1
const ABM_QUERYPOS = 2
const ABM_SETPOS = 3
const ABE_TOP = 1

interface Rc {
  left: number
  top: number
  right: number
  bottom: number
}
interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

interface Ffi {
  call: (msg: number, data: Record<string, unknown>) => void
  sizeof: number
}

let ffi: Ffi | null = null
let ffiTried = false
let reservedHwnd: number | null = null

function getFfi(): Ffi | null {
  if (ffiTried) return ffi
  ffiTried = true
  try {
    // bare-package require of an externalized native module — resolved from node_modules at runtime
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi')
    const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })
    const APPBARDATA = koffi.struct('APPBARDATA', {
      cbSize: 'uint32',
      hWnd: 'uintptr_t',
      uCallbackMessage: 'uint32',
      uEdge: 'uint32',
      rc: RECT,
      lParam: 'intptr_t'
    })
    const shell32 = koffi.load('shell32.dll')
    const SHAppBarMessage = shell32.func(
      'uintptr_t __stdcall SHAppBarMessage(uint32 dwMessage, _Inout_ APPBARDATA *pData)'
    )
    ffi = {
      call: (msg, data) => SHAppBarMessage(msg, data),
      sizeof: koffi.sizeof(APPBARDATA)
    }
  } catch {
    ffi = null
  }
  return ffi
}

function abd(f: Ffi, hwnd: number, rc?: Rc): Record<string, unknown> {
  return {
    cbSize: f.sizeof,
    hWnd: hwnd,
    uCallbackMessage: 0,
    uEdge: ABE_TOP,
    rc: rc ?? { left: 0, top: 0, right: 0, bottom: 0 },
    lParam: 0
  }
}

function hwndOf(win: BrowserWindow): number {
  return Number(win.getNativeWindowHandle().readBigUInt64LE(0))
}

/**
 * Reserve a `heightDip`-tall strip at the top of the primary display for `win`.
 * Idempotent — calling it again for the same window does nothing. Returns the DIP
 * bounds the caller should place the window at (whether or not reservation succeeded).
 */
export function reserveTop(win: BrowserWindow, heightDip: number): Bounds {
  const disp = screen.getPrimaryDisplay()
  const sf = disp.scaleFactor
  const b = disp.bounds
  const bounds: Bounds = { x: b.x, y: b.y, width: b.width, height: heightDip }

  const f = getFfi()
  if (!f || win.isDestroyed()) return bounds
  const hwnd = hwndOf(win)
  if (reservedHwnd === hwnd) return bounds

  try {
    const phys: Rc = {
      left: Math.round(b.x * sf),
      top: Math.round(b.y * sf),
      right: Math.round((b.x + b.width) * sf),
      bottom: Math.round((b.y + heightDip) * sf)
    }
    f.call(ABM_NEW, abd(f, hwnd))
    const q = abd(f, hwnd, { ...phys }) as { rc: Rc }
    f.call(ABM_QUERYPOS, q)
    const rc: Rc = {
      left: phys.left,
      top: q.rc.top,
      right: phys.right,
      bottom: q.rc.top + (phys.bottom - phys.top)
    }
    f.call(ABM_SETPOS, abd(f, hwnd, rc))
    reservedHwnd = hwnd
  } catch {
    reservedHwnd = null
  }
  return bounds
}

/** Release the reserved strip. Safe to call when nothing is reserved. */
export function releaseTop(win: BrowserWindow): void {
  const f = getFfi()
  if (!f) {
    reservedHwnd = null
    return
  }
  try {
    const hwnd = win.isDestroyed() ? reservedHwnd : hwndOf(win)
    if (hwnd != null) f.call(ABM_REMOVE, abd(f, hwnd))
  } catch {
    /* ignore */
  }
  reservedHwnd = null
}
