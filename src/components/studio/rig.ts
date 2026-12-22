import * as T from 'three'
import { fingerColors } from '../../music/fingering'
import type { RigPose, Vec, DigitPose } from '../../music/handPose3D'

export interface HandRig {
  root: T.Group
  update(pose: RigPose): void
}

const skin = () => new T.MeshStandardMaterial({ color: 0xdf9f7e, roughness: 0.68, vertexColors: true })
const sides = 16
// A continuous skin swept over the joint centres hides capsule seams.
// Parallel transport of the cross section avoids flips during flexion.
function tube(count: number, material: T.Material) {
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(count * sides * 3), 3)
  const indices: number[] = []
  for (let i = 1; i < count; i++)
    for (let j = 0; j < sides; j++) {
      const a = (i - 1) * sides + j,
        b = (i - 1) * sides + ((j + 1) % sides)
      indices.push(a, b, a + sides, b, b + sides, a + sides)
    }
  const colors = new Float32Array(count * sides * 3)
  for (let i = 0; i < count; i++)
    for (let j = 0; j < sides; j++) {
      const digit = count === 21
      const crease = digit && (i === 7 || i === 12)
      const tone = digit ? (i < 4 ? 0.82 : crease ? 0.82 : 1) : i === 3 ? 0.88 : i === 6 ? 1 : 0.95
      const warm = digit && (i > 14 || crease) ? 0.88 : 1
      colors.set([tone, tone * warm, tone * warm], (i * sides + j) * 3)
    }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.setAttribute('position', pos)
  geo.setIndex(indices)
  const mesh = new T.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  function sweep(points: T.Vector3[], radii: number[], depth = radii) {
    const axis = new T.Vector3(),
      normal = new T.Vector3(),
      side = new T.Vector3()
    for (let i = 0; i < count; i++) {
      axis.subVectors(points[Math.min(i + 1, count - 1)], points[Math.max(0, i - 1)]).normalize()
      if (!i) side.set(-axis.y, axis.x, 0).normalize()
      normal.crossVectors(axis, side).normalize()
      side.crossVectors(normal, axis)
      for (let j = 0; j < sides; j++) {
        const t = (j * Math.PI * 2) / sides,
          a = Math.cos(t) * radii[i],
          b = Math.sin(t) * depth[i],
          p = points[i]
        pos.setXYZ(
          i * sides + j,
          p.x + side.x * a + normal.x * b,
          p.y + side.y * a + normal.y * b,
          p.z + side.z * a + normal.z * b,
        )
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
  return { mesh, sweep }
}

function finger(root: T.Group, material: T.Material, d: DigitPose) {
  const radii = [
    0.08, 1.15, 1.39, 1.37, 1.24, 1.17, 1.12, 1.08, 1.11, 1.06, 1, 0.98, 1.01, 0.99, 0.94, 0.92, 0.93, 0.93, 0.75,
    0.46, 0.02,
  ].map((n) => n * d.radius)
  const body = tube(radii.length, material)
  root.add(body.mesh)
  const nailMat = new T.MeshStandardMaterial({ color: 0xeeb6a4, roughness: 0.52 })
  const nail = new T.Mesh(new T.SphereGeometry(1, 12, 8), nailMat)
  const rim = new T.Mesh(
    new T.TorusGeometry(1, 0.137, 6, 24),
    new T.MeshBasicMaterial({ color: fingerColors[Number(d.id)] ?? '#ffd594' }),
  )
  root.add(nail, rim)
  const curve = new T.CatmullRomCurve3(Array.from({ length: 4 }, () => new T.Vector3()))
  const points = radii.map(() => new T.Vector3())
  const delta = new T.Vector3()
  return (pose: DigitPose) => {
    const r = pose.radius
    pose.joints.forEach((p, i) => curve.points[i].fromArray(p))
    for (let i = 0; i <= 17; i++) curve.getPoint(i / 17, points[i])
    delta.subVectors(points[17], points[15]).normalize()
    for (let i = 18; i < 21; i++) points[i].copy(points[17]).addScaledVector(delta, [0.48, 0.76, 0.87][i - 18] * r)
    // Align the fleshy pad, including the rounded cap, with the string.
    if (d.id !== 'thumb') {
      const end = curve.points[3]
      const pad = end.z - r
      for (let i = 15; i < 21; i++) {
        const tangent = delta.subVectors(points[Math.min(i + 1, 20)], points[i - 1]).normalize()
        const lower = points[i].z - radii[i] * Math.sqrt(Math.max(0, 1 - tangent.z ** 2))
        if (lower < pad) points[i].z += pad - lower
      }
      if (!pose.flat) points[20].z = pad
    }
    body.sweep(points, radii)
    const onBoard = /^[1-4]$/.test(d.id)
    const bone = delta.subVectors(curve.points[3], curve.points[1])
    const angle = pose.flat ? 0 : Math.atan2(bone.y, bone.x) - Math.PI / 2
    nail.rotation.set(pose.flat ? 0 : -0.22, 0, angle, 'ZXY')
    rim.rotation.copy(nail.rotation)
    const end = curve.points[3]
    nail.position.copy(pose.flat ? end : curve.points[2])
    if (pose.flat) nail.position.y -= r * 0.57
    else if (onBoard) nail.position.lerp(curve.points[1], 0.16)
    else nail.position.lerp(curve.points[1], 0.07)
    // Fit the nail over the exposed arc instead of burying it in the joint.
    nail.position.z = pose.flat ? end.z + r * 0.98 : Math.max(points[9].z, points[10].z, points[11].z) + r
    nail.scale.set(r * 0.59, r * 0.72, 1.06)
    rim.position.copy(nail.position)
    rim.position.z += 1.15
    rim.scale.set(r * 0.64, r * 0.79, 1)
    rim.visible = pose.active
    nail.visible = d.id !== 'thumb'
  }
}

export function proceduralRig(initial: RigPose, side: 'left' | 'right'): HandRig {
  const root = new T.Group()
  const material = skin()
  const left = side === 'left'
  // Sections run from the forearm to the distal metacarpals.
  const sections = left
    ? [
        [-10, -210, -10, 33, 22],
        [-6, -94, -9, 28, 19],
        [0, -72, -3, 26, 17],
        [2, -62, 0, 30, 18],
        [2, -53, 4, 37, 18],
        [1, -45, 8, 39, 17],
        [0, -38, 12, 36, 16],
        [0, -32, 14, 33, 13],
        [0, -28, 14, 27, 8],
        [0, -26, 13, 0, 0],
      ]
    : [
        [-180, 212, 42, 33, 24],
        [-96, 103, 40, 29, 21],
        [-79, 74, 38, 25, 18],
        [-71, 57, 35, 25, 17],
        [-64, 45, 33, 32, 18],
        [-57, 32, 32, 37, 18],
        [-51, 22, 32, 38, 16],
        [-48, 15, 32, 32, 13],
        [-45, 9, 32, 28, 9],
        [-44, 5, 31, 14, 5],
        [-44, 3, 31, 0, 0],
      ]
  const palm = tube(sections.length, material)
  palm.sweep(
    sections.map((p) => new T.Vector3(...p.slice(0, 3))),
    sections.map((p) => p[3]),
    sections.map((p) => p[4]),
  )
  root.add(palm.mesh)
  const digits = initial.digits.map((d) => finger(root, material, d))
  return {
    root,
    update(p) {
      palm.mesh.position.set(left ? p.palm[0] : 0, left ? -3 : 0, 0)
      p.digits.forEach((d, i) => digits[i](d))
    },
  }
}

export function release(root: T.Object3D) {
  const materials = new Set<T.Material>()
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      for (const m of [o.material].flat()) materials.add(m)
    }
    if (o instanceof T.DirectionalLight) o.shadow.dispose()
  })
  for (const m of materials) {
    for (const v of Object.values(m)) if (v instanceof T.Texture) v.dispose()
    m.dispose()
  }
}

