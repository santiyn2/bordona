import { useCallback, useRef, useState, type CSSProperties } from 'react'
import {
  ChevronDown, ChevronUp, Footprints, Gauge, Pause, Play, Repeat2, RotateCcw, SkipBack, SkipForward,
  Square, Volume1, Volume2, VolumeX,
} from 'lucide-react'
import { useFrame, type Player } from '../hooks/usePlayer'
import { loopBounds, secondsAt, tickAtSeconds, wholeSong } from '../music/timeline'
import type { Piece, Preferences } from '../storage/library'
import { NumberField, Popover, Switch, Tool } from './ui'

type Props = {
  player: Player
  piece: Piece
  prefs: Preferences
  configure: (change: Partial<Preferences>) => void
  setSpeed: (v: number) => void
  setBase: (v: number) => void
}

const format = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const round = (n: number) => Math.round(n * 10) / 10
const custom = (percent: number) => ({ '--fill': percent + '%' } as CSSProperties)

function Progress({ player }: { player: Player }) {
  const { timeline, clock, loop } = player
  const elapsed = useRef<HTMLTimeElement>(null)
  const progress = useRef<HTMLInputElement>(null)
  const prev = useRef(-1)
  const { start, end } = loopBounds(timeline, loop)
  const paint = useCallback((tick: number) => {
    const t = secondsAt(timeline, tick)
    if (elapsed.current && prev.current !== Math.floor(t)) {
      elapsed.current.textContent = format(t)
      prev.current = Math.floor(t)
    }
    if (progress.current) {
      progress.current.value = String(t)
      progress.current.style.setProperty('--fill', (t * 100 / timeline.duration) + '%')
    }
  }, [timeline])
  useFrame(clock, paint)
  return <div className="progress-row">
    <time ref={elapsed}>0:00</time>
    <div className="seek-rail">
      {loop.enabled && <span className="loop-rail" style={{
        left: (secondsAt(timeline, start) * 100 / timeline.duration) + '%',
        right: (100 - secondsAt(timeline, end) * 100 / timeline.duration) + '%',
      }}/>}
      <input aria-label="Posición de reproducción" type="range" min={0} max={timeline.duration} step="any"
        defaultValue={0} ref={progress} onChange={e => player.seek(tickAtSeconds(timeline, Number(e.target.value)))}/>
    </div>
    <time>{format(timeline.duration)}</time>
  </div>
}

function TempoControls({ player, piece, setBase, setSpeed }: Props) {
  const { speed, song } = piece
  const effective = round(player.bar.tempo)
  const rate = (speed - 25) * 100 / 125
  return <div className="tempo-controls">
    <div className="tempo-readout">
      <Popover label="Ajustar tempo y velocidad" align="left" above className="bpm-button"
        button={<><Gauge size={18}/><strong>{effective}</strong> BPM <ChevronUp size={13}/></>}>
        {() => <div className="tempo-pop">
          <h3>Tempo de práctica</h3>
          <label>BPM base <NumberField min={1} max={600} value={song.bpm} label="BPM base" onValue={setBase}/></label>
          <label>BPM efectivo <NumberField min={1} max={900} step={0.1} value={effective} label="BPM efectivo"
            onValue={value => setSpeed(Math.max(25, Math.min(150, Math.round(speed * value / player.bar.tempo))))}/></label>
          <label>Velocidad (%) <NumberField min={25} max={150} value={speed} label="Porcentaje de práctica" onValue={setSpeed}/></label>
          <input type="range" aria-label="Velocidad de práctica en el panel" min={25} max={150} value={speed} style={custom(rate)} onChange={e => setSpeed(+e.target.value)}/>
          <div className="choices mt-2">
            {[50, 75, 100].map(v => <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}%</button>)}
          </div>
          <p>Compás {player.bar.index + 1} · {round(player.bar.tempo * 100 / speed)} BPM al 100%</p>
        </div>}
      </Popover>
    </div>
    <div className="speed-control">
      <div>
        <span className="speed-value">{speed}%</span>
        <input aria-label="Velocidad de práctica" type="range" min={25} max={150} value={speed}
          onChange={e => setSpeed(+e.target.value)} style={custom(rate)}/>
      </div>
      <div className="speed-presets">
        {[50, 75, 100].map(n => <button key={n} aria-pressed={speed === n} onClick={() => setSpeed(n)}>{n}%</button>)}
      </div>
    </div>
  </div>
}

