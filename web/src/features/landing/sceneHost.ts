import { Color, Mesh, Scene, WebGLRenderer, type BufferGeometry, type Material } from 'three'

// What every three.js scene on the public pages shares: reading a colour from the page, and
// freeing everything once, however far the scene got.

export type SceneParts = {
  renderer: WebGLRenderer
  scene: Scene
  /** Undo steps for what the scene graph does not hold: observers, listeners, textures. */
  undo: (() => void)[]
  dispose: () => void
}

export function cssColour(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim()
  try {
    return new Color(v || fallback)
  } catch {
    return new Color(fallback)
  }
}

/** Builds a scene on the canvas. If `build` throws part-way, what it made is freed first. */
export function hostScene<T>(canvas: HTMLCanvasElement, build: (parts: SceneParts) => T): T & { dispose(): void } {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  const scene = new Scene()
  const undo: (() => void)[] = []
  let disposed = false
  // Safe to call twice: StrictMode mounts effects twice.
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
    return { ...build({ renderer, scene, undo, dispose }), dispose }
  } catch (err) {
    dispose()
    throw err
  }
}
