import type { TimedMeasure, Timeline } from './timeline'

export type BarLayout = { bar: TimedMeasure; left: number; width: number; unit: number; inset: number; positions: number[] }

// A pulse is always drawn inside its own measure. Clamping here keeps a stale
// or out-of-range beat from painting numbers and the playhead over the next
// bar line while the rest of the score reflows.
export const beatX = (layout: BarLayout, beat: number) =>
  Math.min(layout.width, layout.inset + Math.max(0, Math.min(layout.bar.beats, beat)) * layout.unit)

export function layoutScore(timeline: Timeline, zoom: number, viewport: number) {
  const preferred = Math.min(140, Math.max(100, viewport / 11.1)) * zoom / 100
  let left = 0
  const bars: BarLayout[] = timeline.bars.map(bar => {
    const events = bar.measure.events
    const beat = (event: { beat: number }) => Math.max(0, Math.min(bar.beats, event.beat))
    let minBeat = Math.min(bar.beats, 1)
    let unit = Math.max(preferred, 110 / bar.beats)
    events.forEach((e, i) => {
      const gap = (i + 1 < events.length ? beat(events[i + 1]) : bar.beats) - beat(e)
      if (gap <= 0.001) return
      const harmonic = e.notes.some(n => n.technique === 'harmonic')
      const digits = e.notes.some(n => n.fret > 9)
      const required = Math.max(digits ? 35 : 26, harmonic ? 52 : 0, e.notes.length >= 3 ? 44 : 0,
        e.accent || e.fermata ? 35 : 0, e.notes.some(n => n.grace) ? 42 : 0)
      minBeat = Math.min(minBeat, gap)
      unit = Math.max(unit, required / Math.max(0.125, gap))
    })
    const width = Math.round(unit * bar.beats)
    const inset = Math.min(31, Math.max(15, (unit * minBeat) / 2))
    const layout: BarLayout = { bar, left, width, unit, inset, positions: [] }
    layout.positions = events.map(e => beatX(layout, e.beat))
    left += width
    return layout
  })
  return { bars, width: left }
}

export function layoutAt(bars: BarLayout[], x: number) {
  let lo = 0, hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (bars[mid].left + bars[mid].width <= x) lo = mid + 1
    else hi = mid
  }
  return Math.min(lo, bars.length - 1)
}
