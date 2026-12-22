import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ListMusic, Maximize, Minimize, Minus, Plus } from 'lucide-react'
import { useFrame, type Player } from '../hooks/usePlayer'
import { useSize } from '../hooks/useSize'
import { STRINGS, type Note, type SongEvent } from '../types/song'
import { barreName } from '../music/fingering'
import { dynamicName } from '../music/expression'
import { barAt, beatAtTick, tickAtBeat, type Loop } from '../music/timeline'
import { beatX, layoutAt, layoutScore, type BarLayout } from '../music/layout'
import type { Piece } from '../storage/library'
import { Tool } from './ui'

type Props = {
  piece: Piece; player: Player; zoom: number; setZoom: (n: number) => void
  focusMode: boolean; toggleFocus: () => void
  onNote: (event: SongEvent, index: number) => void
  review: () => void
}

function staffSize(h: number) {
  const top = Math.min(65, Math.max(39, h * 0.242))
  const gap = Math.min(31, (h - top - (h < 190 ? 41 : 52)) / 5)
  return { top, gap, base: top + gap * 5 }
}
const short = (duration: number) => duration <= 0.75
const triple = (duration: number) => Math.abs(duration - 1 / 3) < 0.001
const dotted = (duration: number) => duration === 0.75 || duration === 1.5
const markers: Record<NonNullable<Note['technique']>, string> = {
  normal: '', hammer: 'h', pull: 'p', harmonic: 'arm.', slide: '/', vibrato: '~', muted: '',
}
const noteColor = '#e3e4e6'
const accent = '#ffb463'

function Rhythm({ layout, base, compact }: { layout: BarLayout; base: number; compact: boolean }) {
  const { bar, positions } = layout
  const events = bar.measure.events
  const grouping = bar.signature.endsWith('/8') && bar.beats % 1.5 === 0 ? 1.5 : 1
  const connects = (j: number, level: number) => {
    const a = events[j], b = events[j + 1]
    if (!a?.notes.length || !b?.notes.length || !short(a.duration) || !short(b.duration)) return false
    return Math.floor((a.beat + 0.0005) / grouping) === Math.floor((b.beat + 0.0005) / grouping)
      && (level === 1 || (a.duration <= 0.25 && b.duration <= 0.25))
  }
  return <g className="rhythm" stroke="#a6a9af" fill="none">
    {events.map((e, j) => {
      if (!e.notes.length || e.duration >= 4) return null
      const x = positions[j]
      const y = base + (compact ? 20 : 27) - (e.duration >= 2 ? 5 : 0)
      return <g key={e.id}>
        <path d={`M${x} ${base + (compact ? 9 : 11)} V${y}`} strokeWidth="1.45"/>
        {short(e.duration) && (e.duration <= 0.25 ? [1, 2] : [1]).map(level => {
          const yy = y - (level - 1) * 5
          const next = connects(j, level)
          if (!next && connects(j - 1, level)) return null
          return <path key={level} strokeWidth={next ? 3.1 : 2.2}
            d={`M${x - 0.65} ${yy - 1} ` + (next ? 'H' + (positions[j + 1] + 0.65) : 'q 6 -2 7 -8')}/>
        })}
        {dotted(e.duration) && <circle cx={x + 6} cy={base + (compact ? 11 : 16)} r="1.65" fill="#a6a9af" stroke="none"/>}
        {triple(e.duration) && triple(events[j - 1]?.duration) && triple(events[j + 1]?.duration)
          && <text x={x} y={y + 11} fill="#c9cace" stroke="none" fontSize={11}>3</text>}
      </g>
    })}
  </g>
}

