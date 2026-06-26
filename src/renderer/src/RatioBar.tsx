export function RatioBar({ r }: { r: { fully: number; wandering: number; distracted: number; idle: number } }): JSX.Element {
  const segs = [
    { v: r.fully, c: '#34c759', label: '专注' },
    { v: r.wandering, c: '#ffcc00', label: '走神' },
    { v: r.distracted, c: '#ff6b4a', label: '分心' },
    { v: r.idle, c: '#c7c7cc', label: '闲置' }
  ]
  const safe = (v: number): number => (Number.isFinite(v) ? v : 0)
  const pct = (v: number): string => `${Math.round(safe(v) * 100)}%`
  return (
    <div>
      <div style={{ display: 'flex', height: 10, borderRadius: 6, overflow: 'hidden', marginBottom: 8 }}>
        {segs.map((s, i) => <div key={i} style={{ flex: Math.max(safe(s.v), 0.0001), background: s.c }} />)}
      </div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: '#46566a' }}>
        {segs.map((s, i) => <span key={i}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: s.c, marginRight: 5, verticalAlign: -1 }} />{s.label} {pct(s.v)}</span>)}
      </div>
    </div>
  )
}
