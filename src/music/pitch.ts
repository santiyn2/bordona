import { STANDARD_TUNING, type GuitarString, type Note } from '../types/song'

const classes: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export function pitchToMidi(pitch: string): number {
  const match = /^([a-g])([#b♯♭]?)(-?\d+)$/i.exec(pitch)
  if (!match) throw new Error('Nota no válida: ' + pitch)
  const [, name, accidental, octave] = match
  const offset = !accidental ? 0 : /[#♯]/.test(accidental) ? 1 : -1
  return (Number(octave) + 1) * 12 + classes[name.toUpperCase()] + offset
}

export function harmonicInterval(fret: number) {
  switch (fret) {
    case 5: return 24
    case 7: case 19: return 19
    case 12: return 12
    default: return fret
  }
}

export function stringToMidi(string: GuitarString, fret: number, tuning: readonly string[] = STANDARD_TUNING, capo = 0, harmonic = false): number {
  return pitchToMidi(tuning[6 - string]) + capo + (harmonic ? harmonicInterval(fret) : fret)
}

export function noteToMidi(note: Note, tuning: readonly string[] = STANDARD_TUNING, capo = 0) {
  return stringToMidi(note.string, note.fret, tuning, capo, note.technique === 'harmonic')
}

export const midiToFrequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
export const noteFrequency = (note: Note, tuning: readonly string[] = STANDARD_TUNING, capo = 0) =>
  midiToFrequency(noteToMidi(note, tuning, capo))
