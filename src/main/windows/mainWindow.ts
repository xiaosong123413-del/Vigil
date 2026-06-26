import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'

let isQuitting = false
app.on('before-quit', () => { isQuitting = true })

function rendererPath(name: string): { url?: string; file?: string } {
  const base = process.env['ELECTRON_RENDERER_URL']
  return base ? { url: `${base}/${name}` } : { file: join(__dirname, `../renderer/${name}`) }
}

export function loadInto(win: BrowserWindow, htmlName: string): void {
  const p = rendererPath(htmlName)
  if (p.url) win.loadURL(p.url)
  else win.loadFile(p.file as string)
}

let mainWin: BrowserWindow | null = null

export function createMainWindow(): BrowserWindow {
  if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); return mainWin }
  mainWin = new BrowserWindow({
    width: 840, height: 460, minWidth: 640, minHeight: 420, show: true, autoHideMenuBar: true,
    backgroundColor: '#dce9fb', titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#16365c', height: 36 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  mainWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  mainWin.on('close', (e) => { if (!isQuitting) { e.preventDefault(); mainWin?.hide() } })
  loadInto(mainWin, 'index.html')
  return mainWin
}

export function getMainWindow(): BrowserWindow | null { return mainWin && !mainWin.isDestroyed() ? mainWin : null }

// study mode goes fullscreen (immersive ambiance); restore on exit
export function setStudyFullscreen(on: boolean): void {
  if (!mainWin || mainWin.isDestroyed()) return
  mainWin.setFullScreen(on)
}
