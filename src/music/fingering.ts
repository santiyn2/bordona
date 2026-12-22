import type { Barre, Finger, GuitarString, Note, RightHand, Song, SongEvent } from '../types/song'

export const fingerColors = ['#f2e5cc', '#ffb65f', '#70d4ba', '#80b5ff', '#d49afc'] as const
export const barreName = (b: Barre) => (b.type === 'half' ? '½C' : 'C') + b.fret

const stopped = (note: Note) => note.fret > 0 && !note.grace && note.technique !== 'muted' && note.technique !== 'harmonic'

export function detectBarres(notes: readonly Note[]): Barre[] {
  const fretted = notes.filter(stopped)
  const fret = Math.min(...fretted.map(n => n.fret))
  const low = fretted.filter(n => n.fret === fret)
  if (low.length < 2 || low.some(n => n.finger && n.finger !== 1)) return []
  const from = Math.max(...low.map(n => n.string)) as GuitarString
  const to = Math.min(...low.map(n => n.string)) as GuitarString
  if (from === to || notes.some(n => !n.grace && n.string >= to && n.string <= from && n.fret < fret && n.technique !== 'muted')) return []
  // Two adjacent strings are usually better played with free fingers.
  if (low.length < 3 && from - to < 2 && fretted.length < 5) return []
  const full = from >= 5 && to <= 2 && !notes.some(n => n.fret === 0 && !n.grace && n.technique !== 'muted')
  return [{ fret, fromString: full ? 6 : from, toString: full ? 1 : to, type: full ? 'full' : 'half', finger: 1 }]
}

export const onBarre = (note: Note, barres: Barre[]) => barres.some(b =>
  b.fret === note.fret && note.string >= Math.min(b.fromString, b.toString) && note.string <= Math.max(b.fromString, b.toString))

// Minimize the cost of the entire passage, including subsequent shifts. Open
// strings carry the position across bass pedals instead of resetting it to I.
export function positionAnchors(events: SongEvent[], bars: Barre[][]) {
  const windows = Array.from({ length: 16 }, (_, i) => i + 1)
  const traces: number[][] = []
  let cost = windows.map(x => (x - 1) * 0.05)
  for (const [index, e] of events.entries()) {
    const hand = e.notes.filter(n => stopped(n) || (n.technique === 'harmonic' && !n.grace && n.fret))
    const sources: number[] = []
    cost = windows.map(pos => {
      let best = Infinity, prior = 0
      for (let j = 0; j < cost.length; j++) {
        const jump = Math.abs(pos - j - 1)
        const score = cost[j] + (jump ? 1.5 + jump * 0.94 : 0)
        if (score < best) { best = score; prior = j }
      }
      sources.push(prior)
      for (const n of hand) {
        const distance = n.fret - pos
        best += 18 * Math.max(0, -distance, distance - 3) ** 2
        if (n.finger) best += (n.finger === 1 ? 6 : 3) * Math.abs(distance + 1 - n.finger)
        else {
          // Prefer 1–3 over 2–4 for a two-fret interval. A linked phrase
          // can still keep the fourth finger to avoid a position change.
          best += Math.abs(distance - 1) * 0.09 + (distance === 3 ? 0.48 : 0)
        }
      }
      for (const b of bars[index]) best += 22 * Math.abs(pos - b.fret)
      return best
    })
    traces.push(sources)
  }
  const result = new Array<number>(events.length)
  let at = cost.indexOf(Math.min(...cost))
  for (let i = events.length - 1; i >= 0; i--) {
    result[i] = at + 1
    at = traces[i][at]
  }
  return result
}

function leftHand(e: SongEvent, barres: Barre[], position: number) {
  const used = new Set<number>(barres.map(() => 1))
  const result = new Map<Note, Finger>()
  for (const n of e.notes) if (n.finger) used.add(n.finger)
  const ordered = [...e.notes].sort((a, b) => a.fret - b.fret || b.string - a.string)
  for (const n of ordered) {
    if (n.finger !== undefined) continue
    if (!n.fret || n.technique === 'muted') { result.set(n, 0); continue }
    if (onBarre(n, barres)) { result.set(n, 1); continue }
    const ideal = Math.min(4, Math.max(1, n.fret - position + 1))
    const choices: Finger[] = [1, 2, 3, 4]
    choices.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal) || b - a)
    const finger = choices.find(f => !used.has(f)) ?? choices[0]
    result.set(n, finger)
    if (!n.grace) used.add(finger)
  }
  return result
}

const treble: Partial<Record<GuitarString, RightHand>> = { 1: 'a', 2: 'm', 3: 'i' }

export function suggestFingering(song: Song): Song {
  const events = song.measures.flatMap(m => m.events)
  const bars = events.map(e => e.barres ?? detectBarres(e.notes))
  const hand = positionAnchors(events, bars)
  let previous: RightHand | undefined
  let cursor = 0
  return { ...song, measures: song.measures.map(measure => ({
    ...measure,
    events: measure.events.map(e => {
      const k = cursor++
      const barres = bars[k]
      const left = leftHand(e, barres, hand[k])
      const melody = e.notes.filter(n => n.string <= 3 && !n.grace).length < 2
      const notes = e.notes.map(n => {
        let right = n.rightHand
        if (!right) {
          right = treble[n.string] ?? 'p'
          if (melody && right !== 'p' && previous === right) right = previous === 'm' ? 'i' : 'm'
        }
        if (right !== 'p' && !n.grace) previous = right
        const auto = n.finger === undefined || !n.rightHand || (!e.barres && onBarre(n, barres))
        return {
          ...n, finger: n.finger ?? left.get(n), rightHand: right,
          ...(auto ? { autoFinger: true } : {}),
        }
      })
      return { ...e, ...(barres.length || e.barres ? { barres } : {}), notes }
    }),
  })) }
}
