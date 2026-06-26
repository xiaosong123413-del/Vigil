import { describe, it, expect } from 'vitest'
import { computeDHash, hamming, bgraToGray, DHASH_W, DHASH_H } from '../src/main/core/dhash'

const grad = () => { const g = new Uint8Array(DHASH_W*DHASH_H); for (let i=0;i<g.length;i++) g[i]=(i*7)%256; return g }

describe('dhash', () => {
  it('identical frames → distance 0', () => {
    const a = computeDHash(grad()); expect(hamming(a, a)).toBe(0)
  })
  it('produces a 256-bit hash', () => {
    const a = computeDHash(grad()); expect(a < (1n << 256n)).toBe(true)
  })
  it('small local change → small distance', () => {
    const g1 = grad(); const g2 = grad(); g2[0] = g2[0] ^ 1
    expect(hamming(computeDHash(g1), computeDHash(g2))).toBeLessThan(5)
  })
  it('inverted frame → large distance', () => {
    const g1 = grad(); const g2 = grad().map(v => 255 - v) as unknown as Uint8Array
    expect(hamming(computeDHash(g1), computeDHash(g2 as Uint8Array))).toBeGreaterThan(100)
  })
  it('bgraToGray uses luma weights (BGRA order)', () => {
    const px = new Uint8Array([0,0,255,255]) // B=0,G=0,R=255 → ~76
    expect(bgraToGray(px,1,1)[0]).toBe(76)
  })
})
