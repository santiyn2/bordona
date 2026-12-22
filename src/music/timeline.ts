import { beatsPerMeasure, type Measure, type Song, type SongEvent } from '../types/song'

export const PPQ = 192
export const FERMATA_FACTOR = 1.75

// Tone converts every position to seconds and back to ticks. It floors an
// onset but compares the loop end against an integer tick. Keep both on the
// correct side of their boundary despite floating-point rounding, by a
// fraction of a tick much shorter than a single audio sample.
export function transportSeconds(tick: number, bpm: number, loopEnd = false) {
  const guard = tick === 0 ? 0 : Math.max(1e-8, tick * Number.EPSILON * 4)
  return (tick + (loopEnd ? -guard : guard)) * (60 / bpm) / PPQ
}

type Section = { beat: number; tick: number; rate: number }
export type TimedMeasure = {
  index: number
  measure: Measure
  signature: string
  beats: number
  tempo: number
  tick: number
  endTick: number
  time: number
  endTime: number
  sections: Section[]
  firstEvent: number
  clicks: number[]
}
export type TimedEvent = {
  index: number
  bar: TimedMeasure
  local: number
  event: SongEvent
  tick: number
  endTick: number
  time: number
  seconds: number
}
export type Timeline = {
  bars: TimedMeasure[]
  events: TimedEvent[]
  duration: number
  totalTicks: number
  speed: number
}

function lastAt<T>(items: T[], value: number, key: (item: T) => number) {
  let a = 0, b = items.length
  while (a < b) {
    const mid = (a + b) >>> 1
    if (key(items[mid]) <= value) a = mid + 1
    else b = mid
  }
  return items[Math.max(0, a - 1)]
}

// Warping performance time keeps the written beat, bar length and event IDs intact.
function sections(measure: Measure, beats: number, startTick: number): Section[] {
  const holds = measure.events.filter(e => e.fermata)
  const breaks = new Set([0, beats])
  for (const e of holds) { breaks.add(e.beat); breaks.add(Math.min(beats, e.beat + e.duration)) }
  let prev = 0, tick = startTick, rate = PPQ
  return [...breaks].sort((a, b) => a - b).map(beat => {
    tick += (beat - prev) * rate
    prev = beat
    rate = PPQ * (beat < beats && holds.some(e => beat >= e.beat && beat < e.beat + e.duration) ? FERMATA_FACTOR : 1)
    return { beat, tick, rate }
  })
}

export function tickAtBeat(bar: TimedMeasure, beat: number) {
  const part = lastAt(bar.sections, beat, s => s.beat)
  return Math.round(part.tick + (beat - part.beat) * part.rate)
}

export function beatAtTick(bar: TimedMeasure, tick: number) {
  const part = lastAt(bar.sections, tick, s => s.tick)
  return Math.min(bar.beats, Math.max(0, part.beat + (tick - part.tick) / part.rate))
}

export const barAt = (tl: Timeline, tick: number) => lastAt(tl.bars, tick, b => b.tick)
export const eventAt = (tl: Timeline, tick: number): TimedEvent | undefined =>
  tl.events.length && tl.events[0].tick <= tick ? lastAt(tl.events, tick, e => e.tick) : undefined

export function secondsAt(tl: Timeline, tick: number) {
  const bar = barAt(tl, tick)
  return bar.time + (tick - bar.tick) * 60 / (bar.tempo * PPQ)
}

export function tickAtSeconds(tl: Timeline, time: number) {
  const bar = lastAt(tl.bars, time, b => b.time)
  return Math.round(bar.tick + (time - bar.time) * bar.tempo * PPQ / 60)
}

export function buildTimeline(song: Song, speed = 100): Timeline {
  const bars: TimedMeasure[] = [], events: TimedEvent[] = []
  let bpm = song.bpm, signature = song.timeSignature, tick = 0, time = 0
  for (const [index, measure] of song.measures.entries()) {
    bpm = measure.tempoBpm ?? bpm
    signature = measure.timeSignature ?? signature
    const beats = beatsPerMeasure(signature)
    const tempo = bpm * speed / 100
    const segments = sections(measure, beats, tick)
    const endTick = Math.round(segments.at(-1)!.tick)
    const endTime = time + (endTick - tick) * 60 / (tempo * PPQ)
    const bar: TimedMeasure = {
      index, measure, signature, beats, tempo, tick, endTick, time, endTime,
      sections: segments, firstEvent: events.length, clicks: [],
    }
    const [count, unit] = signature.split('/').map(Number)
    for (let i = 0; i < count; i++) bar.clicks.push(tickAtBeat(bar, i * 4 / unit))
    bars.push(bar)
    for (const [local, event] of measure.events.entries()) {
      const start = tickAtBeat(bar, event.beat)
      events.push({
        index: events.length, bar, local, event, tick: start,
        endTick: tickAtBeat(bar, event.beat + event.duration),
        time: time + (start - tick) * 60 / (tempo * PPQ), seconds: 0,
      })
    }
    tick = endTick
    time = endTime
  }
  const timeline: Timeline = { bars, events, duration: time, totalTicks: tick, speed }
  for (const e of events) e.seconds = Math.max(0.01, secondsAt(timeline, e.endTick) - e.time)
  return timeline
}

export type Loop = { a: number; b: number; enabled: boolean }
export const wholeSong = (tl: Timeline): Loop => ({ a: 1, b: tl.bars.length, enabled: false })
export function loopBounds(tl: Timeline, loop: Loop) {
  const a = Math.max(1, Math.min(tl.bars.length, loop.a))
  const b = Math.max(a, Math.min(tl.bars.length, loop.b))
  return loop.enabled
    ? { start: tl.bars[a - 1].tick, end: tl.bars[b - 1].endTick }
    : { start: 0, end: tl.totalTicks }
}

export function stepEvent(tl: Timeline, tick: number, direction: 1 | -1, loop: Loop) {
  const { start, end } = loopBounds(tl, loop)
  let first = tl.bars[loop.enabled ? loop.a - 1 : 0].firstEvent
  if (!tl.events[first] || tl.events[first].tick >= end) return
  const last = eventAt(tl, end - 1)!.index
  const current = eventAt(tl, tick)
  if (!current || tick < start || tick >= end) {
    return tl.events[direction > 0 ? first : last]
  }
  if (direction < 0 && tick > current.tick && current.tick >= start) return current
  const target = current.index + direction
  if (target > last) first = loop.enabled ? first : last
  else if (target < first) first = loop.enabled ? last : first
  else first = target
  return tl.events[first]
}
