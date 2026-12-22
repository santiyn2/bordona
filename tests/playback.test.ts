import { describe, it, expect } from 'vitest'
import { demo } from '../src/music/demo'
import { planAttacks, resumeStrings } from '../src/music/expression'
import { changeDuration, changeSignature, insertRest, removeRest } from '../src/music/edit'
import { barAt, beatAtTick, buildTimeline, eventAt, loopBounds, PPQ, secondsAt, stepEvent, tickAtBeat, tickAtSeconds, transportSeconds } from '../src/music/timeline'
import { validateSong } from '../src/music/validation'

describe('reloj métrico y expresivo', () => {
  it('no anticipa los ataques ni retrasa el cierre del bucle al convertir los ticks de Tone', () => {
    const ticks = buildTimeline(demo).events.map(e => e.tick)
    for (const bpm of [18, 44.75, 54, 72, 81, 88, 108, 115.2, 132, 162, 240]) {
      for (const tick of ticks) {
        const toTicks = (s: number) => s / (60 / bpm) * PPQ
        expect(Math.floor(toTicks(transportSeconds(tick, bpm)))).toBe(tick)
        expect(Math.ceil(toTicks(transportSeconds(tick, bpm, true)))).toBe(tick)
      }
    }
  })
  it.each([25, 50, 75, 100, 150])('mantiene la copla y el calderón al %i %%', speed => {
    const tl = buildTimeline(demo, speed)
    const bar = tl.bars[6]
    expect(bar.tempo).toBe(72 * speed / 100)
    expect(bar.endTick - bar.tick).toBe(3.75 * PPQ)
    expect(bar.endTime - bar.time).toBeCloseTo(3.75 * 60 / bar.tempo)
    expect(beatAtTick(bar, tickAtBeat(bar, 2.5))).toBeCloseTo(2.5)
    const end = eventAt(tl, bar.endTick - 1)!
    expect(end.event.fermata).toBe(true)
    expect(end.seconds).toBeCloseTo(1.75 * 60 / bar.tempo)
    expect(tl.bars[7].tempo).toBe(bar.tempo)
    expect(barAt(tl, bar.endTick).index).toBe(7)
    for (const e of tl.events) expect(tickAtSeconds(tl, secondsAt(tl, e.tick))).toBe(e.tick)
  })
  it('el bucle incluye el calderón, avanza y retrocede desde sus extremos', () => {
    const tl = buildTimeline(demo, 75)
    const loop = { a: 6, b: 7, enabled: true }
    const { start, end } = loopBounds(tl, loop)
    const last = eventAt(tl, end - 1)!
    expect(end - start).toBe((3 + 3.75) * PPQ)
    expect(stepEvent(tl, last.tick, 1, loop)?.tick).toBe(start)
    expect(stepEvent(tl, start, -1, loop)?.event.fermata).toBe(true)
  })
  it('ordena rasgueos en ambas direcciones y arpegios con tiempos distintos', () => {
    const [down, up] = demo.measures[3].events.map(e => planAttacks(demo, e, 0.5))
    expect(down.map(a => a.note.string)).toEqual([5, 4, 3, 2, 1])
    expect(down[1].offset).toBe(0.015)
    expect(up.map(a => a.note.string)).toEqual([1, 2, 3])
    expect(up[1].offset).toBe(0.011)
    const arp = planAttacks(demo, demo.measures[0].events[0], 0.5)
    expect(arp[1].offset).toBe(0.025)
    expect(arp[0].ring).toBe(true)
  })
  it('la apoyatura y su resolución caben en el pulso, con dinámica por nota', () => {
    const e = structuredClone(demo.measures[6].events[0])
    e.accent = true
    e.notes[0].velocity = 1
    e.notes[1].accent = false
    const attacks = planAttacks(demo, e, 1)
    expect(attacks[0].duration).toBe(0.05)
    expect(attacks.at(-1)!.duration + attacks.at(-1)!.offset).toBeCloseTo(1)
    expect(attacks[1].gain).toBeGreaterThan(attacks[2].gain)
    expect(attacks[1].brightness).toBeGreaterThan(attacks[2].brightness)
    expect(attacks[2].accent).toBe(false)
  })
})

