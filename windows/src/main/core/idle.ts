import { powerMonitor } from 'electron'

/** Seconds since the last user input (keyboard/mouse). */
export function idleSeconds(): number {
  return powerMonitor.getSystemIdleTime()
}
