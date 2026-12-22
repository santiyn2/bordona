import { it, expect, describe } from 'vitest'
import { midiToFrequency, noteFrequency, pitchToMidi, stringToMidi } from '../src/music/pitch'
import { pluckWave } from '../src/music/nylon'
import { detectBarres, suggestFingering } from '../src/music/fingering'
import { validateSong } from '../src/music/validation'
import { demo } from '../src/music/demo'
import { STRINGS, type Note } from '../src/types/song'

describe('afinación y armónicos', () => {
  it('invierte el orden de cuerdas y respeta afinación y cejilla móvil', () => {
    expect(STRINGS.map(s => stringToMidi(s, 0))).toEqual([64, 59, 55, 50, 45, 40])
    expect(stringToMidi(1, 5)).toBe(69)
    expect(stringToMidi(6, 0, ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'], 1)).toBe(39)
    expect(midiToFrequency(69)).toBe(440)
    expect(noteFrequency({ string: 6, fret: 0 })).toBeCloseTo(82.40689)
    expect(pitchToMidi('Db4')).toBe(pitchToMidi('C#4'))
  })
  it.each([[5, 24], [7, 19], [12, 12], [19, 19], [9, 9]])('traste %i, intervalo %i', (fret, interval) => {
    expect(noteFrequency({ string: 5, fret, technique: 'harmonic' })).toBeCloseTo(110 * 2 ** (interval / 12), 5)
  })
  it.each([82.41, 196, 440, 987.77])('la cuerda local a %i Hz está afinada y decae', hz => {
    const data = pluckWave(hz, hz < 180)
    const rms = (start: number) => Math.sqrt(data.slice(start, start + 5000).reduce((a, x) => a + x ** 2, 0) / 5000)
    expect(rms(0)).toBeGreaterThan(rms(22000) * 1.8)
    // Even at the 19th fret the melody must remain audible half a second later.
    expect(rms(12000)).toBeGreaterThan(rms(0) * 0.12)
    const power = (f: number) => {
      let re = 0, im = 0
      for (let i = 0; i < 18000; i++) {
        const angle = 2 * Math.PI * f * i / 24000
        re += data[i] * Math.cos(angle)
        im += data[i] * Math.sin(angle)
      }
      return re ** 2 + im ** 2
    }
    expect(power(hz)).toBeGreaterThan(power(hz * 1.02))
    expect(power(hz)).toBeGreaterThan(power(hz * 0.98))
  })
})

describe('digitación clásica', () => {
  function suggest(notes: Note[][]) {
    return suggestFingering(validateSong({ ...demo, measures: [{ index: 0,
      events: notes.map((chord, i) => ({ notes: chord, id: '' + i, beat: i * 0.25, duration: 0.25 })) }] })).measures[0].events
  }
  it('mantiene la posición en un bajo al aire y alterna en repeticiones', () => {
    const events = suggest([...[4, 5, 7].map(fret => [{ string: 2 as const, fret }]), [{ string: 6, fret: 0 }], [{ string: 2, fret: 4 }]])
    expect(events.map(e => e.notes[0].finger)).toEqual([1, 2, 4, 0, 1])
    expect(events.map(e => e.notes[0].rightHand)).toEqual(['m', 'i', 'm', 'p', 'i'])
    expect(events.every(e => e.notes[0].autoFinger)).toBe(true)
  })
  it('da p a los bordones y reparte i m a', () => {
    expect(suggest([STRINGS.map(string => ({ string, fret: 0 }))])[0].notes.map(n => n.rightHand)).toEqual(['a', 'm', 'i', 'p', 'p', 'p'])
  })
  it('reconoce cejilla y media cejilla sin aplastar cuerdas al aire', () => {
    const f = STRINGS.map((string, i) => ({ string, fret: [1, 1, 2, 3, 3, 1][i] }))
    expect(detectBarres(f)[0]).toMatchObject({ type: 'full', fret: 1, fromString: 6, toString: 1 })
    const half: Note[] = [{ string: 1, fret: 5 }, { string: 2, fret: 6 }, { string: 3, fret: 5 }]
    expect(suggest([half])[0].barres?.[0]).toMatchObject({ type: 'half', fret: 5, fromString: 3, toString: 1 })
    expect(detectBarres([half[0], { string: 2, fret: 0 }, half[2]])).toEqual([])
  })
  it('conserva dedos manuales', () => {
    const fixed: Note = { string: 2, fret: 8, finger: 4, rightHand: 'a' }
    expect(suggest([[fixed]])[0].notes[0]).toEqual(fixed)
  })
})
