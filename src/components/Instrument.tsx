import { memo, useMemo } from 'react'
import { STRINGS, type GuitarString } from '../types/song'
import type { View } from '../storage/library'

const dots = [3, 5, 7, 9, 12, 15, 17, 19]
const frets = Array.from({ length: 19 }, (_, i) => i + 1)

export function geometry(w: number, h: number, view: View, hands = true) {
  const front = view === 'front'
  const narrow = w < 580
  const nut = narrow ? 37 : 57
  const bodyWidth = Math.min(w * (narrow ? (hands ? 0.36 : 0.32) : 0.248), h * 1.65, 390)
  const neck = w - bodyWidth
  const padding = Math.min(32, Math.max(20, h * 0.102))
  const gap = hands ? Math.min(32, (h - padding) / 8.92) : Math.min(32, (h - 25) / 6.45)
  const margin = hands ? (h - padding - gap * 6.44) : 6.5
  const inverted = hands && view === 'tab'
  const center = hands ? (inverted ? margin : padding) + gap * 3.22 : h / 2 + 6
  const first = center - gap * 2.5
  const top = first - gap * 0.72
  const bottom = 2 * center - top
  const r = Math.min(narrow ? 10 : 13.8, gap * 0.5)
  const hole = neck + bodyWidth * 0.465
  const radius = Math.min((hands ? gap * 4.6 : h * 0.625), bodyWidth * 0.47)
  const count = Math.max(4, Math.min(12, Math.floor((neck - nut) / (narrow ? 38 : 68))))
  const space = neck - nut - 3
  const scale = space / (1 - 0.976 ** count)
  const fret = (f: number) => nut + scale * (1 - 0.976 ** f)
  const marker = (f: number) => f <= 0 ? nut - (narrow ? 16 : 21) : (fret(f - 1) + fret(f)) / 2
  const y = (s: GuitarString) => first + (view === 'tab' ? s - 1 : 6 - s) * gap
  return { w, h, nut, neck, gap, center, first, top, bottom, r, hole, radius, count, front, fret, marker, y, narrow, view, margin, inverted }
}

export type Geometry = ReturnType<typeof geometry>

function WoodGrain({ id, dark = false }: { id: string; dark?: boolean }) {
  const grain = useMemo(() => {
    let seed = 839
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    return Array.from({ length: dark ? 150 : 114 }, (_, k) => {
      const x = Math.floor(random() * 50) - 12
      const y = random() * 100
      const end = random() * 450 + 20
      const offset = (random() - 0.5) * (dark ? 6 : 2)
      return <path key={k}
        d={`M${x} ${y} q ${end * 0.4} ${offset} ${end} 0`}
        strokeWidth={random() * (dark ? 1.65 : 0.94) + 0.18} opacity={random() * (dark ? 0.19 : 0.29)}
        stroke={k % 3 === 0 ? (dark ? '#c6835b' : '#ffdf9a') : (dark ? '#080205' : '#813d17')} fill="none" />
    })
  }, [dark])
  return <pattern id={id} width="315" height="100" patternUnits="userSpaceOnUse">{grain}</pattern>
}

