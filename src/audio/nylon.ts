import type { Profile } from './profiles'
import type { Attack } from '../music/expression'
import { harmonicWave, pluckWave } from '../music/nylon'
import { midiToFrequency, pitchToMidi } from '../music/pitch'
import type { GuitarString } from '../types/song'

const names = [
  'D2',
  'E2',
  'Gs2',
  'A2',
  'B2',
  'D3',
  'E3',
  'G3',
  'A3',
  'B3',
  'Cs4',
  'E4',
  'Fs4',
  'A4',
  'B4',
  'Cs5',
  'E5',
  'G5',
  'A5',
]
export type Bank = Record<number, AudioBuffer>

export async function loadSamples(context: AudioContext): Promise<Bank> {
  const entries = await Promise.all(
    names.map(async (name) => {
      const response = await fetch(import.meta.env.BASE_URL + 'nylon/' + name + '.mp3')
      if (!response.ok) throw new Error(name)
      const decoded = await context.decodeAudioData(await response.arrayBuffer())
      return [pitchToMidi(name.replace('s', '#')), decoded] as const
    }),
  )
  return Object.fromEntries(entries)
}

const FADE = 0.009
const RATE = 24000

export class Plucks {
  private cache = new Map<string, AudioBuffer>()
  readonly noise: AudioBuffer

  constructor(private context: AudioContext) {
    this.noise = context.createBuffer(1, 2048, RATE)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / 176)
  }

  get(hz: number, bass: boolean, harmonic: boolean): AudioBuffer {
    const key = [hz.toFixed(3), bass, harmonic].join('/')
    let buffer = this.cache.get(key)
    if (!buffer) {
      const wave = harmonic ? harmonicWave(hz, RATE) : pluckWave(hz, bass, RATE)
      buffer = this.context.createBuffer(1, wave.length, RATE)
      buffer.getChannelData(0).set(wave)
      if (this.cache.size >= 56) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, buffer)
    }
    return buffer
  }
}

// The six persistent signal chains share their PCM data. Only the one-shot
// source inside a chain is replaced when the string is played again.
export class StringVoice {
  private rootFrequency = 0
  private canConnectUntil = -Infinity
  private sourceEndsAt = -Infinity
  private releaseTime = 0.045
  private bank?: Bank
  private filter: BiquadFilterNode
  private envelope: GainNode
  private source?: AudioBufferSourceNode
  private modulation?: OscillatorNode
  private lastPitch = 0
  private lastAttack = -Infinity
  private releaseAt = -Infinity

  constructor(
    private context: AudioContext,
    private string: GuitarString,
    private plucks: Plucks,
    output: AudioNode,
    private profile: () => Profile,
  ) {
    this.envelope = context.createGain()
    this.envelope.gain.value = 0
    this.filter = context.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.Q.value = -1.8
    this.filter.connect(this.envelope)
    this.envelope.connect(output)
  }

  use(bank: Bank) {
    this.bank = bank
  }

  mute(when: number) {
    this.releaseAt = -Infinity
    const start = Math.max(when, this.context.currentTime)
    const amp = this.envelope.gain
    amp.cancelScheduledValues(start)
    amp.setTargetAtTime(0, start, FADE / 4)
    this.canConnectUntil = -Infinity
    this.lastPitch = 0
    this.source?.stop(start + FADE)
    this.modulation?.stop(start + FADE)
    this.modulation = undefined
    this.source = undefined
  }

  // Stretch the remaining musical duration, leaving the pitch, physical
  // decay, grace notes and the short muted-string envelope untouched.
  retime(at: number, ratio: number) {
    if (this.releaseAt <= at) return
    const amp = this.envelope.gain
    amp.cancelScheduledValues(this.releaseAt)
    this.releaseAt = Math.max(at, this.lastAttack + 0.017, at + (this.releaseAt + FADE - at) * ratio - FADE)
    this.canConnectUntil = this.releaseAt + 0.05
    amp.setTargetAtTime(0, this.releaseAt, this.releaseTime)
  }

  private pitched(a: Attack, when: number, elapsed: number, previous: number, bank?: Bank) {
    const source = this.context.createBufferSource()
    let ratio = 1
    if (bank) {
      const midi = 69 + 12 * Math.log2(a.frequency / 440)
      const best = Object.keys(bank)
        .map(Number)
        .reduce((x, y) => (Math.abs(x - midi) < Math.abs(y - midi) ? x : y))
      source.buffer = bank[best]
      ratio = a.frequency / midiToFrequency(best)
    } else {
      source.buffer = this.plucks.get(a.frequency, this.string >= 4, a.note.technique === 'harmonic')
    }
    const connectedGesture = ['slide', 'pull', 'hammer'].includes(a.note.technique ?? '')
    const offset = (elapsed + (connectedGesture ? 0.042 : 0)) * ratio
    if (offset >= source.buffer.duration) return
    // After a rest or an isolated preview, enter on the sustain of the buffer.
    // Use the preceding pitch when it supports the direction of the gesture.
    const technique = a.note.technique
    const from =
      technique === 'pull'
        ? previous > a.frequency
          ? previous
          : a.frequency * 2 ** (1 / 12)
        : technique === 'hammer'
          ? previous > 0 && previous < a.frequency
            ? previous
            : a.frequency / 2 ** (1 / 12)
          : previous || a.frequency
    if (connectedGesture && !elapsed) {
      source.playbackRate.setValueAtTime((ratio * from) / a.frequency, when)
      const transition = technique === 'slide' ? 0.115 : 0.026
      source.playbackRate.exponentialRampToValueAtTime(ratio, when + Math.min(transition, a.duration * 0.5))
    } else source.playbackRate.value = ratio
    if (a.note.technique === 'vibrato') {
      const lfo = this.context.createOscillator()
      lfo.frequency.value = 5.35
      const depth = this.context.createGain()
      depth.gain.setValueAtTime(0, when)
      // The standardized Web Audio context exposes playbackRate on all
      // sources. A modulation of twelve cents is relative to the sample rate.
      depth.gain.linearRampToValueAtTime(ratio * (2 ** (12 / 1200) - 1), when + Math.max(0.01, 0.21 - elapsed))
      lfo.connect(depth).connect(source.playbackRate)
      lfo.start(when)
      lfo.stop(when + (source.buffer.duration - offset) / ratio + 0.2)
      this.modulation = lfo
    }
    this.rootFrequency = a.frequency / ratio
    this.sourceEndsAt = when + (source.buffer.duration - offset) / ratio
    source.onended = () => {
      source.disconnect()
      if (this.source === source) this.source = undefined
    }
    source.connect(this.filter)
    source.start(when, offset)
    this.source = source
  }

