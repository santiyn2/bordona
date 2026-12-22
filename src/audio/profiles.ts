export const timbres = ['Concierto', 'Dulce', 'Profunda'] as const
export type Timbre = typeof timbres[number]

// Times in seconds, frequencies in Hz, EQ and trim in dB.
// Wet is an additive room send. Sustain scales the naturally decaying PCM.
export const profiles = {
  Concierto: {
    eq: { low: 0, mid: 0, high: -2.2 }, cutoff: 20000, box: 2.6, board: 1.9,
    brightness: 1, attack: 0.002, transient: 1, sustain: 1, release: 0.045,
    wet: 0.24, decay: 0.88, threshold: -10, ratio: 5, trim: 0,
  },
  Dulce: {
    eq: { low: -5, mid: 3.5, high: 3 }, cutoff: 11500, box: 0.8, board: 0.5,
    brightness: 1.65, attack: 0.0035, transient: 0.55, sustain: 1.06, release: 0.06,
    wet: 0.14, decay: 1.05, threshold: -10, ratio: 5, trim: 2.8,
  },
  Profunda: {
    eq: { low: 2.2, mid: -1.6, high: -6 }, cutoff: 3800, box: 5, board: 3.6,
    brightness: 0.87, attack: 0.0025, transient: 0.72, sustain: 1.32, release: 0.09,
    wet: 0.27, decay: 1.12, threshold: -11, ratio: 5, trim: -4.2,
  },
}
export type Profile = typeof profiles[Timbre]

const key = 'bordona.timbre'
export function readTimbre(): Timbre {
  try {
    const value = localStorage.getItem(key)
    return timbres.find(t => t === value) ?? 'Concierto'
  } catch {
    return 'Concierto'
  }
}

export function saveTimbre(value: Timbre) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage may be disabled. The engine keeps the selection for this session.
  }
}
