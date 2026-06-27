import { app, BrowserWindow, globalShortcut, session } from 'electron'
import { createMainWindow } from './windows/mainWindow'
import { registerIpc } from './ipc'
import { setupTray, setupHotkey, applyAutostart } from './tray'
import { getSetting } from './core/settings'
import { ensureOllama, stopOllama } from './core/ollama'
import { listProviders, getSelectedId } from './core/secrets'
import { hideCapsule } from './windows/capsuleWindow'
import { openCaptureWindow } from './windows/captureWindow'
import { recoverFrozenOnStartup, resumeAllFrozen } from './core/procControl'

app.setAppUserModelId('com.vigil.windows')

// Capsule and overlay windows are created on demand by the session orchestrator (Task 14).
// This entry point bootstraps the main window, tray, hotkey, and app lifecycle.

app.whenReady().then(() => {
  // Vigil only talks to the AI provider (domestic 智谱) and local Ollama — neither needs a proxy.
  // Force DIRECT so a flaky system proxy (FlClash etc.) can't cause transient "fetch failed" / 401.
  void session.defaultSession.setProxy({ mode: 'direct' })
  registerIpc()
  // resume anything left frozen by a previous (possibly crashed) run — never leave a process suspended
  try { recoverFrozenOnStartup() } catch { /* ignore */ }
  createMainWindow()
  setupTray()
  setupHotkey()
  try {
    const hk = String(getSetting('capture.hotkey') || 'CommandOrControl+Shift+Q')
    if (hk) globalShortcut.register(hk, () => openCaptureWindow())
  } catch { /* hotkey may be taken */ }
  applyAutostart(getSetting('general.launchAtLogin') as boolean)
  // Start a local Ollama only while the app is open, if the selected provider points at it.
  const providers = listProviders()
  const selected = providers.find((p) => p.id === getSelectedId()) ?? providers[0]
  if (selected) void ensureOllama(selected.baseURL)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  // On Windows: do not quit — the app lives in the tray.
  // On macOS: standard behavior (no-op here, handled by 'activate').
})

app.on('before-quit', () => {
  try { resumeAllFrozen() } catch { /* ignore */ }
  stopOllama()
  // release the reserved top strip so the desktop work area is restored even if quit mid-session
  try { hideCapsule() } catch { /* ignore */ }
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})