function Symbols({ event: e, x, top, base, compact, previous }: { compact: boolean; event: SongEvent; x: number; top: number; base: number; previous?: SongEvent }) {
  const barre = e.barres?.find(b => !previous?.barres?.some(prev => barreName(prev) === barreName(b)))
  const fingers = [...new Set(e.notes.filter(n => !n.grace).sort((a, b) => b.string - a.string).map(n => n.rightHand))].join('')
  const dynamic = dynamicName(e.notes.find(n => n.velocity !== undefined)?.velocity ?? e.velocity)
  const showDynamic = !previous || !previous.notes.length || dynamicName(previous.notes.find(n => n.velocity !== undefined)?.velocity ?? previous.velocity) !== dynamic
  const y = top - (compact ? 14 : 19)
  return <g>
    <text className="tab-fingers" x={x} y={y} fill="#c4bdb4">{e.strum ? (e.strum.direction === 'down' ? '↓' : '↑') : fingers}</text>
    {barre && <text className="tab-barre" x={x + 8} y={base + (compact ? 33 : 43)} textAnchor="start">{barreName(barre)}</text>}
    {showDynamic && e.notes.length > 0 && <text className="dynamic" x={x - (barre ? 8 : 0)} y={base + (compact ? 33 : 43)} fill="#cebda9">{dynamic}</text>}
    {(e.accent || e.notes.some(n => n.accent)) && <text x={x + (fingers.length > 1 && !e.strum ? 6 + fingers.length * 5 : 13)} y={y - 1} fontSize="15" fontWeight="700" fill={accent}>&gt;</text>}
    {e.arpeggiated && e.notes.length > 1 && <g transform={`translate(${x - 16},${(top + base) / 2})`} fill="none" stroke={accent} strokeWidth="1.45" strokeLinecap="round">
      <path d="M0 19 q-4 -3 0 -6 t0 -6 t0 -6 t0 -6 t0 -6 t0 -6 V-21 M-3 -16 l3 -5 3 5"/>
    </g>}
    {e.fermata && <g aria-label="Calderón 𝄐" transform={`translate(${x + 17},${y + 3})`}>
      <path d="M-8 0 A8 8 0 0 1 8 0 Q0 -11 -8 0" fill={accent}/><circle r="1.9" cy="-1" fill={accent}/>
    </g>}
    {!e.notes.length && <path transform={`translate(${x},${(top + base) / 2})`} d="M-4 -11 L4 -5 -1 0 3 4 Q-6 3 -1 11 Q-10 4 -4 2 L-6 0 -1 -6Z" fill="#dedfe2"/>}
  </g>
}

