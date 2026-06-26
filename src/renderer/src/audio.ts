export type Ambience = 'rain' | 'fire' | 'ocean' | 'wind'

// Procedural ambient sound + a gentle music pad via WebAudio.
// No audio files, fully offline, zero copyright. Two independent volume buses.
export class StudyAudio {
  private ctx: AudioContext | null = null
  private musicBus: GainNode | null = null
  private ambBus: GainNode | null = null
  private noise: AudioBuffer | null = null
  private ambNodes: AudioScheduledSourceNode[] = []
  private musicNodes: AudioScheduledSourceNode[] = []
  private musicVol = 0.5
  private ambVol = 0.6

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx
    const ctx = new AudioContext()
    this.ctx = ctx
    this.musicBus = ctx.createGain()
    this.musicBus.gain.value = this.musicVol
    this.musicBus.connect(ctx.destination)
    this.ambBus = ctx.createGain()
    this.ambBus.gain.value = this.ambVol
    this.ambBus.connect(ctx.destination)
    const len = Math.floor(ctx.sampleRate * 2)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    return ctx
  }

  private src(): AudioBufferSourceNode {
    const ctx = this.ctx as AudioContext
    const s = ctx.createBufferSource()
    s.buffer = this.noise
    s.loop = true
    s.start()
    this.ambNodes.push(s)
    return s
  }

  async resume(): Promise<void> {
    try { await this.ensure().resume() } catch { /* ignore */ }
  }

  startAmbience(type: Ambience): void {
    const ctx = this.ensure()
    this.stopAmbience()
    const bus = this.ambBus as GainNode
    if (type === 'rain') {
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500
      const g = ctx.createGain(); g.gain.value = 0.5
      this.src().connect(hp); hp.connect(lp); lp.connect(g); g.connect(bus)
    } else if (type === 'fire') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900
      const g = ctx.createGain(); g.gain.value = 0.55
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.7
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.25
      lfo.connect(lfoG); lfoG.connect(g.gain); lfo.start(); this.ambNodes.push(lfo)
      this.src().connect(lp); lp.connect(g); g.connect(bus)
    } else if (type === 'ocean') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100
      const g = ctx.createGain(); g.gain.value = 0.4
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.1
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.35
      lfo.connect(lfoG); lfoG.connect(g.gain); lfo.start(); this.ambNodes.push(lfo)
      this.src().connect(lp); lp.connect(g); g.connect(bus)
    } else {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.6
      const g = ctx.createGain(); g.gain.value = 0.55
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07
      const lfoG = ctx.createGain(); lfoG.gain.value = 320
      lfo.connect(lfoG); lfoG.connect(bp.frequency); lfo.start(); this.ambNodes.push(lfo)
      this.src().connect(bp); bp.connect(g); g.connect(bus)
    }
  }

  startMusic(): void {
    const ctx = this.ensure()
    this.stopMusic()
    const bus = this.musicBus as GainNode
    const pad = ctx.createGain(); pad.gain.value = 0.0001
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 850
    lp.connect(pad); pad.connect(bus)
    const notes = [220, 329.63, 440, 659.25] // A-major pentatonic-ish soft drone
    for (const f of notes) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f
      const og = ctx.createGain(); og.gain.value = f > 500 ? 0.05 : 0.1
      o.connect(og); og.connect(lp); o.start(); this.musicNodes.push(o)
    }
    pad.gain.setTargetAtTime(0.8, ctx.currentTime, 4)
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05
    const lfoG = ctx.createGain(); lfoG.gain.value = 280
    lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(); this.musicNodes.push(lfo)
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v))
    if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.1)
  }

  setAmbienceVolume(v: number): void {
    this.ambVol = Math.max(0, Math.min(1, v))
    if (this.ctx && this.ambBus) this.ambBus.gain.setTargetAtTime(this.ambVol, this.ctx.currentTime, 0.1)
  }

  private stopAmbience(): void {
    for (const n of this.ambNodes) { try { n.stop() } catch { /* already stopped */ } }
    this.ambNodes = []
  }

  private stopMusic(): void {
    for (const n of this.musicNodes) { try { n.stop() } catch { /* already stopped */ } }
    this.musicNodes = []
  }

  stop(): void {
    this.stopAmbience()
    this.stopMusic()
    if (this.ctx) { const c = this.ctx; this.ctx = null; this.musicBus = null; this.ambBus = null; void c.close().catch(() => {}) }
  }
}
