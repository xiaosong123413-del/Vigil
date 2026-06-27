import { BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { loadInto } from './mainWindow'
import { reserveTop, releaseTop } from '../core/appbar'

let capsule: BrowserWindow | null = null
// The reserved strip is BAR_H, but the WINDOW is taller so the hover dropdown can render below it
// WITHOUT resizing the window (resizing on hover caused a hit-test feedback loop / flicker). The area
// below BAR_H is transparent + click-through until the renderer reveals the panel on hover.
const BAR_H = 52
const WIN_H = 188

export function createCapsuleWindow(): BrowserWindow {
  if (capsule && !capsule.isDestroyed()) return capsule
  const b = screen.getPrimaryDisplay().bounds
  capsule = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: WIN_H, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: false, show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  capsule.setAlwaysOnTop(true, 'screen-saver')
  // fully click-through. Hover is detected by polling the global cursor (DOM hover on a transparent
  // click-through window jitters), so we don't need forwarded mouse events.
  capsule.setIgnoreMouseEvents(true)
  loadInto(capsule, 'capsule.html')
  return capsule
}

let hoverTimer: ReturnType<typeof setInterval> | null = null
let hoverExpanded = false
function startHoverPoll(): void {
  stopHoverPoll()
  hoverExpanded = false
  hoverTimer = setInterval(() => {
    if (!capsule || capsule.isDestroyed() || !capsule.isVisible()) return
    const b = capsule.getBounds()
    const cx = b.x + b.width / 2
    const p = screen.getCursorScreenPoint()
    // hysteresis: once expanded the hot zone is larger, so small jitter near the edge won't collapse it
    const halfW = hoverExpanded ? 350 : 250
    const maxY = b.y + (hoverExpanded ? WIN_H - 4 : BAR_H + 6)
    const inZone = p.y >= b.y && p.y <= maxY && Math.abs(p.x - cx) <= halfW
    if (inZone !== hoverExpanded) {
      hoverExpanded = inZone
      capsule.webContents.send('capsule-expand', inZone)
      // become clickable only while the cursor is over the capsule (so the ⊕ inbox button works);
      // revert to fully click-through the moment the cursor leaves, so the desktop stays usable.
      capsule.setIgnoreMouseEvents(!inZone)
    }
  }, 120)
}
function stopHoverPoll(): void {
  if (hoverTimer) { clearInterval(hoverTimer); hoverTimer = null }
}

export function showCapsule(): void {
  if (!capsule || capsule.isDestroyed()) return
  // reserve only the top BAR_H strip; keep the window WIN_H tall (overlay) for the hover dropdown
  const bounds = reserveTop(capsule, BAR_H)
  capsule.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: WIN_H })
  capsule.showInactive()
  // CRITICAL: re-assert click-through AFTER the window is shown + AppBar-registered. Setting it only
  // at creation (while show:false) does not stick, leaving the full-width bar capturing every click.
  capsule.setIgnoreMouseEvents(true)
  startHoverPoll()
}

// no-op: kept for IPC compatibility. Hover expansion is driven by the cursor poll above.
export function setCapsuleHoverExpanded(_expanded: boolean): void {
  /* intentionally empty */
}

export function hideCapsule(): void {
  if (!capsule || capsule.isDestroyed()) return
  stopHoverPoll()
  releaseTop(capsule)
  capsule.hide()
}

// Kept for API compatibility — the full-width bar has a fixed height, so there is nothing to expand.
export function setCapsuleExpanded(_expanded: boolean): void {
  /* no-op */
}

export function getCapsule(): BrowserWindow | null {
  return capsule && !capsule.isDestroyed() ? capsule : null
}
