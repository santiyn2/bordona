import { it, expect } from 'vitest'
import { demo } from '../src/music/demo'
import { solveHandPoses } from '../src/music/handPose'
import { leftPose, behind, project, stringY, rightPose } from '../src/music/handPose3D'
import { planAttacks } from '../src/music/expression'
const ps = solveHandPoses(demo)
it('orienta la cejuela a la derecha y la sexta arriba en cámara frontal', () => {
  expect(behind(1)).toBeGreaterThan(behind(12))
  const p = project(behind(4), stringY(6), 'front')
  expect(p[1]).toBeGreaterThan(stringY(1))
  expect(project(...p, 'player')).toEqual([-p[0], p[1]])
  expect(project(...p, 'tab')).toEqual([-p[0], -p[1]])
})
it('aplana el índice en ½C5 sobre G B E', () => {
  const d = leftPose(ps[13]).digits[0]
  expect(d.flat).toBe(true)
  expect(d.joints.slice(1)).toEqual([-25, -15, -5].map((y) => [behind(5), y, d.radius + 0.55]))
})
it('mantiene el contacto del acorde al mover el cuarto dedo', () => {
  const a = leftPose(ps[0]),
    b = leftPose(ps[1])
  for (let i = 0; i < 3; i++) expect(a.digits[i].joints[3]).toEqual(b.digits[i].joints[3])
  expect(a.digits[3].joints[3][2] - b.digits[3].joints[3][2]).toBeCloseTo(8)
})
it('el apoyando no desplaza la muñeca ni los otros dedos', () => {
  const hits = planAttacks(demo, demo.measures[0].events[1], 0.3)
  const a = rightPose(ps[1], hits, 0),
    b = rightPose(ps[1], hits, 74)
  expect(a.palm).toEqual(b.palm)
  expect(a.digits.slice(0, 3)).toEqual(b.digits.slice(0, 3))
  expect(b.digits[3].joints[3][1]).toBe(stringY(2))
})
