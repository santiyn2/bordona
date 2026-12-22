import { describe, expect, it } from 'vitest'
import { inspectImport } from '../src/music/repairJSON'

const input = {
  title: 'Trémolo', bpm: 96, timeSignature: '4/4',
  measures: [
    { index: 0, events: [
      { beat: 0, duration: 0.334, notes: [] },
      { id: 'm1-e0', beat: 0.333, duration: 0.5, notes: [] },
      { id: 'm1-e0', beat: 0.666, duration: 0.5, notes: [] },
    ] },
    { index: 1 },
  ],
}

describe('revisión de importación', () => {
  it('reserva ids existentes y conserva silencios y solapamientos musicales', () => {
    const review = inspectImport(JSON.stringify(input))
    expect(review.error).toBeTruthy()
    const checked = inspectImport(review.repair!.text)
    expect(checked.repair).toBeUndefined()
    expect(checked.error).toBe('')
    expect(checked.song?.id).toBe('tremolo')
    const events = checked.song!.measures[0].events
    expect(events.map(e => e.id)).toEqual(['m1-e0-1', 'm1-e0', 'm1-e2'])
    expect(events.map(e => e.duration)).toEqual([0.333, 0.5, 0.5])
    expect(checked.song!.measures[1].events).toEqual([])
  })
  it('mantiene visibles los errores que requieren intervención', () => {
    const review = inspectImport(JSON.stringify({ ...input, bpm: -1 }))
    expect(inspectImport(review.repair!.text).error).toContain('bpm')
    expect(() => inspectImport('{')).toThrow('JSON incompleto')
  })
})
