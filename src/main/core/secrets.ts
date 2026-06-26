// secrets.ts — per-provider API key encrypted with safeStorage (DPAPI on Windows)
// provider list + selectedId persisted via electron-store

import { app, safeStorage } from 'electron'
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'fs'
import { join } from 'path'
import type { AIProvider } from '../../shared/types'

function secretsDir(): string {
  const d = join(app.getPath('userData'), 'secrets')
  mkdirSync(d, { recursive: true })
  return d
}

function keyPath(id: string): string {
  return join(secretsDir(), `${id}.bin`)
}

export function saveKey(id: string, apiKey: string): void {
  writeFileSync(keyPath(id), safeStorage.encryptString(apiKey))
}

export function loadKey(id: string): string | null {
  const p = keyPath(id)
  if (!existsSync(p)) return null
  try {
    return safeStorage.decryptString(readFileSync(p))
  } catch {
    return null
  }
}

export function deleteKey(id: string): void {
  const p = keyPath(id)
  if (existsSync(p)) rmSync(p)
}

let _store: any = null
function store(): any {
  if (!_store) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Store = require('electron-store')
    _store = new Store({
      name: 'providers',
      defaults: { providers: [] as AIProvider[], selectedId: null as string | null }
    })
  }
  return _store
}

export function listProviders(): AIProvider[] {
  return store().get('providers')
}

export function getSelectedId(): string | null {
  return store().get('selectedId')
}

export function setSelectedId(id: string | null): void {
  store().set('selectedId', id)
}

export function upsertProvider(p: AIProvider): void {
  const list: AIProvider[] = store().get('providers')
  const idx = list.findIndex((x: AIProvider) => x.id === p.id)
  const next = idx >= 0 ? list.map((x: AIProvider) => (x.id === p.id ? p : x)) : [...list, p]
  store().set('providers', next)
}

export function removeProvider(id: string): void {
  store().set(
    'providers',
    (store().get('providers') as AIProvider[]).filter((x: AIProvider) => x.id !== id)
  )
  deleteKey(id)
  if (getSelectedId() === id) setSelectedId(null)
}
