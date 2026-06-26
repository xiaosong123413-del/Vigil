import { describe, it, expect } from 'vitest'
import { analyzeFrame } from '../src/main/core/ai/openaiCompatible'

const provider = { id: '1', nickname: 't', family: 'openaiCompatible' as const, baseURL: 'http://127.0.0.1:1234/v1', model: 'm', enabled: true }

describe('openaiCompatible analyzeFrame', () => {
  it('parses verdict from chat completion (markdown-wrapped)', async () => {
    const fetchFn = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '```json\n{"level":"distracted","reasoning":"刷抖音","reminder":"回来"}\n```' } }] }) })
    const v = await analyzeFrame({ provider, promise: '写周报', ctx: { appName: 'Edge', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })
    expect(v.level).toBe('distracted'); expect(v.reminder).toBe('回来')
  })
  it('local baseURL omits image detail', async () => {
    let body: any
    const fetchFn = async (_u: string, init: any) => { body = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: '{"level":"fully","reasoning":"x","reminder":""}' } }] }) } }
    await analyzeFrame({ provider, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })
    const img = body.messages[1].content.find((c: any) => c.type === 'image_url')
    expect(img.image_url.detail).toBeUndefined()
  })
  it('cloud baseURL adds detail high', async () => {
    let body: any
    const cloud = { ...provider, baseURL: 'https://api.openai.com/v1' }
    const fetchFn = async (_u: string, init: any) => { body = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: '{"level":"fully","reasoning":"x","reminder":""}' } }] }) } }
    await analyzeFrame({ provider: cloud, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })
    const img = body.messages[1].content.find((c: any) => c.type === 'image_url')
    expect(img.image_url.detail).toBe('high')
  })
  it('normalizes baseURL and omits empty auth for local providers', async () => {
    let seenUrl = ''
    let seenHeaders: HeadersInit | undefined
    const local = { ...provider, baseURL: 'http://localhost:11434/v1/' }
    const fetchFn = async (url: string, init?: RequestInit) => {
      seenUrl = url
      seenHeaders = init?.headers
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"level":"fully","reasoning":"x","reminder":""}' } }] }) }
    }
    await analyzeFrame({ provider: local, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: '', fetchFn })
    expect(seenUrl).toBe('http://localhost:11434/v1/chat/completions')
    expect(seenHeaders).toEqual({ 'Content-Type': 'application/json' })
  })
  it('does not retry 401 because it is an API key problem', async () => {
    let calls = 0
    const cloud = { ...provider, baseURL: 'https://open.bigmodel.cn/api/paas/v4' }
    const fetchFn = async () => {
      calls += 1
      return { ok: false, status: 401, json: async () => ({ error: { message: 'invalid api key' } }) }
    }
    await expect(analyzeFrame({ provider: cloud, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'bad', fetchFn })).rejects.toThrow(/API Key/)
    expect(calls).toBe(1)
  })
  it('fails before network when a cloud provider has no API key', async () => {
    const cloud = { ...provider, baseURL: 'https://open.bigmodel.cn/api/paas/v4' }
    const fetchFn = async () => {
      throw new Error('should not fetch')
    }
    await expect(analyzeFrame({ provider: cloud, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: '', fetchFn })).rejects.toThrow(/缺少 API Key/)
  })
  it('throws on non-200 so the loop skips the tick instead of logging a fake verdict', async () => {
    const fetchFn = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: '访问量过大' } }) })
    await expect(analyzeFrame({ provider, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })).rejects.toThrow()
  })
  it('throws on unparseable content (no fake wandering record)', async () => {
    const fetchFn = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'sorry I cannot help' } }] }) })
    await expect(analyzeFrame({ provider, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })).rejects.toThrow()
  })
  it('keeps reasoning when the level value is unknown', async () => {
    const fetchFn = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"level":"专注","reasoning":"在写代码","reminder":""}' } }] }) })
    const v = await analyzeFrame({ provider, promise: 'p', ctx: { appName: 'a', windowTitles: '' }, jpegBase64: 'x', apiKey: 'k', fetchFn })
    expect(v.level).toBe('wandering'); expect(v.reasoning).toBe('在写代码')
  })
})
