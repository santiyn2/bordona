import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Check, ChevronDown, Eye, EyeOff, Hand, Guitar as GuitarIcon } from 'lucide-react'
import type { Player } from '../hooks/usePlayer'
import { useSize } from '../hooks/useSize'
import { VIEWS, type Preferences, type View } from '../storage/library'
import { STRINGS, type Note, type Song, type SongEvent } from '../types/song'
import { barreName, fingerColors, onBarre } from '../music/fingering'
import { planAttacks } from '../music/expression'
import { secondsAt } from '../music/timeline'
import { Frets, geometry, Instrument, Strings, type Geometry } from './Instrument'
import { Popover, Tool } from './ui'
const StudioView = lazy(() => import('./studio/StudioView'))
import './guitar.css'

type Props = {
  song: Song
  player: Player
  prefs: Preferences
  configure: (change: Partial<Preferences>) => void
}
const fingerNames = ['Índice', 'Medio', 'Anular', 'Meñique']
const sign = (g: Geometry) => (g.front ? -1 : 1)
const at = (x: number, y: number, g: Geometry) => `translate(${x},${y}) scale(${sign(g)},1)`

function fretsIn(e?: SongEvent) {
  return [...(e?.notes.map((n) => n.fret).filter((f) => f > 0) ?? []), ...(e?.barres?.map((b) => b.fret) ?? [])]
}

function fingerWindow(e: SongEvent | undefined, next: SongEvent | undefined, g: Geometry, anchor?: number) {
  const fretted = fretsIn(e)
  if (anchor) fretted.push(anchor, anchor + 3)
  const combined = fretted.concat(fretsIn(next))
  // Include the next shape early if doing so keeps the entire active shape
  // inside the window. A pedal on an open string does not anchor the camera.
  const visible = Math.max(...combined) - Math.min(...combined) < g.count ? combined : fretted
  const first = Math.min(...visible)
  const last = Math.max(0, ...visible)
  if (last <= g.count) return 0
  const target = Math.min(19, last + (g.count >= 8 ? 4 : 1))
  const maxShift = g.fret(first - 1) - g.nut
  return Math.max(0, Math.round(Math.min(maxShift, g.fret(target) - g.neck + 3)))
}

function LeftMarkers({ g, e, ghost, open }: { g: Geometry; e: SongEvent; ghost?: boolean; open?: boolean }) {
  const { r, marker, y } = g
  const barres = e.barres ?? []
  return (
    <g className={ghost ? 'ghost-hand' : 'left-hand'} data-hand={ghost ? 'next-left' : open ? 'open' : 'left'}>
      {!open &&
        barres.map((b, i) => {
          const x = marker(b.fret)
          const lo = Math.min(y(b.fromString), y(b.toString))
          const hi = Math.max(y(b.fromString), y(b.toString))
          const color = fingerColors[1]
          const guessed = e.notes.some((n) => n.autoFinger && n.fret === b.fret)
          return (
            <g key={i} data-barre={barreName(b)}>
              <rect
                x={x - r}
                y={lo - r}
                width={r * 2}
                height={hi - lo + 2 * r}
                rx={r}
                fill={ghost ? '#32251f' : color}
                stroke={ghost ? color : '#150f0b'}
                strokeWidth="2"
                strokeDasharray={ghost || guessed ? '3 3' : undefined}
              />
              <g transform={at(x, (lo + hi) / 2, g)}>
                <text
                  className="finger-text"
                  fill={ghost ? color : '#2c1b09'}
                  style={{ fontSize: r * 1.06 }}
                  transform="rotate(-90)"
                >
                  {barreName(b)}
                </text>
              </g>
            </g>
          )
        })}
      {e.notes
        .filter((n) => !n.fret === !!open && !onBarre(n, barres))
        .map((n, i) => {
          const color = fingerColors[n.finger ?? 0]
          const arm = n.technique === 'harmonic'
          const x = marker(n.fret)
          const size = r * (n.grace ? 0.74 : !n.fret ? 0.8 : 1)
          const outline = ghost || n.fret === 0 || arm
          return (
            <g key={i} transform={at(x, y(n.string), g)} data-left={n.string} data-position={n.fret}>
              {arm ? (
                <rect
                  width={size * 1.6}
                  height={size * 1.6}
                  x={-size * 0.8}
                  y={-size * 0.8}
                  rx="2.5"
                  transform="rotate(45)"
                  fill="#19191b"
                  stroke={color}
                  strokeWidth="2.2"
                  strokeDasharray={ghost ? '3 3' : undefined}
                />
              ) : (
                <circle
                  r={size}
                  fill={outline ? '#211b18' : color}
                  stroke={outline ? color : '#241912'}
                  strokeWidth={outline ? 1.9 : 1.6}
                  strokeDasharray={ghost ? '3 3' : undefined}
                />
              )}
              {n.autoFinger && !ghost && (
                <circle r={size + 1.8} fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="3 3" />
              )}
              <text
                className="finger-text"
                y="0.5"
                fill={outline ? color : '#1c1716'}
                style={{ fontSize: size * 1.18 }}
              >
                {n.technique === 'muted' ? '×' : (n.finger ?? '0')}
              </text>
              {arm && (
                <text
                  x={-(size + 4) * sign(g)}
                  y={4}
                  style={{ textAnchor: g.front ? 'start' : 'end' }}
                  fill={color}
                  className="harmonic-tag"
                >
                  arm.
                </text>
              )}
            </g>
          )
        })}
    </g>
  )
}

