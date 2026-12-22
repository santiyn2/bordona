import { z } from 'zod'
import { openDB, type DBSchema } from 'idb'
import { demo } from '../music/demo'
import { validateSong } from '../music/validation'
import type { Song } from '../types/song'
import type { AudioPreference } from '../audio/engine'

export type View = 'player' | 'tab' | 'front'
export const VIEWS: Record<View, string> = {
  player: 'Vista guitarrista (al mirar abajo)',
  tab: 'Vista tablatura',
  front: 'Vista frontal / profesor',
}

export type Piece = {
  song: Song
  ascii?: string
  ambiguousIds: string[]
  updated: number
  speed: number
}

export type Preferences = {
  active: string
  view: View
  zoom: number
  metronome: boolean
  countIn: boolean
  volume: number
  audio: AudioPreference
  ghosts: boolean
}

interface LibraryDB extends DBSchema {
  pieces: { key: string; value: Piece }
  preferences: { key: string; value: Preferences }
}

export const defaults: Preferences = {
  active: demo.id, view: 'player', zoom: 100, metronome: false, countIn: false,
  volume: 0.8, audio: 'auto', ghosts: true,
}

const preferenceSchema = z.object({
  active: z.string(), view: z.enum(['player', 'tab', 'front']), zoom: z.number().min(60).max(180),
  metronome: z.boolean(), countIn: z.boolean(), volume: z.number().min(0).max(1),
  audio: z.enum(['local', 'auto']), ghosts: z.boolean(),
})

export const starter = (): Piece => ({ song: demo, speed: 100, updated: Date.now(), ambiguousIds: [] })

const openLibrary = () => openDB<LibraryDB>('bordona', 1, {
  upgrade(database) {
    database.createObjectStore('pieces')
    database.createObjectStore('preferences')
  },
})
let connection: ReturnType<typeof openLibrary> | undefined
function database() {
  return connection ??= openLibrary().catch(error => {
    connection = undefined
    throw error
  })
}

export const savePiece = async (piece: Piece) => (await database()).put('pieces', piece, piece.song.id)
export const savePreferences = async (prefs: Preferences) => (await database()).put('preferences', prefs, 'main')
export const removePiece = async (id: string) => (await database()).delete('pieces', id)

function decodePiece(value: unknown): Piece {
  if (!value || typeof value !== 'object') throw new Error('Entrada vacía')
  const record = value as Partial<Piece>
  const song = validateSong(record.song ?? value)
  return {
    song,
    ascii: typeof record.ascii === 'string' ? record.ascii : undefined,
    ambiguousIds: Array.isArray(record.ambiguousIds) ? record.ambiguousIds.filter(id => typeof id === 'string') : [],
    speed: typeof record.speed === 'number' && record.speed >= 25 && record.speed <= 150 ? record.speed : 100,
    updated: typeof record.updated === 'number' && Number.isFinite(record.updated) ? record.updated : 0,
  }
}

async function migrateLegacy(db: Awaited<ReturnType<typeof openLibrary>>, warnings: string[]) {
  const keys = Object.keys(localStorage).filter(key => /^bordona[.:_-](library|pieces|songs)$/i.test(key))
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const rows = parsed?.pieces ?? parsed?.songs ?? parsed
      if (!Array.isArray(rows)) throw new Error()
      const invalid: unknown[] = []
      const valid: Piece[] = []
      for (const row of rows) {
        try { valid.push(decodePiece(row)) } catch { invalid.push(row) }
      }
      const tx = db.transaction('pieces', 'readwrite')
      for (const piece of valid) {
        if (piece.song.id !== demo.id && await tx.store.getKey(piece.song.id) === undefined) {
          await tx.store.put(piece, piece.song.id)
        }
      }
      await tx.done
      if (invalid.length) {
        localStorage.setItem(key, JSON.stringify(invalid))
        warnings.push('Algunas piezas antiguas tienen datos inválidos. Se conservaron para su recuperación.')
      } else localStorage.removeItem(key)
    } catch { warnings.push('No se pudo migrar la biblioteca antigua de ' + key + '.') }
  }
}

export async function readLibrary() {
  const db = await database()
  const warnings: string[] = []
  try { await migrateLegacy(db, warnings) } catch { warnings.push('No se pudo consultar el almacenamiento antiguo.') }
  const tx = db.transaction('pieces')
  const [saved, keys, settings] = await Promise.all([
    tx.store.getAll(), tx.store.getAllKeys(), db.get('preferences', 'main'),
  ])
  const pieces: Piece[] = []
  saved.forEach((record, index) => {
    try {
      const piece = decodePiece(record)
      if (piece.song.id !== keys[index]) throw new Error()
      pieces.push(piece)
    } catch { warnings.push('Se omitió la pieza dañada «' + keys[index] + '».') }
  })
  if (!pieces.some(p => p.song.id === demo.id)) pieces.push(starter())
  const parsed = preferenceSchema.safeParse({ ...defaults, ...settings })
  if (!parsed.success) warnings.push('Se restablecieron las preferencias dañadas.')
  const prefs: Preferences = parsed.success ? parsed.data : { ...defaults }
  if (!pieces.some(p => p.song.id === prefs.active)) prefs.active = demo.id
  return { pieces, prefs, warnings }
}

export function exportJSON(song: Song) {
  const blob = new Blob([JSON.stringify(song, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = song.title.replace(/[\\/:*?"<>|]/g, '_') + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1200)
}
