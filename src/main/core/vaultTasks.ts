import { readdirSync, statSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import { getSetting } from './settings'
import type { TaskBrief, TaskDraft } from '../../shared/types'

function vaultRoot(): string {
  return String(getSetting('integration.vaultPath') || '').trim()
}

function localIso(): string {
  const d = new Date()
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')
  const mm = String(Math.abs(off) % 60).padStart(2, '0')
  const body = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
  return `${body}${sign}${hh}:${mm}`
}

function walkMd(dir: string, out: string[], depth = 0): void {
  if (depth > 8 || out.length > 4000) return
  let entries: string[]
  try { entries = readdirSync(dir) } catch { return }
  for (const name of entries) {
    if (name.startsWith('.') || name === 'node_modules' || name === 'Archive') continue
    const full = join(dir, name)
    let st: ReturnType<typeof statSync>
    try { st = statSync(full) } catch { continue }
    if (st.isDirectory()) walkMd(full, out, depth + 1)
    else if (name.endsWith('.md')) out.push(full)
  }
}

interface Fm { tags: string[]; projects: string[]; title: string }
function parseFrontmatter(text: string): Fm | null {
  if (!text.startsWith('---')) return null
  const end = text.indexOf('\n---', 3)
  if (end < 0) return null
  const block = text.slice(3, end)
  const lines = block.split('\n')
  const fm: Fm = { tags: [], projects: [], title: '' }
  const clean = (s: string): string => s.trim().replace(/^["']|["']$/g, '').replace(/^\[\[|\]\]$/g, '').trim()
  let listKey = ''
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '')
    const mList = line.match(/^\s*-\s+(.*)$/)
    if (mList && listKey) { fm[listKey as 'tags' | 'projects'].push(clean(mList[1])); continue }
    const m = line.match(/^([A-Za-z_]+):\s*(.*)$/)
    if (!m) continue
    const key = m[1]
    const val = m[2].trim()
    if (key === 'tags' || key === 'projects') {
      listKey = key
      if (val && val !== '[]') {
        const inline = val.replace(/^\[|\]$/g, '').split(',').map(clean).filter(Boolean)
        fm[key] = inline
      }
    } else {
      listKey = ''
      if (key === 'title') fm.title = val.replace(/^["']|["']$/g, '')
    }
  }
  return fm
}

/** All existing TaskNotes (tagged #task) as compact briefs — context for project/supplement detection. */
export function listTasks(): TaskBrief[] {
  const root = vaultRoot()
  if (!root || !existsSync(root)) return []
  const files: string[] = []
  walkMd(root, files)
  const out: TaskBrief[] = []
  for (const f of files) {
    let text: string
    try { text = readFileSync(f, 'utf8') } catch { continue }
    if (!/\btask\b/.test(text.slice(0, 600))) continue
    const fm = parseFrontmatter(text)
    if (!fm || !fm.tags.includes('task')) continue
    const title = fm.title || f.split(/[\\/]/).pop()!.replace(/\.md$/, '')
    out.push({ title, project: fm.projects[0] || '', path: f })
  }
  return out
}

export function listProjects(): string[] {
  const set = new Set<string>()
  for (const t of listTasks()) if (t.project) set.add(t.project)
  return [...set].sort()
}

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '速记任务'
}

function buildFrontmatter(d: TaskDraft): string {
  const lines = ['---']
  lines.push(`status: ${d.status || 'open'}`)
  lines.push(`priority: ${d.priority || '不重要不紧急'}`)
  if (d.scheduled && d.scheduled.trim()) lines.push(`scheduled: ${d.scheduled.trim()}`)
  lines.push(`dateCreated: ${localIso()}`)
  const tags = (d.tags && d.tags.length ? d.tags : ['task']).filter((t, i, a) => t && a.indexOf(t) === i)
  if (!tags.includes('task')) tags.unshift('task')
  lines.push('tags:')
  for (const t of tags) lines.push(`  - ${t}`)
  if (d.project && d.project.trim()) { lines.push('projects:'); lines.push(`  - ${d.project.trim()}`) }
  lines.push(`title: ${d.title || '速记任务'}`)
  if (d.timeEstimate && d.timeEstimate > 0) lines.push(`timeEstimate: ${Math.round(d.timeEstimate)}`)
  lines.push('---')
  return lines.join('\n')
}

export interface WriteResult { ok: boolean; path?: string; error?: string }

export function writeTask(d: TaskDraft): WriteResult {
  const root = vaultRoot()
  if (!root || !existsSync(root)) return { ok: false, error: 'vault 路径不存在：' + root }
  const folder = join(root, String(getSetting('integration.inboxFolder') || '02TaskNotes/Tasks'))
  try { if (!existsSync(folder)) mkdirSync(folder, { recursive: true }) } catch (e) { return { ok: false, error: '建文件夹失败：' + (e as Error).message } }
  let base = sanitize(d.title)
  let file = join(folder, base + '.md')
  let n = 1
  while (existsSync(file)) { file = join(folder, `${base} ${n}.md`); n++ }
  const content = `${buildFrontmatter(d)}\n${(d.body || '').trim()}\n`
  try { writeFileSync(file, content, 'utf8'); return { ok: true, path: file } } catch (e) { return { ok: false, error: '写入失败：' + (e as Error).message } }
}

export function appendTask(targetPath: string, text: string): WriteResult {
  if (!targetPath || !existsSync(targetPath)) return { ok: false, error: '目标任务不存在' }
  try {
    const prev = readFileSync(targetPath, 'utf8').replace(/\s+$/, '')
    const stamp = localIso().slice(0, 16).replace('T', ' ')
    const next = `${prev}\n\n### ${stamp} 补充\n${(text || '').trim()}\n`
    writeFileSync(targetPath, next, 'utf8')
    return { ok: true, path: targetPath }
  } catch (e) { return { ok: false, error: '追记失败：' + (e as Error).message } }
}

export function rewriteTask(targetPath: string, d: TaskDraft): WriteResult {
  if (!targetPath || !existsSync(targetPath)) return { ok: false, error: '目标任务不存在' }
  try {
    const prev = readFileSync(targetPath, 'utf8')
    // preserve dateCreated + completed* lines from the original frontmatter
    const fmEnd = prev.startsWith('---') ? prev.indexOf('\n---', 3) : -1
    let keep = ''
    if (fmEnd > 0) {
      const block = prev.slice(3, fmEnd).split('\n')
      const kept = block.filter((l) => /^(dateCreated|completedDate|completedTime):/.test(l.trim()))
      keep = kept.length ? '\n' + kept.join('\n') : ''
    }
    const fm = buildFrontmatter(d).replace(/\n---$/, keep + '\n---')
    writeFileSync(targetPath, `${fm}\n${(d.body || '').trim()}\n`, 'utf8')
    return { ok: true, path: targetPath }
  } catch (e) { return { ok: false, error: '改写失败：' + (e as Error).message } }
}
