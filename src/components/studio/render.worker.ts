import * as T from 'three'
import { leftPose, rightPose, type RigPose } from '../../music/handPose3D'
import { restingPose } from '../../music/handPose'
import { instrument } from './guitar'
import { loadRig, proceduralRig, release } from './rig'

const rest = restingPose()
export type Frame = {
  w: number
  h: number
  split: number
  sign: number
  up: number
  center: number
  left: RigPose
  right: RigPose
  heights: number[]
  anchor: number
}
function createCamera(leftHand: boolean) {
  const scene = new T.Scene()
  const stage = new T.Group()
  scene.add(stage)
  const camera = new T.OrthographicCamera(-100, 100, 75, -75, 1, 900)
  camera.position.z = 450
  scene.background = new T.Color(0x101115)
  const light = new T.DirectionalLight(0xfff5e7, 2.38)
  light.position.set(-90, 155, 240)
  light.castShadow = true
  light.shadow.mapSize.set(256, 256)
  const span = leftHand ? 115 : 140
  Object.assign(light.shadow.camera, { left: -span, right: span, bottom: -span, top: span, near: 35, far: 520 })
  light.shadow.normalBias = 0.26
  light.shadow.bias = -0.00026
  const fill = new T.HemisphereLight(0xfff9f0, 0xd9c0b9, 1.04)
  const rim = new T.DirectionalLight(0xffede0, 0.71)
  rim.position.set(60, -60, 28)
  scene.add(light, light.target, fill, rim)
  instrument(stage, leftHand)
  const initial = leftHand ? leftPose(rest) : rightPose(rest, [], 0)
  let rig = proceduralRig(initial, leftHand ? 'left' : 'right')
  stage.add(rig.root)
  let disposed = false
  return {
    scene,
    camera,
    stage,
    light,
    update: (p: RigPose) => rig.update(p),
    async model(side: string, refresh: () => void) {
      if (import.meta.env.VITE_HAND_MODELS !== 'true') return
      try {
        const model = await loadRig(import.meta.env.BASE_URL + 'models/' + side + '-hand.glb', initial)
        if (disposed) {
          release(model.root)
          return
        }
        stage.remove(rig.root)
        release(rig.root)
        rig = model
        stage.add(rig.root)
        refresh()
      } catch {
        /* Keep the offline procedural hand. */
      }
    },
    dispose() {
      disposed = true
      release(scene)
    },
  }
}

function setup(canvas: OffscreenCanvas, ratio: number) {
  const context = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' })
  if (!context) throw Error('WebGL 2')
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.setPixelRatio(ratio)
  const body = createCamera(false),
    neck = createCamera(true)
  const cameras = [body, neck]
  renderer.setScissorTest(true)

  let last: Frame | undefined
  const refresh = () => {
    if (last) render(last)
  }
  void body.model('right', refresh)
  void neck.model('left', refresh)
  canvas.addEventListener('webglcontextlost', () => self.postMessage('lost'))
  function render(data: Frame) {
    const { w, h, split, sign, up, center, left, right, heights } = data
    if (w !== last?.w || h !== last.h) renderer.setSize(w, h, false)
    cameras.forEach(({ camera, stage }, i) => {
      const half = ((heights[i] / h) * (i ? w - split - 2 : split)) / 2
      Object.assign(camera, { left: -half, right: half, top: heights[i] / 2, bottom: -heights[i] / 2 })
      camera.updateProjectionMatrix()
      stage.scale.set(sign, up, 1)
      stage.rotation.z = i ? 0 : sign * up * 0.48
    })
    neck.camera.position.set(center * sign, -16 * up, 450)
    neck.light.target.position.x = left.palm[0] * sign
    neck.light.position.x = left.palm[0] * sign - 65
    neck.update(left)
    body.update(right)
    for (let i = 0; i < 2; i++) {
      const { camera, scene } = cameras[i]
      const x = i ? split + 2 : 0,
        width = i ? w - x : split
      renderer.setViewport(x, 0, width, h)
      renderer.setScissor(x, 0, width, h)
      renderer.render(scene, camera)
    }

    last = data
  }
  return {
    render,
    dispose() {
      last = undefined
      cameras.forEach((c) => c.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

let studio: ReturnType<typeof setup>
self.onmessage = ({ data }) => {
  try {
    if (data.canvas) studio = setup(data.canvas, data.ratio)
    else if (data === 'dispose') {
      studio?.dispose()
      self.close()
    } else {
      studio.render(data)
      self.postMessage(data.anchor)
    }
  } catch {
    self.postMessage('lost')
  }
}
