// taskbar.ts — reflect focus state on the Windows taskbar button via the progress overlay.
// fully → green (normal), wandering/idle → yellow (paused), distracted → red (error).
import { getMainWindow } from './mainWindow'
import type { Level } from '../../shared/types'

export function updateTaskbar(level: Level, elapsedSec: number, plannedSec: number): void {
  const win = getMainWindow()
  if (!win || win.isDestroyed()) return
  const frac = plannedSec > 0 ? Math.min(1, Math.max(0, elapsedSec / plannedSec)) : 0
  const mode: 'normal' | 'paused' | 'error' = level === 'distracted' ? 'error' : level === 'fully' ? 'normal' : 'paused'
  try { win.setProgressBar(frac, { mode }) } catch { /* ignore */ }
}

export function clearTaskbar(): void {
  const win = getMainWindow()
  if (!win || win.isDestroyed()) return
  try { win.setProgressBar(-1) } catch { /* ignore */ }
}
