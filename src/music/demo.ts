import type { Finger, GuitarString, Note, RightHand, Song, SongEvent } from '../types/song'
import { validateSong } from './validation'

function n(string: GuitarString, fret: number, finger: Finger, rightHand: RightHand, extra: Partial<Note> = {}): Note {
  return { string, fret, finger, rightHand, stroke: 'tirando', ...extra }
}

export const DEMO_ID = 'bordona-aire-de-granada'

// Aire de Granada. Estudio original para guitarra sola en Mi menor.
function study() {
  const measures: Song['measures'] = []
  let beat = 0, velocity = 0.38
  function bar(v: number, tempoLabel?: string, tempoBpm?: number) {
    beat = 0
    velocity = v
    measures.push({ index: measures.length + 1, tempoLabel, tempoBpm, events: [] })
  }
  function add(duration: number, notes: Note[], expression: Partial<SongEvent> = {}) {
    const m = measures.at(-1)!
    m.events.push({ id: 'granada-' + m.index + '-' + (m.events.length + 1), beat, duration, velocity, notes, ...expression })
    beat += duration
    if (Math.abs(beat - 3) < 0.001) beat = 3
  }
  const pedal = () => n(6, 0, 0, 'p', { letRing: true })
  const em = () => [pedal(), n(4, 5, 2, 'i'), n(3, 4, 1, 'm'), n(2, 5, 3, 'a')]
  const b7 = () => [n(5, 2, 1, 'p'), n(4, 4, 3, 'p'), n(3, 2, 1, 'i'), n(2, 4, 4, 'm'), n(1, 2, 1, 'a')]
  const half = [{ type: 'half', fret: 5, fromString: 3, toString: 1, finger: 1 }] as const
  const full = [{ type: 'full', fret: 2, fromString: 6, toString: 1, finger: 1 }] as const

  bar(0.38, 'Allegro')
  add(0.5, em(), { arpeggiated: true, letRing: true })
  add(0.5, [n(1, 7, 4, 'a', { stroke: 'apoyando' })])
  add(0.5, [n(3, 4, 1, 'i')])
  add(0.5, [n(2, 5, 3, 'm')])
  add(0.5, [pedal(), n(1, 5, 2, 'a')])
  add(0.5, [n(2, 5, 3, 'm')])

  bar(0.55)
  add(0.5, [pedal(), n(1, 3, 2, 'a', { accent: true })])
  add(0.5, [n(3, 0, 0, 'i')], { letRing: true })
  add(0.5, [n(2, 0, 0, 'm')], { letRing: true })
  add(0.25, [n(1, 2, 1, 'a')])
  add(0.25, [n(1, 3, 2, 'i', { technique: 'hammer' })])
  add(0.5, [n(1, 2, 1, 'm', { technique: 'pull' })])
  add(0.5, [n(1, 0, 0, 'i')])

  bar(0.67)
  add(0.5, [n(5, 0, 0, 'p'), n(3, 5, 1, 'i'), n(2, 5, 1, 'm'), n(1, 5, 1, 'a')],
    { barres: [...half], letRing: true, muteStrings: [6, 4] })
  add(0.5, [n(1, 7, 3, 'm')], { barres: [...half] })
  add(0.5, [n(4, 7, 2, 'p'), n(1, 8, 4, 'a')], { barres: [...half], accent: true })
  add(0.5, [n(2, 5, 1, 'i')], { barres: [...half] })
  add(0.5, [n(1, 7, 3, 'm')])
  add(0.5, [n(1, 5, 1, 'i', { technique: 'slide' })])

  bar(0.87)
  add(0.75, b7(), { strum: { direction: 'down', spreadMs: 15 }, accent: true, barres: [...full] })
  add(0.25, b7().slice(2), { strum: { direction: 'up', spreadMs: 11 }, barres: [...full] })
  add(0.5, [n(6, 2, 1, 'p')], { barres: [...full] })
  add(0.5, [n(3, 2, 1, 'i'), n(2, 4, 4, 'm')], { barres: [...full] })
  add(0.5, [n(1, 3, 2, 'a')], { barres: [...full] })
  add(0.5, [n(1, 2, 1, 'm', { technique: 'pull' })])

  bar(0.75)
  add(0.5, em(), { accent: true, letRing: true })
  add(0.25, [n(1, 0, 0, 'a')])
  add(0.25, [n(1, 0, 0, 'm')])
  add(0.25, [n(2, 5, 3, 'i')])
  add(0.25, [n(1, 0, 0, 'a')])
  add(0.25, [n(1, 0, 0, 'm')])
  add(0.25, [n(1, 0, 0, 'i')])
  add(0.5, [n(5, 3, 1, 'p'), n(2, 5, 4, 'm')])
  add(0.5, [n(2, 3, 1, 'i', { technique: 'pull' })])

  bar(0.87)
  add(0.5, b7(), { arpeggiated: true, barres: [...full] })
  add(0.5, [n(1, 2, 1, 'm')])
  add(0.5, [n(1, 3, 2, 'i', { technique: 'hammer' })])
  add(0.5, [n(1, 5, 4, 'm')])
  add(0.5, b7(), { strum: { direction: 'down' }, barres: [...full], accent: true })
  add(0.5, [n(5, 0, 0, 'p', { technique: 'muted' })], { muteStrings: [1, 2, 3, 4, 6] })

  bar(0.38, 'Copla / Rubato', 72)
  add(1.5, [pedal(), n(3, 0, 0, 'i'), n(2, 0, 0, 'm'),
    n(1, 2, 1, 'i', { grace: true }), n(1, 3, 2, 'a', { technique: 'vibrato' })], { letRing: true })
  add(0.5, [n(1, 2, 1, 'm')])
  add(1, [n(1, 0, 0, 'i')], { fermata: true, muteStrings: [2, 3] })

  bar(0.22)
  add(1, [n(5, 0, 0, 'p'), n(2, 1, 1, 'm')], { letRing: true, muteStrings: [6] })
  add(0.5, [n(3, 2, 2, 'i')])
  add(0.5, [n(1, 0, 0, 'a')])
  add(1, [n(2, 12, 3, 'm', { technique: 'harmonic' }), n(1, 12, 3, 'a', { technique: 'harmonic' })],
    { arpeggiated: true, letRing: true, velocity: 0.55 })

  bar(0.55, 'Cantabile', 88)
  add(0.5, [pedal(), n(1, 12, 1, 'i')], { muteStrings: [5] })
  add(0.5, [n(1, 14, 3, 'm', { technique: 'hammer' })])
  add(1, [n(1, 15, 4, 'a', { technique: 'vibrato', stroke: 'apoyando' })], { accent: true })
  add(0.5, [n(1, 17, 4, 'm', { technique: 'slide' })])
  add(0.5, [n(1, 19, 4, 'a')], { velocity: 0.87 })

  bar(0.75)
  add(0.5, [n(5, 0, 0, 'p'), n(1, 17, 4, 'a')], { letRing: true })
  add(0.5, [n(1, 15, 2, 'm', { technique: 'pull' })])
  add(0.5, [n(1, 14, 1, 'i')])
  add(0.5, [n(1, 12, 1, 'm', { technique: 'slide' })])
  add(0.5, [n(2, 12, 1, 'i')])
  add(0.5, [n(1, 7, 1, 'a')], { muteStrings: [5] })

  bar(0.87, 'A tempo', 108)
  add(0.5, b7(), { strum: { direction: 'down' }, barres: [...full], accent: true })
  add(0.5, b7().slice(1), { strum: { direction: 'up' }, barres: [...full], velocity: 0.75 })
  add(0.5, [n(5, 2, 1, 'p'), n(1, 5, 4, 'a')])
  add(0.5, [n(1, 3, 2, 'm', { technique: 'pull' })])
  add(0.5, [n(1, 2, 1, 'i', { technique: 'pull' })])
  add(0.5, [n(2, 4, 3, 'm')])

  bar(1, 'Finale')
  add(0.75, [pedal(), n(5, 2, 2, 'p'), n(4, 2, 3, 'p'), n(3, 0, 0, 'i'), n(2, 0, 0, 'm'), n(1, 0, 0, 'a')],
    { strum: { direction: 'down', spreadMs: 13 }, accent: true, letRing: true })
  add(0.25, [n(3, 0, 0, 'i'), n(2, 0, 0, 'm'), n(1, 0, 0, 'a')], { strum: { direction: 'up' } })
  add(2, em(), { arpeggiated: true, letRing: true, fermata: true, velocity: 0.87 })

  return validateSong({
    id: DEMO_ID, title: 'Aire de Granada', composer: 'Bordona',
    timeSignature: '3/4', bpm: 108, source: 'demo', measures,
  })
}
export const demo = study()
