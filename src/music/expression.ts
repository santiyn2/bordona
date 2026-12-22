import type { Note, Song, SongEvent } from '../types/song'
import { noteFrequency } from './pitch'
import { eventAt, secondsAt, type Timeline } from './timeline'

export const DYNAMICS = { pp: 0.22, p: 0.38, mp: 0.55, mf: 0.75, f: 0.87, ff: 1 } as const
export function dynamicName(value = 0.75) {
  return Object.keys(DYNAMICS).reduce((a, b) =>
    Math.abs(DYNAMICS[b as keyof typeof DYNAMICS] - value) < Math.abs(DYNAMICS[a as keyof typeof DYNAMICS] - value) ? b : a)
}

export type Attack = {
  note: Note
  offset: number
  duration: number
  frequency: number
  gain: number
  brightness: number
  velocity: number
  accent: boolean
  strum: boolean
  ring: boolean
}

export function planAttacks(song: Song, e: SongEvent, seconds: number): Attack[] {
  const direction = e.strum?.direction === 'up' ? 1 : -1
  const spread = e.strum ? Math.min(20, Math.max(10, e.strum.spreadMs ?? 14)) / 1000 : e.arpeggiated ? 0.025 : 0
  const sorted = [...e.notes].sort((a, b) => Number(!!b.grace) - Number(!!a.grace) || direction * (a.string - b.string))
  const graceCount = sorted.filter(n => n.grace).length
  const graceTime = Math.min(0.05, Math.max(0.04, seconds * 0.35))
  const mainCount = sorted.length - graceCount
  const spacing = Math.min(spread, Math.max(0, seconds - (graceCount ? graceTime : 0)) * 0.85 / Math.max(1, mainCount - 1))
  return sorted.map((n, index) => {
    const offset = n.grace ? 0 : (graceCount ? graceTime : 0) + (index - graceCount) * spacing
    const velocity = n.velocity ?? e.velocity ?? 0.75
    const accent = n.accent ?? e.accent ?? false
    const legato = n.technique === 'hammer' || n.technique === 'pull'
    const strength = (0.055 + 0.775 * velocity ** 1.35) * (accent ? 1.25 : 1)
    const gain = strength * (n.grace ? 0.63 : legato ? 0.8 : n.stroke === 'apoyando' ? 1.1 : 1)
    const brightness = Math.min(1, velocity * 0.78 + (accent ? 0.16 : 0) + (e.strum ? 0.25 : 0) + (n.stroke === 'apoyando' ? 0.08 : 0))
    const ring = !!(n.letRing ?? e.letRing) && !n.grace && n.technique !== 'muted'
    const duration = n.grace ? graceTime : n.technique === 'muted' ? 0.073 : Math.max(0.022, seconds - offset)
    return { note: n, offset, duration, frequency: noteFrequency(n, song.tuning, song.capo),
      gain, brightness, velocity, accent, strum: !!e.strum, ring }
  })
}

// Reconstruct each string independently when resuming inside a note. A newer
// pluck or a selective mute ends the search, even if that pluck has decayed.
// The Transport itself handles all onsets at or after the requested tick.
export function resumeStrings(song: Song, tl: Timeline, tick: number, from = 0) {
  const current = eventAt(tl, tick)
  const result: { attack: Attack; elapsed: number; delay: number }[] = []
  if (!current || tick <= from) return result
  const time = secondsAt(tl, tick)
  const resolved = new Set<number>()
  for (let i = current.index; i >= 0 && resolved.size < 6; i--) {
    const e = tl.events[i]
    if (e.tick < from) break
    if (e.tick < tick && e.event.notes.some(n => !resolved.has(n.string))) {
      for (const attack of planAttacks(song, e.event, e.seconds)) {
        if (resolved.has(attack.note.string)) continue
        const age = time - e.time - attack.offset
        if (!attack.ring && age >= attack.duration - 1e-6) continue
        result.push({ attack, elapsed: Math.max(0, age), delay: Math.max(0, -age) })
      }
    }
    for (const n of e.event.notes) resolved.add(n.string)
    for (const s of e.event.muteStrings ?? []) resolved.add(s)
  }
  return result
}
