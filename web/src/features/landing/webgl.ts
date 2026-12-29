// Whether this browser can draw 3D on a graphics card. Without one it would draw on the processor,
// which freezes the page while the scene runs, so those visitors keep the still drawing.
export function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    const fast: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true }
    const gl = (c.getContext('webgl2', fast) ?? c.getContext('webgl', fast)) as WebGLRenderingContext | null
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
