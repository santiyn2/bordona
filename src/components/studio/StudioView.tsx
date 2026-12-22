import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Frame } from './render.worker'
import { useSize } from '../../hooks/useSize'
import type { Player } from '../../hooks/usePlayer'
import type { View } from '../../storage/library'
import type { Song } from '../../types/song'
import { secondsAt } from '../../music/timeline'
import { restingPose, solveHandPoses } from '../../music/handPose'
import { leftPose, rightPose, project, wire, type RigPose } from '../../music/handPose3D'
import { planAttacks } from '../../music/expression'

type Props = { song: Song; player: Player; view: View; labels: boolean; fallback: () => void }
const rest = restingPose()
function lerpHand(a: RigPose, b: RigPose, k: number) {
  const mix = (v: number[], target: number[]) => {
    for (let j = 0; j < 3; j++) v[j] += (target[j] - v[j]) * k
  }
  mix(a.palm, b.palm)
  a.digits.forEach((d, i) => {
    d.active = b.digits[i].active
    d.flat = b.digits[i].flat
    d.joints.forEach((v, j) => mix(v, b.digits[i].joints[j]))
  })
}

function studio(canvas: HTMLCanvasElement, text: HTMLElement, fallback: () => void) {
  const surface = canvas.transferControlToOffscreen()
  const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  worker.postMessage({ canvas: surface, ratio: Math.min(1.5, window.devicePixelRatio) }, [surface])
  // Keep only the newest pose while the GPU is busy. Neither audio nor the
  // score has to wait for a shadow pass, even with software WebGL.
  let busy = false,
    pending: Frame | undefined
  function send(data: Frame) {
    if (busy) {
      pending = data
      return
    }
    busy = true
    worker.postMessage(data)
  }
  worker.onmessage = ({ data }) => {
    if (data === 'lost') {
      fallback()
      return
    }
    canvas.dataset.anchor = String(data)
    busy = false
    if (pending) {
      send(pending)
      pending = undefined
    }
  }
  worker.onerror = (e) => {
    e.preventDefault()
    fallback()
  }
  const tags = Array.from({ length: 28 }, () => {
    const el = document.createElement('span')
    text.append(el)
    return el
  })
  let prevW = 0,
    prevH = 0,
    frame = 0,
    center = 0,
    oldView: View | undefined
  let left: RigPose,
    right: RigPose,
    lastPulse = 0
  return {
    show(props: Props, w: number, h: number, poses: ReturnType<typeof solveHandPoses>) {
      cancelAnimationFrame(frame)
      const { player, song, labels, view } = props
      const { current, clock, timeline, sounding, stepMode } = player
      const pose = poses[current?.index ?? player.next?.index ?? 0] ?? rest
      const nextLeft = leftPose(pose)
      const split = Math.round(w * 0.335)
      const [sign, up] = project(1, 1, view)
      const changed = prevW !== w || prevH !== h || view !== oldView
      prevW = w
      prevH = h
      oldView = view
      const heights = [
        Math.max(143, Math.min(320, (205 * h) / split)),
        Math.max(135, Math.min(305, (452 * h) / (w - split - 2))),
      ]
      const half = (heights[1] * (w - split - 2)) / h / 2
      const neutral = half >= 219 ? -half + Math.min(76, half * 0.19) : -half + 18
      const track = Math.min(1, Math.max(0, (pose.anchorFret - 7) / 6))
      const focus = half < 213 ? nextLeft.palm[0] : neutral + track * (Math.min(neutral - 72, -308) - neutral)
      const snap = changed || !sounding || stepMode || !left
      const animate = !stepMode && (sounding || player.pulse !== lastPulse)
      lastPulse = player.pulse
      const hits = current && animate ? planAttacks(song, current.event, current.seconds) : []
      const start = performance.now()
      let prior = start,
        previousFocus = NaN
      const locate = (
        index: number,
        panel: number,
        x: number,
        y: number,
        value: string,
        offset: number,
        width: number,
      ) => {
        const tag = tags[index]
        const px = width / 2 + ((x - (panel ? center * sign : 0)) * h) / heights[panel]
        const py = h / 2 - ((y + (panel ? 16 * up : 0)) * h) / heights[panel]
        tag.hidden = px < 10 || px > width - 10 || py < 6 || py > h - 6
        if (!tag.hidden) {
          if (tag.textContent !== value) tag.textContent = value
          tag.style.transform = 'translate3d(' + (px + offset) + 'px,' + py + 'px,0) translate(-50%,-50%)'
        }
      }
      function draw(now: number) {
        const delta = Math.max(0, now - prior)
        prior = now
        const ms =
          current && sounding ? Math.max(0, secondsAt(timeline, clock.tick) - current.time) * 1000 : now - start
        const k = snap || now - start > 112 ? 1 : 1 - Math.exp(-Math.max(6, delta) / 26)
        const nextRight = rightPose(pose, hits, ms, current?.event.strum?.direction)
        if (snap) {
          left = nextLeft
          right = nextRight
          center = focus
        } else {
          lerpHand(left, nextLeft, k)
          lerpHand(right, nextRight, Math.max(0.56, k))
          center += (focus - center) * k
        }
        send({ w, h, split, sign, up, center, left, right, heights, anchor: pose.anchorFret })
        if (previousFocus !== center) {
          previousFocus = center
          for (let i = 1; i <= 19; i++)
            locate(i - 1, 1, (sign * (wire(i) + wire(i - 1))) / 2, up * 41, String(i), split + 2, w - split - 2)
        }
        if (labels) {
          const cos = Math.cos(0.48),
            sin = Math.sin(0.48)
          for (const [i, p] of [left, right].entries())
            p.digits.forEach((d, j) => {
              if (d.id === 'thumb') return
              const [x, y] = d.joints[3]
              locate(
                19 + i * 4 + j,
                1 - i,
                sign * (i ? x * cos - y * sin : x),
                up * (i ? x * sin + y * cos : y),
                d.id,
                i ? 0 : split + 2,
                i ? split : w - split - 2,
              )
            })
        } else for (let i = 19; i < tags.length; i++) tags[i].hidden = true
        if (animate && now - start < 330 && (now - start < 120 || hits.some((a) => ms < 148 + a.offset * 1000)))
          frame = requestAnimationFrame(draw)
      }
      draw(start)
    },
    dispose() {
      cancelAnimationFrame(frame)
      worker.onmessage = null
      worker.onerror = null
      worker.postMessage('dispose')
      window.setTimeout(() => worker.terminate(), 900)
      text.replaceChildren()
    },
  }
}

export default function StudioView(props: Props) {
  const { ref, width, height } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null),
    text = useRef<HTMLDivElement>(null)
  const renderer = useRef<ReturnType<typeof studio> | null>(null)
  const poses = useMemo(() => solveHandPoses(props.song), [props.song])
  const { current, stepMode, sounding, pulse, timeline } = props.player
  useLayoutEffect(() => {
    try {
      renderer.current = studio(canvas.current!, text.current!, props.fallback)
    } catch {
      props.fallback()
    }
    return () => {
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [])
  useLayoutEffect(() => {
    renderer.current?.show(props, width, height, poses)
  }, [width, height, poses, current, timeline, stepMode, sounding, pulse, props.labels, props.view])
  return (
    <div className="guitar-art studio-camera" ref={ref}>
      <canvas ref={canvas} aria-label="Mano derecha sobre la roseta y mano izquierda sobre el mástil" />
      <div className="finger-labels" ref={text} />
    </div>
  )
}