  play(a: Attack, time: number, samples: boolean, elapsed = 0) {
    const start = Math.max(time, this.context.currentTime + 0.002)
    const p = this.profile()
    this.releaseTime = p.release
    const { technique } = a.note
    const soft = technique === 'hammer' || technique === 'pull'
    const harmonic = technique === 'harmonic'
    const muted = technique === 'muted'
    const previous = start - this.lastAttack < 2 ? this.lastPitch : 0
    const connected =
      !elapsed &&
      (soft || technique === 'slide') &&
      this.source &&
      start <= this.canConnectUntil &&
      start < this.sourceEndsAt - 0.025
    if (connected && this.source) {
      const rate = this.source.playbackRate
      const target = a.frequency / this.rootFrequency
      rate.cancelScheduledValues(start)
      rate.setValueAtTime(this.lastPitch / this.rootFrequency, start)
      rate.exponentialRampToValueAtTime(
        target,
        start + Math.min(a.duration * 0.5, technique === 'slide' ? 0.115 : 0.011),
      )
      this.sourceEndsAt = start + ((this.sourceEndsAt - start) * this.lastPitch) / a.frequency
      this.modulation?.stop(start)
      this.modulation = undefined
    } else this.mute(start - FADE)
    const apoyando = a.note.stroke === 'apoyando'
    const peak = muted
      ? 1200
      : harmonic
        ? a.frequency * 3.2
        : Math.max(
            a.frequency * 2.4,
            (this.string > 3 ? 950 : 1150) + p.brightness * (apoyando ? 7000 : 10400) * a.brightness ** 2 * (soft ? 0.55 : 1),
          )
    const filter = this.filter.frequency
    filter.cancelScheduledValues(start)
    const tail = Math.max(peak * 0.38, a.frequency * 1.55)
    const cutoff = tail + (Math.min(peak, 15500) - tail) * Math.exp(-Math.max(0, elapsed - 0.014) / 0.17)
    filter.setValueAtTime(cutoff, start)
    filter.setTargetAtTime(tail, start + Math.max(0, 0.014 - elapsed), 0.17)
    const useBank = samples && !harmonic && !muted && this.bank
    const amp = this.envelope.gain
    const level = a.gain * (useBank ? 1.03 : harmonic ? 0.95 : muted ? 0.44 : 0.7)
    if (connected) {
      amp.cancelScheduledValues(start)
      amp.setTargetAtTime(level, start, 0.006)
    } else {
      amp.setValueAtTime(0, start)
      const attack = elapsed ? 0.008 : soft ? 0.014 : harmonic ? 0.009 : muted || a.note.grace ? 0.002 : p.attack
      amp.linearRampToValueAtTime(level, start + attack)
      if (!muted && !a.note.grace && p.sustain !== 1) {
        amp.setTargetAtTime(level * p.sustain, start + attack, 0.32)
      }
    }
    this.releaseAt = -Infinity
    this.canConnectUntil = a.ring ? Infinity : start + a.duration - elapsed + 0.04
    if (muted) this.canConnectUntil = -Infinity
    if (!a.ring || muted || a.note.grace) {
      const fade = muted ? 0.016 : a.note.grace ? 0.003 : this.releaseTime
      const release = start + (muted ? 0.014 : Math.max(0.017, a.duration - elapsed - FADE))
      if (!muted && !a.note.grace) this.releaseAt = release
      amp.setTargetAtTime(0, release, fade)
    }
    if (!connected) this.pitched(a, start, elapsed, previous, useBank || undefined)

    if (!elapsed && ((a.strum && !soft) || muted || (apoyando && !soft && !harmonic && !connected))) {
      const hit = this.context.createBufferSource()
      const amount = this.context.createGain()
      hit.buffer = this.plucks.noise
      amount.gain.value = muted ? 0.55 : (a.strum ? 0.22 : 0.095) * p.transient
      hit.connect(amount).connect(this.filter)
      hit.start(start)
    }
    this.lastPitch = a.frequency
    this.lastAttack = start - elapsed
  }
}
