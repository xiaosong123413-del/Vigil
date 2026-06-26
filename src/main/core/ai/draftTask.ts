import type { AIProvider, TaskDraft } from '../../../shared/types'
import { chatCompletionsUrl, jsonHeaders } from './openaiCompatible'
import { extractFirstJsonObject } from '../jsonExtract'
import { listTasks, listProjects } from '../vaultTasks'

const VISION_PROMPT = '这是一张截图，从中提取用户"之后要做的一件事"。只回一句话：把这件待办用简洁的话写出来（含关键时间/对象/要求）。不要解释、不要前后缀。'

async function chat(provider: AIProvider, apiKey: string, model: string, messages: unknown[], timeoutMs = 20000): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(chatCompletionsUrl(provider.baseURL), {
      method: 'POST', headers: jsonHeaders(apiKey),
      body: JSON.stringify({ model, messages, temperature: 0.3 }), signal: ctrl.signal
    })
    if (!res.ok) return ''
    const j = await res.json().catch(() => null)
    return (j as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
  } catch { return '' } finally { clearTimeout(timer) }
}

export async function ocrImageToText(provider: AIProvider, apiKey: string, imageBase64: string): Promise<string> {
  const content = [
    { type: 'text', text: VISION_PROMPT },
    { type: 'image_url', image_url: { url: imageBase64.startsWith('data:') ? imageBase64 : `data:image/png;base64,${imageBase64}`, detail: 'high' } }
  ]
  const out = await chat(provider, apiKey, provider.model, [{ role: 'user', content }], 30000)
  return out.trim()
}

function scoreOverlap(a: string, b: string): number {
  const set = new Set(a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').split(''))
  let s = 0
  for (const ch of new Set(b.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').split(''))) if (set.has(ch)) s++
  return s
}

export interface DraftResult { draft: TaskDraft; aiNote: string }

function fallbackDraft(intent: string): DraftResult {
  const firstLine = intent.split('\n').map((x) => x.trim()).filter(Boolean)[0] || intent.trim() || '速记任务'
  return {
    draft: { title: firstLine.slice(0, 80), project: '', status: 'open', priority: '不重要不紧急', scheduled: '', timeEstimate: 0, tags: ['task', 'inbox'], body: intent.trim(), mode: 'new' },
    aiNote: ''
  }
}

/** Turn raw capture (+ optional OCR'd image) into an editable task draft, using existing tasks/projects as context. */
export async function draftTask(opts: { raw: string; imageBase64?: string; provider: AIProvider; apiKey: string; aiEnabled: boolean }): Promise<DraftResult> {
  const { raw, imageBase64, provider, apiKey, aiEnabled } = opts
  let intent = (raw || '').trim()
  if (imageBase64 && aiEnabled) {
    const ocr = await ocrImageToText(provider, apiKey, imageBase64).catch(() => '')
    if (ocr) intent = intent ? `${intent}\n（图中）${ocr}` : ocr
  }
  if (!intent) intent = '速记任务'
  if (!aiEnabled) return fallbackDraft(intent)

  const tasks = listTasks()
  const projects = listProjects()
  const ranked = tasks
    .map((t) => ({ t, s: scoreOverlap(intent, t.title + ' ' + t.project) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 50)
    .map((x) => x.t)
  const taskLines = ranked.map((t) => `- ${t.title}${t.project ? ` ｜项目:${t.project}` : ''}`).join('\n') || '（暂无）'
  const projLine = projects.slice(0, 40).join(' / ') || '（暂无）'

  const sys = `你在帮用户把一条速记整理成可执行任务，并判断它该如何落入已有任务系统。只返回一个 JSON：
{"title":"清晰、动词开头的任务标题","project":"从【项目列表】里选最匹配的一个，拿不准留空","body":"任务详情正文，可含来源/要求","timeEstimate":预计分钟数(整数,不确定填0),"priority":"不重要不紧急|不重要紧急|重要不紧急|重要紧急","mode":"new|append|rewrite","targetTitle":"仅当 mode 是 append 或 rewrite 时，从【已有任务】里精确复制要挂靠的那条任务的完整标题，否则空字符串","aiNote":"一句话说明你的判断依据"}
判断规则：
- 若与某条已有任务明显是同一件事的【补充/追记】(加细节、加进展) → mode=append，targetTitle 选那条。
- 若是要【修改/重写】某条已有任务(改目标/改做法) → mode=rewrite，targetTitle 选那条。
- 否则 → mode=new。
- targetTitle 必须与【已有任务】列表里的标题逐字一致，不要编造。只输出 JSON。`
  const user = `速记内容：\n${intent}\n\n【项目列表】：${projLine}\n\n【已有任务】(按相关度)：\n${taskLines}`

  const model = provider.summaryModel || provider.model
  const out = await chat(provider, apiKey, model, [{ role: 'system', content: sys }, { role: 'user', content: user }])
  const parsed = out ? extractFirstJsonObject(out) : null
  if (!parsed) return fallbackDraft(intent)

  const mode = (['new', 'append', 'rewrite'].includes(parsed.mode) ? parsed.mode : 'new') as TaskDraft['mode']
  let targetPath: string | undefined
  let targetTitle: string | undefined
  if (mode !== 'new' && typeof parsed.targetTitle === 'string' && parsed.targetTitle.trim()) {
    const hit = tasks.find((t) => t.title === parsed.targetTitle.trim())
    if (hit) { targetPath = hit.path; targetTitle = hit.title }
  }
  const draft: TaskDraft = {
    title: (typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : intent.split('\n')[0]).slice(0, 80),
    project: typeof parsed.project === 'string' ? parsed.project.trim() : '',
    status: 'open',
    priority: typeof parsed.priority === 'string' && parsed.priority.trim() ? parsed.priority.trim() : '不重要不紧急',
    scheduled: '',
    timeEstimate: Number.isFinite(parsed.timeEstimate) ? Math.max(0, Math.round(parsed.timeEstimate)) : 0,
    tags: ['task', 'inbox'],
    body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : intent.trim(),
    mode: targetPath ? mode : 'new',
    targetPath,
    targetTitle
  }
  return { draft, aiNote: typeof parsed.aiNote === 'string' ? parsed.aiNote : '' }
}