describe('reanudación de las cuerdas', () => {
  it('mantiene el calderón y el pedal sin volver a tocar las cuerdas apagadas', () => {
    const tl = buildTimeline(demo, 75)
    const bar = tl.bars[6]
    const middle = tickAtBeat(bar, 2.5)
    const ringing = resumeStrings(demo, tl, middle, bar.tick)
    expect(ringing.map(r => r.attack.note.string)).toEqual([1, 6])
    expect(ringing[0].elapsed).toBeCloseTo(0.875 * 60 / 54)
    expect(ringing[0].attack.duration - ringing[0].elapsed).toBeCloseTo(0.875 * 60 / 54)
    expect(ringing[1].attack.ring).toBe(true)
    expect(ringing.every(r => !r.delay && !r.attack.note.grace)).toBe(true)
  })
  it('recupera el desfase de un rasgueo y respeta el límite del bucle', () => {
    const tl = buildTimeline(demo)
    const start = tl.bars[3].tick
    const attacks = resumeStrings(demo, tl, start + 7, start)
    expect(attacks.map(r => r.attack.note.string)).toEqual([5, 4, 3, 2, 1])
    expect(attacks.filter(r => r.elapsed > 0)).toHaveLength(2)
    expect(attacks.filter(r => r.delay > 0)).toHaveLength(3)
    expect(attacks[4].delay + attacks[0].elapsed).toBeCloseTo(0.06)
    expect(resumeStrings(demo, tl, start, start)).toEqual([])
  })
  it('no duplica un ataque exacto ni hace reaparecer un pedal tras una nota corta', () => {
    const song = structuredClone(demo)
    song.measures[0].events = [
      { id: 'pedal', beat: 0, duration: 1, letRing: true, notes: [{ string: 6, fret: 0 }] },
      { id: 'corta', beat: 1, duration: 0.25, notes: [{ string: 6, fret: 2 }] },
    ]
    const tl = buildTimeline(song)
    expect(resumeStrings(song, tl, PPQ)).toEqual([])
    expect(resumeStrings(song, tl, PPQ * 1.125)).toHaveLength(1)
    expect(resumeStrings(song, tl, PPQ * 2)).toEqual([])
  })
})

