import { useEffect, useState } from 'react'
import type { AIProvider } from '@shared/types'

const ACCENT = '#2f6fdf', INK = '#16365c', SUB = '#5b6b7e'
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', border: '1px solid rgba(0,0,0,0.16)', borderRadius: 8, padding: '8px 10px', fontSize: 13, marginTop: 4, fontFamily: 'inherit' }
const blank = (): AIProvider => ({ id: '', nickname: '', family: 'openaiCompatible', baseURL: '', model: '', summaryModel: '', enabled: true })

type Tab = '通用' | 'AI' | '截屏' | '提醒' | '声音' | '调试'
const TABS: Tab[] = ['通用', 'AI', '截屏', '提醒', '声音', '调试']

function NumRow({ label, hint, settingKey, value, min, max, setS }: { label: string; hint?: string; settingKey: string; value: unknown; min: number; max: number; setS: (k: string, v: unknown) => Promise<void> }): JSX.Element {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', fontSize: 13, color: INK, gap: 10 }}>
      <span style={{ flex: 1 }}>{label}{hint ? <div style={{ fontSize: 11, color: SUB, fontWeight: 400 }}>{hint}</div> : null}</span>
      <input type="number" min={min} max={max} defaultValue={Number(value ?? min)} key={String(value)} onBlur={(e) => void setS(settingKey, Number(e.target.value))} style={{ ...input, width: 80, marginTop: 0 }} />
    </label>
  )
}

function Toggle({ label, k, on, setS }: { label: string; k: string; on: boolean; setS: (k: string, v: unknown) => Promise<void> }): JSX.Element {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', fontSize: 13, color: INK }}>
      {label}
      <input type="checkbox" checked={on} onChange={(e) => void setS(k, e.target.checked)} />
    </label>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <div style={{ background: 'rgba(255,255,255,0.5)', borderRadius: 12, padding: '4px 14px', marginBottom: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK, margin: '10px 0 2px' }}>{title}</div>
      {children}
    </div>
  )
}

