export interface DecideInput {
  idleSec: number; aiBusy: boolean; captureOk: boolean; dhashDistance: number; msSinceLastAI: number
  cfg: { idleThresholdSec: number; maxAIIntervalSec: number; dhashThreshold: number }
}
export type Decision = { kind: 'skippedIdle' | 'skippedAIBusy' | 'skippedNoWindows' | 'skippedDhashStable' | 'analyze' }
export function decide(i: DecideInput): Decision {
  if (i.idleSec >= i.cfg.idleThresholdSec) return { kind: 'skippedIdle' }
  if (i.aiBusy) return { kind: 'skippedAIBusy' }
  if (!i.captureOk) return { kind: 'skippedNoWindows' }
  if (i.dhashDistance < i.cfg.dhashThreshold && i.msSinceLastAI < i.cfg.maxAIIntervalSec * 1000) return { kind: 'skippedDhashStable' }
  return { kind: 'analyze' }
}
