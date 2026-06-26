import { useEffect, useRef, useState } from 'react'
import type { SessionRow, ReviewResult, SessionPhase, SessionTick, Level, PromiseCheck } from '@shared/types'
import Onboarding from './Onboarding'
import Settings from './Settings'
import Detail from './Detail'
import StudyMode from './StudyMode'
import Inbox from './Inbox'
import { RatioBar } from './RatioBar'

type View = 'home' | 'promise' | 'running' | 'analyzing' | 'review' | 'break' | 'settings' | 'onboarding' | 'detail' | 'study' | 'inbox'
const PRESETS = [10, 15, 25, 45, 60]
const BG = 'linear-gradient(160deg,#dce9fb,#c9dbf3)'
const INK = '#16365c'
const SUB = '#5b6b7e'
const ACCENT = '#2f6fdf'
const CARD = 'rgba(255,255,255,0.66)'

const LV: Record<Level, { c: string; t: string }> = {
  fully: { c: '#1d9e55', t: '专注' },
  wandering: { c: '#c79a00', t: '走神' },
  distracted: { c: '#d9382b', t: '分心' },
  idle: { c: '#c98a1e', t: '闲置' }
}

function mmss(s: number): string { const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, '0')}` }
function fmtDate(ms: number): string { const d = new Date(ms); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
function fmtMD(ms: number): string { const d = new Date(ms); return `${d.getMonth() + 1}月${d.getDate()}日` }
function dominant(h: SessionRow): Level {
  const e: [Level, number][] = [['fully', h.fullyRatio], ['wandering', h.wanderingRatio], ['distracted', h.distractedRatio], ['idle', h.idleRatio]]
  return e.reduce((a, b) => (b[1] > a[1] ? b : a))[0]
}

export default function App(): JSX.Element {
  const [view, setView] = useState<View>('home')
  const [history, setHistory] = useState<SessionRow[]>([])
  const [streak, setStreak] = useState<{ currentStreak: number; longestStreak: number; lastActiveDate: number | null }>({ currentStreak: 0, longestStreak: 0, lastActiveDate: null })
  const [promise, setPromise] = useState('')
  const [minutes, setMinutes] = useState(25)
  const [presets, setPresets] = useState<number[]>(PRESETS)
  const [review, setReview] = useState<ReviewResult | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [tick, setTick] = useState<SessionTick | null>(null)
  const [breakLeft, setBreakLeft] = useState(0)
  const [breakMenu, setBreakMenu] = useState(false)
  const breakTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const [aiCheck, setAiCheck] = useState(false)
  const [checking, setChecking] = useState(false)
  const [check, setCheck] = useState<PromiseCheck | null>(null)
  const [inboxCount, setInboxCount] = useState(0)

  async function refresh(): Promise<void> {
    setHistory(await window.vigil.getHistory())
    const st = await window.vigil.getStreak(); if (st) setStreak(st)
  }
  useEffect(() => {
    void refresh()
    window.vigil.getProviders().then(ps => { if (ps.length === 0) setView('onboarding') })
    window.vigil.getLastPromise().then((s) => { setPromise(s.promise); setMinutes(s.minutes) })
    window.vigil.getTimers().then(setPresets)
    window.vigil.getSettings().then((s) => setAiCheck(Boolean(s['promise.aiCheck'])))
    const un = window.vigil.onSessionPhase((phase: SessionPhase, payload?: ReviewResult) => {
      if (phase === 'running') { setTick(null); setView('running') }
      else if (phase === 'analyzing') setView('analyzing')
      else if (phase === 'completed') { setReview(payload ?? null); setView('review'); void refresh() }
      else setView('home')
    })
    const unT = window.vigil.onSessionTick((t) => setTick(t))
    const un2 = window.vigil.onOpenPromise(() => setView('promise'))
    const un3 = window.vigil.onOpenSettings(() => setView('settings'))
    const unF = window.vigil.onFocusUpdated(() => { void refresh() })
    const refreshInbox = (): void => { window.vigil.inboxList().then((l) => setInboxCount(l.length)).catch(() => {}) }
    refreshInbox()
    const un4 = window.vigil.onOpenInbox(() => setView('inbox'))
    const un5 = window.vigil.onInboxChanged(refreshInbox)
    // window is hidden to tray then re-shown without remounting → React state goes stale.
    // refresh history/streak/inbox whenever the window regains focus or becomes visible again.
    const onVisible = (): void => { if (!document.hidden) { void refresh(); refreshInbox() } }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => { un(); unT(); un2(); un3(); unF(); un4(); un5(); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible) }
  }, [])

  async function actuallyStart(): Promise<void> {
    setChecking(false); setCheck(null)
    await window.vigil.setLastPromise(promise.trim(), minutes)
    await window.vigil.startSession(promise.trim(), minutes * 60)
  }
  async function start(): Promise<void> {
    if (!promise.trim()) return
    if (!aiCheck) { await actuallyStart(); return }
    setCheck(null); setChecking(true)
    try {
      const r = await window.vigil.validatePromise(promise.trim())
      setChecking(false)
      if (r.offline) { setCheck(r); return }
      if (!r.ok && r.suggestion) { setCheck(r); return }
      await actuallyStart()
    } catch { setChecking(false); await actuallyStart() }
  }
  async function stop(): Promise<void> { await window.vigil.stopSession() }

  function startBreak(min: number): void {
    setBreakMenu(false)
    setBreakLeft(min * 60)
    setView('break')
    if (breakTimer.current) clearInterval(breakTimer.current)
    breakTimer.current = setInterval(() => {
      setBreakLeft((s) => {
        if (s <= 1) { endBreak(); return 0 }
        return s - 1
      })
    }, 1000)
  }
  function endBreak(): void {
    if (breakTimer.current) { clearInterval(breakTimer.current); breakTimer.current = null }
    setView('promise')
  }

  const remaining = tick ? tick.remainingSec : minutes * 60

  if (view === 'study') return <StudyMode onExit={() => { setView('home'); void refresh() }} />

  return (
    <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', background: BG, color: INK, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 36, flex: '0 0 auto', WebkitAppRegion: 'drag' } as React.CSSProperties} />
      <div style={{ flex: 1, overflow: 'auto', padding: '0 22px 20px' }}>

        {view === 'home' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 24, fontWeight: 600 }}>Vigil</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <button onClick={() => setView('inbox')} title="收集箱（随手记 Ctrl+Shift+Q）" style={{ WebkitAppRegion: 'no-drag', position: 'relative', background: 'transparent', border: 'none', fontSize: 17, cursor: 'pointer', color: SUB, padding: '4px 7px' } as React.CSSProperties}>📥{inboxCount > 0 ? <span style={{ position: 'absolute', top: 1, right: 1, minWidth: 15, height: 15, lineHeight: '15px', fontSize: 10, fontWeight: 700, color: '#fff', background: ACCENT, borderRadius: 999, padding: '0 3px', boxSizing: 'border-box', textAlign: 'center' }}>{inboxCount}</span> : null}</button>
                <button onClick={() => setView('settings')} style={{ WebkitAppRegion: 'no-drag', background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: SUB, padding: '4px 6px' } as React.CSSProperties}>⚙</button>
              </div>
            </div>
            <div style={{ fontSize: 12.5, color: SUB, margin: '2px 0 16px' }}>点「开始专注」或按 Ctrl + 空格 弹出输入框</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: CARD, border: '1px solid rgba(255,255,255,0.85)', borderRadius: 14, padding: '14px 16px' }}>
              <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(245,166,35,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flex: '0 0 auto' }}>⚡</div>
              <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1, color: INK, flex: '0 0 auto' }}>{streak.currentStreak}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>连续打卡天数</div>
                <div style={{ fontSize: 12, color: SUB }}>最长 {streak.longestStreak} 天</div>
              </div>
              {streak.lastActiveDate != null && (
                <div style={{ textAlign: 'right', fontSize: 11, color: SUB }}>上次打卡<div style={{ fontSize: 13, color: INK, fontWeight: 600, marginTop: 2 }}>{fmtMD(streak.lastActiveDate)}</div></div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 10, margin: '14px 0' }}>
              <button onClick={() => setView('promise')} style={{ WebkitAppRegion: 'no-drag', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: ACCENT, color: '#fff', border: 'none', borderRadius: 12, padding: '12px 8px', cursor: 'pointer', boxShadow: '0 4px 14px rgba(47,111,223,0.35)' } as React.CSSProperties}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>◎ 开始专注</span>
                <span style={{ fontSize: 11, opacity: 0.85 }}>工作模式 · AI 看屏</span>
              </button>
              <button onClick={() => setView('study')} style={{ WebkitAppRegion: 'no-drag', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: CARD, color: INK, border: '1px solid rgba(255,255,255,0.85)', borderRadius: 12, padding: '12px 8px', cursor: 'pointer' } as React.CSSProperties}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>🏔 自习模式</span>
                <span style={{ fontSize: 11, color: SUB }}>全屏氛围 · 不看屏</span>
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: SUB, margin: '4px 0 2px' }}>
              <span>历史会话 · 共 {history.length} 条</span>
            </div>
            {history.length === 0 && <div style={{ fontSize: 12.5, color: SUB, padding: '18px 0', textAlign: 'center' }}>还没有专注记录，开始第一次吧。</div>}
            {history.map((h) => (
              <div key={h.id} onClick={() => { setDetailId(h.id); setView('detail') }} style={{ WebkitAppRegion: 'no-drag', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid rgba(22,54,92,0.1)', cursor: 'pointer' } as React.CSSProperties}>
                {h.kind === 'study'
                  ? <span style={{ fontSize: 12, flex: '0 0 auto', width: 8, textAlign: 'center', lineHeight: 1 }} aria-label="自习">🏔</span>
                  : h.kind === 'phone'
                    ? <span style={{ fontSize: 12, flex: '0 0 auto', width: 8, textAlign: 'center', lineHeight: 1 }} aria-label="手机前">📱</span>
                    : <span style={{ width: 7, height: 7, borderRadius: 999, background: LV[dominant(h)].c, flex: '0 0 auto' }} />}
                <div style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.promise || (h.kind === 'phone' ? '手机前专注' : '专注')}</div>
                <div style={{ fontSize: 11.5, color: SUB, flex: '0 0 auto', textAlign: 'right' }}>{Math.round((h.actualDuration ?? 0) / 60)} min · {h.kind === 'study' ? '自习' : fmtDate(h.startedAt)}</div>
                <span style={{ color: 'rgba(22,54,92,0.32)', fontSize: 16, flex: '0 0 auto' }}>›</span>
              </div>
            ))}
            <div style={{ fontSize: 11, color: SUB, textAlign: 'center', marginTop: 20, opacity: 0.75 }}>专注由本地 Vigil 看屏判断 · 守护每一次承诺</div>
          </>
        )}

        {view === 'promise' && (
          <div style={{ paddingTop: 8 }}>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>这次专注做什么？</div>
            <div style={{ fontSize: 12.5, color: SUB, marginBottom: 10 }}>我这次要专注于…</div>
            <textarea value={promise} onChange={(e) => setPromise(e.target.value)} placeholder="例：完成季度报告初稿" rows={3}
              style={{ WebkitAppRegion: 'no-drag', width: '100%', boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 10, padding: '10px 12px', fontSize: 14, color: INK, resize: 'none', fontFamily: 'inherit' } as React.CSSProperties} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '14px 0' }}>
              <span style={{ fontSize: 13, color: SUB }}>时长</span>
              {presets.map((m) => (
                <button key={m} onClick={() => setMinutes(m)} style={{ WebkitAppRegion: 'no-drag', fontSize: 13, padding: '5px 13px', borderRadius: 999, border: 'none', cursor: 'pointer', background: minutes === m ? ACCENT : 'rgba(255,255,255,0.7)', color: minutes === m ? '#fff' : INK } as React.CSSProperties}>{m}</button>
              ))}
              <span style={{ fontSize: 13, color: SUB }}>自定义</span>
              <input type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 1))} style={{ WebkitAppRegion: 'no-drag', width: 56, boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 8, padding: '6px 8px', fontSize: 13, fontFamily: 'inherit', textAlign: 'center' } as React.CSSProperties} />
              <span style={{ fontSize: 13, color: SUB }}>分钟</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setView('home')} style={{ WebkitAppRegion: 'no-drag', fontSize: 13, padding: '8px 16px', borderRadius: 8, border: 'none', background: '#e7e9ec', color: '#3a4654', cursor: 'pointer' } as React.CSSProperties}>取消</button>
              <button disabled={checking} onClick={() => void start()} style={{ WebkitAppRegion: 'no-drag', fontSize: 13, padding: '8px 18px', borderRadius: 8, border: 'none', background: ACCENT, color: '#fff', cursor: 'pointer', fontWeight: 600, opacity: checking ? 0.6 : 1 } as React.CSSProperties}>{checking ? '校验中…' : `开始 ${minutes} 分钟`}</button>
            </div>
            {check?.offline && (
              <div style={{ marginTop: 14, background: 'rgba(255,255,255,0.7)', borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#b3261e' }}>无法连接 AI 服务</div>
                <div style={{ fontSize: 12, color: SUB, margin: '4px 0 10px' }}>目标校验需要 AI，可稍后重试或直接离线开始。</div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button onClick={() => void start()} style={{ WebkitAppRegion: 'no-drag', fontSize: 12.5, padding: '7px 14px', borderRadius: 8, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, cursor: 'pointer' } as React.CSSProperties}>重试</button>
                  <button onClick={() => void actuallyStart()} style={{ WebkitAppRegion: 'no-drag', fontSize: 12.5, padding: '7px 14px', borderRadius: 8, border: 'none', background: ACCENT, color: '#fff', cursor: 'pointer' } as React.CSSProperties}>仍然开始（离线）</button>
                </div>
              </div>
            )}
            {check && !check.offline && !check.ok && check.suggestion && (
              <div style={{ marginTop: 14, background: 'rgba(245,166,35,0.13)', borderRadius: 10, padding: '11px 13px' }}>
                <div style={{ fontSize: 12.5, color: '#7a5a00', lineHeight: 1.6 }}>💡 {check.suggestion}</div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
                  <button onClick={() => setCheck(null)} style={{ WebkitAppRegion: 'no-drag', fontSize: 12.5, padding: '7px 14px', borderRadius: 8, border: 'none', background: '#e7e9ec', color: '#3a4654', cursor: 'pointer' } as React.CSSProperties}>取消</button>
                  <button onClick={() => void actuallyStart()} style={{ WebkitAppRegion: 'no-drag', fontSize: 12.5, padding: '7px 14px', borderRadius: 8, border: 'none', background: ACCENT, color: '#fff', cursor: 'pointer' } as React.CSSProperties}>仍然开始</button>
                </div>
              </div>
            )}
          </div>
        )}

        {view === 'running' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 20, fontWeight: 600 }}>Vigil</div>
              <button onClick={() => setView('settings')} style={{ WebkitAppRegion: 'no-drag', background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: SUB, padding: '4px 6px' } as React.CSSProperties}>⚙</button>
            </div>
            <div style={{ fontSize: 12.5, color: SUB, margin: '2px 0 24px' }}>点「开始专注」或按 Ctrl + 空格 弹出输入框</div>

            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#1d9e55', background: 'rgba(29,158,85,0.12)', padding: '3px 12px', borderRadius: 999 }}>
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: '#1d9e55' }} />进行中
                </span>
                <div style={{ fontSize: 17, fontWeight: 600, marginTop: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{promise || '专注中…'}</div>
              </div>
              <div style={{ fontSize: 46, fontWeight: 300, fontVariantNumeric: 'tabular-nums', color: INK, flex: '0 0 auto', lineHeight: 1 }}>{mmss(remaining)}</div>
            </div>

            {minutes > 0 ? (
              <div style={{ marginTop: 16 }}>
                <div style={{ height: 6, borderRadius: 999, background: 'rgba(22,54,92,0.1)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, ((minutes * 60 - remaining) / (minutes * 60)) * 100))}%`, background: LV[tick ? tick.level : 'fully'].c, borderRadius: 999, transition: 'width 0.9s linear' }} />
                </div>
                <div style={{ fontSize: 11.5, color: SUB, marginTop: 5 }}>已专注 {Math.max(0, Math.round((minutes * 60 - remaining) / 60))} 分 / 共 {minutes} 分</div>
              </div>
            ) : null}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 22 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#fff', background: LV[tick ? tick.level : 'fully'].c, padding: '2px 10px', borderRadius: 999, flex: '0 0 auto' }}>{LV[tick ? tick.level : 'fully'].t}</span>
              <span style={{ fontSize: 12.5, color: SUB, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tick ? (tick.reasoning || (tick.reused ? '画面无显著变化，复用上次判断' : (tick.level === 'idle' ? '似乎不在电脑前' : '观察中…'))) : '等待首次判断…'}</span>
            </div>
            {tick && (tick.dhashDistance != null || tick.frontApp) ? (
              <div style={{ marginTop: 5, fontSize: 11, color: 'rgba(91,107,126,0.7)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {tick.dhashDistance != null ? `dHash=${tick.dhashDistance}　` : ''}{tick.reused ? '复用' : 'AI 含截图'}{tick.frontApp ? `　${tick.frontApp}` : ''}
              </div>
            ) : null}
            {tick?.error ? <div style={{ marginTop: 5, fontSize: 11, color: '#c0392b' }}>⚠ {tick.error}</div> : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 30 }}>
              <button onClick={() => void stop()} style={{ WebkitAppRegion: 'no-drag', fontSize: 13, padding: '8px 22px', borderRadius: 10, border: '1px solid rgba(0,0,0,0.12)', background: 'rgba(255,255,255,0.7)', color: INK, cursor: 'pointer' } as React.CSSProperties}>停止</button>
            </div>
          </>
        )}

        {view === 'analyzing' && (
          <div style={{ paddingTop: 60, textAlign: 'center', color: SUB }}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>✦</div>
            正在生成 AI 复盘…
          </div>
        )}

        {view === 'review' && review && (
          <div style={{ paddingTop: 8, textAlign: 'center' }}>
            <div style={{ width: 64, height: 64, borderRadius: 999, background: 'rgba(29,158,85,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '6px auto 10px' }}>
              <span style={{ fontSize: 30, color: '#1d9e55' }}>✓</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>专注完成</div>
            <div style={{ fontSize: 12.5, color: SUB, margin: '4px 0 14px' }}>太棒了！你完成了一次专注。</div>
            <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
              <div style={{ flex: 1, background: CARD, borderRadius: 10, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: SUB }}>计划时长</div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{minutes} 分钟</div>
              </div>
              <div style={{ flex: 1, background: CARD, borderRadius: 10, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: SUB }}>实际</div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{Math.round((review.actualDuration ?? 0) / 60)} 分钟</div>
              </div>
            </div>
            <div style={{ textAlign: 'left' }}><RatioBar r={review.ratios} /></div>
            <div style={{ textAlign: 'left', background: CARD, borderRadius: 12, padding: 13, margin: '14px 0' }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>✦ AI 总结</div>
              <div style={{ fontSize: 13, color: '#2a3f57', lineHeight: 1.7 }}>{review.summary || '这次没有生成复盘。'}</div>
            </div>
            <div style={{ fontSize: 12, color: SUB, textAlign: 'left', marginBottom: 8 }}>接下来</div>
            <button onClick={() => setView('promise')} style={{ WebkitAppRegion: 'no-drag', width: '100%', background: ACCENT, color: '#fff', border: 'none', borderRadius: 11, padding: 11, fontSize: 14, fontWeight: 600, cursor: 'pointer' } as React.CSSProperties}>↻ 再来一轮</button>
            <div style={{ display: 'flex', gap: 10, marginTop: 10, position: 'relative' }}>
              <button onClick={() => setBreakMenu((v) => !v)} style={{ WebkitAppRegion: 'no-drag', flex: 1, background: 'rgba(255,255,255,0.7)', color: INK, border: 'none', borderRadius: 11, padding: '10px', fontSize: 13, cursor: 'pointer' } as React.CSSProperties}>☕ 休息一下 ▾</button>
              <button onClick={() => { setReview(null); setView('home') }} style={{ WebkitAppRegion: 'no-drag', background: 'rgba(255,255,255,0.7)', color: INK, border: 'none', borderRadius: 11, padding: '10px 16px', fontSize: 13, cursor: 'pointer' } as React.CSSProperties}>返回首页</button>
              {breakMenu && (
                <div style={{ position: 'absolute', bottom: '110%', left: 0, background: '#fff', borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,0.18)', overflow: 'hidden', zIndex: 5 }}>
                  {[5, 10, 15].map((m) => (
                    <div key={m} onClick={() => startBreak(m)} style={{ padding: '9px 22px', fontSize: 13, cursor: 'pointer', color: INK }}>{m} 分钟</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'break' && (
          <div style={{ paddingTop: 30, textAlign: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#c98a1e', background: 'rgba(201,138,30,0.12)', padding: '3px 12px', borderRadius: 999 }}>☕ 休息中</span>
            <div style={{ fontSize: 60, fontWeight: 300, fontVariantNumeric: 'tabular-nums', margin: '10px 0' }}>{mmss(breakLeft)}</div>
            <div style={{ fontSize: 12.5, color: SUB, lineHeight: 1.6, padding: '0 10px', marginBottom: 22 }}>休息期间不监督屏幕。到时会弹出下一轮承诺面板。</div>
            <button onClick={endBreak} style={{ WebkitAppRegion: 'no-drag', fontSize: 13, padding: '9px 20px', borderRadius: 10, border: '1px solid rgba(0,0,0,0.12)', background: 'rgba(255,255,255,0.7)', color: INK, cursor: 'pointer' } as React.CSSProperties}>提前结束休息</button>
          </div>
        )}

        {view === 'onboarding' && <Onboarding onDone={() => { setView('home'); void refresh() }} />}
        {view === 'settings' && <Settings onBack={() => setView('home')} />}
        {view === 'detail' && detailId && <Detail id={detailId} onBack={() => setView('home')} />}
        {view === 'inbox' && <Inbox onBack={() => setView('home')} />}
      </div>
    </div>
  )
}
