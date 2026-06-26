import { describe, it, expect } from 'vitest'
import { initAlertState, onVerdict, defaultAlertCfg, closeOverlay } from '../src/main/core/sessionManager'
const cfg = defaultAlertCfg()
const has = (effs: any[], t: string) => effs.some(e => e.type === t)

describe('sessionManager distract', () => {
  it('first distracted fires sound+overlay+notification, count=1', () => {
    const r = onVerdict(initAlertState(), 'distracted', '回来吧', 1000, cfg)
    expect(has(r.effects,'sound')).toBe(true)
    expect(has(r.effects,'overlay')).toBe(true)
    expect(has(r.effects,'notification')).toBe(true)
    expect(r.state.distractAlertCount).toBe(1)
  })
  it('during overlay (cooldown=Infinity) no re-alert', () => {
    let r = onVerdict(initAlertState(), 'distracted', 'x', 1000, cfg)
    r = onVerdict(r.state, 'distracted', 'x', 6000, cfg)
    expect(has(r.effects,'overlay')).toBe(false)
  })
  it('after overlay closed + interval elapsed, re-alert; 3rd allows suppress', () => {
    let r = onVerdict(initAlertState(), 'distracted', 'x', 1000, cfg)
    r = { state: closeOverlay(r.state, 1000, cfg), effects: [] } as any
    r = onVerdict(r.state, 'distracted', 'x', 1000 + 31000, cfg)
    r = { state: closeOverlay(r.state, 33000, cfg), effects: [] } as any
    r = onVerdict(r.state, 'distracted', 'x', 33000 + 31000, cfg)
    const ov = r.effects.find((e: any) => e.type === 'overlay') as any
    expect(ov.allowSuppress).toBe(true)
  })
  it('leaving distracted resets', () => {
    let r = onVerdict(initAlertState(), 'distracted', 'x', 1000, cfg)
    r = onVerdict(r.state, 'fully', '', 2000, cfg)
    expect(r.state.distractAlertCount).toBe(0)
    expect(r.state.distractCooldownUntil).toBeNull()
  })
})

describe('sessionManager wandering/idle', () => {
  it('wandering alerts only after threshold then repeats by interval', () => {
    let r = onVerdict(initAlertState(), 'wandering', '', 0, cfg)
    expect(has(r.effects,'capsule')).toBe(true)
    expect((r.effects.find((e: any) => e.type === 'capsule') as any).flash).toBeFalsy()
    r = onVerdict(r.state, 'wandering', '', 120000, cfg)
    expect((r.effects.find((e: any) => e.type === 'capsule') as any).flash).toBe(true)
  })
  it('idle repeats sound by repeatSec after idle alert threshold', () => {
    let r = onVerdict(initAlertState(), 'idle', '', 0, cfg)
    r = onVerdict(r.state, 'idle', '', 120000, cfg)
    expect(has(r.effects,'sound')).toBe(true)
    r = onVerdict(r.state, 'idle', '', 120000 + 30000, cfg)
    expect(has(r.effects,'sound')).toBe(true)
  })
})
