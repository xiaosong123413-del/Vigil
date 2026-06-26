import { describe, it, expect } from 'vitest'
import { decide } from '../src/main/core/captureDecision'
const base = { idleSec: 0, aiBusy: false, captureOk: true, dhashDistance: 100, msSinceLastAI: 99999, cfg: { idleThresholdSec: 60, maxAIIntervalSec: 30, dhashThreshold: 30 } }

describe('captureDecision', () => {
  it('idle short-circuits', () => expect(decide({ ...base, idleSec: 60 }).kind).toBe('skippedIdle'))
  it('ai busy short-circuits', () => expect(decide({ ...base, aiBusy: true }).kind).toBe('skippedAIBusy'))
  it('capture fail short-circuits', () => expect(decide({ ...base, captureOk: false }).kind).toBe('skippedNoWindows'))
  it('dhash stable + within maxAIInterval skips', () => expect(decide({ ...base, dhashDistance: 5, msSinceLastAI: 5000 }).kind).toBe('skippedDhashStable'))
  it('dhash stable but past maxAIInterval analyzes', () => expect(decide({ ...base, dhashDistance: 5, msSinceLastAI: 31000 }).kind).toBe('analyze'))
  it('big change analyzes', () => expect(decide(base).kind).toBe('analyze'))
})
