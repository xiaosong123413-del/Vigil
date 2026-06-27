import { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'

const INK = '#16365c'
const SUB = '#5b6b7e'
const ACCENT = '#2f6fdf'

function Capture(): JSX.Element {
  const [text, setText] = useState('')
  const [img, setImg] = useState<string | null>(null)
  const [ai, setAi] = useState(true)
  const [saving, setSaving] = useState(false)
  const taRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    taRef.current?.focus()
    window.vigil.getSettings().then((s) => setAi(Boolean(s['capture.aiDraft']))).catch(() => {})
    const onPaste = (e: ClipboardEvent): void => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const it of items) {
        if (it.type.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) { const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(f); e.preventDefault() }
        }
      }
    }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') window.vigil.captureClose() }
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKey) }
  }, [])

  async function save(): Promise<void> {
    if (saving) return
    if (!text.trim() && !img) { window.vigil.captureClose(); return }
    setSaving(true)
    try { await window.vigil.captureAdd(text.trim(), img ?? undefined) } catch { /* ignore */ }
    window.vigil.captureClose()
  }

  function onDrop(e: React.DragEvent): void {
    e.preventDefault()
    const f = e.dataTransfer.files?.[0]
    if (f && f.type.startsWith('image/')) { const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(f) }
  }

  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
      style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', boxSizing: 'border-box', background: 'linear-gradient(160deg,#dce9fb,#c9dbf3)', color: INK, display: 'flex', flexDirection: 'column', padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, WebkitAppRegion: 'drag' } as React.CSSProperties}>
        <span style={{ fontSize: 16 }}>📥</span>
        <span style={{ fontSize: 14, fontWeight: 600 }}>速记到收集箱</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => window.vigil.captureClose()} style={{ WebkitAppRegion: 'no-drag', background: 'transparent', border: 'none', fontSize: 16, color: SUB, cursor: 'pointer' } as React.CSSProperties}>✕</button>
      </div>

      <textarea ref={taRef} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save() }}
        placeholder="记点待会儿要做的…（Ctrl+Enter 存入，Esc 关闭）"
        style={{ WebkitAppRegion: 'no-drag', marginTop: 10, flex: 1, width: '100%', boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 10, padding: '10px 12px', fontSize: 14, color: INK, resize: 'none', fontFamily: 'inherit', background: 'rgba(255,255,255,0.7)' } as React.CSSProperties} />

      <div style={{ marginTop: 10, border: '1px dashed rgba(22,54,92,0.3)', borderRadius: 10, padding: 10, display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(255,255,255,0.45)' }}>
        {img ? <img src={img} style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 8, flex: '0 0 auto' }} />
          : <div style={{ width: 46, height: 46, borderRadius: 8, background: 'rgba(22,54,92,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flex: '0 0 auto' }}>🖼</div>}
        <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: SUB }}>{img ? '截图已附上 · 存入时 AI 识图提取' : '拖入或粘贴截图，AI 帮你认'}</div>
        {img ? <button onClick={() => setImg(null)} style={{ WebkitAppRegion: 'no-drag', background: 'transparent', border: 'none', fontSize: 14, color: SUB, cursor: 'pointer' } as React.CSSProperties}>✕</button> : null}
      </div>

      <label style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: SUB, cursor: 'pointer' }}>
        <input type="checkbox" checked={ai} onChange={(e) => { setAi(e.target.checked); void window.vigil.setSetting('capture.aiDraft', e.target.checked) }} style={{ width: 16, height: 16 }} />
        存入时让 AI 整理 + 接任务上下文
      </label>

      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 11, color: SUB }}>稍后在收集箱审核确认</span>
        <button disabled={saving} onClick={() => void save()} style={{ WebkitAppRegion: 'no-drag', background: ACCENT, color: '#fff', border: 'none', borderRadius: 9, padding: '8px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: saving ? 0.6 : 1 } as React.CSSProperties}>{saving ? '存入中…' : '存入收集箱'}</button>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<Capture />)