function Inlays() {
  return <defs>
    <linearGradient id="spruce" x1="0" x2="0.95" y1="0.45" y2="0.67">
      <stop stopColor="#743715"/><stop offset=".12" stopColor="#ac5625"/><stop offset=".37" stopColor="#cb7736"/>
      <stop offset=".63" stopColor="#e39950"/><stop offset="1" stopColor="#ac5c28"/>
    </linearGradient>
    <linearGradient id="ebony" x2="0" y2="1">
      <stop stopColor="#5b3b2d"/><stop offset=".03" stopColor="#36241e"/>
      <stop offset=".28" stopColor="#483027"/><stop offset=".61" stopColor="#36231d"/>
      <stop offset=".96" stopColor="#291a16"/><stop offset="1" stopColor="#503227"/>
    </linearGradient>
    <linearGradient id="fret-metal">
      <stop stopColor="#574b43"/><stop offset=".33" stopColor="#dac5a7"/><stop offset=".54" stopColor="#bba693"/>
      <stop offset=".8" stopColor="#95857a"/><stop offset="1" stopColor="#332a25"/>
    </linearGradient>
    <linearGradient id="ivory">
      <stop stopColor="#928167"/><stop offset=".22" stopColor="#ede1bd"/><stop offset=".69" stopColor="#fff1d0"/>
      <stop offset="1" stopColor="#ac926f"/>
    </linearGradient>
    <linearGradient id="binding" x2="0" y2="1">
      <stop stopColor="#ffe7c8" stopOpacity=".17"/><stop offset=".35" stopColor="#171413" stopOpacity="0"/>
      <stop offset=".8" stopColor="#171413" stopOpacity=".03"/><stop offset="1" stopOpacity=".25"/>
    </linearGradient>
    <radialGradient id="cavity" cx=".52" cy=".66">
      <stop stopColor="#22150f"/><stop offset=".72" stopColor="#160e0d"/><stop offset="1" stopColor="#080608"/>
    </radialGradient>
    <pattern id="winding" width="2.8" height="4" patternUnits="userSpaceOnUse">
      <rect width="2.8" height="4" fill="#c5b7a4" />
      <path d="M0 4 L1.5 0 M2.8 4 L4.3 0" stroke="#594d3e" strokeWidth=".9"/>
    </pattern>
    <WoodGrain id="board-grain" dark />
    <WoodGrain id="spruce-grain" />
    <g id="mosaic">
      <path d="M-6 -86 L0 -92 L6 -86 L0 -80Z" fill="#e3b477" />
      <path d="M-4.2 -86 L0 -90.5 L4.2 -86 L0 -81.5Z" fill="#451f16"/>
      <path d="M-2.2 -86 L0 -88.3 L2.2 -86 L0 -83.7Z" fill="#d87533"/>
      <path d="M4.8 -91 l2 0 -1 3Z M4.4 -81 l2 0 -1 -3Z" fill="#e2cb8a"/>
      <path d="M-6 -96 l3 3 3 -3 3 3 3 -3 M-5.4 -78 l2.7 2 2.7 -2 2.7 2 2.7 -2" stroke="#2a1310" strokeWidth="1.25" fill="none"/>
    </g>
    <clipPath id="headclip"><rect width="100%" height="100%" rx="8"/></clipPath>
  </defs>
}

const Rosette = memo(function Rosette({ geo: { hole, center, radius } }: { geo: Geometry }) {
  return <g transform={`translate(${hole} ${center}) scale(${radius / 100})`} aria-hidden="true">
    <circle r="100" fill="#301b13" stroke="#654028" strokeWidth=".8"/>
    <circle r="98" fill="none" stroke="#edcb8a" strokeWidth="1.2"/>
    <circle r="95" fill="#c58a49" stroke="#0e0a0a"/>
    <circle r="92" fill="#201715" stroke="#6c371e" strokeWidth="2"/>
    <circle r="80" fill="#c58a49" stroke="#a0653a" strokeWidth="1.2"/>
    {Array.from({ length: 48 }, (_, i) => <use key={i} href="#mosaic" transform={`rotate(${7.5 * i})`} />)}
    <circle r="75" fill="#231812" stroke="#160e0a" strokeWidth="1.9"/>
    <circle r="73" fill="none" stroke="#e8be75" strokeWidth="1.2"/>
    <circle r="70" fill="none" stroke="#ca8244" strokeWidth="1"/>
    <circle r="68" fill="#a05222" stroke="#19110c"/>
    <circle r="66.3" fill="#562d18" stroke="#df9c53" strokeWidth="1.8"/>
    <circle r="65" fill="url(#cavity)" />
    <path d="M-61 25 A66 66 0 0 0 62 24" fill="none" stroke="#eaab65" opacity=".5"/>
  </g>
})

