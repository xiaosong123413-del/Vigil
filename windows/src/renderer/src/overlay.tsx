import { useEffect, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import type { OverlayPayload } from '@shared/types'

function Overlay(): JSX.Element | null {
  const [p, setP] = useState<OverlayPayload | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    const un1 = window.vigil.onOverlayShow((pl) => {
      setP(pl)
      window.vigil.overlayInteractive(true) // capture clicks only while the card is visible
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { window.vigil.overlayInteractive(false); window.vigil.imBack() }, 30000)
    })
    const un2 = window.vigil.onOverlayHide(() => { setP(null); window.vigil.overlayInteractive(false); window.clearTimeout(timer.current) })
    return () => { un1(); un2(); window.clearTimeout(timer.current) }
  }, [])
  if (!p) return null
  const back = (): void => { window.vigil.overlayInteractive(false); window.vigil.imBack() }
  const skip = (): void => { window.vigil.overlayInteractive(false); window.vigil.suppress() }
  return (
    <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', background: 'rgba(10,12,16,0.5)', backdropFilter: 'blur(10px) saturate(1.1)', WebkitBackdropFilter: 'blur(10px) saturate(1.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' } as React.CSSProperties}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, maxWidth: 400, textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px', fontSize: 30, fontWeight: 700, color: '#e8941a' }}>!</div>
        <div style={{ fontSize: 18, fontWeight: 500, color: '#1a1a1a', marginBottom: 10 }}>回来一下</div>
        <div style={{ fontSize: 12, color: '#8a8a8a', marginBottom: 8 }}>当前承诺：{p.promise}</div>
        <div style={{ fontSize: 14, color: '#3a3a3a', lineHeight: 1.6, marginBottom: 18 }}>{p.reminder || '回到你的目标任务上来。'}</div>
        <button onClick={back} style={{ background: '#f5a623', color: '#3a2600', border: 'none', fontSize: 14, fontWeight: 500, padding: '10px 26px', borderRadius: 10, cursor: 'pointer' }}>我回来了</button>
        {p.allowSuppress ? <div style={{ marginTop: 12 }}><button onClick={skip} style={{ background: 'transparent', border: 'none', color: '#999', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>AI 判错了 · 这段别再提醒</button></div> : null}
        <div style={{ fontSize: 11, color: '#b0b0b0', marginTop: 12 }}>点击「我回来了」关闭 · 30 秒后自动关闭</div>
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<Overlay />)
