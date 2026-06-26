import { app, Tray, Menu, nativeImage, globalShortcut } from 'electron'
import { join } from 'path'
import { getMainWindow, createMainWindow } from './windows/mainWindow'

let tray: Tray | null = null

function trayIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'tray.png')
    : join(app.getAppPath(), 'resources', 'tray.png')
}

function showMain(openPromise = false): void {
  const w = getMainWindow() ?? createMainWindow()
  w.show()
  w.focus()
  if (openPromise) w.webContents.send('open-promise')
}

export function setupTray(): void {
  let img = nativeImage.createFromPath(trayIconPath())
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 })
  tray = new Tray(img)
  tray.setToolTip('Vigil · 点击开始一次专注')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示主窗口', click: () => showMain() },
      { label: '开始专注', click: () => showMain(true) },
      {
        label: '设置',
        click: () => {
          const w = getMainWindow() ?? createMainWindow()
          w.show()
          w.focus()
          w.webContents.send('open-settings')
        }
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() }
    ])
  )
  tray.on('click', () => showMain())
}

export function setupHotkey(): void {
  globalShortcut.register('Control+Space', () => showMain(true))
}

export function applyAutostart(enabled: boolean): void {
  app.setLoginItemSettings({ openAtLogin: enabled })
}
