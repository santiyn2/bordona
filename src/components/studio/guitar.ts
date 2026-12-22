import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { wire, stringY } from '../../music/handPose3D'

function pattern(w: number, h: number, paint: (c: OffscreenCanvasRenderingContext2D) => void) {
  const surface = new OffscreenCanvas(w, h)
  surface.width = w
  surface.height = h
  paint(surface.getContext('2d')!)
  const texture = new T.CanvasTexture(surface)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function spruce(dark = false) {
  return pattern(1024, 512, (c) => {
    c.fillStyle = dark ? '#382821' : '#edae63'
    c.fillRect(0, 0, 1024, 512)
    let seed = 38
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 1150; i++) {
      const y = rand() * 512
      c.lineWidth = rand() * 1.65
      c.strokeStyle = rand() < 0.55 ? '#3c1006' : '#ffe1ab'
      c.globalAlpha = rand() * (dark ? 0.055 : 0.18)
      c.beginPath()
      c.moveTo(0, y)
      c.bezierCurveTo(240, y + rand() * 5, 750, y - rand() * 4, 1024, y + rand() * 2)
      c.stroke()
    }
  })
}

function rosette() {
  return pattern(768, 768, (c) => {
    c.translate(384, 384)
    for (const [radius, color] of [
      [383, '#3d190d'],
      [377, '#f2c180'],
      [373, '#261612'],
      [367, '#e6a45d'],
      [359, '#502013'],
      [348, '#151210'],
      [308, '#db8a47'],
      [301, '#29130f'],
      [294, '#e9cc95'],
      [289, '#4e2519'],
      [279, '#170f0c'],
    ] as const) {
      c.fillStyle = color
      c.beginPath()
      c.arc(0, 0, radius, 0, Math.PI * 2)
      c.fill()
    }
    for (let i = 0; i < 64; i++) {
      c.rotate(Math.PI / 32)
      for (const [r, color] of [
        [16, '#f1c883'],
        [12, '#903923'],
        [8, '#261c17'],
        [4, '#e9a967'],
      ] as const) {
        c.fillStyle = color
        c.beginPath()
        c.moveTo(0, 329 - r)
        c.lineTo(r, 329)
        c.lineTo(0, 329 + r)
        c.lineTo(-r, 329)
        c.fill()
      }
      c.fillStyle = '#ffce76'
      c.fillRect(-4, 353, 8, 5)
      c.fillRect(-3, 313, 6, 4)
      c.fillStyle = '#271614'
      c.fillRect(-4, 362, 8, 5)
    }
    const shade = c.createRadialGradient(0, 154, 70, 0, 0, 280)
    shade.addColorStop(0, '#342018')
    shade.addColorStop(1, '#080607')
    c.fillStyle = shade
    c.beginPath()
    c.arc(0, 0, 279, 0, Math.PI * 2)
    c.fill()
  })
}

export function instrument(group: T.Group, neck: boolean) {
  const hole = neck ? wire(19) - 48 : 0
  const nut = neck ? 0 : -hole - wire(19) + 48
  const mat = (color: number, map: T.Texture | null = null) =>
    new T.MeshStandardMaterial({ color, map, roughness: 0.66 })
  function add(shape: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const obj = new T.Mesh(shape, material)
    obj.position.set(x, y, z)
    obj.receiveShadow = true
    group.add(obj)
    return obj
  }
  const box = (w: number, h: number, d: number, m: T.Material, x: number, y: number, z: number) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z)
  add(new T.CylinderGeometry(205, 205, 14, 96), mat(0x36190f), hole - 30, 0, -20).rotation.x = Math.PI / 2
  add(new T.CircleGeometry(202, 100), mat(0xffe7bc), hole - 30, 0, -12.9)
  add(new T.CircleGeometry(200, 100), mat(0xffffff, spruce()), hole - 30, 0, -12.6)
  add(new T.CircleGeometry(62, 96), mat(0xffffff, rosette()), hole, 0, -12.1)
  const wood = mat(0xffffff, spruce(true))
  box(-wire(19) + 4, 64, 12, wood, nut + wire(19) / 2 - 2, 0, -9)
  box(-wire(19) + 6, 66, 7, mat(0x71351d), nut + wire(19) / 2 - 2, 0, -18)
  box(100, 68, 9, mat(0x632f1c), nut + 50, 0, -11)
  box(11, 125, 7, wood, hole - 99, 0, -9)
  box(3, 76, 6, mat(0xffebca), hole - 96, 0, -4)
  const ivory = mat(0xfff6db)
  box(5, 64, 9, ivory, nut + 1.8, 0, -4.6)
  const fret = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.28, roughness: 0.22 })
  for (let i = 1; i <= 19; i++) {
    const x = wire(i) + nut
    add(new T.CylinderGeometry(1.2, 1.2, 64, 10), fret, x, 0, -2.45)
    if ([3, 5, 7, 9, 12, 15, 17, 19].includes(i))
      for (const y of i === 12 ? [-10, 10] : [0]) {
        add(new T.CircleGeometry(1.6, 16), ivory, (wire(i - 1) + wire(i)) / 2 + nut, y, -2.94)
      }
  }
  const winding = pattern(64, 8, (c) => {
    c.fillStyle = '#f1d5b0'
    c.fillRect(0, 0, 64, 8)
    c.strokeStyle = '#755c46'
    c.lineWidth = 2
    for (let i = -4; i < 68; i += 8) {
      c.beginPath()
      c.moveTo(i, 0)
      c.lineTo(i + 4, 8)
      c.stroke()
    }
  })
  winding.wrapS = T.RepeatWrapping
  winding.repeat.x = 110
  for (let s = 1; s <= 6; s++) {
    const m = new T.MeshStandardMaterial({
      map: s > 3 ? winding : null,
      color: s > 3 ? 0xfff6ea : 0xffe7d1,
      roughness: 0.35,
      metalness: s > 3 ? 0.24 : 0,
      transparent: s < 4,
      opacity: s < 4 ? 0.77 : 1,
    })
    const r = 0.26 + 0.074 * s
    const length = nut - hole + 150
    const string = add(new T.CylinderGeometry(r, r, length, 8), m, hole - 96 + length / 2, stringY(s), 0)
    string.receiveShadow = false
    string.geometry.rotateZ(Math.PI / 2)
    const uv = string.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i))
  }

  // Static details sharing one material need only one draw call.
  for (const material of [fret, ivory]) {
    const meshes = group.children.filter((m): m is T.Mesh => m instanceof T.Mesh && m.material === material)
    const parts = meshes.map((m) => {
      m.updateMatrix()
      group.remove(m)
      return m.geometry.applyMatrix4(m.matrix)
    })
    const combined = mergeGeometries(parts)
    add(combined, material, 0, 0, 0)
    parts.forEach((g) => g.dispose())
  }
}
