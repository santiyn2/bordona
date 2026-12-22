import { profiles, timbres, type Timbre } from './profiles'

function room(context: AudioContext, decay: number) {
  const node = context.createConvolver()
  const response = context.createBuffer(2, Math.floor(context.sampleRate * decay), context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const impulse = response.getChannelData(channel)
    for (let i = 0; i < impulse.length; i++) {
      const t = i / context.sampleRate
      impulse[i] = t < 0.018 ? 0 : (Math.random() * 2 - 1) * Math.exp(-6.512 * t / decay)
    }
  }
  node.buffer = response
  return node
}

export function body(context: AudioContext, master: GainNode, initial: Timbre) {
  function filter(type: BiquadFilterType, frequency: number, q = 1) {
    const node = context.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    return node
  }
  const box = filter('peaking', 138, 1.25)
  const board = filter('peaking', 215, 1.1)
  const low = filter('lowshelf', 250)
  const mid = filter('peaking', 3400, 1.15)
  const high = filter('highshelf', 4100)
  const tone = filter('lowpass', 20000, -3)
  const trim = context.createGain()
  const limiter = context.createDynamicsCompressor()
  limiter.attack.value = 0.004
  limiter.release.value = 0.17
  limiter.knee.value = 8
  box.connect(board).connect(low).connect(mid).connect(high).connect(tone).connect(trim)
  // Web Audio compression adds makeup gain. Reserve headroom for chord attacks.
  const headroom = context.createGain()
  headroom.gain.value = 10 ** (-3.5 / 20) / 2
  // Map ±2 into the shaper's ±1 domain. Stay linear up to 0.84, then
  // round off unusually strong simultaneous attacks below full scale.
  const guard = context.createWaveShaper()
  guard.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 1024
    return Math.abs(x) <= 0.84 ? x : Math.sign(x) * (0.84 + 0.13 * Math.tanh((Math.abs(x) - 0.84) / 0.13))
  })
  trim.connect(limiter).connect(headroom).connect(guard).connect(master)

  // Fade the sends, leaving each previous impulse free to ring out.
  const sends = timbres.map(name => {
    const send = context.createGain()
    trim.connect(send).connect(room(context, profiles[name].decay)).connect(limiter)
    return { name, gain: send.gain }
  })

  function apply(name: Timbre, immediate = false) {
    const p = profiles[name]
    const now = context.currentTime
    const set = (param: AudioParam, value: number) => {
      if (immediate) param.value = value
      else param.setTargetAtTime(value, now, 0.035)
    }
    set(box.gain, p.box)
    set(board.gain, p.board)
    set(low.gain, p.eq.low)
    set(mid.gain, p.eq.mid)
    set(high.gain, p.eq.high)
    set(tone.frequency, Math.min(context.sampleRate * 0.49, p.cutoff))
    set(trim.gain, 10 ** (p.trim / 20))
    set(limiter.threshold, p.threshold)
    set(limiter.ratio, p.ratio)
    for (const send of sends) set(send.gain, send.name === name ? p.wet : 0)
  }
  apply(initial, true)
  return { input: box, apply }
}
