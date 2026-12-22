// Karplus–Strong with a first-order all-pass fractional delay. The all-pass
// corrects tuning without the extra loss of a linear interpolator on high notes.
export function pluckWave(frequency: number, bass: boolean, rate = 24000) {
  const period = Math.max(2.5, rate / frequency)
  const omega = 2 * Math.PI / period
  const seconds = bass ? 5.1 : Math.max(2.35, 4.1 - frequency / 650)
  const result = new Float32Array(Math.round(rate * seconds))
  // Calibrate decay of the fundamental to -60 dB. Higher partials lose
  // energy faster in the two-tap low-pass filter on each round trip.
  const decay = Math.exp(-Math.log(1000) / (seconds * frequency))
  const loss = Math.min(bass ? 0.23 : 0.35, 0.68 * (1 - decay) / (1 - Math.cos(omega)))
  const re = 1 - loss + loss * Math.cos(omega)
  const im = loss * Math.sin(omega)
  const feedback = decay / Math.hypot(re, im)
  const delay = period - Math.atan2(im, re) / omega
  const integer = Math.floor(delay)
  const d = Math.tan(omega * (delay - integer) / 2) / Math.tan(omega / 2)
  const allPass = (1 - d) / (1 + d)
  const size = integer + 1
  const seed = new Float32Array(size)
  let random = Math.round(frequency * 917) ^ (bass ? 0x45231 : 0x9273)
  let average = 0
  for (let i = 0; i < size; i++) {
    random = (Math.imul(1664525, random) + 1013904223) | 0
    const phase = (i / period) * Math.PI * 2
    const noise = (random / 2147483648) * (bass ? 0.34 : 0.21)
    seed[i] = 0.53 * Math.sin(phase) + 0.245 * Math.sin(phase * 2) +
      0.11 * Math.sin(phase * 3) + 0.074 * Math.sin(phase * 4) + 0.046 * Math.sin(phase * 5) + noise
    average += seed[i] / size
  }
  for (let i = 0; i < size; i++) result[i] = seed[i] - average
  let previous = result[0]
  for (let i = size; i < result.length; i++) {
    const a = i - integer
    const corrected = allPass * (result[a] - previous) + result[a - 1]
    result[i] = feedback * (corrected * (1 - loss) + previous * loss)
    previous = corrected
  }
  return result
}

export function harmonicWave(frequency: number, rate = 24000) {
  const result = new Float32Array(rate * 4)
  const phase = 2 * Math.PI * frequency / rate
  for (let i = 0; i < result.length; i++) {
    const t = i / rate
    const x = phase * i
    const envelope = (1 - Math.exp(-140 * t)) * Math.exp(-1.84 * t)
    result[i] = envelope * (0.51 * Math.sin(x) + Math.exp(-2.8 * t) * (0.112 * Math.sin(2 * x) + 0.047 * Math.sin(3 * x)))
  }
  return result
}
