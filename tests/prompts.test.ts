import { describe, it, expect } from 'vitest'
import { analyzeFrameSystem, analyzeFrameUser, summarySystem, summaryUser } from '../src/main/core/prompts'

describe('prompts', () => {
  it('classify system injects response language and keeps json contract', () => {
    const s = analyzeFrameSystem('简体中文')
    expect(s).toContain('简体中文'); expect(s).toContain('fully|wandering|distracted')
  })
  it('classify system has no macOS-only wording', () => {
    const s = analyzeFrameSystem('简体中文')
    expect(s).not.toMatch(/\bMac\b|Finder|Terminal/)
  })
  it('classify user injects promise + app + titles', () => {
    const u = analyzeFrameUser('写周报', 'Edge', 'A, B')
    expect(u).toContain('写周报'); expect(u).toContain('Edge'); expect(u).toContain('A, B')
  })
  it('summary user injects all four bucket seconds + notes', () => {
    const u = summaryUser('写周报', 1500, { fully: 900, wandering: 300, distracted: 200, idle: 100 }, ['刷抖音'])
    expect(u).toContain('900'); expect(u).toContain('100'); expect(u).toContain('刷抖音')
  })
  it('summary user uses （无） when no notes', () => {
    expect(summaryUser('x', 60, { fully:60,wandering:0,distracted:0,idle:0 }, [])).toContain('（无）')
  })
})
