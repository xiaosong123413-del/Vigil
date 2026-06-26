export const DHASH_W = 17  // 17 columns → 16 adjacent comparisons per row
export const DHASH_H = 16  // → 16×16 = 256 bits

export function bgraToGray(bgra: Uint8Array | Buffer, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    out[i] = (bgra[o] * 0.114 + bgra[o + 1] * 0.587 + bgra[o + 2] * 0.299) | 0 // B,G,R
  }
  return out
}

export function computeDHash(gray: Uint8Array, w = DHASH_W, h = DHASH_H): bigint {
  let bits = 0n
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w - 1; x++)
      bits = (bits << 1n) | (gray[y * w + x] < gray[y * w + x + 1] ? 1n : 0n)
  return bits
}

export function hamming(a: bigint, b: bigint): number {
  let x = a ^ b, c = 0
  while (x) { x &= x - 1n; c++ }
  return c
}

export const toHex = (h: bigint) => h.toString(16)
