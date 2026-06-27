import { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import type { CapsuleState, Level } from '@shared/types'

const INK = '#16365c'
const BAR_H = 52
const BORDER: Record<Level, string> = { fully: '#1d9e55', wandering: '#c79a00', distracted: '#d9382b', idle: '#c98a1e' }
const LABEL: Record<Level, string> = { fully: '专注', wandering: '走神', distracted: '分心', idle: '闲置' }
const SOFT: Record<Level, string> = { fully: '', wandering: '走神有点久 · 回到正事？', distracted: '', idle: '似乎不在电脑前 · 回来一下？' }

function mmss(s: number): string { const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, '0')}` }

function detailOf(st: CapsuleState): string {
  if (st.level === 'idle') return SOFT.idle
  if (st.level === 'distracted') return st.reminder || st.reasoning || '回到正事上来'
  return st.reasoning || SOFT[st.level]
}

function Capsule(): JSX.Element {
  const [st, setSt] = useState<CapsuleState>({ level: 'fully', phase: 'running', remainingSec: 0 })
  const [expanded, setExpanded] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  useEffect(() => {
    const un1 = window.vigil.onCapsuleState((s) => setSt(s))
    const un2 = window.vigil.onPlaySound((p) => { const a = audioRef.current; if (a) { a.src = p.src; a.volume = p.volume ?? 0.7; void a.play().catch(() => {}) } })
    // expand/collapse is driven by the main process polling the global cursor (stable, no DOM-hover jitter)
    const un3 = window.vigil.onCapsuleExpand((e) => setExpanded(Boolean(e)))
    return () => { un1(); un2(); un3() }
  }, [])
  const accent = BORDER[st.level]
  const detail = detailOf(st)
  const total = st.totalSec || 0
  const frac = total > 0 ? Math.min(1, Math.max(0, (total - st.remainingSec) / total)) : 0
  const elapsedMin = Math.max(0, Math.round((total - st.remainingSec) / 60))
  const totalMin = Math.round(total / 60)

  const badge = (
    <span style={{ flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, background: accent, color: '#fff', padding: '3px 11px', borderRadius: 999 }}>
      <span style={{ width: 6, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.85)' }} />{LABEL[st.level]}
    </span>
  )

  return (
    <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', position: 'relative', background: 'transparent', overflow: 'hidden' }}>
      {/* resting glass bar — fills the reserved BAR_H strip; everything below stays transparent */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: BAR_H, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(235,241,249,0.5)', backdropFilter: 'blur(18px) saturate(1.4)', WebkitBackdropFilter: 'blur(18px) saturate(1.4)'
      } as React.CSSProperties}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 11, maxWidth: '84%', boxSizing: 'border-box',
          background: 'rgba(255,255,255,0.86)', backdropFilter: 'blur(30px) saturate(1.7)', WebkitBackdropFilter: 'blur(30px) saturate(1.7)',
          border: '1px solid rgba(255,255,255,0.9)', borderRadius: 999, padding: '5px 8px 5px 7px', boxShadow: '0 4px 18px rgba(22,54,92,0.16)', color: INK
        } as React.CSSProperties}>
          {badge}
          <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: '#26425f', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detail || '观察中…'}</span>
          <span style={{ flex: '0 0 auto', fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: INK }}>{mmss(st.remainingSec)}</span>
          <button title="速记到收集箱" onClick={() => window.vigil.openCapture()} style={{ flex: '0 0 auto', width: 24, height: 24, borderRadius: 999, border: 'none', cursor: 'pointer', background: 'rgba(47,111,223,0.14)', color: '#2f6fdf', fontSize: 15, lineHeight: '24px', padding: 0 }}>＋</button>
        </div>
        {total > 0 ? (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(22,54,92,0.12)' }}>
            <div style={{ height: '100%', width: `${frac * 100}%`, background: accent, transition: 'width 0.9s linear' }} />
          </div>
        ) : null}
      </div>

      {/* hover dropdown panel — overlays the transparent area below the bar, no window resize */}
      {expanded ? (
        <div style={{
          position: 'absolute', top: BAR_H - 4, left: '50%', transform: 'translateX(-50%)', width: 'min(640px, 94vw)', boxSizing: 'border-box',
          background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(34px) saturate(1.7)', WebkitBackdropFilter: 'blur(34px) saturate(1.7)',
          border: '1px solid rgba(255,255,255,0.95)', borderRadius: 16, padding: '12px 16px', boxShadow: '0 10px 30px rgba(22,54,92,0.22)', color: INK
        } as React.CSSProperties}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 7 }}>
            {badge}
            <span style={{ flex: 1 }} />
            <button onClick={() => window.vigil.openCapture()} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', cursor: 'pointer', background: 'rgba(47,111,223,0.14)', color: '#2f6fdf', fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '4px 11px' }}>＋ 速记</button>
            <span style={{ fontSize: 18, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: INK, marginLeft: 10 }}>{mmss(st.remainingSec)}</span>
          </div>
          {st.promise ? (
            <div style={{ display: 'flex', gap: 7, fontSize: 12.5, color: '#5b6b7e', marginBottom: 5 }}>
              <span style={{ flex: '0 0 auto' }}>◎</span><span style={{ flex: 1, minWidth: 0 }}>{st.promise}</span>
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 7, fontSize: 13.5, color: INK, fontWeight: 500, lineHeight: 1.5 }}>
            <span style={{ flex: '0 0 auto', color: accent }}>👁</span><span style={{ flex: 1, minWidth: 0 }}>{st.reasoning || detail || '观察中…'}</span>
          </div>
          {st.level === 'distracted' && st.reminder ? (
            <div style={{ display: 'flex', gap: 7, fontSize: 12.5, color: '#c0392b', lineHeight: 1.5, marginTop: 5 }}>
              <span style={{ flex: '0 0 auto' }}>⚠</span><span style={{ flex: 1, minWidth: 0 }}>{st.reminder}</span>
            </div>
          ) : null}
          {total > 0 ? (
            <div style={{ marginTop: 9 }}>
              <div style={{ height: 5, borderRadius: 999, background: 'rgba(22,54,92,0.12)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${frac * 100}%`, background: accent, borderRadius: 999, transition: 'width 0.9s linear' }} />
              </div>
              <div style={{ fontSize: 11.5, color: '#5b6b7e', marginTop: 4 }}>已专注 {elapsedMin} 分 / 共 {totalMin} 分</div>
            </div>
          ) : null}
        </div>
      ) : null}
      <audio ref={audioRef} />
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<Capsule />)