const Bar = memo(function Bar({ layout, height, loop, ambiguous, previous, last }: {
  layout: BarLayout; height: number; loop: Loop; ambiguous: Set<string>; previous?: SongEvent; last: boolean
}) {
  const { left, width, bar, positions } = layout
  const { measure, index } = bar
  const { top, gap, base } = staffSize(height)
  const inside = loop.enabled && index + 1 >= loop.a && index + 1 <= loop.b
  const a = inside && index + 1 === loop.a, b = inside && index + 1 === loop.b
  const caption = [measure.tempoLabel, measure.tempoBpm ? '♩ = ' + measure.tempoBpm : '', measure.timeSignature].filter(Boolean).join('  ·  ')
  const size = Math.min(21, Math.max(13, gap * 0.94))
  return <svg className="tab-measure" data-measure={index + 1} style={{ left }} width={width} height={height}
    role="group" aria-label={'Compás ' + (index + 1)} textAnchor="middle">
    {inside && <>
      <rect height={height} width={width} fill={accent} opacity=".065"/>
      <path d={`M0 1H${width}`} stroke={accent} strokeWidth="2" />
      {a && <path d={`M1 0V${height}`} stroke={accent} strokeWidth="2" />}
      {b && <path d={`M${width - 1} 0V${height}`} stroke={accent} strokeWidth="2" />}
      {a && <text x="13" y="12" className="loop-mark">A</text>}
      {b && <text x={width - 13} y="12" className="loop-mark">B</text>}
    </>}
    <text x={a ? 32 : 11} y="11" className="bar-id" fill="#a1a4ab">{index + 1}</text>
    {caption && <text className="tab-tempo" x={a ? 54 : 44} y="11" textAnchor="start">{caption}</text>}
    {STRINGS.map(s => <line key={s} x1={0} x2={width} y1={top + (s - 1) * gap} y2={top + (s - 1) * gap} stroke="#565960" strokeWidth="1" />)}
    <path d={`M.75 ${top}V${base}`} stroke="#87898e" strokeWidth="1.5"/>
    {last && <path stroke="#97989d" strokeWidth="1.5" d={`M${width - 5} ${top}V${base}M${width - 1} ${top}V${base}`}/>}
    <Rhythm layout={layout} base={base} compact={height < 190} />
    {measure.events.map((event, i) => {
      const x = positions[i]
      const prev = i > 0 ? measure.events[i - 1] : previous
      const right = positions[i + 1] ?? width
      const advance = right - x
      const start = i ? (positions[i - 1] + x) / 2 : 0
      return <g key={event.id} data-event={event.id} data-local={i} className="tab-event"
        role="button" tabIndex={-1}
        aria-label={`Compás ${index + 1}, evento ${i + 1}, ${event.notes.length ? event.notes.map(n => 'cuerda ' + n.string + ' traste ' + n.fret).join(', ') : 'silencio'}`}>
        <rect className="event-target" x={start} y={top - 31} width={Math.max(1, (i + 1 === measure.events.length ? width : x + advance / 2) - start)}
          height={height - top + 31} rx="4" fill="transparent" />
        <Symbols event={event} x={x} top={top} base={base} compact={height < 190} previous={prev}/>
        {ambiguous.has(event.id) && <g className="uncertain" transform={`translate(${x},${base + 9})`}>
          <title>Ritmo por revisar</title><path d="M0 -3 l3 3 -3 3 -3 -3Z" fill="#fbb04f" />
        </g>}
        {event.notes.map((n, j) => {
          const y = top + (n.string - 1) * gap
          const xx = x - (n.grace ? 15 : 0)
          const value = n.technique === 'muted' ? 'x' : n.fret
          const technique = n.technique === 'slide' && (prev?.notes.find(p => p.string === n.string)?.fret ?? 0) > n.fret ? '\\' : markers[n.technique ?? 'normal']
          const font = n.grace ? size * 0.68 : size
          const w = (n.fret > 9 ? 1.48 : 1.05) * font + 1
          const h = Math.min(font * 1.12, gap - 0.7)
          const raised = n.technique === 'harmonic' || n.technique === 'vibrato'
          return <g key={j} data-note={j} className="tab-number" data-grace={n.grace || undefined}>
            <rect x={xx - w / 2} y={y - h / 2} width={w} height={h} fill={inside ? '#292520' : 'var(--panel)'} rx="4.5"/>
            <text x={xx} y={y + 0.1} fontSize={font} fill={noteColor}>{value}</text>
            {technique && <text x={xx + (raised ? w / 2 + 4 : -(x - (positions[i - 1] ?? x - 32)) / 2)}
              y={y - (raised ? 7 : 5)} className="tab-tech" textAnchor={raised ? 'start' : 'middle'}>{technique}</text>}
          </g>
        })}
      </g>
    })}
  </svg>
})

