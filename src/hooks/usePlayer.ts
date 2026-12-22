import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { engine } from '../audio/engine'
import { barAt, buildTimeline, eventAt, loopBounds, stepEvent, wholeSong, type Loop, type TimedEvent, type Timeline } from '../music/timeline'
import type { Piece, Preferences } from '../storage/library'

type Frame = (tick: number, running: boolean) => void
class Playhead {
  tick = 0
  running = false
  private listeners = new Set<Frame>()
  publish(tick: number, running: boolean) {
    this.tick = tick
    this.running = running
    for (const listener of this.listeners) listener(tick, running)
  }
  subscribe(listener: Frame) {
    this.listeners.add(listener)
    listener(this.tick, this.running)
    return () => { this.listeners.delete(listener) }
  }
}

export function useFrame(clock: Playhead, listener: Frame) {
  const callback = useRef(listener)
  useLayoutEffect(() => { callback.current = listener })
  useLayoutEffect(() => clock.subscribe((t, p) => callback.current(t, p)), [clock])
}

function selection(tl: Timeline, tick: number) {
  const bar = barAt(tl, tick)
  const e = eventAt(tl, tick)
  return { bar, e: e?.bar === bar ? e : undefined }
}

export function usePlayer(piece: Piece, prefs: Preferences, onError: (text: string) => void) {
  const { song, speed } = piece
  const timeline = useMemo(() => buildTimeline(song, speed), [song, speed])
  const [clock] = useState(() => new Playhead())
  const [position, setPosition] = useState(() => selection(timeline, 0))
  const [playing, setPlaying] = useState(false)
  const [sounding, setSounding] = useState(false)
  const soundStarted = useRef(false)
  const [stepMode, setStepMode] = useState(false)
  const [loop, setLoop] = useState(() => wholeSong(timeline))
  const [countdown, setCountdown] = useState(0)
  const [pulse, setPulse] = useState(0)
  const before = useRef(timeline)
  const anchor = useRef<{ id: string; listen: boolean } | null>(null)
  const selected = useRef(position)
  const running = useRef(false)
  const lastCount = useRef(0)
  const onFailure = useCallback(() => {
    running.current = false
    engine.stop()
    setPlaying(false)
    onError('No se pudo iniciar el audio. Comprueba el permiso de sonido de esta página.')
  }, [onError])

  const sync = useCallback((tick: number) => {
    const t = Math.max(0, Math.min(timeline.totalTicks, tick))
    clock.publish(t, running.current)
    const current = selection(timeline, t + 0.001)
    if (current.e !== selected.current.e || current.bar !== selected.current.bar) {
      selected.current = current
      setPosition(current)
    }
    if (engine.sounding !== soundStarted.current) {
      soundStarted.current = engine.sounding
      setSounding(engine.sounding)
    }
    if (engine.countdown !== lastCount.current) {
      lastCount.current = engine.countdown
      setCountdown(lastCount.current)
    }
  }, [timeline, clock])

  const startAt = useCallback((tick: number, countIn = false, range = loop) => {
    const { start, end } = loopBounds(timeline, range)
    const t = tick < start || tick >= end - 0.5 ? start : Math.round(tick)
    running.current = true
    setStepMode(false)
    setPlaying(true)
    void engine.play({ song, timeline, tick: t, loop: range, countIn }).catch(onFailure)
    sync(t)
  }, [loop, timeline, song, sync, onFailure])

  function pause(reset = false) {
    const t = reset ? loopBounds(timeline, loop).start : clock.tick
    running.current = false
    engine.stop()
    setPlaying(false)
    sync(t)
  }

  function toggle() {
    if (running.current) pause()
    else startAt(clock.tick, prefs.countIn)
  }

  const seek = useCallback((tick: number, audition = false) => {
    const { start, end } = loopBounds(timeline, loop)
    const t = Math.max(0, Math.min(tick, timeline.totalTicks))
    const outside = loop.enabled && (t < start || t >= end)
    const range = outside ? { ...loop, enabled: false } : loop
    if (outside) setLoop(range)
    if (running.current) startAt(t, false, range)
    else {
      engine.stop()
      sync(t)
      const e = selection(timeline, t).e
      if (audition && e) {
        void engine.preview(song, e).catch(onFailure)
        setPulse(p => p + 1)
      }
    }
  }, [song, timeline, loop, sync, startAt, onFailure])

  function setRange(range: Loop) {
    setLoop(range)
    const { start, end } = loopBounds(timeline, range)
    const t = clock.tick < start || clock.tick >= end ? start : clock.tick
    if (running.current) startAt(t, false, range)
    else sync(t)
  }

  function step(direction: 1 | -1) {
    if (running.current) pause()
    const e = stepEvent(timeline, clock.tick, direction, loop)
    if (!e) return
    if (direction === -1 || e.tick < clock.tick) engine.stop()
    setStepMode(true)
    sync(e.tick)
    setPulse(p => p + 1)
    void engine.preview(song, e).catch(onFailure)
  }

  function toggleSteps() {
    pause()
    if (!stepMode && position.e) seek(position.e.tick, true)
    setStepMode(!stepMode)
  }

  function afterEdit(id: string | undefined, listen = false) {
    anchor.current = id ? { id, listen } : null
  }

  useLayoutEffect(() => {
    engine.metronome = prefs.metronome
    engine.setVolume(prefs.volume)
    engine.setAudioPreference(prefs.audio)
  }, [prefs.metronome, prefs.volume, prefs.audio])

  useLayoutEffect(() => {
    if (timeline === before.current) return
    const prior = before.current
    before.current = timeline
    const range = loop.b > timeline.bars.length || (!loop.enabled && loop.b === prior.bars.length)
      ? wholeSong(timeline) : loop
    if (range !== loop) setLoop(range)
    const change = anchor.current
    const event = change ? timeline.events.find(e => e.event.id === change.id) : undefined
    const tick = event?.tick ?? Math.min(timeline.totalTicks, clock.tick)
    anchor.current = null
    if (running.current && prior.speed !== timeline.speed && !change && engine.retime(timeline)) {
      sync(engine.position())
    } else if (running.current) startAt(tick, false, range)
    else {
      if (change?.listen && event && event.event !== selected.current.e?.event) {
        engine.stop()
        void engine.preview(song, event).catch(onFailure)
        setPulse(p => p + 1)
      }
      sync(tick)
    }
  }, [timeline, clock, loop, startAt, sync, song, onFailure])

  useLayoutEffect(() => {
    if (!playing) return
    let id: number
    function frame() {
      if (!running.current) return
      if (engine.ended) {
        engine.stop()
        running.current = false
        setPlaying(false)
        sync(timeline.totalTicks)
        return
      }
      sync(engine.position())
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [playing, timeline, sync])

  useLayoutEffect(() => () => engine.stop(), [])

  const current = position.e
  const upcoming = current ? timeline.events[current.index + 1] : timeline.events[position.bar.firstEvent]
  const next: TimedEvent | undefined = loop.enabled && (!upcoming || upcoming.bar.index >= loop.b)
    ? timeline.events[timeline.bars[loop.a - 1]?.firstEvent] : upcoming

  return {
    timeline, clock, loop, setRange, playing, sounding, countdown, current, bar: position.bar, next,
    pulse, stepMode, step, toggleSteps, toggle, pause, seek, afterEdit,
    restart: () => startAt(loopBounds(timeline, loop).start, prefs.countIn),
  }
}

export type Player = ReturnType<typeof usePlayer>