export async function loadRig(url: string, initial: RigPose): Promise<HandRig> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { scene: root } = await new GLTFLoader().loadAsync(url)
  root.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true
  })
  const bindings = initial.digits.map((d) => [1, 2, 3].map((i) => root.getObjectByName('finger_' + d.id + '_' + i)))
  if (bindings.flat().some((b) => !b)) {
    release(root)
    throw Error('Faltan huesos de la mano')
  }
  const origin = new T.Vector3(...initial.palm)
  const direction = (a: Vec, b: Vec) => new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
  return {
    root,
    update(pose) {
      root.position.fromArray(pose.palm).sub(origin)
      root.updateMatrixWorld()
      pose.digits.forEach((d, k) =>
        bindings[k].forEach((bone, i) => {
          const parent = bone!.parent!
          bone!.position.copy(parent.worldToLocal(root.parent!.localToWorld(new T.Vector3(...d.joints[i]))))
          bone!.quaternion
            .setFromUnitVectors(
              new T.Vector3(0, 1, 0),
              direction(d.joints[i], d.joints[i + 1]).transformDirection(root.parent!.matrixWorld),
            )
            .premultiply(parent.getWorldQuaternion(new T.Quaternion()).invert())
          bone!.updateMatrixWorld()
        }),
      )
    },
  }
}