const handX: Record<string, number> = { p: -0.34, i: -0.08, m: 0.15, a: 0.36, ñ: 0.48 }
function RightMarkers({ g, e, ghost }: { g: Geometry; e: SongEvent; ghost?: boolean }) {
  const { hole, radius, y, r } = g
  const notes = e.notes.filter(
    (n) => !n.grace || !e.notes.some((other) => !other.grace && other.string === n.string),
  )
  return (
    <g className={ghost ? 'ghost-hand' : 'right-hand'} data-hand={ghost ? 'next-right' : 'right'}>
      {notes.map((n, i) => {
        const id = n.rightHand ?? 'p'
        const x = hole + radius * handX[id] + (ghost ? (g.narrow ? -r * 1.8 : -r * 2.45) : 0)
        const size = r * (0.94 + (n.velocity ?? e.velocity ?? 0.75) * 0.15 + ((n.accent ?? e.accent) ? 0.08 : 0))
        return (
          <g key={id + i} transform={at(x, y(n.string), g)} data-pluck={n.string}>
            <g
              className={ghost ? '' : 'pluck-badge'}
              style={{ '--direction': g.view === 'tab' ? -1 : 1 } as CSSProperties}
            >
              {n.stroke === 'apoyando' && <circle r={size + 2.6} stroke="#ffc179" strokeWidth="1.35" fill="none" />}
              <circle
                r={size}
                stroke={ghost ? '#f7d9ad' : '#281909'}
                strokeWidth="1.6"
                strokeDasharray={ghost ? '3 3' : undefined}
                fill={ghost ? '#211810' : '#ffbf71'}
              />
              {n.autoFinger && !ghost && (
                <circle r={size + 1.8} fill="none" stroke="#ffd294" strokeWidth="1.5" strokeDasharray="3 3" />
              )}
              <text
                y="-0.2"
                className="finger-text pluck-letter"
                style={{ fontSize: size * 1.24 }}
                fill={ghost ? '#f6d4af' : '#261708'}
              >
                {id}
              </text>
            </g>
          </g>
        )
      })}
      {!ghost && e.strum && (
        <g
          transform={`translate(${g.hole + radius * 0.68} ${g.center}) scale(1 ${(e.strum.direction === 'down') !== (g.view === 'tab') ? 1 : -1})`}
        >
          <path
            className="strum-arrow"
            d={`M0 ${-g.gap * 1.82} v${g.gap * 3.64} m-7 -10 l7 10 7 -10`}
            fill="none"
            stroke="#ffe0a3"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  )
}

function withoutOverlaps(e: SongEvent, current: Note[]) {
  return { ...e, notes: e.notes.filter((n) => !current.some((c) => n.string === c.string && n.fret === c.fret)) }
}

function Drawing({ song, player, prefs }: Omit<Props, 'configure'>) {
  const { width, height, ref } = useSize<HTMLDivElement>()
  const g = useMemo(() => geometry(width, height, prefs.view), [width, height, prefs.view])
  const { current, next, sounding, pulse, countdown, timeline, clock } = player
  const event = current?.event
  const target = event ?? next?.event
  const ghost = prefs.ghosts ? next?.event : undefined
  const shift = fingerWindow(target, ghost, g)
  const offscreen = ghost?.notes.find(
    (n) => n.fret && (g.marker(n.fret) - shift < g.nut || g.marker(n.fret) - shift > g.neck),
  )
  const vibration = useRef(new Map<number, { start: number; energy: number }>())
  const raf = useRef<number>(0)
  const lastPulse = useRef(pulse)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const strings = STRINGS.map((s) => node.querySelector<SVGPathElement>('[data-vibrate="' + s + '"]')!)
    const waves = vibration.current
    const now = performance.now()
    const hit = lastPulse.current !== pulse || sounding
    lastPulse.current = pulse
    if (!hit || countdown > 0) waves.clear()
    for (const s of event?.muteStrings ?? []) waves.delete(s)
    if (event && current && hit && !countdown) {
      const elapsed = sounding ? Math.max(0, secondsAt(timeline, clock.tick) - current.time) : 0
      for (const a of planAttacks(song, event, current.seconds)) {
        const delay = 1000 * (a.offset - elapsed)
        if (delay < -1000) continue
        waves.set(a.note.string, { start: now + delay, energy: 1.7 + a.gain * 3.7 })
        const badge = node.querySelector<SVGGElement>(
          '[data-hand="right"] [data-pluck="' + a.note.string + '"] .pluck-badge',
        )
        if (badge && delay > -235 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const dy = (prefs.view === 'tab' ? -1 : 1) * (a.note.stroke === 'apoyando' ? 5 : 3)
          badge.animate(
            [
              { transform: `translate3d(0,${dy}px,0) scale(1.15)`, filter: 'brightness(1.5)' },
              { transform: 'translate3d(0,0,0) scale(1)', filter: 'brightness(1)' },
            ],
            { duration: 235, delay, easing: 'ease-out' },
          )
        }
      }
    }
    function animate(time: number) {
      for (const s of STRINGS) {
        const wave = waves.get(s)
        const t = wave ? Math.max(0, time - wave.start) : 0
        const amplitude = wave ? wave.energy * Math.exp(-t / 208) * Math.sin(t * (0.066 + s * 0.006)) : 0
        const base = g.y(s)
        strings[s - 1].setAttribute('d', `M${g.neck} ${base} Q${g.hole} ${base + amplitude * 2} ${g.w} ${base}`)
        if (t >= 1000) waves.delete(s)
      }
      if (waves.size) raf.current = requestAnimationFrame(animate)
    }
    animate(now)
    return () => cancelAnimationFrame(raf.current)
  }, [current, event, sounding, pulse, song, g, ref, prefs.view, countdown, timeline, clock])

  return (
    <div ref={ref} className="guitar-art">
      <svg
        className={player.stepMode || !sounding ? 'instrument instant' : 'instrument'}
        role="img"
        aria-label={VIEWS[prefs.view] + ', trastes 0 a 19'}
        data-shift={shift}
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="100%"
      >
        <g transform={g.front ? `translate(${width} 0) scale(-1 1)` : undefined}>
          <Instrument geo={g} />
          <Frets geo={g} shift={shift} />
          <Strings geo={g} tuning={song.tuning} />
          <g clipPath="url(#board-window)">
            <g className="moving-neck" style={{ transform: `translate3d(${-shift}px,0,0)` }}>
              {ghost && <LeftMarkers g={g} e={withoutOverlaps(ghost, event?.notes ?? [])} ghost />}
              {event && <LeftMarkers g={g} e={event} />}
            </g>
          </g>
          {ghost && <LeftMarkers g={g} e={withoutOverlaps(ghost, event?.notes ?? [])} ghost open />}
          {event && <LeftMarkers g={g} e={event} open />}
          {offscreen && (
            <g
              className="edge-ghost"
              transform={at(
                g.marker(offscreen.fret) - shift < g.nut ? g.nut + 17 : g.neck - 17,
                g.y(offscreen.string),
                g,
              )}
            >
              <rect
                x="-14"
                y={-g.r}
                width="28"
                height={g.r * 2}
                rx="6"
                fill="#251913"
                stroke="#f3cb8d"
                strokeDasharray="3 3"
              />
              <text fill="#f3cb8d" fontSize={Math.min(11, g.r * 1.3)}>
                {g.marker(offscreen.fret) - shift < g.nut !== g.front ? '‹' + offscreen.fret : offscreen.fret + '›'}
              </text>
            </g>
          )}
          {ghost && <RightMarkers g={g} e={ghost} ghost />}
          {event && <RightMarkers g={g} e={event} key={event.id} />}
        </g>
      </svg>
    </div>
  )
}