function Track({ piece, player, zoom, onNote }: Pick<Props, 'piece' | 'player' | 'zoom' | 'onNote'>) {
  const { ref, width, height } = useSize<HTMLDivElement>()
  const { timeline, bar, clock, current, loop } = player
  const { top, gap } = staffSize(height)
  const [count, unit] = bar.signature.split('/')
  // The printed score is in beats. A new practice tempo only changes seconds,
  // so keep the mounted SVGs and their geometry when the slider moves.
  // Depend on the timeline itself: every duration edit produces a new one, and
  // its bar positions must never survive an edit that changed the content.
  const layout = useMemo(() => layoutScore(timeline, zoom, width), [timeline, zoom, width])
  const ambiguous = useMemo(() => new Set(piece.ambiguousIds), [piece.ambiguousIds])
  const track = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const scroll = useRef(0)
  const [range, setRange] = useState([0, 6])
  const windowRef = useRef(range)
  const drag = useRef<{ x: number; scroll: number; moved: boolean } | null>(null)
  const maxScroll = Math.max(0, layout.width - width)
  const move = useCallback((left: number, cursorX: number) => {
    const x = Math.max(0, Math.min(maxScroll, left))
    scroll.current = x
    if (!track.current || !cursor.current) return
    track.current.style.transform = `translate3d(${-x}px,0,0)`
    cursor.current.style.transform = `translate3d(${cursorX - x}px,0,0)`
    const first = layoutAt(layout.bars, x)
    const last = layoutAt(layout.bars, x + width)
    const [lo, hi] = windowRef.current
    const firstNeeded = Math.max(0, first - 2)
    const afterNeeded = Math.min(layout.bars.length, last + 3)
    if (firstNeeded !== lo || afterNeeded !== hi) {
      windowRef.current = [firstNeeded, afterNeeded]
      setRange(windowRef.current)
    }
  }, [maxScroll, layout, width])
  const cursorAt = useCallback((tick: number) => {
    const b = barAt(timeline, tick)
    const l = layout.bars[b.index]
    return l.left + beatX(l, beatAtTick(b, tick))
  }, [layout, timeline])
  const follow = useCallback((tick: number) => {
    const x = cursorAt(tick)
    move(x - width * 0.31, x)
  }, [cursorAt, move, width])
  useFrame(clock, t => { follow(t) })
  useLayoutEffect(() => { follow(clock.tick) }, [follow, clock])

  // A duration edit can make the score narrower. Pull the viewport back inside
  // it so the horizontal drag keeps working from a valid offset.
  useLayoutEffect(() => {
    if (scroll.current <= maxScroll) return
    move(maxScroll, cursorAt(clock.tick))
  }, [maxScroll, move, cursorAt, clock])

  // The notation is immutable during playback. Only move the cursor and change
  // two attributes, even in bars with dozens of voices and articulations.
  useLayoutEffect(() => {
    const group = track.current?.querySelector<SVGSVGElement>('[data-measure="' + (bar.index + 1) + '"]')
    const event = group?.querySelector<SVGGElement>('[data-local="' + current?.local + '"]')
    group?.setAttribute('data-current', 'true')
    if (event) {
      event.setAttribute('data-active', 'true')
      event.setAttribute('aria-current', 'true')
      event.tabIndex = 0
    }
    return () => {
      group?.removeAttribute('data-current')
      if (event) {
        event.removeAttribute('data-active')
        event.removeAttribute('aria-current')
        event.tabIndex = -1
      }
    }
  }, [bar, current, range, layout])

  function activate(element: Element) {
    const hit = element.closest<SVGGElement>('[data-event]')
    if (!hit) return false
    const index = Number(hit.closest<SVGSVGElement>('[data-measure]')?.dataset.measure) - 1
    const bar = timeline.bars[index]
    const picked = bar?.measure.events.find(ev => ev.id === hit.dataset.event)
    if (!picked) return false
    const note = element.closest<SVGGElement>('[data-note]')
    onNote(picked, Number(note?.dataset.note ?? 0))
    player.seek(tickAtBeat(bar, picked.beat), true)
    return true
  }
  function select(e: MouseEvent<HTMLDivElement>) {
    if (drag.current?.moved) { drag.current = null; return }
    drag.current = null
    if (activate(e.target as Element)) return
    const x = e.clientX - ref.current!.getBoundingClientRect().left + scroll.current
    if (x > layout.width || x < 0) return
    const { bar: tapped, left, inset, unit } = layout.bars[layoutAt(layout.bars, x)]
    const topRow = e.clientY - ref.current!.getBoundingClientRect().top < 25
    const pulse = topRow ? 0 : Math.max(0, Math.min(tapped.beats, (x - left - inset) / unit))
    player.seek(tickAtBeat(tapped, pulse), player.stepMode)
  }
  return <div className="score">
    <svg className="tab-tuning" width="66" height={height} textAnchor="middle" aria-label={'Compás ' + bar.signature}>
      {STRINGS.map(s => <text key={s} x="13" y={top + gap * (s - 1)}>{piece.song.tuning[6 - s].slice(0, -1)}</text>)}
      <text className="signature" x="45" y={top + gap * 2.5 - 12}>{count}</text>
      <text className="signature" x="45" y={top + gap * 2.5 + 12}>{unit}</text>
    </svg>
    <div className="track-viewport" ref={ref} onPointerDown={e => {
      if (e.button === 0) drag.current = { x: e.clientX, scroll: scroll.current, moved: false }
    }} onPointerMove={e => {
      const d = drag.current
      if (!d || player.playing) return
      if (Math.abs(e.clientX - d.x) > 5) {
        d.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
        move(d.scroll + d.x - e.clientX, cursorAt(clock.tick))
      }
    }} onPointerCancel={() => { drag.current = null }} onClick={select} onKeyDown={e => {
      if (e.key === 'Enter' && activate(e.target as Element)) e.preventDefault()
    }}
    onWheel={e => {
      if (player.playing || (!e.deltaX && !e.shiftKey)) return
      move(scroll.current + (e.deltaX || e.deltaY), cursorAt(clock.tick))
    }}>
      <div className="playhead" ref={cursor} aria-hidden="true"><span /></div>
      <div className="tab-track" ref={track} style={{ width: layout.width }}>
        {layout.bars.slice(range[0], range[1]).map(l => <Bar key={l.bar.index} layout={l} height={height}
          loop={loop} ambiguous={ambiguous} previous={timeline.events[l.bar.firstEvent - 1]?.event}
          last={l.bar.index === timeline.bars.length - 1} />)}
      </div>
    </div>
  </div>
}

