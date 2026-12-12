import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  Color,
  CurvePath,
  DirectionalLight,
  Group,
  LineCurve3,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// The landing hero: four glass record sheets (requirement, case, run, evidence) threaded on a
// thin ring. They lean toward the pointer and settle; a green tick draws itself once on the top
// sheet. Built in code, no model files. Loaded only when motion is allowed and WebGL works.

// Sizes in scene units (about a metre each).
const SHEET = { w: 2.6, h: 0.08, d: 1.8, gap: 0.34 }
const COUNT = 4
const RING = { r: 0.72, tube: 0.028, x: -SHEET.w / 2 }
const TICK_DELAY = 0.45 // seconds after the first frame
const TICK_TIME = 0.7

type Options = { onFirstFrame?: () => void; onContextLost?: () => void }

function cssColour(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim()
  try {
    return new Color(v || fallback)
  } catch {
    return new Color(fallback)
  }
}

// A soft field of the brand's cool gradient colours, drawn once into a canvas, behind the glass.
function glowTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const blob = (x: number, y: number, r: number, colour: string) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, colour)
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, size, size)
  }
  blob(size * 0.42, size * 0.55, size * 0.42, 'rgba(59,94,255,0.85)')
  blob(size * 0.68, size * 0.38, size * 0.3, 'rgba(254,118,190,0.7)')
  blob(size * 0.3, size * 0.32, size * 0.26, 'rgba(14,218,247,0.6)')
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}

export function mountHero(canvas: HTMLCanvasElement, options: Options = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  const scene = new Scene()
  // Everything built after the renderer registers its undo here, so a throw part-way through
  // (a shader or PMREM failure) still frees what was made before it.
  const undo: (() => void)[] = []
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    renderer.setAnimationLoop(null)
    for (const u of undo.reverse()) {
      try {
        u()
      } catch {
        // keep going: the rest still needs freeing
      }
    }
    const geos = new Set<BufferGeometry>()
    const mats = new Set<Material>()
    scene.traverse((o) => {
      if (o instanceof Mesh) {
        geos.add(o.geometry)
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m: Material) => mats.add(m))
      }
    })
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    renderer.dispose()
    try {
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    } catch {
      // the context may already be gone
    }
  }
  try {
    build(canvas, renderer, scene, undo, dispose, options)
  } catch (err) {
    dispose()
    throw err
  }
  // Safe to call twice: StrictMode mounts effects twice.
  return { dispose }
}

