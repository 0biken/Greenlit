import {
  ACESFilmicToneMapping,
  BoxGeometry,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Color,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cssColour, hostScene, type SceneParts } from '../landing/sceneHost'
import { sweeping } from '../landing/symbiote'

// One release as six glass records, taken apart as the page scrolls: each sheet leaves the stack
// in turn, and the retest turns out to be an empty outline. Same material and light as the
// landing hero. It draws a frame only when something changed, so it costs nothing at rest.

const SHEET = { w: 2.5, h: 0.08, d: 1.7 }
const CLOSED_GAP = 0.2
const OPEN_GAP = 0.78
const OPEN_SHIFT = 0.2 // alternate sheets step left and right, so every edge can be seen
const TILT = { x: 0.52, y: -0.55 }

type Options = {
  count: number
  missing: number
  /** One name tag per sheet, placed over the canvas beside it. */
  tags: (HTMLElement | null)[]
  onFirstFrame?: () => void
  onContextLost?: () => void
}

export type ReleaseScene = { set: (out: number[]) => void; dispose: () => void }

export function mountRelease(canvas: HTMLCanvasElement, options: Options): ReleaseScene {
  return hostScene(canvas, (parts) => build(canvas, parts, options))
}

// Short bars around the sheet's edge: a dashed outline thick enough to see (GL lines are 1 px).
function dashes() {
  const spots: Matrix4[] = []
  const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
  const one = new Vector3(1, 1, 1)
  const side = (length: number, n: number, at: (t: number) => Vector3, q: Quaternion) => {
    for (let i = 0; i < n; i++) spots.push(new Matrix4().compose(at(((i + 0.5) / n - 0.5) * length), q, one))
  }
  for (const s of [-1, 1]) {
    side(SHEET.w, 9, (t) => new Vector3(t, 0, (s * SHEET.d) / 2), new Quaternion())
    side(SHEET.d, 6, (t) => new Vector3((s * SHEET.w) / 2, 0, t), turned)
  }
  return spots
}

function build(canvas: HTMLCanvasElement, { renderer, scene, undo, dispose }: SceneParts, options: Options) {
  const { count, missing, tags, onFirstFrame, onContextLost } = options
  const host = canvas.parentElement ?? canvas
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.outputColorSpace = SRGBColorSpace
  scene.background = cssColour(canvas, '--landing-canvas', '#ffffff')

  const pmrem = new PMREMGenerator(renderer)
  undo.push(() => pmrem.dispose())
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  undo.push(() => env.dispose())
  scene.environment = env.texture
  const key = new DirectionalLight(0xffffff, 1.4)
  key.position.set(3, 5, 4)
  scene.add(key)

  const camera = new PerspectiveCamera(30, 1, 0.1, 60)

  // ---------- the sheets ----------
  const stack = new Group()
  stack.rotation.set(TILT.x, TILT.y, 0)
  scene.add(stack)

  const glass = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.2,
    transmission: 1,
    thickness: 0.6,
    ior: 1.45,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    attenuationColor: 0xaeb8ff,
    attenuationDistance: 1.6,
  })
  const ink = new MeshStandardMaterial({ color: 0x8a8a96, roughness: 0.7 })
  // The retest has its own materials: they fade while the outline takes their place.
  const fadingGlass = new MeshStandardMaterial({ color: 0xe9ebff, roughness: 0.3, transparent: true })
  const fadingInk = ink.clone()
  fadingInk.transparent = true

  const sheetGeo = new RoundedBoxGeometry(SHEET.w, SHEET.h, SHEET.d, 3, 0.04)
  const lines = [
    [1.4, -0.42],
    [1.0, -0.12],
    [1.2, 0.18],
  ].map(([w, z]) => new BoxGeometry(w, 0.012, 0.07).translate(-SHEET.w / 2 + 0.3 + w / 2, SHEET.h / 2 + 0.008, z))
  const writing = mergeGeometries(lines)
  lines.forEach((g) => g.dispose())

  const sheets = Array.from({ length: count }, (_, i) => {
    const sheet = new Group()
    sheet.add(new Mesh(sheetGeo, i === missing ? fadingGlass : glass), new Mesh(writing, i === missing ? fadingInk : ink))
    stack.add(sheet)
    return sheet
  })

  const spots = dashes()
  const hold = new MeshStandardMaterial({ roughness: 0.5, transparent: true, opacity: 0 })
  const outline = new InstancedMesh(new BoxGeometry(0.17, 0.03, 0.03), hold, spots.length)
  spots.forEach((m, i) => outline.setMatrixAt(i, m))
  undo.push(() => outline.dispose())
  sheets[missing].add(outline)

  // ---------- state ----------
  let out: number[] = Array(count).fill(0)
  let frameId = 0
  let onScreen = true
  let first = true
  const middle = (count - 1) / 2
  const edge = new Vector3()

  const draw = () => {
    frameId = 0
    if (sweeping()) return ask() // hold still, and look again next frame
    sheets.forEach((sheet, i) => {
      const o = out[i]
      const level = middle - i
      sheet.position.set((i % 2 ? 1 : -1) * OPEN_SHIFT * o, level * (CLOSED_GAP + (OPEN_GAP - CLOSED_GAP) * o), 0)
    })
    const gone = Math.min(1, Math.max(0, (out[missing] - 0.45) / 0.45))
    fadingGlass.opacity = 1 - gone
    fadingInk.opacity = 1 - gone
    hold.opacity = gone

    renderer.render(scene, camera)

    // Name tags sit off each sheet's far right corner, clear of the sheet below, in the canvas's own pixels.
    const w = host.clientWidth
    const h = host.clientHeight
    sheets.forEach((sheet, i) => {
      const tag = tags[i]
      if (!tag) return
      sheet.localToWorld(edge.set(SHEET.w / 2, 0, -SHEET.d / 2)).project(camera)
      const x = ((edge.x + 1) / 2) * w + 10
      const y = ((1 - edge.y) / 2) * h
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`
      tag.style.opacity = String(Math.min(1, Math.max(0, (out[i] - 0.6) / 0.4)))
    })
    if (first) {
      first = false
      onFirstFrame?.()
    }
  }
  const ask = () => {
    if (!frameId && onScreen && !document.hidden) frameId = requestAnimationFrame(draw)
  }
  undo.push(() => cancelAnimationFrame(frameId))

  // ---------- size, theme, visibility ----------
  const resize = () => {
    const w = Math.max(1, host.clientWidth)
    const h = Math.max(1, host.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // The open stack is taller than it is wide: fit its height, then its width in narrow frames.
    camera.position.set(0, 0.4, Math.max(12.2, 9.4 / camera.aspect))
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    ask()
  }
  const ro = new ResizeObserver(resize)
  undo.push(() => ro.disconnect())
  ro.observe(host)

  const theme = () => {
    ;(scene.background as Color).copy(cssColour(canvas, '--landing-canvas', '#ffffff'))
    hold.color.copy(cssColour(canvas, '--status-hold', '#d9a21b'))
    ask()
  }
  const mo = new MutationObserver(theme)
  undo.push(() => mo.disconnect())
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting
    ask()
  })
  undo.push(() => io.disconnect())
  io.observe(host)
  document.addEventListener('visibilitychange', ask)
  undo.push(() => document.removeEventListener('visibilitychange', ask))

  const onLost = () => {
    dispose()
    onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)
  undo.push(() => canvas.removeEventListener('webglcontextlost', onLost))

  resize()
  theme()
  return {
    set(next: number[]) {
      out = next
      ask()
    },
  }
}
