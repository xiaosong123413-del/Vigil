import { describe, it, expect } from 'vitest'
import { DEFAULTS } from '../src/main/core/settings'
describe('settings defaults', () => {
  it('matches spec §10.2', () => {
    expect(DEFAULTS['capture.dhashThreshold']).toBe(30)
    expect(DEFAULTS['capture.idleThresholdSec']).toBe(60)
    expect(DEFAULTS['alert.idle.thresholdSec']).toBe(120)
    expect(DEFAULTS['alert.wandering.intervalSec']).toBe(60)
    expect(DEFAULTS['sound.volume']).toBe(0.7)
  })
})
