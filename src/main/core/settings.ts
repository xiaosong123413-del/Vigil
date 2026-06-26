// settings.ts — user-tunable knobs persisted via electron-store (lazy, no top-level import)

export const DEFAULTS = {
  'capture.dhashThreshold': 30,
  'capture.tickSec': 5,
  'capture.maxAIIntervalSec': 30,
  'capture.idleThresholdSec': 60,
  'capture.aiHardTimeoutSec': 30,
  // screen-judgment context fed to the model each frame: 'off' | 'recent' (last few frames) | 'summary' (whole-session trajectory)
  'capture.contextMode': 'recent',
  // how readily off-task content is flagged distracted: '宽松' | '标准' | '严格'
  'capture.sensitivity': '标准',
  'debug.enabled': false,
  'alert.distract.intervalEnabled': true,
  'alert.distract.intervalSec': 30,
  'alert.idle.enabled': true,
  'alert.idle.thresholdSec': 120,
  'alert.idle.repeatSec': 30,
  'alert.wandering.enabled': true,
  'alert.wandering.thresholdSec': 120,
  'alert.wandering.intervalSec': 60,
  'overlay.enabled': true,
  'sound.enabled': true,
  'sound.volume': 0.7,
  'sound.start': 'start',
  'sound.distract': 'distract',
  'sound.complete': 'complete',
  'general.launchAtLogin': false,
  'general.responseLanguage': '简体中文',
  'promise.aiCheck': true,
  // Optional cross-device focus-session sync via a Cloudflare Durable Object. OFF by default:
  // leave focus.doBase empty to keep Vigil fully local (contacts no endpoint). To enable, set
  // focus.doBase to your own worker URL (e.g. 'https://your-worker.example.com/focus/') and
  // focus.doToken to a shared room token that matches your other device. No endpoint or token
  // is shipped with the project.
  'focus.doBase': '',
  'focus.doToken': '',
  // inbox / quick-capture → Obsidian TaskNotes vault. Set your own vault path in Settings.
  'integration.vaultPath': '',
  'integration.inboxFolder': '02TaskNotes/Tasks',
  'capture.hotkey': 'CommandOrControl+Shift+Q',
  'capture.aiDraft': true
} as const

export type SettingsKey = keyof typeof DEFAULTS
export type Settings = { [K in SettingsKey]: typeof DEFAULTS[K] }

let _store: any = null
function store(): any {
  if (!_store) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Store = require('electron-store')
    // accessPropertiesByDotNotation: false — our keys contain dots ("capture.tickSec" etc.) and MUST
    // be treated as literal keys. With the default (true), set("capture.tickSec", v) writes a nested
    // object { capture: { tickSec: v } } that the UI (which reads the flat key) never sees → settings
    // appeared to never save.
    _store = new Store({ defaults: DEFAULTS, accessPropertiesByDotNotation: false })
    migrateFlatten(_store)
  }
  return _store
}

// One-time repair for configs written by older builds (dot-notation was ON): changed settings were
// saved as nested groups, e.g. { promise: { aiCheck: true } }. Flatten them back into dotted keys so
// the user's previously-changed values are recovered, then drop the nested junk.
function migrateFlatten(s: { store: Record<string, unknown> }): void {
  try {
    const raw = s.store
    const isGroup = (k: string, v: unknown): boolean =>
      !k.includes('.') && !!v && typeof v === 'object' && !Array.isArray(v)
    if (!Object.entries(raw).some(([k, v]) => isGroup(k, v))) return
    const flat: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(raw)) if (k.includes('.')) flat[k] = v
    for (const [k, v] of Object.entries(raw)) {
      if (isGroup(k, v)) for (const [sub, sv] of Object.entries(v as Record<string, unknown>)) flat[`${k}.${sub}`] = sv
    }
    s.store = { ...DEFAULTS, ...flat }
  } catch {
    /* ignore */
  }
}

export function getSetting<K extends SettingsKey>(key: K): Settings[K] {
  const v = store().get(key)
  // electron-store may return undefined for keys added after the config file was first written —
  // always fall back to the built-in default so numeric settings never become NaN downstream.
  return (v === undefined || v === null ? DEFAULTS[key] : v) as Settings[K]
}

export function setSetting<K extends SettingsKey>(key: K, value: Settings[K]): void {
  store().set(key, value)
}

export function allSettings(): Settings {
  return { ...DEFAULTS, ...store().store }
}
