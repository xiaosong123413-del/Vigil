import { BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { loadInto } from './mainWindow'

let overlay: BrowserWindow | null = null

export function createOverlayWindow(): BrowserWindow {
  if (overlay && !overlay.isDestroyed()) return overlay
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const b = disp.bounds
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false, fullscreenable: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  // SAFETY: start click-through. If the "回来一下" card ever fails to render (e.g. the overlay-show
  // payload is lost before the renderer subscribes), the window must NOT block every click on the
  // desktop. The renderer flips it interactive only while the card is actually visible.
  overlay.setIgnoreMouseEvents(true)
  loadInto(overlay, 'overlay.html')
  return overlay
}

export function showOverlay(): void {
  if (!overlay || overlay.isDestroyed()) return
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  overlay.setBounds(disp.bounds)
  overlay.setIgnoreMouseEvents(true)
  overlay.showInactive()
}

// Toggled by the renderer: interactive only while the distraction card is on screen.
export function setOverlayInteractive(on: boolean): void {
  if (overlay && !overlay.isDestroyed()) overlay.setIgnoreMouseEvents(!on)
}

export function hideOverlay(): void {
  if (overlay && !overlay.isDestroyed()) { overlay.setIgnoreMouseEvents(true); overlay.hide() }
}
export function getOverlay(): BrowserWindow | null { return overlay && !overlay.isDestroyed() ? overlay : null }
