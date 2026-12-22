import {
  RIGHT_HAND,
  beatsPerMeasure,
  type Barre,
  type GuitarString,
  type Note,
  type RightHand,
  type Song,
  type SongEvent,
} from '../types/song'
import { onBarre, positionAnchors, suggestFingering } from './fingering'

export const LEFT = [1, 2, 3, 4] as const
export type LeftFinger = (typeof LEFT)[number]
export type LeftContact = {
  finger: LeftFinger
  fret: number
  string: GuitarString
  state: 'active' | 'held' | 'idle'
  barre?: Barre
  note?: Note
}
export type RightContact = {
  finger: RightHand
  string: GuitarString
  state: 'active' | 'idle'
  note?: Note
}
export type HandPose = {
  anchorFret: number
  left: LeftContact[]
  right: RightContact[]
}

const resting: Record<RightHand, GuitarString> = { p: 6, i: 3, m: 2, a: 1, ñ: 1 }
const hover = [3, 3, 2, 2] as const
type Hold = { contact: LeftContact; until: number; chord: boolean; ring: boolean }

function rightPositions(events: SongEvent[]) {
  const next = { ...resting }
  const result = new Array<RightContact[]>(events.length)
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    result[i] = RIGHT_HAND.map((finger) => {
      const hits = e.notes.filter((n) => n.rightHand === finger)
      const note = hits.find((n) => !n.grace) ?? hits[0]
      if (note) next[finger] = note.string
      return { finger, string: next[finger], state: note ? 'active' : 'idle', note }
    })
  }
  return result
}

export function restingPose(anchorFret = 1): HandPose {
  return {
    anchorFret,
    left: LEFT.map((finger, i) => ({ finger, fret: anchorFret + i, string: hover[i], state: 'idle' })),
    right: RIGHT_HAND.map((finger) => ({ finger, string: resting[finger], state: 'idle' })),
  }
}

function spans(b: Barre, s: GuitarString) {
  return s >= Math.min(b.fromString, b.toString) && s <= Math.max(b.fromString, b.toString)
}

// Build in score order once. Seeking, looping and reverse stepping then have
// identical postures, independent of playback speed and rendering history.
export function solveHandPoses(input: Song): HandPose[] {
  const incomplete = input.measures.some((m) =>
    m.events.some((e) => e.notes.some((n) => n.finger === undefined || !n.rightHand)),
  )
  const song = incomplete ? suggestFingering(input) : input
  const events = song.measures.flatMap((m) => m.events)
  const anchors = positionAnchors(
    events,
    events.map((e) => e.barres ?? []),
  )
  const right = rightPositions(events)
  const held = new Map<LeftFinger, Hold>()
  const poses: HandPose[] = []
  let origin = 0,
    signature = song.timeSignature
  for (const measure of song.measures) {
    signature = measure.timeSignature ?? signature
    for (const e of measure.events) {
      const i = poses.length
      const beat = origin + e.beat
      const notes = e.notes.filter((n) => !n.grace)
      const contacts = notes.filter((n) => n.fret && n.finger && n.technique !== 'muted')
      const barre = e.barres?.[0]
      const prev = poses.at(-1)?.anchorFret ?? anchors[i]
      const linked = contacts.length === 1 && contacts[0].finger && held.get(contacts[0].finger)?.contact
      const sameContact = linked && linked.fret === contacts[0].fret && linked.string === contacts[0].string
      const anchorFret = barre ? Math.min(16, barre.fret) : contacts.length && !sameContact ? anchors[i] : prev
      const active = new Map<LeftFinger, LeftContact>()
      if (barre) {
        const string = Math.max(barre.fromString, barre.toString) as GuitarString
        const hit = notes.find((n) => onBarre(n, [barre]))
        const old = held.get(1)?.contact.barre
        const same =
          old && old.fret === barre.fret && old.fromString === barre.fromString && old.toString === barre.toString
        active.set(1, {
          finger: 1,
          fret: barre.fret,
          string,
          barre,
          state: hit || !same ? 'active' : 'held',
          note: hit,
        })
      }
      for (const n of contacts) {
        if (!n.finger || active.has(n.finger) || onBarre(n, e.barres ?? [])) continue
        active.set(n.finger, { finger: n.finger, fret: n.fret, string: n.string, state: 'active', note: n })
      }
      for (const [finger, h] of held) {
        const c = h.contact
        const replaced = c.barre
          ? notes.some((n) => spans(c.barre!, n.string) && n.fret < c.fret)
          : notes.some((n) => n.string === c.string)
        const muted = e.muteStrings?.some((s) => (c.barre ? spans(c.barre, s) : s === c.string))
        const outOfReach = c.fret < anchorFret || c.fret > anchorFret + 3
        const keepShape = h.chord && prev === anchorFret && notes.length > 0 && active.size < 2
        if (replaced || muted || outOfReach || (!h.ring && !keepShape && h.until <= beat + 0.0002))
          held.delete(finger)
      }
      const left = LEFT.map((finger, j): LeftContact => {
        const c = active.get(finger)
        const old = held.get(finger)
        if (c) {
          const same = old?.contact.fret === c.fret && old.contact.string === c.string
          held.set(finger, {
            contact: c,
            until: beat + e.duration,
            chord: active.size > 1 || !!c.barre || !!(same && old.chord),
            ring: c.note?.technique !== 'harmonic' && !!(c.note?.letRing ?? e.letRing),
          })
          return c
        }
        if (old) return { ...old.contact, state: 'held' }
        return { finger, fret: anchorFret + j, string: hover[j], state: 'idle' }
      })
      // An unoccupied finger may share its natural fret with a neighbour.
      // Give it a free string to hover over instead of hiding its fingertip.
      for (const c of left) {
        if (c.state !== 'idle') continue
        const free = ([3, 2, 4, 1, 5, 6] as const).filter(
          (s) =>
            !left.some(
              (other) =>
                other !== c && other.fret === c.fret && (other.barre ? spans(other.barre, s) : other.string === s),
            ),
        )
        if (!free.includes(c.string)) c.string = free[0] ?? c.string
      }
      poses.push({ anchorFret, left, right: right[i] })
    }
    origin += beatsPerMeasure(signature)
  }
  return poses
}