function LoopControl({ player }: { player: Player }) {
  const { loop, timeline, setRange } = player
  const max = timeline.bars.length
  const [draft, setDraft] = useState(loop)
  const a = Math.min(draft.a, max), b = Math.min(draft.b, max)
  return <Popover label="Loop A-B" above active={loop.enabled} className="feature-button" align="center"
    button={<><Repeat2 size={22}/><span>{loop.enabled ? 'A ' + loop.a + ' – B ' + loop.b : 'Loop A-B'}</span></>}>
    {close => <div className="loop-pop">
      <h3>Loop A-B</h3>
      <div className="loop-inputs">
        <label>Compás A<NumberField min={1} max={max} label="Compás A" value={a} onValue={v => setDraft({ ...draft, a: v, b: Math.max(v, b) })}/></label>
        <span>→</span>
        <label>Compás B<NumberField min={1} max={max} label="Compás B" value={b} onValue={v => setDraft({ ...draft, a: Math.min(v, a), b: v })}/></label>
      </div>
      <div className="flex gap-2 mt-4">
        <button className="secondary grow" onClick={() => {
          const reset = wholeSong(timeline)
          setRange(reset)
          setDraft(reset)
          close()
        }}>Limpiar</button>
        <button className="primary grow" onClick={() => {
          setRange({ a, b, enabled: true })
          close()
        }}>{loop.enabled ? 'Actualizar' : 'Activar'}</button>
      </div>
    </div>}
  </Popover>
}

function WoodIcon() {
  return <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M13.5 4 13 2H9L4.5 21H20l-2.2-9M6 15h9M11 17 20 4M16.5 7l3.2 2.1"/>
  </svg>
}

function Features({ player, prefs, configure }: Props) {
  return <div className="features">
    <div className="metronome-pair">
      <Tool label="Metrónomo" className="feature-button" aria-pressed={prefs.metronome} onClick={() => configure({ metronome: !prefs.metronome })}>
        <WoodIcon/><span>Metrónomo</span>{prefs.countIn && <b className="count-on">1</b>}
      </Tool>
      <Popover label="Opciones de metrónomo y cuenta previa" align="center" above className="metro-options" button={<ChevronDown size={13}/>}>
        {() => <div className="metro-pop">
          <h3>Metrónomo</h3>
          <Switch label="Marcar los tiempos" on={prefs.metronome} change={() => configure({ metronome: !prefs.metronome })}/>
          <Switch label="Cuenta previa · 1 compás" on={prefs.countIn} change={() => configure({ countIn: !prefs.countIn })}/>
        </div>}
      </Popover>
    </div>
    <LoopControl player={player}/>
    <Tool label="Paso a paso" className="feature-button" aria-pressed={player.stepMode} onClick={player.toggleSteps}>
      <Footprints size={20}/><span>Paso a paso</span>
    </Tool>
    <span className="separator"/>
    <Popover label="Volumen" className="volume-button" above button={prefs.volume > 0.5 ? <Volume2 /> : prefs.volume ? <Volume1 /> : <VolumeX />}>
      {() => <div className="volume-pop">
        <h3>Volumen <span>{Math.round(prefs.volume * 100)}%</span></h3>
        <input type="range" min={0} max={100} aria-label="Volumen de audio" value={Math.round(prefs.volume * 100)}
          style={custom(prefs.volume * 100)} onChange={e => configure({ volume: Number(e.target.value) / 100 })}/>
        <button className="secondary w-full mt-3" onClick={() => configure({ volume: prefs.volume ? 0 : 0.8 })}>{prefs.volume ? 'Silenciar' : 'Activar sonido'}</button>
      </div>}
    </Popover>
  </div>
}

export function Transport(props: Props) {
  const { player } = props
  return <footer className="transport" aria-label="Controles de reproducción">
    <div className="transport-inner">
      <Progress player={player}/>
      <div className="control-grid">
        <TempoControls {...props}/>
        <div className="play-controls">
          <Tool label="Reiniciar" onClick={player.restart}><RotateCcw size={19}/></Tool>
          <Tool label="Evento anterior" onClick={() => player.step(-1)}><SkipBack size={21} fill="currentColor"/></Tool>
          <Tool label={player.playing ? 'Pausar' : 'Reproducir'} onClick={player.toggle} className="play-button" title={player.playing ? 'Pausar (Espacio)' : 'Reproducir (Espacio)'} aria-keyshortcuts="Space">
            {player.countdown > 0 ? <b>{player.countdown}</b> : player.playing
              ? <Pause size={24} fill="currentColor"/> : <Play size={25} fill="currentColor" className="ml-1"/>}
          </Tool>
          <Tool label="Evento siguiente" onClick={() => player.step(1)}><SkipForward size={21} fill="currentColor"/></Tool>
          <Tool label="Detener" onClick={() => player.pause(true)}><Square size={17} fill="currentColor"/></Tool>
        </div>
        <Features {...props}/>
      </div>
    </div>
  </footer>
}
