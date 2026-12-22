import { beatsPerMeasure, type Barre, type GuitarString, type Measure, type Song, type SongEvent } from '../types/song'
import type { TimedEvent } from './timeline'

const clean = (beat: number) => {
  const nearest = Math.round(beat * 12) / 12
  return Math.abs(nearest - beat) < 0.0002 ? nearest : Math.round(beat * 1e9) / 1e9
}

export function changeBar(song: Song, index: number, updates: Partial<Measure>): Song {
  const measures = song.measures.slice()
  measures[index] = { ...measures[index], ...updates }
  return { ...song, measures }
}

export function updateEvent(song: Song, item: TimedEvent, updates: Partial<SongEvent>) {
  const events = item.bar.measure.events.slice()
  events[item.local] = { ...events[item.local], ...updates }
  return changeBar(song, item.bar.index, { events })
}

// Make room only where needed. Never discard attacks when the edited pulse
// crosses a bar line. The index and the tempo marks stay on their measures.
function fitMeasures(song: Song) {
  let signature = song.timeSignature
  const measures = song.measures.slice()
  let carry: SongEvent[] = []
  for (let i = 0; i < measures.length || carry.length; i++) {
    const bar = measures[i] ?? { index: measures.at(-1)!.index + 1, events: [] }
    signature = bar.timeSignature ?? signature
    const capacity = beatsPerMeasure(signature)
    const tail = carry.at(-1)
    const shift = tail ? Math.max(0, tail.beat + tail.duration - (bar.events[0]?.beat ?? 0)) : 0
    const ordered = carry.concat(shift ? bar.events.map(e => ({ ...e, beat: clean(e.beat + shift) })) : bar.events)
    const events: SongEvent[] = []
    carry = []
    for (const e of ordered) {
      if (e.beat >= capacity - 0.0005) carry.push({ ...e, beat: clean(e.beat - capacity) })
      else events.push(e)
    }
    measures[i] = { ...bar, events }
  }
  return { ...song, measures }
}

export function changeSignature(song: Song, timeSignature: string) {
  return fitMeasures({ ...song, timeSignature })
}

type Frame = { start: number; end: number; signature: string }
type Placed = { measure: number; local: number; event: SongEvent; at: number }

// The score on a single continuous axis: every measure keeps its written
// length and every attack knows its absolute pulse. Re-cutting this axis at
// the bar lines is what makes duration edits reversible.
function axis(song: Song) {
  const frames: Frame[] = []
  const placed: Placed[] = []
  let signature = song.timeSignature, start = 0
  for (const [measure, source] of song.measures.entries()) {
    signature = source.timeSignature ?? signature
    const end = start + beatsPerMeasure(signature)
    frames.push({ start, end, signature })
    for (const [local, event] of source.events.entries()) placed.push({ measure, local, event, at: start + event.beat })
    start = end
  }
  return { frames, placed }
}

// Floating point noise around a bar line is snapped to the bar line itself so
// triplets (1/3) and sixteenths never drift between edits.
const SNAP = 0.0005

function frameAt(frames: Frame[], beat: number) {
  let lo = 0, hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1
    if (frames[mid].start <= beat + SNAP) lo = mid
    else hi = mid - 1
  }
  return lo
}

const blank = (measure: Measure) => !measure.events.length && !measure.tempoBpm && !measure.section && !measure.tempoLabel && !measure.timeSignature

export function changeDuration(song: Song, item: TimedEvent, duration: number): Song {
  const { frames, placed } = axis(song)
  const at = placed.findIndex(entry => entry.measure === item.bar.index && entry.local === item.local)
  if (at < 0) return updateEvent(song, item, { duration })
  const origin = placed[at].at
  const current = item.event.duration
  const next = placed[at + 1]
  // A sustained bass may overlap a melody. An attack that already lies inside
  // both the old and the new span belongs to that independent voice, so it
  // must not move. An attack inside only one of the spans is the tail of this
  // voice and does move; otherwise the edit could never be undone.
  const overlap = !!next && next.at < Math.min(origin + current, origin + duration) - SNAP
  const delta = overlap ? 0 : duration - current
  const measures: Measure[] = song.measures.map(measure => ({ ...measure, events: [] }))
  for (const [index, entry] of placed.entries()) {
    // The edited attack keeps its pulse and every later attack keeps its
    // distance to it, so the same edit applied twice is always the same score.
    const position = Math.max(0, index > at ? entry.at + delta : entry.at)
    while (position >= frames.at(-1)!.end - SNAP) {
      const last = frames.at(-1)!
      frames.push({ start: last.end, end: last.end + beatsPerMeasure(last.signature), signature: last.signature })
      measures.push({ index: measures.at(-1)!.index + 1, events: [] })
    }
    const slot = frameAt(frames, position)
    const event = index === at ? { ...entry.event, duration } : entry.event
    measures[slot].events.push({ ...event, beat: clean(Math.max(0, position - frames[slot].start)) })
  }
  // Only the measures this edit appended are dropped again when the tail
  // returns; authored empty measures at the end of the song are preserved.
  const authored = song.measures.length - trimStart(song.measures)
  const trailing = measures.length - trimStart(measures)
  for (let i = trailing; i > authored && measures.length > 1; i--) measures.pop()
  return { ...song, measures }
}

