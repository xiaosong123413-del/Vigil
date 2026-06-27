import { contextBridge, ipcRenderer } from 'electron'
import type { VigilApi } from '../shared/types'

function sub(channel: string, cb: (...args: unknown[]) => void): () => void {
  const listener = (_e: unknown, ...args: unknown[]) => cb(...args)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: VigilApi = {
  startSession: (promise, durationSec, project, taskPath) => ipcRenderer.invoke('start-session', promise, durationSec, project, taskPath),
  stopSession: () => ipcRenderer.invoke('stop-session'),
  getHistory: () => ipcRenderer.invoke('get-history'),
  getSession: (id) => ipcRenderer.invoke('get-session', id),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSetting: (key, value) => ipcRenderer.invoke('set-setting', key, value),
  getProviders: () => ipcRenderer.invoke('get-providers'),
  upsertProvider: (p, apiKey) => ipcRenderer.invoke('upsert-provider', p, apiKey),
  removeProvider: (id) => ipcRenderer.invoke('remove-provider', id),
  selectProvider: (id) => ipcRenderer.invoke('select-provider', id),
  getStreak: () => ipcRenderer.invoke('get-streak'),
  getScreenshot: (relPath) => ipcRenderer.invoke('get-screenshot', relPath),
  testProvider: (p, apiKey, withImage) => ipcRenderer.invoke('test-provider', p, apiKey, withImage),
  validatePromise: (promise) => ipcRenderer.invoke('validate-promise', promise),
  getTimers: () => ipcRenderer.invoke('get-timers'),
  setTimers: (mins) => ipcRenderer.invoke('set-timers', mins),
  getLastPromise: () => ipcRenderer.invoke('get-last-promise'),
  setLastPromise: (promise, minutes) => ipcRenderer.invoke('set-last-promise', promise, minutes),
  openLogsDir: () => ipcRenderer.send('open-logs-dir'),
  capsuleHover: (expanded) => ipcRenderer.send('capsule-hover', expanded),
  openCapture: () => ipcRenderer.send('open-capture'),
  captureClose: () => ipcRenderer.send('capture-close'),
  captureAdd: (raw, imageDataUrl) => ipcRenderer.invoke('capture-add', raw, imageDataUrl),
  inboxList: () => ipcRenderer.invoke('inbox-list'),
  inboxUpdate: (id, draft) => ipcRenderer.invoke('inbox-update', id, draft),
  inboxConfirm: (id) => ipcRenderer.invoke('inbox-confirm', id),
  inboxDelete: (id) => ipcRenderer.invoke('inbox-delete', id),
  getProjects: () => ipcRenderer.invoke('get-projects'),
  getTodayTasks: () => ipcRenderer.invoke('get-today-tasks'),
  getTaskSuggest: () => ipcRenderer.invoke('get-task-suggest'),
  getSessionState: () => ipcRenderer.invoke('get-session-state'),
  classifyPromise: (promise) => ipcRenderer.invoke('classify-promise', promise),
  completeTask: (path) => ipcRenderer.invoke('complete-task', path),
  reopenTask: (path) => ipcRenderer.invoke('reopen-task', path),
  declutterScan: (promise) => ipcRenderer.invoke('declutter-scan', promise),
  declutterApply: (items) => ipcRenderer.invoke('declutter-apply', items),
  declutterRestore: () => ipcRenderer.invoke('declutter-restore'),
  memPercent: () => ipcRenderer.invoke('mem-percent'),
  tabsConnected: () => ipcRenderer.invoke('tabs-connected'),
  tabsList: () => ipcRenderer.invoke('tabs-list'),
  tabsClose: (ids) => ipcRenderer.invoke('tabs-close', ids),
  tabsConnect: () => ipcRenderer.invoke('tabs-connect'),
  imBack: () => ipcRenderer.send('overlay-im-back'),
  suppress: () => ipcRenderer.send('overlay-suppress'),
  overlayInteractive: (on) => ipcRenderer.send('overlay-interactive', on),
  onCapsuleState: (cb) => sub('capsule-state', cb as (...args: unknown[]) => void),
  onCapsuleExpand: (cb) => sub('capsule-expand', cb as (...args: unknown[]) => void),
  onOverlayShow: (cb) => sub('overlay-show', cb as (...args: unknown[]) => void),
  onOverlayHide: (cb) => sub('overlay-hide', cb as (...args: unknown[]) => void),
  onSessionPhase: (cb) => sub('session-phase', cb as (...args: unknown[]) => void),
  onSessionTick: (cb) => sub('session-tick', cb as (...args: unknown[]) => void),
  onPlaySound: (cb) => sub('play-sound', cb as (...args: unknown[]) => void),
  onOpenPromise: (cb) => sub('open-promise', cb as (...args: unknown[]) => void),
  onOpenSettings: (cb) => sub('open-settings', cb as (...args: unknown[]) => void),
  onFocusUpdated: (cb) => sub('focus-updated', cb as (...args: unknown[]) => void),
  onOpenInbox: (cb) => sub('open-inbox', cb as (...args: unknown[]) => void),
  onInboxChanged: (cb) => sub('inbox-changed', cb as (...args: unknown[]) => void)
}

contextBridge.exposeInMainWorld('vigil', api)
