import { useEffect, useState } from 'react'
import type { DeclutterScan, DeclutterAction, RankedTab } from '@shared/types'

const INK = '#16365c', SUB = '#5b6b7e', ACCENT = '#2f6fdf', RED = '#d9382b'
const CARD = 'rgba(255,255,255,0.72)'
const REL: Record<string, { c: string; t: string }> = {
  related: { c: '#1d9e55', t: '相关' }, unrelated: { c: RED, t: '无关' }, unsure: { c: '#c79a00', t: '可能相关' }
}
const ACTS: { k: DeclutterAction; t: string; c: string }[] = [
  { k: 'skip', t: '跳过', c: SUB }, { k: 'freeze', t: '冻结', c: ACCENT }, { k: 'close', t: '关闭', c: RED }
]
function fmtMem(mb: number): string { return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB` }

export default function Declutter({ promise, onBack }: { promise: string; onBack: () => void }): JSX.Element {
  const [scan, setScan] = useState<DeclutterScan | null>(null)
  const [loading, setLoading] = useState(true)
  const [actions, setActions] = useState<Record<string, DeclutterAction>>({})
  const [tabSel, setTabSel] = useState<Set<string>>(new Set())
  const [tabs, setTabs] = useState<RankedTab[]>([])
  const [applying, setApplying] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [done, setDone] = useState<{ frozen: number; closed: number; freedMB: number; tabs: number } | null>(null)

  async function load(): Promise<void> {
    setLoading(true); setDone(null)
    const s = await window.vigil.declutterScan(promise).catch(() => null)
    if (s) {
      setScan(s)
      const a: Record<string, DeclutterAction> = {}
      for (const app of s.apps) a[app.name] = app.action
      setActions(a)
      setTabs(s.tabs)
      setTabSel(new Set(s.tabs.filter((t) => t.relevance === 'unrelated').map((t) => t.id)))
    }
    setLoading(false)
  }
  useEffect(() => { void load() }, [])

  const freezeMB = scan ? scan.apps.filter((a) => actions[a.name] === 'freeze').reduce((n, a) => n + a.memMB, 0) : 0
  const closeMB = scan ? scan.apps.filter((a) => actions[a.name] === 'close').reduce((n, a) => n + a.memMB, 0) : 0

  async function apply(): Promise<void> {
    if (!scan || applying) return
    setApplying(true)
    const items = scan.apps.filter((a) => actions[a.name] && actions[a.name] !== 'skip').map((a) => ({ pids: a.pids, action: actions[a.name] }))
    const r = await window.vigil.declutterApply(items).catch(() => ({ frozen: 0, closed: 0, freedMB: 0 }))
    let closedTabs = 0
    if (tabSel.size) closedTabs = await window.vigil.tabsClose([...tabSel]).catch(() => 0)
    setDone({ ...r, tabs: closedTabs })
    setApplying(false)
  }
  async function closeOneTab(id: string): Promise<void> {
    const n = await window.vigil.tabsClose([id]).catch(() => 0)
    if (n) { setTabs((ts) => ts.filter((t) => t.id !== id)); setTabSel((s) => { const x = new Set(s); x.delete(id); return x }) }
  }
  async function connect(): Promise<void> {
    setConnecting(true)
    const r = await window.vigil.tabsConnect().catch(() => ({ ok: false }))
    setConnecting(false)
    if (r.ok) await load()
  }
  const toggleTab = (id: string): void => setTabSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x })
  const setAct = (name: string, k: DeclutterAction): void => setActions((a) => ({ ...a, [name]: k }))

  const hasChrome = scan?.apps.some((a) => /chrome/i.test(a.name))

  return (
    <div style={{ paddingTop: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <button onClick={onBack} style={{ background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: INK }}>←</button>
        <div style={{ fontSize: 16, fontWeight: 600 }}>🧹 清场</div>
        <span style={{ flex: 1 }} />
        <button onClick={() => void load()} disabled={loading} style={{ background: 'transparent', border: 'none', fontSize: 13, color: SUB, cursor: 'pointer' }}>↻ 重扫</button>
      </div>
      <div style={{ fontSize: 12, color: SUB, marginBottom: 12 }}>为「{promise || '本次专注'}」释放内存 · 冻结的结束自动解冻恢复</div>

      {loading ? <div style={{ color: SUB, fontSize: 13, padding: '30px 0', textAlign: 'center' }}>正在盘点后台占用…</div> : !scan ? (
        <div style={{ color: SUB, fontSize: 13, padding: '30px 0', textAlign: 'center' }}>扫描失败，点「重扫」重试。</div>
      ) : (
        <>
          {scan.apps.length === 0 ? <div style={{ color: SUB, fontSize: 13, padding: '14px 0' }}>没有可清理的后台程序。</div> : scan.apps.map((app) => (
            <div key={app.name} style={{ display: 'flex', alignItems: 'center', gap: 10, background: CARD, border: '1px solid rgba(255,255,255,0.85)', borderRadius: 10, padding: '9px 11px', marginBottom: 7 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.name}</div>
                <div style={{ fontSize: 11, color: SUB }}>{fmtMem(app.memMB)} · <span style={{ color: REL[app.relevance].c }}>{REL[app.relevance].t}</span>{app.reason ? ` · ${app.reason}` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: 3, flex: '0 0 auto' }}>
                {ACTS.map((ac) => {
                  const on = actions[app.name] === ac.k
                  return <button key={ac.k} onClick={() => setAct(app.name, ac.k)} style={{ fontSize: 11, padding: '4px 9px', borderRadius: 7, cursor: 'pointer', border: on ? 'none' : '1px solid rgba(0,0,0,0.14)', background: on ? ac.c : '#fff', color: on ? '#fff' : SUB }}>{ac.t}</button>
                })}
              </div>
            </div>
          ))}

          {hasChrome && !scan.tabConnected ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(47,111,223,0.08)', borderRadius: 10, padding: '10px 12px', margin: '4px 0 10px' }}>
              <div style={{ flex: 1, fontSize: 12, color: INK }}>想逐个关浏览器标签？<span style={{ color: SUB }}>需重开一次 Chrome 接入（会恢复标签）</span></div>
              <button onClick={() => void connect()} disabled={connecting} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8, border: 'none', background: ACCENT, color: '#fff', cursor: 'pointer', opacity: connecting ? 0.6 : 1 }}>{connecting ? '接入中…' : '接入标签'}</button>
            </div>
          ) : null}

          {scan.tabConnected && tabs.length ? (
            <div style={{ background: CARD, border: '1px solid rgba(255,255,255,0.85)', borderRadius: 10, padding: '10px 11px', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: INK, flex: 1 }}>Chrome 标签 · {tabs.length}</span>
                <span style={{ fontSize: 11, color: SUB }}>勾选 = 要关 · AI 已预勾无关</span>
              </div>
              {tabs.map((t) => {
                const on = tabSel.has(t.id)
                return (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 0', borderTop: '1px solid rgba(0,0,0,0.06)', background: on ? 'rgba(217,56,43,0.07)' : 'transparent', borderRadius: 6 }}>
                    <input type="checkbox" checked={on} onChange={() => toggleTab(t.id)} style={{ width: 15, height: 15, flex: '0 0 auto', marginLeft: on ? 4 : 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
                      <div style={{ fontSize: 10.5, color: SUB, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(() => { try { return new URL(t.url).hostname } catch { return t.url } })()} · <span style={{ color: REL[t.relevance].c }}>{REL[t.relevance].t}</span></div>
                    </div>
                    <button onClick={() => void closeOneTab(t.id)} aria-label="关闭标签" style={{ flex: '0 0 auto', width: 24, height: 24, padding: 0, background: 'transparent', border: 'none', color: SUB, fontSize: 14, cursor: 'pointer' }}>✕</button>
                  </div>
                )
              })}
            </div>
          ) : null}

          {done ? (
            <div style={{ background: 'rgba(29,158,85,0.12)', borderRadius: 10, padding: '11px 13px', fontSize: 13, color: '#1d7a44' }}>
              ✓ 已释放 {fmtMem(done.freedMB)} · 冻结 {done.frozen} · 关闭 {done.closed} 程序{done.tabs ? ` · 关 ${done.tabs} 标签` : ''} · 结束自动恢复
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
              <span style={{ fontSize: 12, color: SUB }}>冻结释放约 {fmtMem(freezeMB)}{closeMB ? ` · 关闭 ${fmtMem(closeMB)}` : ''}{tabSel.size ? ` · ${tabSel.size} 标签` : ''}</span>
              <button disabled={applying} onClick={() => void apply()} style={{ background: ACCENT, color: '#fff', border: 'none', borderRadius: 9, padding: '8px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: applying ? 0.6 : 1 }}>{applying ? '清场中…' : '一键清场'}</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
