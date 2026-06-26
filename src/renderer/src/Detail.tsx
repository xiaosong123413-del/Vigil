import { useEffect, useState } from 'react'
import type { SessionRow, RecordRow, Level } from '@shared/types'
import { RatioBar } from './RatioBar'

const INK = '#16365c', SUB = '#5b6b7e'
const BADGE: Record<Level, { bg: string; fg: string; t: string }> = {
  fully: { bg: '#e3f5e9', fg: '#1d7a44', t: '专注' },
  wandering: { bg: '#fff7da', fg: '#8a6d00', t: '走神' },
  distracted: { bg: '#fde8e6', fg: '#b3261e', t: '分心' },
  idle: { bg: '#eef0f4', fg: '#5b6b7e', t: '闲置' }
}
function hhmmss(ms: number, base: number): string { const s = Math.max(0, Math.floor((ms - base) / 1000)); const m = Math.floor(s / 60), x = s % 60; return `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` }

function Thumb({ path, onPreview }: { path: string | null; onPreview: (url: string) => void }): JSX.Element {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!path) return
    let cancelled = false
    window.vigil.getScreenshot(path).then((url) => {
      if (!cancelled) setDataUrl(url)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [path])

  if (dataUrl) {
    return (
      <img
        src={dataUrl}
        style={{ width: 46, height: 32, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', flex: '0 0 auto' }}
        onClick={() => onPreview(dataUrl)}
      />
    )
  }
  return <div style={{ width: 46, height: 32, borderRadius: 4, background: 'rgba(22,54,92,0.1)', flex: '0 0 auto' }} />
}

export default function Detail({ id, onBack }: { id: string; onBack: () => void }): JSX.Element {
  const [data, setData] = useState<{ session: SessionRow; records: RecordRow[] } | null>(null)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => { void window.vigil.getSession(id).then(setData) }, [id])
  if (!data) return <div style={{ padding: 20, color: SUB }}>加载中…</div>
  const { session, records } = data

  if (session.kind === 'study') {
    return (
      <div style={{ padding: '4px 2px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <button onClick={onBack} style={{ background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: INK }}>←</button>
          <div style={{ fontSize: 15, fontWeight: 500, color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>🏔 {session.promise}</div>
        </div>
        <div style={{ fontSize: 12, color: SUB, marginBottom: 16 }}>自习 · {new Date(session.startedAt).toLocaleString()}</div>
        <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, background: '#f3f6fb', borderRadius: 10, padding: '12px 10px' }}>
            <div style={{ fontSize: 11, color: SUB }}>专注时长</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: INK }}>{Math.round((session.actualDuration ?? 0) / 60)} 分钟</div>
          </div>
        </div>
        {session.summary ? <div style={{ fontSize: 13, color: '#2a3f57', lineHeight: 1.7 }}>{session.summary}</div> : null}
        <div style={{ fontSize: 11.5, color: SUB, marginTop: 18, lineHeight: 1.6 }}>自习模式不监督屏幕，只记录沉浸学习时长与打卡。</div>
      </div>
    )
  }

  return (
    <div style={{ padding: '4px 2px' }}>
      {preview && (
        <div
          onClick={() => setPreview(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
        >
          <img src={preview} style={{ maxWidth: '90%', maxHeight: '90%', borderRadius: 8 }} />
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <button onClick={onBack} style={{ background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: INK }}>←</button>
        <div style={{ fontSize: 15, fontWeight: 500, color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session.promise}</div>
      </div>
      <div style={{ fontSize: 12, color: SUB, marginBottom: 12 }}>时长 {Math.round((session.actualDuration ?? 0) / 60)} 分 · {new Date(session.startedAt).toLocaleString()}</div>
      <RatioBar r={{ fully: session.fullyRatio, wandering: session.wanderingRatio, distracted: session.distractedRatio, idle: session.idleRatio }} />
      {session.summary ? <div style={{ fontSize: 13, color: '#2a3f57', lineHeight: 1.7, margin: '14px 0' }}>{session.summary}</div> : null}
      <div style={{ fontSize: 13, color: SUB, margin: '14px 0 4px' }}>时间轴</div>
      {records.map((rec) => {
        const b = BADGE[rec.level]
        return (
          <div key={rec.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderTop: '1px solid rgba(0,0,0,0.07)' }}>
            <span style={{ fontSize: 12, color: SUB, fontVariantNumeric: 'tabular-nums', flex: '0 0 auto' }}>{hhmmss(rec.createdAt, session.startedAt)}</span>
            <Thumb path={rec.screenshotPath} onPreview={setPreview} />
            <span style={{ fontSize: 11, background: b.bg, color: b.fg, padding: '1px 8px', borderRadius: 999, flex: '0 0 auto' }}>{b.t}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: '#46566a' }}>{rec.reasoning || '—'}</div>
              {rec.frontAppName ? <div style={{ fontSize: 11, color: SUB, marginTop: 2 }}>{rec.frontAppName}</div> : null}
            </div>
            {rec.fromAI ? <span style={{ fontSize: 11, color: '#8aa0c2', border: '1px solid rgba(47,111,223,0.4)', borderRadius: 4, padding: '0 5px', flex: '0 0 auto' }}>AI</span> : null}
          </div>
        )
      })}
    </div>
  )
}
