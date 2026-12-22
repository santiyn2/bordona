import type { HandPose } from './handPose'
import type { Attack } from './expression'
import type { RightHand } from '../types/song'

// Millimetres. The front camera looks down -Z, with the nut at x=0.
export type Vec = [number, number, number]
export type JointChain = [Vec, Vec, Vec, Vec]
export type DigitPose = { id: string; joints: JointChain; radius: number; active: boolean; flat: boolean }
export type RigPose = { palm: Vec; digits: DigitPose[] }
export const wire = (f: number) => (-28 * (1 - 0.971 ** f)) / 0.029
export const behind = (f: number) => wire(f) + Math.min(8, (wire(f - 1) - wire(f)) * 0.36)
export const stringY = (s: number) => (s - 3.5) * 10
export function project(x: number, y: number, view: 'front' | 'tab' | 'player') {
  return [view === 'front' ? x : -x, view === 'tab' ? -y : y] as const
}
export function barreRange(from: number, to: number) {
  return [stringY(Math.min(from, to)), stringY(Math.max(from, to))] as const
}

// Solve the projected two-link triangle up to the distal joint. The terminal
// link comes back towards the string along the surface normal.
function arch(base: Vec, tip: Vec, length: number, bend: number): JointChain {
  const dx = tip[0] - base[0],
    dy = tip[1] - base[1]
  const elevation = Math.min(17, length * 0.184)
  const distal: Vec = [tip[0] + bend, tip[1] - 2, tip[2] + elevation]
  const reach = Math.hypot(dx, dy)
  const lift = Math.sqrt(Math.max(0, (length * 0.39) ** 2 - (reach * 0.48) ** 2))
  const joint: Vec = [base[0] + dx * 0.58 + bend * 0.7, base[1] + dy * 0.59, distal[2] + lift * 0.33]
  return [base, joint, distal, tip]
}

export function leftPose(pose: HandPose): RigPose {
  const center = (behind(pose.anchorFret) + behind(pose.anchorFret + 3)) / 2
  const palm: Vec = [center, -48, 5]
  const digits = pose.left.map((d, i): DigitPose => {
    const radius = [6.85, 7, 6.55, 5.8][i]
    const base: Vec = [center + (1.5 - i) * 16, -44 + [0, 3, 2, -2][i], 14]
    const x = behind(d.fret)
    const z = radius + 0.55 + (d.state === 'idle' ? 8 : 0)
    let joints: JointChain
    if (d.barre) {
      const [lo, hi] = barreRange(d.barre.fromString, d.barre.toString)
      joints = [base, [x, lo, z], [x, (hi + lo) / 2, z], [x, hi, z]]
    } else {
      const paired = pose.left.some((o) => o.finger !== d.finger && o.fret === d.fret && o.string < d.string)
      joints = arch(
        base,
        [x, stringY(d.string) + (d.state === 'idle' ? [0, 7, 5, -2][i] : 0), z],
        [85, 95, 88, 74][i],
        (i < 2 ? 1 : -1) * (paired ? 8 : pose.left.some((o) => o !== d && o.fret === d.fret) ? 7 : 2),
      )
    }
    return { id: String(d.finger), radius, joints, flat: !!d.barre, active: d.state === 'active' }
  })
  digits.push({
    id: 'thumb',
    radius: 8,
    flat: false,
    active: false,
    joints: [
      [center + 26, -44, 1],
      [center + 30, -24, -21],
      [center + 25, 1, -26],
      [center + 22, 19, -23],
    ],
  })
  return { palm, digits }
}

export function rightPose(pose: HandPose, hits: Attack[], ms: number, sweep?: 'down' | 'up'): RigPose {
  const palm: Vec = [-54, 26, 35]
  const bases: Vec[] = [
    [-42, 39, 30],
    [-31, 32, 35],
    [-44, 24, 35],
    [-57, 18, 33],
    [-69, 13, 28],
  ]
  const digits = pose.right.map((d, i): DigitPose => {
    const radius = [7, 6.4, 6.65, 6.2, 5.5][i]
    let x = [32, 11, -3, -18, -34][i]
    const prepared = i === 0 ? Math.max(4, d.string) : [6, 3, 2, 1, 1][i]
    let y = stringY(d.state === 'idle' ? prepared : d.string) - (i === 4 && d.state === 'idle' ? 6 : 0)
    let z = radius + 0.55 + (d.state === 'idle' ? 6 : 0)
    const pulse = stroke(hits, d.finger, ms)
    if (pulse) {
      const { k, hit } = pulse
      if (sweep) {
        x += k * (2 - i) * 4
        y = stringY(hit.note.string) + (sweep === 'down' ? -1 : 1) * k * 18
      } else {
        const rest = hit.note.stroke === 'apoyando'
        y += (i ? 1 : -1) * k * (rest ? 10 : 5)
        x -= k * (rest ? 2 : 7)
        z += k * (rest ? 0 : 9)
      }
    }
    const base = bases[i],
      tip: Vec = [x, y, z]
    const joints: JointChain =
      i === 0
        ? [base, [-14, 39, 30], [x - 12, y + 3, z + 12], tip]
        : [base, [x - 15, y + 27, z + 28], [x - 3, y + 10, z + 16], tip]
    return { id: d.finger, radius, joints, flat: false, active: d.state === 'active' }
  })
  return { palm, digits }
}

function stroke(hits: Attack[], id: RightHand, ms: number) {
  let result
  for (const hit of hits) {
    const t = (ms - hit.offset * 1000) / 148
    if (hit.note.rightHand === id && t >= 0 && t < 1) result = { k: Math.sin(t * Math.PI) ** 0.78, hit }
  }
  return result
}
