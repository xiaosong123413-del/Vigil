import { useEffect, useState } from 'react'
import type { InboxItem, TaskDraft, InboxMode } from '@shared/types'

const INK = '#16365c', SUB = '#5b6b7e', ACCENT = '#2f6fdf'
const CARD = 'rgba(255,255,255,0.72)'
const STATUSES = ['open', 'in-progress', 'done']
const PRIORITIES = ['不重要不紧急', '不重要紧急', '重要不紧急', '重要紧急']

const inputS: React.CSSProperties = { width: '100%', boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 8, padding: '6px 9px', fontSize: 13, fontFamily: 'inherit', color: INK, background: '#fff' }
const labelS: React.CSSProperties = { fontSize: 11, color: SUB, marginBottom: 3, display: 'block' }

/** Local YYYY-MM-DD, `offset` days from today. */
function isoDay(offset: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Next Monday (YYYY-MM-DD). */
function nextMonday(): string {
  const d = new Date()
  const day = d.getDay() // 0 Sun .. 6 Sat
  return isoDay(((1 - day + 7) % 7) || 7)
}
const chipS = (active: boolean): React.CSSProperties => ({ fontSize: 12, padding: '5px 11px', borderRadius: 999, cursor: 'pointer', border: active ? 'none' : '1px solid rgba(0,0,0,0.14)', background: active ? ACCENT : '#fff', color: active ? '#fff' : INK })

function Field({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return <div><span style={labelS}>{label}</span>{children}</div>
}

function Row({ item, projects, onChanged, onWritten }: { item: InboxItem; projects: string[]; onChanged: () => void; onWritten: (msg: string) => void }): JSX.Element {
  const [d, setD] = useState<TaskDraft>(item.draft)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (patch: Partial<TaskDraft>): void => setD((p) => ({ ...p, ...patch }))
  const hasTarget = Boolean(d.targetTitle)

  async function confirm(): Promise<void> {
    setBusy(true); setErr('')
    try {
      await window.vigil.inboxUpdate(item.id, d)
      const r = await window.vigil.inboxConfirm(item.id)
      if (!r.ok) { setErr(r.error || '写入失败'); setBusy(false); return }
      const name = d.mode === 'append' || d.mode === 'rewrite' ? d.targetTitle || d.title : d.title
      const when = d.mode === 'new' ? (d.scheduled ? ' · ' + d.scheduled : ' · 待安排') : ''
      onWritten(`✓ 已写入「${name}」${when}`)
      onChanged()
    } catch (e) { setErr(e instanceof Error ? e.message : '写入失败'); setBusy(false) }
  }
  async function drop(): Promise<void> { await window.vigil.inboxDelete(item.id); onChanged() }

  const modeBtn = (m: InboxMode, text: string): JSX.Element => (
    <button onClick={() => set({ mode: m })} style={{ flex: 1, fontSize: 12, padding: '6px 8px', borderRadius: 8, cursor: 'pointer', border: d.mode === m ? 'none' : '1px solid rgba(0,0,0,0.14)', background: d.mode === m ? ACCENT : '#fff', color: d.mode === m ? '#fff' : INK }}>{text}</button>
  )

  return (
    <div style={{ background: CARD, border: '1px solid rgba(255,255,255,0.85)', borderRadius: 12, padding: '12px 13px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
        <span style={{ flex: 1, fontSize: 11.5, color: SUB, lineHeight: 1.5 }}>{item.imagePath ? '📎 含截图 · ' : ''}{item.raw || '（图片速记）'}</span>
        <button onClick={() => void drop()} title="删除" style={{ flex: '0 0 auto', background: 'transparent', border: 'none', color: SUB, fontSize: 14, cursor: 'pointer' }}>✕</button>
      </div>

      {item.aiNote ? <div style={{ fontSize: 12, color: '#2a5db0', background: 'rgba(47,111,223,0.1)', borderRadius: 8, padding: '7px 10px', marginBottom: 9, lineHeight: 1.5 }}>💡 {item.aiNote}</div> : null}

      {hasTarget ? (
        <div style={{ display: 'flex', gap: 6, marginBottom: 9 }}>
          {modeBtn('new', '新建任务')}
          {modeBtn('append', `追记到「${(d.targetTitle || '').slice(0, 8)}…」`)}
          {modeBtn('rewrite', '改写它')}
        </div>
      ) : null}

      {d.mode === 'append' ? (
        <div style={{ marginBottom: 8 }}>
          <Field label={`追记内容 → 「${d.targetTitle}」`}>
            <textarea value={d.body} onChange={(e) => set({ body: e.target.value })} rows={3} style={{ ...inputS, resize: 'vertical' }} />
          </Field>
        </div>
      ) : (
        <>
          <div style={{ marginBottom: 8 }}>
            <Field label="标题"><input value={d.title} onChange={(e) => set({ title: e.target.value })} style={inputS} /></Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginBottom: 8 }}>
            <Field label="项目">
              <input list="vigil-projects" value={d.project} onChange={(e) => set({ project: e.target.value })} placeholder="（无）" style={inputS} />
            </Field>
            <Field label="状态">
              <select value={d.status} onChange={(e) => set({ status: e.target.value })} style={inputS}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </Field>
            <Field label="优先级">
              <select value={d.priority} onChange={(e) => set({ priority: e.target.value })} style={inputS}>{PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </Field>
            <Field label="预计(分钟)"><input type="number" value={d.timeEstimate || 0} onChange={(e) => set({ timeEstimate: Math.max(0, Number(e.target.value) || 0) })} style={inputS} /></Field>
            <Field label="标签"><input value={d.tags.join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} style={inputS} /></Field>
          </div>
          <div style={{ marginBottom: 8 }}>
            <Field label="计划日（空=待安排）">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {([['今天', 0], ['明天', 1], ['后天', 2], ['下周', -1]] as [string, number][]).map(([t, off]) => {
                  const day = off === -1 ? nextMonday() : isoDay(off)
                  return <button key={t} onClick={() => set({ scheduled: day })} style={chipS((d.scheduled || '').slice(0, 10) === day)}>{t}</button>
                })}
                <input type="date" value={(d.scheduled || '').slice(0, 10)} onChange={(e) => set({ scheduled: e.target.value })} style={{ ...inputS, width: 'auto', flex: '0 0 auto', padding: '5px 8px' }} />
                {d.scheduled ? <button onClick={() => set({ scheduled: '' })} style={chipS(false)}>清空</button> : <span style={{ fontSize: 11.5, color: SUB }}>待安排</span>}
              </div>
            </Field>
          </div>
          <div style={{ marginBottom: 8 }}>
            <Field label="详情"><textarea value={d.body} onChange={(e) => set({ body: e.target.value })} rows={2} style={{ ...inputS, resize: 'vertical' }} /></Field>
          </div>
        </>
      )}

      {err ? <div style={{ fontSize: 12, color: '#c0392b', marginBottom: 8 }}>⚠ {err}</div> : null}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 11, color: SUB }}>{d.mode === 'new' ? `将新建 TaskNote → ${d.scheduled || '待安排'}` : d.mode === 'append' ? '将追记到该任务正文' : '将改写该任务'}</span>
        <button disabled={busy} onClick={() => void confirm()} style={{ background: ACCENT, color: '#fff', border: 'none', borderRadius: 9, padding: '7px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? '写入中…' : '✓ 确认写入'}</button>
      </div>
    </div>
  )
}

export default function Inbox({ onBack }: { onBack: () => void }): JSX.Element {
  const [items, setItems] = useState<InboxItem[]>([])
  const [projects, setProjects] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')

  async function refresh(): Promise<void> {
    const list = await window.vigil.inboxList().catch(() => [])
    setItems(list); setLoading(false)
  }
  function showWritten(msg: string): void {
    setToast(msg)
    setTimeout(() => setToast(''), 5000)
  }
  useEffect(() => {
    void refresh()
    window.vigil.getProjects().then(setProjects).catch(() => {})
    const un = window.vigil.onInboxChanged(() => void refresh())
    return () => un()
  }, [])

  return (
    <div style={{ paddingTop: 4 }}>
      <datalist id="vigil-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <button onClick={onBack} style={{ background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: INK }}>←</button>
        <div style={{ fontSize: 16, fontWeight: 600 }}>📥 收集箱</div>
        <span style={{ flex: 1 }} />
        <button onClick={() => window.vigil.openCapture()} style={{ background: 'rgba(47,111,223,0.14)', color: ACCENT, border: 'none', borderRadius: 999, padding: '6px 13px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>＋ 速记</button>
      </div>
      <div style={{ fontSize: 12, color: SUB, marginBottom: 12 }}>待审 {items.length} 条 · 确认后写入 Obsidian 任务笔记</div>
      {toast ? <div style={{ fontSize: 12.5, color: '#157841', background: 'rgba(29,158,85,0.13)', borderRadius: 9, padding: '9px 12px', marginBottom: 12 }}>{toast}　已成为 Obsidian 任务，离开待审列表。</div> : null}
      {loading ? <div style={{ color: SUB, fontSize: 13, padding: 20, textAlign: 'center' }}>加载中…</div>
        : items.length === 0 ? <div style={{ color: SUB, fontSize: 13, padding: '30px 0', textAlign: 'center', lineHeight: 1.7 }}>没有待审条目。<br />确认过的已写入 Obsidian 任务，这里只留还没确认的。<br />按 Ctrl+Shift+Q 或点胶囊 ＋ 随手记。</div>
          : items.map((it) => <Row key={it.id} item={it} projects={projects} onChanged={refresh} onWritten={showWritten} />)}
    </div>
  )
}
