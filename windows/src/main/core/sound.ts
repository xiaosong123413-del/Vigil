import { app } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { getCapsule } from '../windows/capsuleWindow'
import { getSetting } from './settings'

function soundFile(name: string): string {
  const dir = app.isPackaged
    ? join(process.resourcesPath, 'sounds')
    : join(app.getAppPath(), 'resources', 'sounds')
  return pathToFileURL(join(dir, `${name}.wav`)).href
}

export function playCue(name: 'start' | 'distract' | 'complete' | 'idle'): void {
  if (!getSetting('sound.enabled')) return
  const file = soundFile(name === 'idle' ? 'distract' : name)
  const volume = getSetting('sound.volume') as number
  getCapsule()?.webContents.send('play-sound', { src: file, volume })
}
