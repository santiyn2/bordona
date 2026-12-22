import { z } from 'zod'

export const STANDARD_TUNING: [string, string, string, string, string, string] =
  ['E2', 'A2', 'D3', 'G3', 'B3', 'E4']
export const STRINGS = [1, 2, 3, 4, 5, 6] as const
export const FINGERS = [0, 1, 2, 3, 4] as const
export const RIGHT_HAND = ['p', 'i', 'm', 'a', 'ñ'] as const
export const TECHNIQUES = ['normal', 'hammer', 'pull', 'slide', 'vibrato', 'harmonic', 'muted'] as const
export const DURATIONS = [4, 2, 1.5, 1, 0.75, 0.5, 0.3333, 0.25] as const

const stringNumber = z.literal(STRINGS)
const velocity = z.number().min(0.1).max(1)
const identifier = z.string().trim().min(1)
const tempo = z.number().positive().max(600)
export const signatureSchema = z.string().regex(/^([1-9]|[1-9]\d)\/(1|2|4|8|16|32)$/)
const pitch = z.string().regex(/^[A-Ga-g][#b♯♭]?[0-8]$/)
const fret = z.number().int().min(0).max(19)

export const noteSchema = z.object({
  string: stringNumber,
  fret,
  finger: z.literal(FINGERS).optional(),
  rightHand: z.enum(RIGHT_HAND).optional(),
  stroke: z.enum(['tirando', 'apoyando']).optional(),
  technique: z.enum(TECHNIQUES).optional(),
  velocity: velocity.optional(),
  accent: z.boolean().optional(),
  grace: z.boolean().optional(),
  letRing: z.boolean().optional(),
  autoFinger: z.boolean().optional(),
})

export const barreSchema = z.object({
  fret: fret.min(1),
  fromString: stringNumber,
  toString: stringNumber,
  type: z.enum(['full', 'half']),
  finger: z.literal(1).optional(),
})

export const eventSchema = z.object({
  id: identifier,
  beat: z.number().nonnegative(),
  duration: z.number().positive(),
  velocity: velocity.default(0.75),
  accent: z.boolean().optional(),
  arpeggiated: z.boolean().optional(),
  strum: z.object({
    direction: z.enum(['down', 'up']),
    spreadMs: z.number().nonnegative().optional(),
  }).optional(),
  letRing: z.boolean().optional(),
  fermata: z.boolean().optional(),
  muteStrings: z.array(stringNumber).optional(),
  barres: z.array(barreSchema).optional(),
  notes: z.array(noteSchema),
})

export const measureSchema = z.object({
  index: z.number().int().nonnegative(),
  timeSignature: signatureSchema.optional(),
  tempoBpm: tempo.optional(),
  section: z.string().trim().optional(),
  tempoLabel: z.string().optional(),
  events: z.array(eventSchema),
})

export function beatsPerMeasure(signature: string): number {
  const [count, unit] = signature.split('/').map(Number)
  return count * 4 / unit
}

export const songSchema = z.object({
  id: identifier,
  title: identifier,
  composer: z.string().optional(),
  bpm: tempo,
  timeSignature: signatureSchema,
  tuning: z.tuple([pitch, pitch, pitch, pitch, pitch, pitch]).default(STANDARD_TUNING),
  capo: fret.optional(),
  source: z.enum(['json', 'ascii', 'demo']),
  measures: z.array(measureSchema).min(1, 'Falta al menos un compás.'),
}).superRefine((song, ctx) => {
  const ids = new Set<string>()
  let signature = song.timeSignature
  song.measures.forEach((measure, m) => {
    signature = measure.timeSignature ?? signature
    for (const [j, e] of measure.events.entries()) {
      const path = ['measures', m, 'events', j]
      if (ids.has(e.id)) ctx.addIssue({ code: 'custom', path: [...path, 'id'], message: 'Identificador de evento repetido.' })
      ids.add(e.id)
      if (e.beat >= beatsPerMeasure(signature)) {
        ctx.addIssue({ code: 'custom', path: [...path, 'beat'], message: 'El pulso está fuera del compás ' + signature + '.' })
      }
    }
  })
}).transform(song => {
  for (const m of song.measures) m.events.sort((a, b) => a.beat - b.beat)
  return song
})

export type GuitarString = (typeof STRINGS)[number]
export type Finger = (typeof FINGERS)[number]
export type RightHand = (typeof RIGHT_HAND)[number]
export type Tuning = typeof STANDARD_TUNING
export type Note = z.infer<typeof noteSchema>
export type Barre = z.infer<typeof barreSchema>
export type SongEvent = z.input<typeof eventSchema>
export type Measure = z.input<typeof measureSchema>
export type Song = Omit<z.output<typeof songSchema>, 'measures'> & { measures: Measure[] }
export type SongInput = z.input<typeof songSchema>
