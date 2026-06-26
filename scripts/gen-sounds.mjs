import { writeFileSync, mkdirSync } from 'node:fs'

const SR = 44100

function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVE', 8)
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => b.writeInt16LE((Math.max(-1, Math.min(1, s)) * 32767) | 0, 44 + i * 2))
  return b
}

function tone(freqs, durMs, { attack = 0.01, release = 0.08 } = {}) {
  const n = (SR * durMs / 1000) | 0
  const out = new Array(n)
  const dur = durMs / 1000
  for (let i = 0; i < n; i++) {
    const t = i / SR
    let v = 0
    for (const f of freqs) v += f === 0 ? 0 : Math.sin(2 * Math.PI * f * t)
    v /= freqs.length || 1
    const env = Math.min(1, t / attack, (dur - t) / release)
    out[i] = v * Math.max(0, env) * 0.6
  }
  return out
}

const start = [...tone([660], 120), ...tone([880], 140)]                          // 上行两声，轻快
const distract = [...tone([520, 660], 180), ...tone([0], 60), ...tone([520, 660], 180)] // 柔和双 beep
const complete = [...tone([784], 150), ...tone([659], 150), ...tone([523], 220)]  // 下行琶音，舒服收尾

mkdirSync('resources/sounds', { recursive: true })
writeFileSync('resources/sounds/start.wav', wav(start))
writeFileSync('resources/sounds/distract.wav', wav(distract))
writeFileSync('resources/sounds/complete.wav', wav(complete))
console.log('sounds generated:', ['start', 'distract', 'complete'].map(n => `${n}.wav`).join(', '))
