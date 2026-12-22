import { describe, expect, it } from 'vitest'
import { demo } from '../src/music/demo'
import { readJSON, validateSong } from '../src/music/validation'
import { beatsPerMeasure, songSchema, STANDARD_TUNING } from '../src/types/song'

const event = {
  id: 'e1', beat: 0, duration: 0.3333, velocity: 0.65, accent: true, arpeggiated: false, letRing: true,
  strum: { direction: 'up', spreadMs: 15 }, muteStrings: [3, 5], fermata: true,
  barres: [{ fret: 5, fromString: 3, toString: 1, type: 'half', finger: 1 }],
  notes: [{ string: 1, fret: 12, finger: 4, rightHand: 'a', stroke: 'apoyando', technique: 'harmonic',
    velocity: 0.9, accent: false, grace: true, letRing: false, autoFinger: true }],
}
const json = { id: 'id', title: 'Romance', composer: 'Anónimo', timeSignature: '3/4', bpm: 92,
  capo: 1, source: 'json', measures: [{ index: 0, timeSignature: '6/8', tempoBpm: 72, tempoLabel: 'Copla', events: [event] }] }

describe('contrato musical', () => {
  it('conserva todos los campos, asigna afinación estándar y acepta bloques de JSON', () => {
    expect(readJSON('\x60\x60\x60json\n' + JSON.stringify(json) + '\n\x60\x60\x60')).toEqual({ ...json, tuning: STANDARD_TUNING })
    expect(beatsPerMeasure('6/8')).toBe(3)
  })
  it.each(['p', 'i', 'm', 'a', 'ñ'])('acepta %s y usa velocidad por defecto', rightHand => {
    const obj = structuredClone(json)
    obj.measures[0].events[0].notes[0].rightHand = rightHand
    Reflect.deleteProperty(obj.measures[0].events[0], 'velocity')
    expect(validateSong(obj).measures[0].events[0].velocity).toBe(0.75)
  })
  it.each([
    { velocity: 0.09 }, { velocity: 1.01 }, { duration: 0 }, { muteStrings: [0] }, { beat: 3 },
    { barres: [{ ...event.barres[0], fret: 20 }] }, { barres: [{ ...event.barres[0], finger: 2 }] },
    { strum: { direction: 'abajo' } }, { strum: { direction: 'up', spreadMs: -1 } },
    { fermata: 1 }, { notes: [{ string: 7, fret: 0 }] }, { notes: [{ string: 1, fret: 19, rightHand: 'x' }] },
    { notes: [{ string: 1, fret: 3, grace: 'sí' }] }, { notes: [{ string: 1, fret: 12, velocity: 0 }] },
  ])('rechaza un evento no válido (%j)', invalid => {
    const obj = structuredClone(json)
    Object.assign(obj.measures[0].events[0], invalid)
    expect(songSchema.safeParse(obj).success).toBe(false)
  })
  it('rechaza tempo negativo, identificadores repetidos y afinaciones mal formadas', () => {
    expect(() => validateSong({ ...json, measures: [{ ...json.measures[0], tempoBpm: -10 }] })).toThrow(/tempoBpm/)
    expect(() => validateSong({ ...json, measures: [json.measures[0], json.measures[0]] })).toThrow(/repetido/)
    expect(() => validateSong({ ...json, tuning: ['H2'] })).toThrow(/tuning/)
  })
  it('la demo es autocontenida y suma tres negras en cada compás', () => {
    expect(readJSON(JSON.stringify(demo))).toEqual(demo)
    expect(demo.measures).toHaveLength(12)
    for (const m of demo.measures) expect(m.events.reduce((a, b) => a + b.duration, 0)).toBeCloseTo(3)
    const events = demo.measures.flatMap(m => m.events)
    expect(events.map(e => e.barres?.[0]?.type)).toEqual(expect.arrayContaining(['full', 'half']))
    expect(events.map(e => e.strum?.direction)).toEqual(expect.arrayContaining(['down', 'up']))
    const notes = events.flatMap(e => e.notes)
    expect(notes.some(n => n.fret > 12)).toBe(true)
    expect(notes.some(n => n.grace)).toBe(true)
    expect(notes.map(n => n.technique)).toEqual(expect.arrayContaining(['hammer', 'pull', 'harmonic', 'slide', 'vibrato', 'muted']))
    expect(events.some(e => e.fermata)).toBe(true)
    expect(events.some(e => e.muteStrings?.length)).toBe(true)
  })
})

it('la plantilla de descarga es un JSON válido con seis eventos', async () => {
  const { readFile } = await import('node:fs/promises')
  const text = await readFile(new URL('../public/plantilla.json', import.meta.url), 'utf8')
  const piece = readJSON(text)
  expect(piece.measures).toHaveLength(2)
  expect(piece.measures.flatMap(m => m.events)).toHaveLength(6)
})
