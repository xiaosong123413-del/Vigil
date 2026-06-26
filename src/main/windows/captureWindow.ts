import { BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { loadInto } from './mainWindow'

let capWin: BrowserWindow | null = null

export function openCaptureWindow(): void {
  if (capWin && !capWin.isDestroyed()) { capWin.show(); capWin.focus(); return }
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const W = 400
  const H = 380
  capWin = new BrowserWindow({
    x: Math.round(disp.bounds.x + (disp.bounds.width - W) / 2),
    y: Math.round(disp.bounds.y + 110),
    width: W, height: H, frame: false, resizable: false, movable: true,
    minimizable: false, maximizable: false, skipTaskbar: true, alwaysOnTop: true,
    show: false, backgroundColor: '#dce9fb',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  capWin.setAlwaysOnTop(true, 'screen-saver')
  loadInto(capWin, 'capture.html')
  capWin.once('ready-to-show', () => { capWin?.show(); capWin?.focus() })
  capWin.on('closed', () => { capWin = null })
}

export function closeCaptureWindow(): void {
  if (capWin && !capWin.isDestroyed()) capWin.close()
  capWin = null
}

export function getCaptureWindow(): BrowserWindow | null {
  return capWin && !capWin.isDestroyed() ? capWin : null
}
