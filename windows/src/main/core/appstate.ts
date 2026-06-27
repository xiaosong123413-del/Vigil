// Small persisted UI state (last promise text, last chosen duration) via electron-store.
type StateStore = { get: (k: string) => unknown; set: (k: string, v: unknown) => void }
let store: StateStore | undefined
function s(): StateStore {
  if (store) return store
  const Store = require('electron-store')
  store = new Store({ name: 'state', defaults: { lastPromise: '', lastMinutes: 25 } }) as StateStore
  return store
}

export function getLastPromise(): { promise: string; minutes: number } {
  return { promise: String(s().get('lastPromise') ?? ''), minutes: Number(s().get('lastMinutes') ?? 25) }
}

export function setLastPromise(promise: string, minutes: number): void {
  s().set('lastPromise', promise)
  s().set('lastMinutes', minutes)
}