export function Tablature(props: Props) {
  const { player, piece, zoom, setZoom, focusMode, toggleFocus } = props
  const sections = useMemo(() => player.timeline.bars.filter(bar => bar.measure.section), [player.timeline])
  return <section className="panel tab-panel" aria-labelledby="tab-title">
    <header className="panel-top">
      <div className="flex items-center gap-3">
        <h2 id="tab-title"><ListMusic />Tablatura</h2>
        <span className="bar-status">Compás <b>{player.bar.index + 1}</b><span> / {piece.song.measures.length}</span></span>
        {!!piece.ambiguousIds.length && <button className="review-count" title="Revisar ritmo estimado" aria-label="Revisar siguiente ritmo estimado" onClick={props.review}>
          ◆ {piece.ambiguousIds.length}<span>por revisar</span>
        </button>}
      </div>
      <div className="tab-tools flex items-center">
        <Tool label="Alejar tablatura" disabled={zoom <= 60} onClick={() => setZoom(zoom - 10)}><Minus size={16}/></Tool>
        <Tool label="Restablecer zoom" className="zoom-number" onClick={() => setZoom(100)}>{zoom}%</Tool>
        <Tool label="Acercar tablatura" disabled={zoom >= 180} onClick={() => setZoom(zoom + 10)}><Plus size={16}/></Tool>
        <span className="separator"/>
        <Tool label={focusMode ? 'Salir del modo concentración' : 'Modo concentración'} aria-pressed={focusMode} onClick={toggleFocus}>
          {focusMode ? <Minimize size={17}/> : <Maximize size={17}/>}
        </Tool>
      </div>
    </header>
    {!!sections.length && <nav className="section-markers" aria-label="Secciones de la pieza">
      {sections.map(bar => <button key={bar.index} title={'Ir al compás ' + (bar.index + 1)}
        onClick={() => player.seek(bar.tick)}>{bar.measure.section}<small>{bar.index + 1}</small></button>)}
    </nav>}
    <Track {...props}/>
  </section>
}