describe('edición de ritmo', () => {
  it('conserva todas las notas al ampliar un pulso o cambiar la métrica', () => {
    const tl = buildTimeline(demo)
    for (const song of [changeSignature(demo, '2/4'), changeDuration(demo, tl.events[0], 4)]) {
      const changed = buildTimeline(validateSong(song))
      expect(changed.events.map(e => e.event.id)).toEqual(tl.events.map(e => e.event.id))
    }
  })
  it('inserta y elimina silencios editables', () => {
    const song = insertRest(demo, buildTimeline(demo).events[0], 'r')
    const rest = buildTimeline(validateSong(song)).events[1]
    expect(rest.event.notes).toEqual([])
    expect(removeRest(song, rest)).toEqual(demo)
  })
  it('restituye todos los compases al quitar el silencio en cualquier posición', () => {
    for (const event of buildTimeline(demo).events) {
      const changed = insertRest(demo, event, 'silencio')
      const inserted = buildTimeline(validateSong(changed)).events.find(e => e.event.id === 'silencio')!
      expect(removeRest(changed, inserted)).toEqual(demo)
    }
  })
  it('un cambio de duración en el bajo superpuesto conserva la melodía', () => {
    const song = structuredClone(demo)
    song.measures[0].events[0].duration = 3
    const next = changeDuration(song, buildTimeline(song).events[0], 1)
    expect(next.measures[0].events.map(e => e.beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5])
  })
  it('regresar una duración a su valor original restituye exactamente los compases siguientes', () => {
    // Compás 2 lleno de tresillos; compás 3 y 4 con pulsos enteros.
    const song = validateSong({
      ...structuredClone(demo),
      timeSignature: '4/4',
      measures: [
        { index: 1, events: [{ id: 'a', beat: 0, duration: 4, notes: [{ string: 1, fret: 0 }] }] },
        { index: 2, events: Array.from({ length: 12 }, (_, i) => ({ id: 'm2-' + i, beat: i / 3, duration: 1 / 3, notes: [{ string: 1, fret: i }] })) },
        { index: 3, events: [0, 1, 2, 3].map(i => ({ id: 'm3-' + i, beat: i, duration: 1, notes: [{ string: 1, fret: i }] })) },
        { index: 4, events: [{ id: 'm4', beat: 0, duration: 4, notes: [{ string: 1, fret: 0 }] }] },
      ],
    })
    const original = song.measures.map(m => m.events.map(e => e.beat))
    for (const value of [4, 2]) {
      const grown = changeDuration(song, buildTimeline(song).events.find(e => e.event.id === 'm2-9')!, value)
      const back = changeDuration(grown, buildTimeline(grown).events.find(e => e.event.id === 'm2-9')!, 1 / 3)
      expect(back.measures.map(m => m.events.map(e => e.beat))).toEqual(original)
      expect(back.measures.map(m => m.events.map(e => e.id))).toEqual(song.measures.map(m => m.events.map(e => e.id)))
      expect(back.measures).toHaveLength(song.measures.length)
    }
  })
  it('mantiene los tresillos sin deriva de punto flotante y no muta la pieza', () => {
    const song = structuredClone(demo)
    const before = JSON.stringify(song)
    const tl = buildTimeline(song)
    const item = tl.events[4]
    const next = changeDuration(song, item, 1 / 3)
    expect(JSON.stringify(song)).toBe(before)
    const events = buildTimeline(validateSong(next)).events
    expect(events.map(e => e.event.id)).toEqual(tl.events.map(e => e.event.id))
    for (const e of next.measures[0].events) expect(e.beat).toBeCloseTo(Math.round(e.beat * 12) / 12, 9)
  })
  it('amplía y recorta la partitura sin dejar compases vacíos sueltos al final', () => {
    const song = validateSong({
      ...structuredClone(demo),
      timeSignature: '4/4',
      measures: [{ index: 1, events: [0, 1, 2, 3].map(i => ({ id: 'e' + i, beat: i, duration: 1, notes: [{ string: 1, fret: i }] })) }],
    })
    const item = () => buildTimeline(song).events[2]
    const grown = changeDuration(song, item(), 4)
    expect(grown.measures).toHaveLength(2)
    expect(grown.measures[1].events.map(e => e.id)).toEqual(['e3'])
    expect(changeDuration(grown, buildTimeline(grown).events.find(e => e.event.id === 'e2')!, 1)).toEqual(song)
  })
})

describe('compases y navegación', () => {
  it('los cambios de métrica afectan a los clics, con pulsos expresados en negras', () => {
    const song = structuredClone(demo)
    song.measures[0].timeSignature = '6/8'
    song.measures[2].timeSignature = '3/4'
    const timeline = buildTimeline(song)
    expect(timeline.bars[0].clicks).toEqual([0, 96, 192, 288, 384, 480])
    expect(timeline.bars[1].clicks).toHaveLength(6)
    expect(timeline.bars[2].clicks).toHaveLength(3)
    expect(timeline.bars[2].tick).toBe(6 * PPQ)
  })
  it('mantiene el cursor y el bucle en límites válidos al acortar una pieza', () => {
    const tl = buildTimeline({ ...demo, measures: demo.measures.slice(0, 2) })
    expect(loopBounds(tl, { a: 1, b: 5, enabled: true })).toEqual({ start: 0, end: tl.totalTicks })
  })
  it('separa números de dos cifras y localiza cualquier compás a partir del desplazamiento', async () => {
    const { layoutScore, layoutAt } = await import('../src/music/layout')
    const tl = buildTimeline(demo)
    const layout = layoutScore(tl, 60, 500)
    for (const bar of layout.bars) {
      expect(layoutAt(layout.bars, bar.left)).toBe(bar.bar.index)
      expect(layoutAt(layout.bars, bar.left + bar.width - 1)).toBe(bar.bar.index)
      for (const [i, x] of bar.positions.entries()) {
        const previous = bar.positions[i - 1]
        if (i > 0) expect(x - previous).toBeGreaterThanOrEqual(25)
      }
    }
    expect(layoutAt(layout.bars, layout.width)).toBe(11)
  })
})