export const Instrument = memo(function Instrument({ geo }: { geo: Geometry }) {
  const { w, h, top, bottom, neck, radius } = geo
  const shape = `M${neck - radius * 0.17},0 L${w},0 V${h} H${neck - radius * 0.17} Q${neck - radius * 1.28},${h / 2} ${neck - radius * 0.17},0Z`
  return <g clipPath="url(#headclip)" aria-hidden="true">
    <Inlays />
    <clipPath id="fret-window"><rect x={geo.nut + 1} y="0" width={neck - geo.nut - 1} height={h} /></clipPath>
    <clipPath id="board-window"><rect x={geo.nut - 7} y={top} width={neck - geo.nut + 7} height={bottom - top} /></clipPath>
    <path d={shape} fill="#26150e" stroke="#060506" strokeWidth="12" />
    <path d={shape} fill="url(#spruce)" stroke="#e7ab65" strokeWidth="3.5"/>
    <path d={shape} fill="url(#spruce-grain)" stroke="#512817" strokeWidth="1.5"/>
    <path d={shape} fill="url(#binding)" />
    <Rosette geo={geo}/>
    <rect x="0" y={top + 4} width={neck + 2} height={bottom - top + 2} fill="#170b08" opacity=".56" rx="3"/>
    <rect x="0" y={top} width={neck} height={bottom - top} rx="3" fill="url(#ebony)" stroke="#130d0c" strokeWidth="2" />
    <rect x="0" y={top} width={neck} height={bottom - top} fill="url(#board-grain)"/>
    <rect x="0" y={top} width={geo.nut - 3} height={bottom - top} fill="#180f0d" opacity=".54"/>
    <path d={`M0 ${top + 0.7} H${neck} M0 ${bottom - 0.7} H${neck}`} stroke="#946e4e" strokeOpacity=".68" />
  </g>
})

export const Frets = memo(function Frets({ geo, shift }: { geo: Geometry; shift: number }) {
  const { top, bottom, fret, marker, center, gap, front, nut, h } = geo
  return <>
    <g clipPath="url(#fret-window)">
      <g className="moving-neck" style={{ transform: `translate3d(${-shift}px,0,0)` }}>
        {frets.map(f => <g key={f}>
          <rect x={fret(f) - 2.2} y={top} width="4.4" height={bottom - top} rx="1" fill="url(#fret-metal)" />
          <text data-fret={f} transform={`translate(${marker(f)} ${geo.inverted ? bottom + 11 : Math.max(top - 12, 10.5)}) scale(${front ? -1 : 1} 1)`}
            className="fret-number" fill={dots.includes(f) ? '#d1cbc2' : '#a09d99'}>{f}</text>
          {dots.includes(f) && (f === 12 ? [-1, 1] : [0]).map(i =>
            <circle key={i} cx={marker(f)} cy={center + gap * i} r={Math.max(2.4, gap * 0.154)} opacity=".77" fill="#e7d9ba" stroke="#ac9877" strokeWidth="0.7" />)}
        </g>)}
      </g>
    </g>
    <rect data-nut={front ? 'right' : 'left'} x={nut - 7} y={top - 1} height={bottom - top + 2} width={shift > 0 ? 4 : 9}
      fill="url(#ivory)" opacity={shift > 0 ? 0.44 : 1} stroke="#473428" rx="1.8" />
    {shift > 0 && <text className="fret-number" fill="#eaba83" transform={`translate(${marker(0)} ${geo.inverted ? bottom + 11 : Math.max(top - 12, 11)}) scale(${front ? -1 : 1} 1)`}>0</text>}
    <path d={`M0 0H${geo.w}V${h}H0Z`} fill="none"/>
  </>
})

export const Strings = memo(function Strings({ geo, tuning }: { geo: Geometry; tuning: string[] }) {
  const { w, y, front, narrow, neck } = geo
  return <g aria-hidden="true">
    {STRINGS.map(s => {
      const row = y(s)
      const thickness = [0, 1.1, 1.45, 1.85, 2, 2.4, 2.85][s]
      return <g key={s} data-string={s} data-y={row}>
        <path d={`M0 ${row + 1.8} H${w}`} stroke="#120903" strokeOpacity=".66" strokeWidth={thickness + 0.8}/>
        <path d={`M0 ${row} H${neck}`} stroke={s > 3 ? 'url(#winding)' : '#eaded0'} opacity={s > 3 ? 1 : 0.76} strokeWidth={thickness} />
        <path className="vibrating" data-vibrate={s} d={`M${neck} ${row} H${w}`} stroke={s > 3 ? 'url(#winding)' : '#f7ecdc'} fill="none" strokeWidth={thickness} opacity={s > 3 ? 1 : 0.85}/>
        <path d={`M0 ${row - thickness * 0.31} H${w}`} stroke="#fff7e4" strokeOpacity=".63" strokeWidth="0.58"/>
        {!narrow && <text transform={`translate(11 ${row + 0.5}) scale(${front ? -1 : 1} 1)`} className="tuning">{tuning[6 - s].slice(0, -1)}</text>}
      </g>
    })}
  </g>
})
