import { songSchema, type Song } from '../types/song'

export function validateSong(value: unknown): Song {
  const parsed = songSchema.safeParse(value)
  if (parsed.success) return parsed.data
  const reasons = parsed.error.issues.slice(0, 4).map(issue => {
    const path = issue.path.map(key => typeof key === 'number' ? '[' + key + ']' : key).join('.').replaceAll('.[', '[')
    const detail = issue.code === 'custom' ? issue.message : 'Valor ausente o fuera del formato esperado.'
    return (path || 'Pieza') + ' · ' + detail
  })
  throw new Error(reasons.join('\n'))
}

export function parseJSON(text: string): unknown {
  const raw = text.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, '')
  let value: unknown
  try { value = JSON.parse(raw) } catch {
    throw new Error('JSON incompleto o mal formado. Revisa las comas, las comillas y las llaves.')
  }
  return value
}

export function readJSON(text: string): Song {
  return validateSong(parseJSON(text))
}
