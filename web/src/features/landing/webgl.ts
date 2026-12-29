const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i

// Whether this browser can draw 3D on a graphics card. Without one it would draw on the processor,
// which freezes the page while the scene runs, so those visitors keep the still drawing.
export function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    const fast: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true }
    const gl = (c.getContext('webgl2', fast) ?? c.getContext('webgl', fast)) as WebGLRenderingContext | null
    if (!gl) return false
    // Some browsers draw on the processor without calling it a caveat, so the drawer's name counts too.
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const drawer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !SOFTWARE.test(drawer)
  } catch {
    return false
  }
}
