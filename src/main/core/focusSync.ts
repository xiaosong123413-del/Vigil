// focusSync.ts — DO client for the canonical focus-session room (bujo-realtime FocusRoom).
// append = one-shot HTTP POST (global fetch, no deps); list = one-shot WebSocket round-trip;
// subscribe = persistent WebSocket with exponential backoff for live `focus_added` pushes.
//
// Single source of truth: Vigil's focus picture/history/streak come from this DO, not local vigil.db.
// Every call here is defensive — a network failure must NEVER break Vigil's capture/overlay/review flow.

import os from 'os'
import WebSocket from 'ws'
import { getSetting } from './settings'
import type { FocusSession } from './focusMap'

const LIST_TIMEOUT_MS = 8000
const APPEND_TIMEOUT_MS = 8000

// Cloud sync is opt-in. Both the base URL and the room token come from user settings and are
// empty by default, so a fresh install is fully local and contacts no endpoint. Configure your
// own Cloudflare DO worker URL + a shared token (see settings.ts) to enable cross-device merge.
function focusBase(): string {
  return String(getSetting('focus.doBase') || '').trim()
}
export function focusToken(): string {
  return String(getSetting('focus.doToken') || '').trim()
}
/** True only when the user has configured their own endpoint + token. */
export function syncEnabled(): boolean {
  return focusBase().length > 0 && focusToken().length > 0
}

/** Stable per-machine device id for FocusSession.device. */
export function deviceId(): string {
  try {
    return os.hostname() || 'pc'
  } catch {
    return 'pc'
  }
}

function httpUrl(): string {
  const base = focusBase()
  return base + (base.endsWith('/') ? '' : '/') + encodeURIComponent(focusToken())
}
function wsUrl(role: string): string {
  const base = focusBase().replace(/^http/, 'ws')
  const sep = base.endsWith('/') ? '' : '/'
  return base + sep + encodeURIComponent(focusToken()) + '?role=' + encodeURIComponent(role)
}

export interface AppendResult {
  ok: boolean
  error?: string
}

/**
 * Append one FocusSession to the DO via HTTP POST. Resolves {ok:false,error} on any failure
 * (never throws) so callers can fire-and-forget without guarding the whole session flow.
 */
export async function appendSession(session: FocusSession): Promise<AppendResult> {
  if (!syncEnabled()) return { ok: true }
  try {
    const res = await fetch(httpUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(session),
      signal: AbortSignal.timeout(APPEND_TIMEOUT_MS)
    })
    if (!res.ok) {
      let detail = 'HTTP ' + res.status
      try {
        const j = (await res.json()) as { error?: string }
        if (j && j.error) detail = j.error
      } catch {
        /* body not json */
      }
      return { ok: false, error: detail }
    }
    // worker returns {ok:true} or {ok:false,error}
    try {
      const j = (await res.json()) as AppendResult
      if (j && typeof j.ok === 'boolean') return j
    } catch {
      /* assume ok on 2xx with empty/non-json body */
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Fetch the full focus-session list from the DO via a one-shot WebSocket round-trip
 * (connect → send focus_list → await focus_list_reply → close). Resolves [] on any failure.
 */
export function listSessions(opts?: { since?: number; limit?: number }): Promise<FocusSession[]> {
  if (!syncEnabled()) return Promise.resolve([])
  return new Promise<FocusSession[]>((resolve) => {
    let settled = false
    let ws: WebSocket | null = null
    const done = (sessions: FocusSession[]): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        ws?.close()
      } catch {
        /* ignore */
      }
      resolve(sessions)
    }
    const timer = setTimeout(() => done([]), LIST_TIMEOUT_MS)
    try {
      ws = new WebSocket(wsUrl('pc'))
    } catch {
      done([])
      return
    }
    ws.on('open', () => {
      try {
        ws?.send(JSON.stringify({ t: 'focus_list', since: opts?.since, limit: opts?.limit }))
      } catch {
        done([])
      }
    })
    ws.on('message', (raw: WebSocket.RawData) => {
      let msg: { t?: string; sessions?: unknown }
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (msg.t === 'focus_list_reply') {
        done(Array.isArray(msg.sessions) ? (msg.sessions as FocusSession[]) : [])
      }
    })
    ws.on('error', () => done([]))
    ws.on('close', () => done([]))
  })
}

export interface Subscription {
  stop: () => void
}

/**
 * Open a persistent WebSocket (role=pc) and invoke onAdded for each `focus_added` push, so the
 * history view can live-refresh when the phone (or another device) appends a session. Reconnects
 * with exponential backoff. Returns a handle to stop it.
 */
export function subscribe(onAdded: (session: FocusSession) => void): Subscription {
  if (!syncEnabled()) return { stop: () => {} }
  let stopped = false
  let ws: WebSocket | null = null
  let backoff = 1000
  const MAX_BACKOFF = 30000
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const scheduleReconnect = (): void => {
    if (stopped) return
    if (reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, backoff)
    backoff = Math.min(MAX_BACKOFF, backoff * 2)
  }

  const connect = (): void => {
    if (stopped) return
    try {
      ws = new WebSocket(wsUrl('pc'))
    } catch {
      scheduleReconnect()
      return
    }
    ws.on('open', () => {
      backoff = 1000 // reset on a healthy connection
    })
    ws.on('message', (raw: WebSocket.RawData) => {
      let msg: { t?: string; session?: unknown }
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (msg.t === 'focus_added' && msg.session) {
        try {
          onAdded(msg.session as FocusSession)
        } catch {
          /* listener error must not kill the socket */
        }
      }
    })
    ws.on('error', () => {
      /* close handler will schedule reconnect */
    })
    ws.on('close', () => {
      if (!stopped) scheduleReconnect()
    })
  }

  connect()

  return {
    stop: () => {
      stopped = true
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      try {
        ws?.close()
      } catch {
        /* ignore */
      }
    }
  }
}
