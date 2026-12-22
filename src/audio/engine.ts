import { profiles, readTimbre, saveTimbre, type Timbre } from './profiles'
import { body } from './body'
import { getContext, getTransport, start } from 'tone'
import { barAt, loopBounds, secondsAt, transportSeconds, type Loop, type TimedEvent, type Timeline } from '../music/timeline'
import { planAttacks, resumeStrings } from '../music/expression'
import { STRINGS, type Song } from '../types/song'
import { loadSamples, Plucks, StringVoice } from './nylon'

export type AudioMode = 'Muestras' | 'Local Nylon'
export type AudioPreference = 'auto' | 'local'
export type PlaybackOptions = {
  song: Song
  timeline: Timeline
  tick: number
  loop: Loop
  countIn: boolean
}

const ticks = (value: number): `${number}i` => `${Math.round(value)}i`

export class GuitarEngine {
  private context = getContext().rawContext as AudioContext
  private transport = getTransport()
  private master = this.context.createGain()
  private timbre = readTimbre()
  private output = body(this.context, this.master, this.timbre)
  private voices: StringVoice[]
  private wood = new Set<OscillatorNode>()
  private token = 0
  private startedAt = Infinity
  private initialTick = 0
  private finishAt = Infinity
  private countUnit = 0
  private countLength = 0
  private active = false
  private samplesReady = false
  private preference: AudioPreference = 'auto'
  private listeners = new Set<() => void>()
  private onLoop?: (time: number) => void
  private changeSpeed?: (timeline: Timeline) => void
  metronome = false

  constructor() {
    const ctx = getContext()
    ctx.lookAhead = 0.075
    if ('updateInterval' in ctx) ctx.updateInterval = 0.018
    this.master.gain.value = 0.74
    this.master.connect(this.context.destination)
    const plucks = new Plucks(this.context)
    this.voices = STRINGS.map(s => new StringVoice(this.context, s, plucks, this.output.input, () => profiles[this.timbre]))
    this.prepareSamples()
    window.addEventListener('offline', this.emit)
    window.addEventListener('online', this.prepareSamples)
  }

  private prepareSamples = async () => {
    if (navigator.onLine && !this.samplesReady) {
      try {
        const samples = await loadSamples(this.context)
        if (this.samplesReady) return
        this.voices.forEach(v => v.use(samples))
        this.samplesReady = true
      } catch {
        this.samplesReady = false
      }
    }
    this.emit()
  }

  private emit = () => this.listeners.forEach(fn => fn())
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  mode = (): AudioMode => this.samplesReady && navigator.onLine && this.preference === 'auto' ? 'Muestras' : 'Local Nylon'

  setAudioPreference(pref: AudioPreference) {
    this.preference = pref
    this.emit()
  }

  get currentTimbre() { return this.timbre }

  setTimbre(name: Timbre) {
    if (name === this.timbre) return
    this.timbre = name
    this.output.apply(name)
    saveTimbre(name)
    this.emit()
  }

