import { useState } from 'react'
import type { AIProvider } from '@shared/types'

const PRESETS = [
  { nickname: '智谱 GLM-4V-Flash（免费）', baseURL: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4v-flash', summaryModel: 'glm-4.5-flash' },
  { nickname: '本地 Ollama', baseURL: 'http://127.0.0.1:11434/v1', model: 'qwen2.5vl:3b', summaryModel: '' },
  { nickname: '本地 LM Studio', baseURL: 'http://127.0.0.1:1234/v1', model: '', summaryModel: '' }
]
const ACCENT = '#2f6fdf', INK = '#16365c', SUB = '#5b6b7e'
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 8, padding: '9px 12px', fontSize: 13, marginTop: 4, fontFamily: 'inherit' }
const STEPS = ['欢迎', '截屏', '通知', 'AI 服务', '就绪']

export default function Onboarding({ onDone }: { onDone: () => void }): JSX.Element {
  const [step, setStep] = useState(0)
  const [nickname, setNickname] = useState(PRESETS[0].nickname)
  const [baseURL, setBaseURL] = useState(PRESETS[0].baseURL)
  const [model, setModel] = useState(PRESETS[0].model)
  const [summaryModel, setSummaryModel] = useState(PRESETS[0].summaryModel)
  const [apiKey, setApiKey] = useState('')
  const [saved, setSaved] = useState(false)

  function applyPreset(p: typeof PRESETS[number]): void { setNickname(p.nickname); setBaseURL(p.baseURL); setModel(p.model); setSummaryModel(p.summaryModel) }
  async function saveProvider(): Promise<void> {
    if (!baseURL.trim() || !model.trim()) return
    const p: AIProvider = { id: crypto.randomUUID(), nickname: nickname || baseURL, family: 'openaiCompatible', baseURL: baseURL.trim(), model: model.trim(), summaryModel: summaryModel.trim(), enabled: true }
    await window.vigil.upsertProvider(p, apiKey.trim() || undefined)
    await window.vigil.selectProvider(p.id)
    setSaved(true); setStep(4)
  }

  const dot = (i: number): JSX.Element => <span key={i} style={{ width: 7, height: 7, borderRadius: 999, background: i <= step ? ACCENT : 'rgba(22,54,92,0.2)' }} />

  return (
    <div style={{ padding: '8px 4px' }}>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 18 }}>{STEPS.map((_, i) => dot(i))}</div>

      {step === 0 && (
        <div style={{ textAlign: 'center', padding: '10px 6px' }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>🛡️</div>
          <div style={{ fontSize: 21, fontWeight: 600, color: INK }}>欢迎使用 Vigil</div>
          <div style={{ fontSize: 13.5, color: SUB, lineHeight: 1.7, margin: '10px 14px 22px' }}>用一句承诺约束自己，AI 看屏判断你是否真在做正事。走神、分心、离开都会温柔提醒你回来。</div>
          <button onClick={() => setStep(1)} style={{ width: '100%', background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>开始设置</button>
        </div>
      )}

      {step === 1 && (
        <div style={{ padding: '6px 4px' }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: INK }}>截屏能力</div>
          <div style={{ fontSize: 13, color: SUB, lineHeight: 1.7, margin: '8px 0 14px' }}>Vigil 每隔几秒截取当前屏幕交给 AI 判断。Windows 上无需额外授权。</div>
          <div style={{ fontSize: 13, color: '#1d7a44', background: 'rgba(29,122,68,0.1)', borderRadius: 8, padding: '10px 12px', marginBottom: 18 }}>✓ 截屏能力就绪</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => setStep(0)} style={{ flex: '0 0 auto', background: '#e7e9ec', color: '#3a4654', border: 'none', borderRadius: 10, padding: '10px 16px', fontSize: 13, cursor: 'pointer' }}>上一步</button>
            <button onClick={() => setStep(2)} style={{ flex: 1, background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: 10, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>继续</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div style={{ padding: '6px 4px' }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: INK }}>通知</div>
          <div style={{ fontSize: 13, color: SUB, lineHeight: 1.7, margin: '8px 0 14px' }}>分心和离开时，Vigil 会发系统通知提醒你。若收不到，请在 Windows 设置里允许 Vigil 通知。</div>
          <div style={{ fontSize: 13, color: '#1d7a44', background: 'rgba(29,122,68,0.1)', borderRadius: 8, padding: '10px 12px', marginBottom: 18 }}>✓ 通知就绪</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => setStep(1)} style={{ flex: '0 0 auto', background: '#e7e9ec', color: '#3a4654', border: 'none', borderRadius: 10, padding: '10px 16px', fontSize: 13, cursor: 'pointer' }}>上一步</button>
            <button onClick={() => setStep(3)} style={{ flex: 1, background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: 10, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>继续</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ padding: '6px 4px' }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: INK }}>配置 AI 服务</div>
          <div style={{ fontSize: 12.5, color: SUB, margin: '6px 0 12px' }}>支持本地模型或任意 OpenAI 兼容厂商。</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            {PRESETS.map((p) => <button key={p.nickname} onClick={() => applyPreset(p)} style={{ fontSize: 11.5, padding: '6px 11px', borderRadius: 999, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, cursor: 'pointer' }}>{p.nickname}</button>)}
          </div>
          <input value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="Base URL" style={input} />
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="视觉模型" style={input} />
          <input value={summaryModel} onChange={(e) => setSummaryModel(e.target.value)} placeholder="复盘模型（可留空）" style={input} />
          <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} type="password" placeholder="API Key" style={input} />
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button onClick={() => setStep(2)} style={{ flex: '0 0 auto', background: '#e7e9ec', color: '#3a4654', border: 'none', borderRadius: 10, padding: '10px 16px', fontSize: 13, cursor: 'pointer' }}>上一步</button>
            <button onClick={() => void saveProvider()} style={{ flex: 1, background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: 10, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>保存并继续</button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div style={{ textAlign: 'center', padding: '10px 6px' }}>
          <div style={{ width: 60, height: 60, borderRadius: 999, background: 'rgba(29,158,85,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '6px auto 12px', fontSize: 28, color: '#1d9e55' }}>✓</div>
          <div style={{ fontSize: 21, fontWeight: 600, color: INK }}>准备就绪</div>
          <div style={{ fontSize: 13.5, color: SUB, lineHeight: 1.7, margin: '10px 14px 22px' }}>按 Ctrl + Space 或点主窗口的大按钮，开始一次专注。{saved ? '' : '（未保存 AI 服务，可稍后在设置里补）'}</div>
          <button onClick={onDone} style={{ width: '100%', background: ACCENT, color: '#fff', border: 'none', borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>开始使用</button>
        </div>
      )}
    </div>
  )
}
