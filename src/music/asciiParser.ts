import {
  beatsPerMeasure, DURATIONS, type GuitarString, type Note, type Measure, type Song,
} from '../types/song'
import { suggestFingering } from './fingering'
import { validateSong } from './validation'

type Row = { label: string; data: string }
type Column = { x: number; end: number; notes: Note[] }
type Estimate = { duration: number; ambiguous: boolean }
export type ImportOptions = { title?: string; composer?: string; bpm?: number; timeSignature?: string; id?: string }
export type ParsedAscii = { song: Song; ambiguousIds: string[] }

function readRow(line: string): Row | undefined {
  const normalized = line.trim().replace(/[–—−─]/g, '-').replace(/[│┃]/g, '|')
  const match = /^([eEbBgGdDaA](?:[#♯♭])?\d?)?\s*:?[ \t]*([|\-0-9x*<.][|:0-9\-.~=*/\\<>xXhHpPsSvV() \t]*)/.exec(normalized)
  if (!match) return
  const data = match[2].replace(/\t/g, '    ').trimEnd()
  if (data.length < 2 || !/[-|]/.test(data) || (!match[1] && !/--|\|/.test(data))) return
  return { label: match[1]?.[0].toUpperCase() ?? '', data }
}

function splitSystems(text: string) {
  const systems: Row[][] = []
  const buffer: Row[] = []
  for (const line of text.split(/\r?\n/)) {
    const row = readRow(line)
    if (!row) continue
    buffer.push(row)
    if (buffer.length === 6) {
      if (buffer.every((r, i) => !r.label || r.label === 'EBGDAE'[i])) {
        systems.push(buffer.slice())
        buffer.length = 0
      } else buffer.shift()
    }
  }
  if (!systems.length) throw new Error('No encontré seis cuerdas seguidas. Usa el orden e B G D A E, con guiones y trastes.')
  return systems
}

function columns(rows: string[]) {
  const hits: { x: number; end: number; note: Note }[] = []
  rows.forEach((row, index) => {
    let prev = 0
    for (const match of row.matchAll(/<(\d{1,2})>|\*(\d{1,2})\*|\d{1,2}|[xX]/g)) {
      const x = match.index
      const raw = match[0]
      const harmonic = match[1] ?? match[2]
      const muted = /x/i.test(raw)
      const fret = muted ? 0 : Number(harmonic ?? raw)
      if (fret > 19) throw new Error('El traste ' + fret + ' supera el límite de 19 en la cuerda ' + (index + 1) + '.')
      const before = row.slice(prev, x).toLowerCase()
      const technique = harmonic ? 'harmonic' : muted ? 'muted'
        : /h/.test(before) ? 'hammer' : /p/.test(before) ? 'pull'
        : /[s/\\]/.test(before) ? 'slide' : /^[~v]/i.test(row.slice(x + raw.length)) ? 'vibrato' : 'normal'
      prev = x + raw.length
      hits.push({ x, end: prev, note: { string: (index + 1) as GuitarString, fret, technique } })
    }
  })
  hits.sort((a, b) => a.x - b.x || a.note.string - b.note.string)
  const result: Column[] = []
  for (const hit of hits) {
    const last = result.at(-1)
    // Accept both left- and right-aligned two-digit frets and harmonic brackets.
    if (last && hit.x < last.end && !last.notes.some(n => n.string === hit.note.string)) {
      last.notes.push(hit.note)
      last.end = Math.max(last.end, hit.end)
    } else result.push({ x: hit.x, end: hit.end, notes: [hit.note] })
  }
  return result
}

function gaps(cols: number[]) {
  return cols.slice(1).map((x, i) => x - cols[i])
}

export function estimateStep(distances: number[]) {
  const freq = new Map<number, number>()
  for (const d of distances) if (d > 0) freq.set(d, (freq.get(d) ?? 0) + 1)
  const sorted = Array.from(freq.keys()).sort((a, b) => a - b)
  const threshold = Math.max(1, Math.ceil(distances.length * 0.16))
  return sorted.find(d => freq.get(d)! >= threshold) ?? sorted[0] ?? 2
}

const closest = (q: number) => DURATIONS.reduce<number>((prev, d) =>
  Math.abs(d - q) <= Math.abs(prev - q) ? d : prev, 4)

// A twelfth of a quarter represents both triplets and sixteenths exactly.
// For barred input, choose the least distorted combination that fits the bar.
export function estimateRhythm(xs: number[], width: number, step: number, beats?: number): Estimate[] {
  if (!xs.length) return []
  const deltas = gaps(xs)
  const tail = Math.max(1, width - xs.at(-1)!)
  const distances = [...deltas, tail < step * 0.65 ? step : tail]
  const scale = beats ? beats / distances.reduce((s, d) => s + d, 0) : (step === 1 ? 0.25 : 0.5) / step
  const target = distances.map(d => d * scale)
  let values = target.map(closest)
  if (beats && xs.length * 0.25 <= beats && xs.length <= 128) {
    const total = Math.round(beats * 12)
    let states = new Map<number, { cost: number; path: number[] }>([[0, { cost: 0, path: [] }]])
    for (const [i, desired] of target.entries()) {
      const next = new Map<number, { cost: number; path: number[] }>()
      for (const [used, { cost, path }] of states) {
        for (const d of DURATIONS) {
          const t = used + Math.round(d * 12)
          if (t + (xs.length - i - 1) * 3 > total) continue
          const error = Math.log2(d / desired)
          const score = cost + error ** 2 + (d === 0.3333 ? 0.035 : 0)
          if (score < (next.get(t)?.cost ?? Infinity)) next.set(t, { cost: score, path: [...path, d] })
        }
      }
      states = next
    }
    values = states.get(total)?.path ?? values
  }
  return values.map((duration, i) => ({
    duration,
    ambiguous: !beats || xs.length === 1 || Math.abs(duration - target[i]) > duration * 0.17 ||
      (i === xs.length - 1 && (tail < step * 0.65 || tail > step * 1.6)),
  }))
}

export function parseAscii(input: string, options: ImportOptions = {}): ParsedAscii {
  const timeSignature = options.timeSignature ?? '4/4'
  const beats = beatsPerMeasure(timeSignature)
  const measures: Measure[] = []
  const ambiguousIds: string[] = []
  let serial = 0
  const addMeasure = () => {
    const m: Measure = { index: measures.length + 1, events: [] }
    measures.push(m)
    return m
  }
  for (const rows of splitSystems(input)) {
    const split = rows.map(r => r.data.replace(/^\|+:?/, '').replace(/:?\|+$/, '').split(/:?\|+:?/))
    const count = Math.max(...split.map(parts => parts.length))
    const blocks = Array.from({ length: count }, (_, k) => {
      const lines = split.map(parts => parts[k] ?? '')
      return { hits: columns(lines), width: Math.max(...lines.map(l => l.length)) }
    })
    const step = estimateStep(blocks.flatMap(b => gaps(b.hits.map(c => c.x))))
    const enclosed = rows.some(row => /\|$/.test(row.data))
    for (const { hits, width } of blocks) {
      if (!width) continue
      const barred = (count > 1 || enclosed) && hits.length <= Math.floor(beats * 4)
      const rhythm = estimateRhythm(hits.map(c => c.x), width, step, barred ? beats : undefined)
      let measure = addMeasure()
      let tick = 0
      for (const [i, col] of hits.entries()) {
        const { duration, ambiguous } = rhythm[i]
        if (tick >= Math.round(beats * 12)) { measure = addMeasure(); tick = 0 }
        const id = 'tab-' + (++serial)
        measure.events.push({ id, beat: tick / 12, duration, velocity: 0.75, notes: col.notes })
        if (ambiguous || col.end - col.x > step || tick / 12 + duration > beats + 0.001) ambiguousIds.push(id)
        tick += Math.round(duration * 12)
      }
      if (!hits.length) {
        const id = 'silencio-' + measure.index
        measure.events.push({ id, beat: 0, duration: beats, velocity: 0.75, notes: [] })
        ambiguousIds.push(id)
      }
    }
  }
  if (!serial) throw new Error('No se encontraron trastes ni pulsaciones en las seis cuerdas.')
  const song = validateSong({
    id: options.id ?? 'ascii', title: options.title?.trim() || 'Nueva tablatura',
    composer: options.composer, source: 'ascii', bpm: options.bpm ?? 96, timeSignature, measures,
  })
  return { song: suggestFingering(song), ambiguousIds }
}

export function reestimateAscii(ascii: string, previous: Song): ParsedAscii {
  const result = parseAscii(ascii, previous)
  const edits = new Map(previous.measures.flatMap(m => m.events.map(e => [e.id, e] as const)))
  const measures = result.song.measures.map((measure, index) => {
    const old = previous.measures[index]
    return {
      ...measure, section: old?.section, tempoBpm: old?.tempoBpm, tempoLabel: old?.tempoLabel,
      events: measure.events.map(e => ({ ...(edits.get(e.id) ?? e), beat: e.beat, duration: e.duration })),
    }
  })
  return { ...result, song: { ...previous, measures } }
}