export function Guitar(props: Props) {
  const { prefs, configure } = props
  const [three, setThree] = useState(true)
  const [labels, setLabels] = useState(false)
  const [view, setView] = useState<View>('front')
  const [failed, setFailed] = useState(false)
  return (
    <section className="panel guitar-panel" aria-labelledby="guitar-title">
      <header className="panel-top">
        <h2 id="guitar-title">
          <GuitarIcon />
          Guitarra
        </h2>
        <div className="guitar-key">
          <div className="finger-key">
            {fingerNames.map((name, index) => (
              <span key={name}>
                <b style={{ background: fingerColors[index + 1] }}>{index + 1}</b>
                {name}
              </span>
            ))}
          </div>
          {!three && (
            <Tool
              label={prefs.ghosts ? 'Ocultar siguiente posición' : 'Mostrar siguiente posición'}
              aria-pressed={prefs.ghosts}
              className="ghost-toggle"
              onClick={() => configure({ ghosts: !prefs.ghosts })}
            >
              {prefs.ghosts ? <i /> : <EyeOff size={15} />}
              <span>Siguiente posición</span>
            </Tool>
          )}
        </div>
        <div className="hand-controls">
          {three && (
            <Tool
              label="Etiquetas 1-4 / pima"
              className="labels-toggle"
              aria-pressed={labels}
              onClick={() => setLabels(!labels)}
            >
              <b>1a</b>
              <span>Etiquetas</span>
            </Tool>
          )}
          <Tool
            label={three ? 'Solo puntos (2D)' : 'Manos 3D'}
            className="hand-mode"
            onClick={() => {
              setFailed(false)
              setThree(!three)
            }}
          >
            <Hand size={16} />
            <span>{three ? 'Manos 3D' : 'Solo puntos (2D)'}</span>
          </Tool>
          {failed && <small role="status">WebGL no disponible</small>}
        </div>
        <Popover
          label="Perspectiva de la guitarra"
          className="view-selector"
          button={
            <>
              <Eye size={16} />
              <span>
                {view === 'player'
                  ? 'Vista guitarrista'
                  : view === 'front'
                    ? 'Vista frontal (video)'
                    : 'Vista tablatura'}
              </span>
              <ChevronDown size={15} />
            </>
          }
        >
          {(close) => (
            <div className="view-menu">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => {
                    setView(v)
                    close()
                  }}
                >
                  <span>
                    {v === 'front' ? 'Vista frontal (video)' : VIEWS[v]}
                    <small>
                      {v === 'tab' ? '1.ª aguda' : '6.ª grave'} arriba · cejuela a la{' '}
                      {v === 'front' ? 'derecha' : 'izquierda'}
                    </small>
                  </span>
                  {v === view && <Check size={17} />}
                </button>
              ))}
            </div>
          )}
        </Popover>
      </header>
      {three ? (
        <Suspense fallback={<div className="guitar-art" />}>
          <StudioView
            song={props.song}
            player={props.player}
            view={view}
            labels={labels}
            fallback={() => {
              setFailed(true)
              setThree(false)
            }}
          />
        </Suspense>
      ) : (
        <Drawing song={props.song} player={props.player} prefs={{ ...prefs, view }} />
      )}
    </section>
  )
}