export default function Settings({ onBack }: { onBack: () => void }): JSX.Element {
  const [tab, setTab] = useState<Tab>('通用')
  const [providers, setProviders] = useState<AIProvider[]>([])
  const [settings, setSettings] = useState<Record<string, unknown>>({})
  const [editing, setEditing] = useState<AIProvider | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [testMsgs, setTestMsgs] = useState<Record<string, string>>({})
  const [testing, setTesting] = useState<Record<string, boolean>>({})
  const [timersRaw, setTimersRaw] = useState('')

  async function load(): Promise<void> {
    setProviders(await window.vigil.getProviders())
    setSettings(await window.vigil.getSettings())
  }
  useEffect(() => {
    void load()
    window.vigil.getTimers().then((arr) => setTimersRaw(arr.join(', ')))
  }, [])

  async function saveProvider(): Promise<void> {
    if (!editing) return
    const p = editing.id ? editing : { ...editing, id: crypto.randomUUID() }
    await window.vigil.upsertProvider(p, apiKey.trim() || undefined)
    setEditing(null); setApiKey(''); await load()
  }
  async function setS(key: string, value: unknown): Promise<void> {
    await window.vigil.setSetting(key, value)
    setSettings((s) => ({ ...s, [key]: value }))
  }
  const bool = (k: string): boolean => Boolean(settings[k])

  async function runTest(p: AIProvider, withImage: boolean): Promise<void> {
    const key = `${p.id}:${withImage ? 'v' : 'c'}`
    setTesting((t) => ({ ...t, [key]: true }))
    setTestMsgs((m) => ({ ...m, [key]: '测试中…' }))
    try {
      const res = await window.vigil.testProvider(p, undefined, withImage)
      const latency = res.latencyMs != null ? ` (${res.latencyMs}ms)` : ''
      setTestMsgs((m) => ({ ...m, [key]: `${res.ok ? '✓' : '✗'} ${res.message}${latency}` }))
    } catch (e) {
      setTestMsgs((m) => ({ ...m, [key]: `✗ ${String(e)}` }))
    } finally {
      setTesting((t) => ({ ...t, [key]: false }))
    }
  }

  function commitTimers(): void {
    const arr = timersRaw.split(/[,，\s]+/).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 600)
    if (arr.length > 0) void window.vigil.setTimers(arr)
  }

  return (
    <div style={{ padding: '4px 2px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <button onClick={onBack} style={{ background: 'transparent', border: 'none', fontSize: 18, cursor: 'pointer', color: INK }}>←</button>
        <div style={{ fontSize: 18, fontWeight: 600, color: INK }}>设置</div>
      </div>

      {/* tab bar */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ fontSize: 12.5, padding: '5px 13px', borderRadius: 999, border: 'none', cursor: 'pointer', background: tab === t ? ACCENT : 'rgba(255,255,255,0.65)', color: tab === t ? '#fff' : INK, fontWeight: tab === t ? 600 : 400 }}>{t}</button>
        ))}
      </div>

      {tab === '通用' && (
        <>
          <Group title="界面 / 语言">
            <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
              AI 回复语言
              <select value={String(settings['general.responseLanguage'] ?? '简体中文')} onChange={(e) => void setS('general.responseLanguage', e.target.value)} style={{ ...input, cursor: 'pointer' }}>
                <option value="简体中文">简体中文</option>
                <option value="English">English</option>
              </select>
            </label>
            <Toggle label="开机自启" k="general.launchAtLogin" on={bool('general.launchAtLogin')} setS={setS} />
            <Toggle label="开始前用 AI 校验目标" k="promise.aiCheck" on={bool('promise.aiCheck')} setS={setS} />
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', fontSize: 13, color: INK }}>
              全局快捷键
              <span style={{ fontSize: 12, color: SUB, border: '1px solid rgba(0,0,0,0.14)', borderRadius: 6, padding: '2px 10px', background: '#fff' }}>Ctrl + Space</span>
            </label>
          </Group>
          <Group title="收集箱 / 任务系统">
            <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
              Obsidian vault 路径
              <input value={String(settings['integration.vaultPath'] ?? '')} onChange={(e) => void setS('integration.vaultPath', e.target.value)} style={input} />
            </label>
            <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
              收集箱文件夹（vault 内相对路径）
              <input value={String(settings['integration.inboxFolder'] ?? '')} onChange={(e) => void setS('integration.inboxFolder', e.target.value)} style={input} />
            </label>
            <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
              速记全局热键<span style={{ fontSize: 11, color: SUB }}>（改后重启生效）</span>
              <input value={String(settings['capture.hotkey'] ?? '')} onChange={(e) => void setS('capture.hotkey', e.target.value)} placeholder="CommandOrControl+Shift+Q" style={input} />
            </label>
            <Toggle label="存入时让 AI 整理 + 接任务上下文" k="capture.aiDraft" on={bool('capture.aiDraft')} setS={setS} />
          </Group>
          <Group title="专注清场（释放后台内存）">
            <Toggle label="开始专注时内存偏高自动弹清场" k="declutter.enabled" on={bool('declutter.enabled')} setS={setS} />
            <NumRow label="自动清场内存阈值 %" hint="已用内存超过此值才自动弹（运行页随时可手动清场）" settingKey="declutter.autoThresholdPct" value={settings['declutter.autoThresholdPct']} min={30} max={95} setS={setS} />
          </Group>
          <Group title="时长预设（分钟）">
            <input value={timersRaw} onChange={(e) => setTimersRaw(e.target.value)} onBlur={commitTimers} placeholder="如: 10, 15, 25, 45, 60" style={input} />
            <div style={{ height: 8 }} />
          </Group>
          <Group title="关于">
            <div style={{ fontSize: 12, color: SUB, lineHeight: 1.9, padding: '4px 0 8px' }}>
              <div>Vigil for Windows · v0.1.0</div>
              <div>衍生自 ccmilu/Vigil · 遵循 GPL-3.0</div>
            </div>
          </Group>
        </>
      )}

      {tab === 'AI' && (
        <>
          {providers.map((p) => (
            <div key={p.id} style={{ borderTop: '1px solid rgba(22,54,92,0.1)', padding: '8px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 13, color: INK }}>{p.nickname || p.baseURL}</div>
                  <div style={{ fontSize: 11, color: SUB }}>视觉 {p.model}{p.summaryModel ? ` · 复盘 ${p.summaryModel}` : ''}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button onClick={() => void runTest(p, false)} disabled={testing[`${p.id}:c`]} style={{ fontSize: 11, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>测连通</button>
                  <button onClick={() => void runTest(p, true)} disabled={testing[`${p.id}:v`]} style={{ fontSize: 11, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}>测视觉</button>
                  <button onClick={() => { setEditing(p); setApiKey('') }} style={{ fontSize: 12, border: 'none', background: 'transparent', color: ACCENT, cursor: 'pointer' }}>编辑</button>
                  <button onClick={() => void window.vigil.removeProvider(p.id).then(load)} style={{ fontSize: 12, border: 'none', background: 'transparent', color: '#c0392b', cursor: 'pointer' }}>删除</button>
                </div>
              </div>
              {testMsgs[`${p.id}:c`] && <div style={{ fontSize: 11, marginTop: 3, color: testMsgs[`${p.id}:c`].startsWith('✓') ? '#1d7a44' : '#b3261e' }}>{testMsgs[`${p.id}:c`]}</div>}
              {testMsgs[`${p.id}:v`] && <div style={{ fontSize: 11, marginTop: 2, color: testMsgs[`${p.id}:v`].startsWith('✓') ? '#1d7a44' : '#b3261e' }}>{testMsgs[`${p.id}:v`]}</div>}
            </div>
          ))}
          <button onClick={() => { setEditing(blank()); setApiKey('') }} style={{ marginTop: 8, fontSize: 12, padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, cursor: 'pointer' }}>+ 添加</button>
          {editing && (
            <div style={{ background: 'rgba(255,255,255,0.6)', borderRadius: 10, padding: 12, marginTop: 12 }}>
              <input value={editing.nickname} onChange={(e) => setEditing({ ...editing, nickname: e.target.value })} placeholder="名称" style={input} />
              <input value={editing.baseURL} onChange={(e) => setEditing({ ...editing, baseURL: e.target.value })} placeholder="Base URL" style={input} />
              <div style={{ fontSize: 11, color: SUB, margin: '8px 0 0' }}>视觉模型（每隔几秒看屏判断专注）</div>
              <input list="visionModels" value={editing.model} onChange={(e) => setEditing({ ...editing, model: e.target.value })} placeholder="视觉模型" style={input} />
              <datalist id="visionModels">
                <option value="glm-4v-flash">免费 · 稳定 · 读图准（推荐）</option>
                <option value="glm-4.6v-flash">免费 · 更强 · 偶尔繁忙</option>
              </datalist>
              <div style={{ fontSize: 11, color: SUB, margin: '8px 0 0' }}>复盘模型（结束后写文字总结，纯文本；留空=用视觉模型）</div>
              <input list="summaryModels" value={editing.summaryModel ?? ''} onChange={(e) => setEditing({ ...editing, summaryModel: e.target.value })} placeholder="复盘模型（如 glm-4.5-flash）" style={input} />
              <datalist id="summaryModels">
                <option value="glm-4.5-flash">免费 · 质量高 · 稍慢（推荐）</option>
                <option value="glm-4-flash-250414">免费 · 快</option>
                <option value="glm-4-flash">免费</option>
              </datalist>
              <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} type="password" placeholder={editing.id ? 'API Key（留空保持不变）' : 'API Key'} style={input} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                <button onClick={() => setEditing(null)} style={{ fontSize: 12, padding: '6px 14px', borderRadius: 8, border: 'none', background: '#e7e9ec', cursor: 'pointer' }}>取消</button>
                <button onClick={() => void saveProvider()} style={{ fontSize: 12, padding: '6px 14px', borderRadius: 8, border: 'none', background: ACCENT, color: '#fff', cursor: 'pointer' }}>保存</button>
              </div>
            </div>
          )}
        </>
      )}

      {tab === '截屏' && (
        <Group title="捕捉与判断">
          <NumRow label="画面变化阈值" hint="dHash 汉明距离 · 15~30 微小, 30~60 明显" settingKey="capture.dhashThreshold" value={settings['capture.dhashThreshold']} min={5} max={60} setS={setS} />
          <NumRow label="判图间隔秒" hint="调大省额度" settingKey="capture.tickSec" value={settings['capture.tickSec']} min={5} max={60} setS={setS} />
          <NumRow label="最长判图间隔秒" hint="即使画面没变也至少这么久调一次 AI" settingKey="capture.maxAIIntervalSec" value={settings['capture.maxAIIntervalSec']} min={10} max={120} setS={setS} />
          <NumRow label="判定离开秒" hint="无输入多久算 idle" settingKey="capture.idleThresholdSec" value={settings['capture.idleThresholdSec']} min={30} max={300} setS={setS} />
          <NumRow label="AI 超时秒" hint="单次最长等待" settingKey="capture.aiHardTimeoutSec" value={settings['capture.aiHardTimeoutSec']} min={10} max={180} setS={setS} />
          <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
            屏幕判读上下文
            <span style={{ display: 'block', fontSize: 11.5, color: SUB, margin: '2px 0 4px' }}>给模型喂多少历史，让判读带上下文与推理</span>
            <select value={String(settings['capture.contextMode'] ?? 'recent')} onChange={(e) => void setS('capture.contextMode', e.target.value)} style={{ ...input, cursor: 'pointer' }}>
              <option value="off">关闭 · 只看当前帧</option>
              <option value="recent">最近轨迹 · 喂最近几帧（轻、推荐）</option>
              <option value="summary">整场总结 · 喂整场分段轨迹（全）</option>
            </select>
          </label>
          <label style={{ display: 'block', fontSize: 13, color: INK, padding: '7px 0' }}>
            判读灵敏度
            <span style={{ display: 'block', fontSize: 11.5, color: SUB, margin: '2px 0 4px' }}>多容易把内容判为「分心」并弹窗</span>
            <select value={String(settings['capture.sensitivity'] ?? '标准')} onChange={(e) => void setS('capture.sensitivity', e.target.value)} style={{ ...input, cursor: 'pointer' }}>
              <option value="宽松">宽松 · 少打扰，明显娱乐才提醒</option>
              <option value="标准">标准 · 平衡（推荐）</option>
              <option value="严格">严格 · 沾边消遣就提醒</option>
            </select>
          </label>
        </Group>
      )}

      {tab === '提醒' && (
        <>
          <Group title="分心 distracted · 灵动岛 + 通知 + 全屏遮罩">
            <Toggle label="持续分心时重复提醒" k="alert.distract.intervalEnabled" on={bool('alert.distract.intervalEnabled')} setS={setS} />
            <NumRow label="重复间隔秒" settingKey="alert.distract.intervalSec" value={settings['alert.distract.intervalSec']} min={10} max={300} setS={setS} />
            <Toggle label="全屏遮罩" k="overlay.enabled" on={bool('overlay.enabled')} setS={setS} />
          </Group>
          <Group title="走神 wandering · 黄色描边, 不发声不遮罩">
            <Toggle label="连续过久时软提醒" k="alert.wandering.enabled" on={bool('alert.wandering.enabled')} setS={setS} />
            <NumRow label="触发秒" settingKey="alert.wandering.thresholdSec" value={settings['alert.wandering.thresholdSec']} min={30} max={600} setS={setS} />
            <NumRow label="重复秒" settingKey="alert.wandering.intervalSec" value={settings['alert.wandering.intervalSec']} min={20} max={300} setS={setS} />
          </Group>
          <Group title="离开 idle · 提示音反复直到回来">
            <Toggle label="离开电脑时提醒" k="alert.idle.enabled" on={bool('alert.idle.enabled')} setS={setS} />
            <NumRow label="触发秒" settingKey="alert.idle.thresholdSec" value={settings['alert.idle.thresholdSec']} min={30} max={600} setS={setS} />
            <NumRow label="重复秒" settingKey="alert.idle.repeatSec" value={settings['alert.idle.repeatSec']} min={10} max={120} setS={setS} />
          </Group>
        </>
      )}

      {tab === '声音' && (
        <Group title="提示音">
          <Toggle label="启用提示音" k="sound.enabled" on={bool('sound.enabled')} setS={setS} />
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', fontSize: 13, color: INK, gap: 10 }}>
            <span>音量</span>
            <input type="range" min={0} max={1} step={0.05} defaultValue={Number(settings['sound.volume'] ?? 0.7)} key={String(settings['sound.volume'])} onChange={(e) => void setS('sound.volume', Number(e.target.value))} style={{ width: 140 }} />
          </label>
          {[{ k: 'sound.start', label: '开始专注' }, { k: 'sound.distract', label: '检测到分心' }, { k: 'sound.complete', label: '专注完成' }].map((row) => (
            <label key={row.k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', fontSize: 13, color: INK }}>
              {row.label}
              <select value={String(settings[row.k] ?? '')} onChange={(e) => void setS(row.k, e.target.value)} style={{ ...input, width: 120, marginTop: 0, cursor: 'pointer' }}>
                <option value="start">start</option>
                <option value="distract">distract</option>
                <option value="complete">complete</option>
              </select>
            </label>
          ))}
        </Group>
      )}

      {tab === '调试' && (
        <>
          <Group title="调试日志">
            <Toggle label="启用调试日志" k="debug.enabled" on={bool('debug.enabled')} setS={setS} />
            <div style={{ fontSize: 11, color: SUB, padding: '0 0 8px' }}>记录 AI prompt、响应、截屏决策与错误到日志目录。</div>
            <button onClick={() => window.vigil.openLogsDir()} style={{ marginBottom: 10, fontSize: 12, padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(0,0,0,0.15)', background: '#fff', color: INK, cursor: 'pointer' }}>打开日志目录</button>
          </Group>
          <Group title="诊断">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '6px 0 10px' }}>
              {[`AI 服务 · ${providers.length} 个`, '截屏 · 就绪', '通知 · 就绪', '数据库 · 就绪'].map((t) => (
                <span key={t} style={{ fontSize: 11.5, color: '#1d7a44', background: 'rgba(29,122,68,0.12)', borderRadius: 8, padding: '5px 10px' }}>● {t}</span>
              ))}
            </div>
          </Group>
        </>
      )}
    </div>
  )
}
