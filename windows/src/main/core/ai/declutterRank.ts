import type { AIProvider, DeclutterApp, DeclutterCandidate, BrowserTab, RankedTab } from '../../../shared/types'
import { chatCompletionsUrl, jsonHeaders } from './openaiCompatible'

function fallback(apps: DeclutterApp[]): DeclutterCandidate[] {
  return apps.map((a) => ({ ...a, relevance: 'unsure', action: 'skip', reason: '' }))
}

function parseArray(text: string): Array<{ i: number; relevance?: string; reason?: string }> | null {
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('[')
  const end = t.lastIndexOf(']')
  if (start < 0 || end <= start) return null
  try { return JSON.parse(t.slice(start, end + 1)) } catch { return null }
}

/** Ask the model which background apps are unrelated to the focus goal. Unrelated → pre-select "freeze"
 * (reversible); related/unsure → "skip". Falls back to all-skip when AI is off or unreachable. */
export async function declutterRank(opts: {
  apps: DeclutterApp[]; promise: string; provider: AIProvider; apiKey: string; aiEnabled: boolean
}): Promise<DeclutterCandidate[]> {
  const { apps, promise, provider, apiKey, aiEnabled } = opts
  if (!aiEnabled || !apps.length) return fallback(apps)

  const list = apps.map((a, i) => `${i}. ${a.name}${a.title && a.title !== a.name ? ` (${a.title})` : ''} · ${a.memMB}MB`).join('\n')
  const sys = `判断每个后台程序与用户当前【专注目标】是否相关。
- related：完成目标需要用到、或正是在用的工具/材料。
- unrelated：明显与目标无关（娱乐、社交、音乐、视频、与目标不相干的网页或应用）。
- unsure：拿不准。
只返回一个 JSON 数组，每个程序一项：[{"i":序号,"relevance":"related|unrelated|unsure","reason":"不超过10字的理由"}]。只输出 JSON。`
  const user = `专注目标：${promise}\n\n后台程序：\n${list}`
  const model = provider.summaryModel || provider.model

  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 20000)
    const res = await fetch(chatCompletionsUrl(provider.baseURL), {
      method: 'POST', headers: jsonHeaders(apiKey),
      body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }),
      signal: ctrl.signal
    }).finally(() => clearTimeout(timer))
    if (!res.ok) return fallback(apps)
    const j = await res.json().catch(() => null)
    const content = (j as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
    const arr = parseArray(content)
    if (!arr) return fallback(apps)
    const byIdx = new Map<number, { relevance?: string; reason?: string }>()
    for (const r of arr) if (typeof r.i === 'number') byIdx.set(r.i, r)
    return apps.map((a, i) => {
      const r = byIdx.get(i)
      const rel = r && (r.relevance === 'related' || r.relevance === 'unrelated' || r.relevance === 'unsure') ? r.relevance : 'unsure'
      return { ...a, relevance: rel, action: rel === 'unrelated' ? 'freeze' : 'skip', reason: (r?.reason || '').slice(0, 20) }
    })
  } catch {
    return fallback(apps)
  }
}

function fallbackTabs(tabs: BrowserTab[]): RankedTab[] {
  return tabs.map((t) => ({ ...t, relevance: 'unsure', reason: '' }))
}

/** Rank browser tabs by relevance to the focus goal (unrelated → pre-selected for closing in the UI). */
export async function rankTabs(opts: { tabs: BrowserTab[]; promise: string; provider: AIProvider; apiKey: string; aiEnabled: boolean }): Promise<RankedTab[]> {
  const { tabs, promise, provider, apiKey, aiEnabled } = opts
  if (!aiEnabled || !tabs.length) return fallbackTabs(tabs)
  const list = tabs.map((t, i) => `${i}. ${t.title} — ${t.url}`).join('\n')
  const sys = `判断每个浏览器标签页与用户当前【专注目标】是否相关。related=完成目标需要参考/正在用；unrelated=娱乐、社交、购物、与目标无关的内容；unsure=拿不准。只返回 JSON 数组：[{"i":序号,"relevance":"related|unrelated|unsure","reason":"≤10字"}]。只输出 JSON。`
  const user = `专注目标：${promise}\n\n标签页：\n${list}`
  const model = provider.summaryModel || provider.model
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 20000)
    const res = await fetch(chatCompletionsUrl(provider.baseURL), {
      method: 'POST', headers: jsonHeaders(apiKey),
      body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }),
      signal: ctrl.signal
    }).finally(() => clearTimeout(timer))
    if (!res.ok) return fallbackTabs(tabs)
    const j = await res.json().catch(() => null)
    const content = (j as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
    const arr = parseArray(content)
    if (!arr) return fallbackTabs(tabs)
    const byIdx = new Map<number, { relevance?: string; reason?: string }>()
    for (const r of arr) if (typeof r.i === 'number') byIdx.set(r.i, r)
    return tabs.map((t, i) => {
      const r = byIdx.get(i)
      const rel = r && (r.relevance === 'related' || r.relevance === 'unrelated' || r.relevance === 'unsure') ? r.relevance : 'unsure'
      return { ...t, relevance: rel, reason: (r?.reason || '').slice(0, 20) }
    })
  } catch {
    return fallbackTabs(tabs)
  }
}
