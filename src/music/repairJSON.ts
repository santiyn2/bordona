import { parseJSON, validateSong } from './validation'

type Fields = Record<string, unknown>
function object(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function identifier(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function inspectImport(text: string) {
  const value = parseJSON(text)
  let error = ''
  let song
  try { song = validateSong(value) } catch (err) {
    if (!(err instanceof Error)) throw err
    error = err.message
  }
  const summary: string[] = []
  if (object(value)) {
    if (!identifier(value.id)) {
      value.id = identifier(value.title).normalize('NFD').replace(/\p{M}/gu, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || crypto.randomUUID()
      summary.push('Se agregó el id de la pieza')
    }
    if (value.source !== 'json') {
      value.source = 'json'
      summary.push('Se asignó source a json')
    }
    let ids = 0
    let overlaps = 0
    let empty = 0
    const measures: unknown[] = Array.isArray(value.measures) ? value.measures : []
    const reserved = new Set<string>()
    const seen = new Set<string>()
    for (const measure of measures) {
      if (!object(measure) || !Array.isArray(measure.events)) continue
      for (const event of measure.events) if (object(event)) reserved.add(identifier(event.id))
    }
    measures.forEach((measure, bar) => {
      if (!object(measure)) return
      if (measure.events === undefined) {
        measure.events = []
        empty++
      }
      if (!Array.isArray(measure.events)) return
      const timed: { event: Fields; beat: number; duration: number }[] = []
      measure.events.forEach((event: unknown, index: number) => {
        if (!object(event)) return
        const id = identifier(event.id)
        if (!id || seen.has(id)) {
          const base = 'm' + (bar + 1) + '-e' + index
          let candidate = base
          let suffix = 1
          while (reserved.has(candidate)) candidate = base + '-' + suffix++
          event.id = candidate
          reserved.add(candidate)
          ids++
        }
        seen.add(identifier(event.id))
        if (typeof event.beat === 'number' && typeof event.duration === 'number') {
          timed.push({ event, beat: event.beat, duration: event.duration })
        }
      })
      timed.sort((a, b) => a.beat - b.beat)
      for (let i = 1; i < timed.length; i++) {
        const previous = timed[i - 1]
        const distance = timed[i].beat - previous.beat
        const overlap = previous.duration - distance
        if (distance > 0 && overlap > 1e-10 && overlap <= 0.0020000001) {
          previous.event.duration = distance
          overlaps++
        }
      }
    })
    if (ids) summary.push('Identificadores de evento generados: ' + ids)
    if (empty) summary.push('Compases completados como silencios: ' + empty)
    if (overlaps) summary.push('Micro-solapamientos ajustados: ' + overlaps)
  }
  return { song, error, repair: summary.length ? { text: JSON.stringify(value, null, 2), summary: summary.join('. ') + '.' } : undefined }
}
