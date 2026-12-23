// Sets the theme before first paint, on every page. A file rather than an inline script because
// the Content-Security-Policy allows scripts from 'self' only. Mirrors src/app/theme.ts.
;(function () {
  try {
    var p = localStorage.getItem('greenlit.theme') || 'system'
    var t = p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p
    document.documentElement.dataset.theme = t
    if (t === 'dark') document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0A0A0A')
  } catch {
    // Storage blocked: stay on the default theme.
  }
})()