function build(
  canvas: HTMLCanvasElement,
  renderer: WebGLRenderer,
  scene: Scene,
  undo: (() => void)[],
  dispose: () => void,
  { onFirstFrame, onContextLost }: Options,
) {
  const host = canvas.parentElement ?? canvas
  // Loop state: on screen and running (set by sync below; read by wake, which observers call).
  let onScreen = true
  let running = false
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = SRGBColorSpace

  scene.background = cssColour(canvas, '--landing-canvas', '#ffffff')

  // Soft studio light from a generated room: no HDR download.
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  undo.push(() => pmrem.dispose())
  const envTarget = pmrem.fromScene(room, 0.04)
  room.dispose()
  undo.push(() => envTarget.dispose())
  scene.environment = envTarget.texture

  const key = new DirectionalLight(0xffffff, 1.4)
  key.position.set(3, 5, 4)
  scene.add(key)

  const camera = new PerspectiveCamera(30, 1, 0.1, 60)
  camera.position.set(0, 0.5, 9)
  camera.lookAt(0, 0, 0)

  // ---------- the brand gradient, once, behind the object ----------
  const glowMap: Texture = glowTexture()
  undo.push(() => glowMap.dispose())
  const glowMat = new MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false, toneMapped: false })
  const glow = new Mesh(new PlaneGeometry(6.5, 6.5), glowMat)
  glow.position.set(0.2, 0, -3.2)
  scene.add(glow)

  // ---------- the stack ----------
  const stack = new Group()
  stack.rotation.set(0.58, -0.62, 0)
  scene.add(stack)

  const glass = new MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.2,
    transmission: 1,
    thickness: 0.6,
    ior: 1.45,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    attenuationColor: new Color('#c4caff'),
    attenuationDistance: 2.6,
  })
  const sheetGeo = new RoundedBoxGeometry(SHEET.w, SHEET.h, SHEET.d, 3, 0.06)

  // Faint written lines on each sheet, so a sheet reads as a record and not a slab.
  const lineMat = new MeshStandardMaterial({ color: 0xa1a1aa, roughness: 0.7, transparent: true, opacity: 0.55 })
  const lineGeo = new BoxGeometry(1, 0.012, 0.07)
  const LINES = [
    { x: -0.15, z: -0.45, w: 1.5 },
    { x: -0.35, z: -0.15, w: 1.1 },
    { x: -0.25, z: 0.15, w: 1.3 },
  ]

  const sheets: Mesh[] = []
  for (let i = 0; i < COUNT; i++) {
    const sheet = new Mesh(sheetGeo, glass)
    sheet.position.y = i * SHEET.gap
    for (const l of LINES) {
      const line = new Mesh(lineGeo, lineMat)
      line.scale.x = l.w
      line.position.set(l.x + 0.25, SHEET.h / 2 + 0.008, l.z)
      sheet.add(line)
    }
    stack.add(sheet)
    sheets.push(sheet)
  }
  const mid = ((COUNT - 1) * SHEET.gap) / 2
  stack.position.y = -mid * 0.9

  // A thin ring through the sheets' left edge, like a binder ring.
  const ringMat = new MeshStandardMaterial({ color: 0xb4b4bc, metalness: 1, roughness: 0.28 })
  const ring = new Mesh(new TorusGeometry(RING.r, RING.tube, 12, 96), ringMat)
  ring.position.set(RING.x + 0.12, mid, 0)
  stack.add(ring)

  // ---------- the tick, drawn once on the top sheet ----------
  const top = sheets[COUNT - 1]
  const y = SHEET.h / 2 + 0.05
  const path = new CurvePath<Vector3>()
  const a = new Vector3(0.05, y, 0.42)
  const b = new Vector3(0.42, y, 0.72)
  const c = new Vector3(1.05, y, -0.08)
  path.add(new LineCurve3(a, b))
  path.add(new LineCurve3(b, c))
  const tickGeo = new TubeGeometry(path, 64, 0.055, 10, false)
  const tickColour = cssColour(canvas, '--status-pass', '#22a049')
  const tickMat = new MeshStandardMaterial({ color: tickColour, emissive: tickColour, emissiveIntensity: 0.35, roughness: 0.35 })
  const tick = new Mesh(tickGeo, tickMat)
  const tickTotal = tickGeo.index ? tickGeo.index.count : 0
  const tickStep = 10 * 6 // one ring of the tube, in indices
  tickGeo.setDrawRange(0, 0)
  top.add(tick)

  // ---------- size ----------
  const resize = () => {
    const w = Math.max(1, host.clientWidth)
    const h = Math.max(1, host.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Narrow frames step the camera back so the whole stack stays in view.
    camera.position.z = camera.aspect < 1 ? 9 / Math.max(camera.aspect, 0.6) : 9
    camera.updateProjectionMatrix()
    renderer.transmissionResolutionScale = w < 640 ? 0.5 : 1
  }
  const ro = new ResizeObserver(() => {
    resize()
    wake()
  })
  undo.push(() => ro.disconnect())
  ro.observe(host)
  resize()

  // ---------- pointer: the sheets lean toward it, with damping ----------
  const target = { x: 0, y: 0 }
  const now = { x: 0, y: 0 }
  const fine = window.matchMedia('(pointer: fine)').matches
  // Touch screens get no idle bob: the loop renders while something changes, then stops.
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const onPointer = (e: PointerEvent) => {
    target.x = (e.clientX / window.innerWidth) * 2 - 1
    target.y = (e.clientY / window.innerHeight) * 2 - 1
  }
  const onLeave = () => {
    target.x = 0
    target.y = 0
  }
  if (fine) {
    window.addEventListener('pointermove', onPointer, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    undo.push(() => {
      window.removeEventListener('pointermove', onPointer)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    })
  }
  if (coarse) {
    const onTouchMove = () => wake()
    window.addEventListener('pointermove', onTouchMove, { passive: true })
    undo.push(() => window.removeEventListener('pointermove', onTouchMove))
  }

  // ---------- theme ----------
  const applyTheme = () => {
    ;(scene.background as Color).copy(cssColour(canvas, '--landing-canvas', '#ffffff'))
    const pass = cssColour(canvas, '--status-pass', '#22a049')
    tickMat.color.copy(pass)
    tickMat.emissive.copy(pass)
    glowMat.opacity = document.documentElement.dataset.theme === 'dark' ? 0.55 : 0.75
  }
  applyTheme()
  const mo = new MutationObserver(() => {
    applyTheme()
    wake()
  })
  undo.push(() => mo.disconnect())
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  // ---------- loop: runs only while the hero is on screen and the tab is visible ----------
  let last = performance.now()
  let clock = 0
  let tickStart = -1
  let firstDone = false

  const frame = () => {
    const t = performance.now()
    const dt = Math.min((t - last) / 1000, 0.1)
    last = t
    clock += dt

    const k = 1 - Math.pow(1 - 0.06, dt * 60)
    now.x += (target.x - now.x) * k
    now.y += (target.y - now.y) * k
    const pull = Math.min(1, Math.hypot(now.x, now.y))

    stack.rotation.y = -0.62 + now.x * 0.14
    stack.rotation.x = 0.58 + now.y * 0.08
    stack.position.y = -mid * 0.9 + (coarse ? 0 : Math.sin(clock * 0.8) * 0.04)
    sheets.forEach((s, i) => {
      s.position.y = i * (SHEET.gap + pull * 0.07)
      s.position.x = now.x * 0.09 * i
      s.position.z = now.y * 0.07 * i
    })

    if (tickStart >= 0) {
      const p = Math.min(1, Math.max(0, (clock - tickStart) / TICK_TIME))
      const eased = 1 - Math.pow(1 - p, 3)
      tickGeo.setDrawRange(0, Math.floor((tickTotal * eased) / tickStep) * tickStep)
    }

    renderer.render(scene, camera)
    if (!firstDone) {
      firstDone = true
      tickStart = clock + TICK_DELAY
      onFirstFrame?.()
    }

    // On touch screens, stop once the tick is drawn and the sheets have come to rest.
    if (coarse && tickStart >= 0 && clock - tickStart >= TICK_TIME && Math.hypot(target.x - now.x, target.y - now.y) < 1e-3) {
      running = false
      renderer.setAnimationLoop(null)
    }
  }

  const sync = () => {
    const run = onScreen && !document.hidden
    if (run && !running) last = performance.now()
    running = run
    renderer.setAnimationLoop(run ? frame : null)
  }
  // Restart a stopped loop (touch screens) when something may have changed.
  function wake() {
    if (!running && onScreen && !document.hidden) sync()
  }
  const io = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting
    sync()
  })
  undo.push(() => io.disconnect())
  io.observe(host)
  document.addEventListener('visibilitychange', sync)
  undo.push(() => document.removeEventListener('visibilitychange', sync))

  // A lost context (GPU reset, too many contexts) is not restored: free everything and let the
  // poster show again.
  const onLost = () => {
    dispose()
    onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)
  undo.push(() => canvas.removeEventListener('webglcontextlost', onLost))
  sync()
}
