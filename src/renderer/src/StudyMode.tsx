import { useEffect, useRef, useState } from 'react'
import { SCENES, sceneById } from './scenes'
import { StudyAudio } from './audio'

const DURATIONS = [25, 45, 50, 90, 0] // 0 = ∞ (continuous, no breaks)
type Phase = 'config' | 'room' | 'review'
type Seg = 'work' | 'break'

function mmss(s: number): string { const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, '0')}` }
const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties
const noDrag = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

function SceneBg({ img, video, gradient, dim }: { img: string; video?: string; gradient: string; dim: number }): JSX.Element {
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, background: gradient }} />
      {video
        ? <video className="scene-vid" src={video} poster={img} autoPlay muted loop playsInline />
        : <div className="scene-bg" style={{ backgroundImage: `url(${img})` }} />}
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(8,12,18,${dim * 0.7}) 0%, rgba(8,12,18,${dim * 0.35}) 45%, rgba(8,12,18,${dim * 1.15}) 100%)` }} />
    </>
  )
}

export default function StudyMode({ onExit }: { onExit: () => void }): JSX.Element {
  const [phase, setPhase] = useState<Phase>('config')
  const [sceneId, setSceneId] = useState('snow')
  const [goal, setGoal] = useState('')
  const [workMin, setWorkMin] = useState(25)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [musicVol, setMusicVol] = useState(0.45)
  const [ambVol, setAmbVol] = useState(0.6)

  const segRef = useRef<Seg>('work')
  const segNoRef = useRef(1)
  const remainRef = useRef(0)
  const studiedRef = useRef(0)
  const workSecRef = useRef(1500)
  const breakSecRef = useRef(300)
  const infiniteRef = useRef(false)
  const startedAtRef = useRef(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const audio = useRef<StudyAudio | null>(null)
  const [, setRenderTick] = useState(0)
  const force = (): void => setRenderTick((t) => t + 1)

  function stopAudio(): void { if (audio.current) { audio.current.stop(); audio.current = null } }
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); stopAudio(); window.vigil.enterStudy(false) }, [])

  // switch ambient sound when the scene changes mid-session
  useEffect(() => {
    if (audio.current && phase === 'room') audio.current.startAmbience(sceneById(sceneId).ambience)
  }, [sceneId, phase])

  const scene = sceneById(sceneId)
  const breakMin = workMin >= 90 ? 10 : 5

  function tick(): void {
    if (infiniteRef.current) { studiedRef.current++; remainRef.current++; force(); return }
    remainRef.current--
    if (segRef.current === 'work') studiedRef.current++
    if (remainRef.current <= 0) {
      if (segRef.current === 'work') { segRef.current = 'break'; remainRef.current = breakSecRef.current }
      else { segRef.current = 'work'; segNoRef.current++; remainRef.current = workSecRef.current }
    }
    force()
  }

  function start(): void {
    if (!goal.trim()) return
    infiniteRef.current = workMin === 0
    workSecRef.current = (workMin || 25) * 60
    breakSecRef.current = breakMin * 60
    segRef.current = 'work'; segNoRef.current = 1; studiedRef.current = 0
    remainRef.current = infiniteRef.current ? 0 : workSecRef.current
    startedAtRef.current = Date.now()
    setSettingsOpen(false)
    setPhase('room')
    window.vigil.enterStudy(true)
    if (timer.current) clearInterval(timer.current)
    timer.current = setInterval(tick, 1000)
    stopAudio()
    const a = new StudyAudio()
    audio.current = a
    a.setMusicVolume(musicVol); a.setAmbienceVolume(ambVol)
    void a.resume(); a.startAmbience(scene.ambience); a.startMusic()
  }

  function stop(): void {
    if (timer.current) { clearInterval(timer.current); timer.current = null }
    void window.vigil.studyCheckin({
      goal: goal.trim() || '自习',
      sceneName: sceneById(sceneId).name,
      studiedSec: studiedRef.current,
      plannedSec: studiedRef.current,
      pomodoros: infiniteRef.current ? 1 : segNoRef.current,
      startedAt: startedAtRef.current
    })
    setPhase('review')
  }

  function leave(): void { stopAudio(); window.vigil.enterStudy(false); onExit() }
  function again(): void { stopAudio(); window.vigil.enterStudy(false); setSettingsOpen(false); setPhase('config') }

  function changeMusic(v: number): void { setMusicVol(v); audio.current?.setMusicVolume(v) }
  function changeAmb(v: number): void { setAmbVol(v); audio.current?.setAmbienceVolume(v) }

  // ---- config ----
  if (phase === 'config') {
    return (
      <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', position: 'relative', overflow: 'hidden', color: '#fff' }}>
        <SceneBg img={scene.img} video={scene.video} gradient={scene.gradient} dim={0.6} />
        <div style={{ position: 'relative', zIndex: 1, height: '100%', display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: 36, flex: '0 0 auto', ...drag }} />
          <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 20px 20px' }}>
            <div style={{ width: '100%', maxWidth: 580, background: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(26px) saturate(1.4)', WebkitBackdropFilter: 'blur(26px) saturate(1.4)', border: '1px solid rgba(255,255,255,0.26)', borderRadius: 18, padding: '18px 20px', ...noDrag }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontFamily: 'Georgia, "Songti SC", serif', fontSize: 22 }}>选择今天的自习场景</div>
                <button onClick={leave} style={{ ...noDrag, background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.8)', fontSize: 18, cursor: 'pointer' }}>←</button>
              </div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', margin: '2px 0 14px', letterSpacing: 1 }}>FOCUS · LEARN · GROW</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
                {SCENES.map((s) => (
                  <div key={s.id} onClick={() => setSceneId(s.id)} style={{ ...noDrag, height: 68, borderRadius: 10, backgroundImage: `url(${s.img})`, backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative', cursor: 'pointer', overflow: 'hidden', outline: s.id === sceneId ? '2px solid #fff' : '1px solid rgba(255,255,255,0.25)' }}>
                    <span style={{ position: 'absolute', left: 6, bottom: 6, fontSize: 11, color: '#fff', background: 'rgba(0,0,0,0.42)', padding: '1px 7px', borderRadius: 6 }}>{s.name}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '16px 0', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>每段时长</span>
                {DURATIONS.map((d) => (
                  <button key={d} onClick={() => setWorkMin(d)} style={{ ...noDrag, fontSize: 12.5, padding: '5px 13px', borderRadius: 999, border: 'none', cursor: 'pointer', background: workMin === d ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.16)', color: workMin === d ? '#16365c' : '#fff' }}>{d === 0 ? '∞' : d}</button>
                ))}
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)' }}>{workMin === 0 ? '持续专注 · 不休息' : `专注 ${workMin} + 休息 ${breakMin}`}</span>
              </div>
              <textarea value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="今日目标：例 背 50 个考研单词" rows={2} style={{ ...noDrag, width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.3)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, color: '#fff', resize: 'none', fontFamily: 'inherit' } as React.CSSProperties} />
              <button onClick={start} disabled={!goal.trim()} style={{ ...noDrag, width: '100%', marginTop: 14, background: '#fff', color: '#16365c', fontWeight: 600, fontSize: 14, padding: 12, borderRadius: 10, border: 'none', cursor: goal.trim() ? 'pointer' : 'not-allowed', opacity: goal.trim() ? 1 : 0.55 }}>开始学习 →</button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ---- review ----
  if (phase === 'review') {
    const mins = Math.round(studiedRef.current / 60)
    return (
      <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', position: 'relative', overflow: 'hidden', color: '#fff' }}>
        <SceneBg img={scene.img} video={scene.video} gradient={scene.gradient} dim={0.62} />
        <div style={{ position: 'relative', zIndex: 1, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 460, background: 'rgba(255,255,255,0.13)', backdropFilter: 'blur(26px)', WebkitBackdropFilter: 'blur(26px)', border: '1px solid rgba(255,255,255,0.26)', borderRadius: 18, padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: 30 }}>✓</div>
            <div style={{ fontFamily: 'Georgia, "Songti SC", serif', fontSize: 22, margin: '6px 0 2px' }}>自习完成</div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.78)', marginBottom: 18 }}>{goal}</div>
            <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
              <div style={{ flex: 1, background: 'rgba(255,255,255,0.14)', borderRadius: 12, padding: '12px 8px' }}>
                <div style={{ fontSize: 26, fontWeight: 600 }}>{mins}</div>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)' }}>专注分钟</div>
              </div>
              <div style={{ flex: 1, background: 'rgba(255,255,255,0.14)', borderRadius: 12, padding: '12px 8px' }}>
                <div style={{ fontSize: 26, fontWeight: 600 }}>{infiniteRef.current ? '∞' : segNoRef.current}</div>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)' }}>番茄段</div>
              </div>
            </div>
            <button onClick={again} style={{ width: '100%', background: '#fff', color: '#16365c', fontWeight: 600, fontSize: 14, padding: 11, borderRadius: 10, border: 'none', cursor: 'pointer' }}>再来一轮</button>
            <button onClick={leave} style={{ width: '100%', marginTop: 10, background: 'rgba(255,255,255,0.16)', color: '#fff', fontSize: 13, padding: 10, borderRadius: 10, border: 'none', cursor: 'pointer' }}>返回首页</button>
          </div>
        </div>
      </div>
    )
  }

  // ---- room (immersive) ----
  const onBreak = !infiniteRef.current && segRef.current === 'break'
  return (
    <div style={{ fontFamily: 'Segoe UI Variable, Segoe UI, sans-serif', height: '100vh', position: 'relative', overflow: 'hidden' }}>
      <SceneBg img={scene.img} video={scene.video} gradient={scene.gradient} dim={0.34} />
      <div style={{ position: 'relative', zIndex: 1, height: '100%' }}>
        <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', gap: 8 }}>
          <button onClick={() => setSettingsOpen((v) => !v)} aria-label="设置" style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(255,255,255,0.18)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', cursor: 'pointer', fontSize: 16 }}>⚙</button>
          <button onClick={stop} aria-label="结束自习" style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(255,255,255,0.18)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        {settingsOpen ? (
          <div style={{ position: 'absolute', top: 60, right: 14, width: 288, background: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(26px)', WebkitBackdropFilter: 'blur(26px)', border: '1px solid rgba(255,255,255,0.28)', borderRadius: 16, padding: 16, color: '#fff', zIndex: 5 }}>
            <div style={{ fontSize: 12, letterSpacing: 1, color: 'rgba(255,255,255,0.7)', marginBottom: 10 }}>CONTROL · 自习室设置</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginBottom: 6 }}>场景</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6, marginBottom: 14 }}>
              {SCENES.map((s) => (
                <div key={s.id} onClick={() => setSceneId(s.id)} title={s.name} style={{ height: 36, borderRadius: 7, backgroundImage: `url(${s.img})`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'pointer', outline: s.id === sceneId ? '2px solid #fff' : 'none' }} />
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'rgba(255,255,255,0.75)', marginBottom: 3 }}><span>🎵 音乐</span><span>{Math.round(musicVol * 100)}</span></div>
            <input type="range" min={0} max={1} step={0.01} value={musicVol} onChange={(e) => changeMusic(Number(e.target.value))} style={{ width: '100%' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'rgba(255,255,255,0.75)', margin: '10px 0 3px' }}><span>🌧 环境音 · {scene.tag}</span><span>{Math.round(ambVol * 100)}</span></div>
            <input type="range" min={0} max={1} step={0.01} value={ambVol} onChange={(e) => changeAmb(Number(e.target.value))} style={{ width: '100%' }} />
          </div>
        ) : null}

        <div style={{ position: 'absolute', left: '50%', bottom: 26, transform: 'translateX(-50%)', width: '92%', maxWidth: 600, background: 'rgba(18,24,32,0.42)', backdropFilter: 'blur(26px) saturate(1.4)', WebkitBackdropFilter: 'blur(26px) saturate(1.4)', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 16, padding: '14px 18px', color: '#fff', display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: '0 0 auto' }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', letterSpacing: 1 }}>{onBreak ? 'BREAK' : `POMODORO #${segNoRef.current}`}</div>
            <div style={{ fontSize: 36, fontWeight: 500, fontVariantNumeric: 'tabular-nums', lineHeight: 1.05 }}>{mmss(remainRef.current)}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.92)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>◎ {goal}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', marginTop: 4 }}>
              <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: onBreak ? '#ffcc00' : '#34c759', marginRight: 5 }} />
              {infiniteRef.current ? '持续专注中' : onBreak ? `休息中 · 第 ${segNoRef.current} 段后` : `学习中 · 第 ${segNoRef.current} 段`}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
