import { describe, expect, it } from 'vitest'
import { demo } from '../src/music/demo'
import { suggestFingering } from '../src/music/fingering'
import { restingPose, solveHandPoses } from '../src/music/handPose'
import { RIGHT_HAND, type SongEvent } from '../src/types/song'

const positions = solveHandPoses(demo)
const at = (id: string) =>
  positions[demo.measures.flatMap((m) => m.events).findIndex((e) => e.id === 'granada-' + id)]
const score = (...events: SongEvent[]) => ({ ...demo, measures: [{ index: 1, events }] })

describe('postura completa de concierto', () => {
  it('conserva los tres apoyos al extender el meñique al traste siete', () => {
    const p = at('1-2')
    expect(p.anchorFret).toBe(4)
    expect(p.left.map((f) => [f.fret, f.string, f.state])).toEqual([
      [4, 3, 'held'],
      [5, 4, 'held'],
      [5, 2, 'held'],
      [7, 1, 'active'],
    ])
    expect(p.right[3]).toMatchObject({ state: 'active', string: 1, note: { stroke: 'apoyando' } })
  })
  it('respeta las duraciones de voces independientes, la parada selectiva y el nuevo ataque', () => {
    const poses = solveHandPoses(
      score(
        { id: 'bajo', beat: 0, duration: 1.5, notes: [{ string: 5, fret: 2, finger: 2, rightHand: 'p' }] },
        {
          id: 'voz',
          beat: 0.5,
          duration: 0.5,
          letRing: true,
          notes: [{ string: 1, fret: 1, finger: 1, rightHand: 'a' }],
        },
        { id: 'paro', beat: 1, duration: 0.5, notes: [], muteStrings: [1] },
        { id: 'fin', beat: 1.5, duration: 0.5, notes: [] },
      ),
    )
    expect(poses[1].left[1].state).toBe('held')
    expect(poses[2].left.map((f) => f.state)).toEqual(['idle', 'held', 'idle', 'idle'])
    expect(poses[3].left.every((f) => f.state === 'idle')).toBe(true)
    expect(at('1-5').left[1]).toMatchObject({ state: 'active', string: 1 })
    expect(at('2-2').left[0].state).toBe('idle')
  })
  it('representa el índice extendido y mantiene la cejilla al añadir otra nota', () => {
    expect(at('3-1').left[0]).toMatchObject({
      state: 'active',
      fret: 5,
      barre: { type: 'half', fromString: 3, toString: 1 },
    })
    expect(at('3-2').left[0].state).toBe('held')
    expect(at('3-2').left[2]).toMatchObject({ state: 'active', fret: 7 })
    expect(at('4-1').left[0].barre).toMatchObject({ type: 'full', fromString: 6, toString: 1 })
  })
  it('prepara cinco dedos, busca la siguiente cuerda y respeta las cuerdas base', () => {
    expect(restingPose().right.map((f) => f.string)).toEqual([6, 3, 2, 1, 1])
    const p = at('5-8')
    expect(p.right.map((f) => f.finger)).toEqual(RIGHT_HAND)
    expect(p.right.filter((f) => f.state === 'active').map((f) => f.finger)).toEqual(['p', 'm'])
    expect(at('1-2').right[1]).toMatchObject({ state: 'idle', string: 3 })
    expect(at('1-6').right[3].string).toBe(1)
    expect(at('5-1').right[1].string).toBe(4)
    expect(at('5-2').right[1].string).toBe(2)
  })
  it('mantiene una ventana de cuatro trastes incluso junto al traste 19', () => {
    for (const p of positions) {
      expect(p.left).toHaveLength(4)
      expect(p.anchorFret).toBeGreaterThanOrEqual(1)
      expect(p.anchorFret).toBeLessThanOrEqual(16)
      for (const c of p.left) if (c.state === 'idle') expect(c.fret).toBe(p.anchorFret + c.finger - 1)
    }
    expect(at('8-4').anchorFret).toBe(10)
    expect(at('9-5').anchorFret).toBe(16)
    expect(at('5-1').anchorFret).toBe(4)
    for (const p of positions) {
      for (const c of p.left) {
        expect(c.fret).toBeGreaterThanOrEqual(p.anchorFret)
        expect(c.fret).toBeLessThanOrEqual(p.anchorFret + 3)
      }
      expect(new Set(p.left.map((c) => [c.fret, c.string].join('/'))).size).toBe(4)
    }
  })
  it.each([
    [3, 5],
    [5, 3],
  ])('prefiere 1 y 3 en el intervalo simple %i–%i', (a, b) => {
    const song = score(
      ...[a, b].map((fret, i) => ({ id: String(i), beat: i, duration: 1, notes: [{ string: 1 as const, fret }] })),
    )
    expect(suggestFingering(song).measures[0].events.map((e) => e.notes[0].finger)).toEqual([a - 2, b - 2])
    expect(solveHandPoses(song).map((p) => p.anchorFret)).toEqual([3, 3])
  })
})