  setVolume(volume: number) {
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.015)
  }

  private click(time: number, accent: boolean) {
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'sine'
    const f = accent ? 1370 : 965
    oscillator.frequency.setValueAtTime(f, time)
    oscillator.frequency.exponentialRampToValueAtTime(f * 0.68, time + 0.032)
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(accent ? 0.23 : 0.14, time + 0.0015)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.065)
    oscillator.connect(gain).connect(this.master)
    this.wood.add(oscillator)
    oscillator.onended = () => { this.wood.delete(oscillator) }
    oscillator.start(time)
    oscillator.stop(time + 0.07)
  }

  private sound(song: Song, e: TimedEvent, when: number) {
    for (const s of e.event.muteStrings ?? []) this.voices[s - 1].mute(when)
    for (const a of planAttacks(song, e.event, e.seconds)) {
      this.voices[a.note.string - 1].play(a, when + a.offset, this.mode() === 'Muestras')
    }
  }

  async preview(song: Song, e: TimedEvent) {
    if (this.active) this.stop()
    const token = ++this.token
    await start()
    if (this.token !== token) return
    const now = this.context.currentTime
    this.transport.bpm.cancelScheduledValues(now)
    this.transport.bpm.setValueAtTime(e.bar.tempo, now)
    this.sound(song, e, now + 0.012)
  }

  retime(timeline: Timeline) {
    if (!this.sounding || !this.changeSpeed) return false
    this.changeSpeed(timeline)
    return true
  }

  async play({ song, timeline, tick, loop, countIn }: PlaybackOptions) {
    this.stop()
    const token = this.token
    const bounds = loopBounds(timeline, loop)
    this.initialTick = tick < bounds.start || tick >= bounds.end ? bounds.start : Math.round(tick)
    this.active = true
    await start()
    if (this.token !== token) return
    const tr = this.transport
    const first = barAt(timeline, this.initialTick)
    const count = countIn ? first.clicks.length : 0
    this.countLength = count
    this.countUnit = count ? (60 * first.beats / count / first.tempo) : 0
    // The clock has already dispatched callbacks through its look-ahead
    // horizon. Starting inside it can silently skip the first chord.
    const origin = getContext().now() + 0.012
    this.startedAt = origin + this.countUnit * count
    for (let n = 0; n < count; n++) this.click(origin + n * this.countUnit, n === 0)
    const endSeconds = secondsAt(timeline, bounds.end)
    const initialSeconds = secondsAt(timeline, this.initialTick)
    this.finishAt = loop.enabled ? Infinity : this.startedAt + endSeconds - initialSeconds
    tr.bpm.setValueAtTime(first.tempo, this.context.currentTime)
    tr.timeSignature = first.beats
    const schedulingBpm = tr.bpm.value
    const tempoMap = (from: number, at: number) => {
      const bar = barAt(timeline, from)
      const seconds = secondsAt(timeline, from)
      tr.bpm.setValueAtTime(bar.tempo, at)
      let bpm = bar.tempo
      for (let i = bar.index + 1; i < timeline.bars.length && timeline.bars[i].tick < bounds.end; i++) {
        const change = timeline.bars[i]
        if (change.tempo === bpm) continue
        bpm = change.tempo
        tr.bpm.setValueAtTime(bpm, at + change.time - seconds)
      }
    }
    for (const e of timeline.events) {
      if (e.tick < bounds.start || e.tick >= bounds.end) continue
      tr.schedule(time => this.sound(song, timeline.events[e.index], time), transportSeconds(e.tick, schedulingBpm))
    }
    for (const bar of timeline.bars) {
      if (bar.tick < bounds.start || bar.tick >= bounds.end) continue
      bar.clicks.forEach((click, i) => tr.schedule(time => {
        if (i === 0) tr.timeSignature = bar.beats
        if (this.metronome) this.click(time, i === 0)
      }, transportSeconds(click, schedulingBpm)))
    }
    if (loop.enabled) {
      tr.setLoopPoints(ticks(bounds.start), transportSeconds(bounds.end, schedulingBpm, true))
      tr.loop = true
      this.onLoop = time => {
        for (const voice of this.voices) voice.mute(time - 0.009)
        tempoMap(bounds.start, time)
      }
      tr.on('loopEnd', this.onLoop)
    } else {
      tr.schedule(time => {
        for (const v of this.voices) v.mute(time)
      }, transportSeconds(bounds.end, schedulingBpm))
    }
    tempoMap(this.initialTick, this.startedAt)
    // Beats and performance ticks do not change with the practice percentage.
    // Change only future tempo automation, outside the already dispatched
    // look-ahead window. No voice is stopped or retriggered by the slider.
    this.changeSpeed = updated => {
      const at = getContext().now() + 0.004
      if (at >= this.finishAt) return
      const pivot = tr.getTicksAtTime(at)
      const ratio = timeline.speed / updated.speed
      timeline = updated
      if (pivot >= bounds.end) return // The imminent loop will read the new map.
      tr.bpm.cancelScheduledValues(at)
      tempoMap(pivot, at)
      for (const v of this.voices) v.retime(at, ratio)
      if (!loop.enabled) {
        this.finishAt = at + timeline.duration - secondsAt(timeline, pivot)
        tr.stop(this.finishAt + 0.004)
      }
    }
    for (const { attack, delay, elapsed } of resumeStrings(song, timeline, this.initialTick, bounds.start)) {
      this.voices[attack.note.string - 1].play(attack, this.startedAt + delay, this.mode() === 'Muestras', elapsed)
    }
    tr.start(this.startedAt, ticks(this.initialTick))
    // Stopping inside a Transport callback would reset the remaining ticks
    // in the same scheduling batch to zero and retrigger the first chord.
    if (!loop.enabled) tr.stop(this.finishAt + 0.004)
  }

  get countdown() {
    if (!this.countUnit || !isFinite(this.startedAt)) return 0
    return Math.min(this.countLength, Math.max(0, Math.ceil((this.startedAt - this.context.currentTime) / this.countUnit - 0.001)))
  }

  get sounding() { return this.active && this.context.currentTime >= this.startedAt }

  get ended() { return this.active && this.context.currentTime >= this.finishAt }

  position() {
    const now = this.context.currentTime
    return now <= this.startedAt ? this.initialTick : this.transport.getTicksAtTime(now)
  }

  stop() {
    this.token++
    this.active = false
    this.startedAt = this.finishAt = Infinity
    this.countUnit = 0
    const now = this.context.currentTime
    const tr = this.transport
    if (this.onLoop) tr.off('loopEnd', this.onLoop)
    this.onLoop = undefined
    this.changeSpeed = undefined
    tr.stop(now)
    tr.cancel(0)
    tr.loop = false
    tr.bpm.cancelScheduledValues(now)
    this.voices.forEach(v => v.mute(now))
    for (const tap of this.wood) tap.stop(now)
    this.wood.clear()
  }
}

export const engine = new GuitarEngine()
