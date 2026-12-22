import { it, expect, describe } from 'vitest'
import { estimateRhythm, estimateStep, parseAscii, reestimateAscii } from '../src/music/asciiParser'
import { readJSON } from '../src/music/validation'

const score = `
Guitarra, verso I
e|0---2h3-2p0-|<12>---*12*--|
B|0-----------|-------------|
G|0-----------|-------------|
D|------------|-------------|
A|------------|-------------|
E|0-----------|-------------|

Palabras entre los dos sistemas
e|10/12-10\\8-7--|
B|8------------|
G|-------------|
D|-------------|
A|-------------|
E|x------------|
`
describe('importador ASCII', () => {
  it('une sistemas, ignora texto y lee acordes y adornos', () => {
    const { song } = parseAscii(score, { timeSignature: '3/4', title: 'Estudio' })
    expect(song.measures).toHaveLength(3)
    const [m, h, s] = song.measures
    expect(m.events[0].notes.map(n => n.string)).toEqual([1, 2, 3, 6])
    expect(m.events.map(e => e.notes[0].technique)).toEqual(['normal', 'normal', 'hammer', 'normal', 'pull'])
    expect(h.events.map(e => e.notes[0].technique)).toEqual(['harmonic', 'harmonic'])
    expect(s.events.map(e => e.notes[0].fret)).toEqual([10, 12, 10, 8, 7])
    expect(s.events.filter(e => e.notes[0].technique === 'slide')).toHaveLength(2)
    expect(s.events[0].notes[2].technique).toBe('muted')
    expect(s.events[0].notes[0].autoFinger).toBe(true)
    expect(readJSON(JSON.stringify(song))).toEqual(song)
  })
  it('cuantiza proporciones por columnas incluidas corcheas con puntillo y tresillos', () => {
    expect(estimateStep([1, 3, 3, 3, 6, 3, 3])).toBe(3)
    expect(estimateRhythm([0, 2, 4, 8], 12, 2, 3).map(x => x.duration)).toEqual([0.5, 0.5, 1, 1])
    expect(estimateRhythm([0, 3, 4], 8, 1, 2).map(x => x.duration)).toEqual([0.75, 0.25, 1])
    expect(estimateRhythm([0, 2, 4], 6, 2, 1).map(x => x.duration)).toEqual([0.3333, 0.3333, 0.3333])
  })
  it('crea compases sin barras e indica incertidumbre', () => {
    const lines = ['e-0-1-2-3-4-5-6-7-', ...'BGDAE'.split('').map(l => l + '-----------------')]
    const { song, ambiguousIds } = parseAscii(lines.join('\n'), { timeSignature: '6/8' })
    expect(song.measures.map(m => m.events.length)).toEqual([6, 2])
    expect(song.measures[1].events[0].beat).toBe(0)
    expect(ambiguousIds.length).toBeGreaterThan(0)
  })
  it('al recalcular conserva la expresión y los dedos confirmados', () => {
    const { song } = parseAscii(score)
    const e = song.measures[0].events[0]
    e.velocity = 0.234
    e.notes[1].rightHand = 'ñ'
    e.duration = 0.11
    const first = reestimateAscii(score, song).song.measures[0].events[0]
    expect(first.velocity).toBe(0.234)
    expect(first.notes[1].rightHand).toBe('ñ')
    expect(first.duration).not.toBe(0.11)
  })
  it('explica entradas incompletas y los trastes fuera de rango', () => {
    expect(() => parseAscii('e|0---|')).toThrow(/seis/)
    expect(() => parseAscii(score.replace('10/', '20/'))).toThrow(/19/)
  })
})