// Index of the first measure that is not a trailing empty measure.
function trimStart(measures: Measure[]) {
  let i = measures.length
  while (i > 0 && blank(measures[i - 1])) i--
  return i
}

// Insert/remove time on a continuous grid, then split the attacks at the
// existing bar lines. Tempo, signature and title changes remain on their bars.
// A rest crossing into the next bar is therefore reversible as well.
function spliceRest(song: Song, item: TimedEvent, added?: SongEvent): Song {
  const first = item.bar.index
  const measures = song.measures.slice(0, first)
  let signature = item.bar.signature
  let sourceBeat = 0, destBeat = 0, destIndex = first
  const delta = added?.duration ?? -item.event.duration
  let grid = signature
  let width = beatsPerMeasure(grid)
  const push = (event: SongEvent, at: number) => {
    while (at >= destBeat + width - 0.00001) {
      destBeat += width
      destIndex++
      grid = song.measures[destIndex]?.timeSignature ?? grid
      width = beatsPerMeasure(grid)
    }
    while (measures.length <= destIndex) {
      const before = song.measures[measures.length]
      measures.push(before ? { ...before, events: [] } : { index: measures.at(-1)!.index + 1, events: [] })
    }
    measures[destIndex].events.push({ ...event, beat: clean(Math.max(0, at - destBeat)) })
  }
  for (let i = first; i < song.measures.length; i++) {
    const m = song.measures[i]
    signature = m.timeSignature ?? signature
    for (const [j, e] of m.events.entries()) {
      if (i === first && j === item.local) {
        if (added) { push(e, e.beat); push(added, added.beat) }
      } else {
        const before = i === first && j < item.local
        push(e, sourceBeat + e.beat + (before ? 0 : delta))
      }
    }
    sourceBeat += beatsPerMeasure(signature)
  }
  // Keep authored empty measures and trailing musical directions.
  for (let i = measures.length; i < song.measures.length; i++) {
    const m = song.measures[i]
    if (measures.length === 0 || !m.events.length || m.tempoBpm || m.section || m.tempoLabel || m.timeSignature) {
      for (let j = measures.length; j <= i; j++) measures.push({ ...song.measures[j], events: [] })
    }
  }
  return { ...song, measures }
}

export function insertRest(song: Song, item: TimedEvent, id: string) {
  const { local, bar, event } = item
  const next = bar.measure.events[local + 1]?.beat ?? bar.beats
  const beat = clean(Math.min(next, event.beat + event.duration))
  return spliceRest(song, item, { id, beat, duration: 0.5, velocity: event.velocity, notes: [] })
}

export function removeRest(song: Song, item: TimedEvent) {
  return item.event.notes.length ? song : spliceRest(song, item)
}

export function setBarre(e: SongEvent, type?: Barre['type']): Barre[] {
  if (!type) return []
  const fretted = e.notes.filter(n => n.fret > 0)
  const fret = e.barres?.[0]?.fret ?? (fretted.length ? Math.min(...fretted.map(n => n.fret)) : 1)
  const strings = fretted.filter(n => n.fret === fret).map(n => n.string)
  const top = Math.min(...strings, 4)
  const toString = (type === 'full' ? 1 : Math.max(1, top - 2)) as GuitarString
  const fromString = (type === 'full' ? 6 : Math.min(6, Math.max(toString + 2, ...strings))) as GuitarString
  return [{ fret, type, fromString, toString, finger: 1 }]
}
