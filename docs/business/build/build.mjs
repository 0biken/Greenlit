// Builds docs/business/greenlit-business-proposal.pdf from the markdown copy.
// Run from this folder: npm install, then npm run build. Needs Microsoft Edge (or set BROWSER_PATH)
// and the web app's installed fonts (web/node_modules/@fontsource*).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const MD = path.join(ROOT, 'docs/business/greenlit-business-proposal.md');
const OUT_HTML = path.join(HERE, '.out/proposal.html');
const OUT_PDF = path.join(ROOT, 'docs/business/greenlit-business-proposal.pdf');

// Section number -> illustration and caption.
const SCENES = {
  '2': ['scatter', 'The record today: plans in spreadsheets, evidence in screenshots and chat, status in the tracker. Nothing joins them, so a known bug can ship.'],
  '3': ['agency', 'One agency workspace, each client in its own walled-off project. Isolation is enforced in the database.'],
  '4': ['loop', 'Greenlit’s ground: closing the loop from found to verified. The green arc is the part other tools leave open.'],
  '5': ['bridge', 'Spreadsheets come in once and are replaced. The tracker stays, and Greenlit syncs with it.'],
  '6': ['tiers', 'Three plans. Blue blocks are paid QA seats; pale blocks are developers and clients, free on every plan.'],
  '7': ['ladder', 'The commitment ladder. A compliment is not a step; time, an introduction and money are.'],
  '8': ['launch', 'Five phases, each with a gate. Launch is the only step marked ready.'],
  '9': ['dial', 'Targets, not results: every business number in this section is proposed.'],
  '10': ['stack', 'Risks we can see and plan for. The block out of line is the one to watch first: demand.'],
  '11': ['asks', 'One ask for each reader.'],
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const inline = (s) => marked.parseInline(s);

function polish(html) {
  return html
    .split('<table>')
    .map((chunk, i) => (i === 0 ? chunk : (chunk.indexOf('Solo</strong></th>') !== -1 && chunk.indexOf('Solo</strong></th>') < chunk.indexOf('</thead>') ? '<table class="plans">' : '<table>') + chunk))
    .join('')
    .replace(/<em>(proposed|assumption)<\/em>/gi, (_, w) => `<span class="chip draft">${w.toLowerCase()}</span>`)
    .replace(/<em>(To be set by the founders:?)<\/em>/g, '<span class="chip hold">$1</span>')
    .replace(/<a href="(?!https?:)[^"]*">([\s\S]*?)<\/a>/g, '<span class="ref">$1</span>');
}

// The summary's "**Lead.** text" paragraphs become ledger rows.
function ledger(tokens) {
  const rows = [];
  const rest = [];
  for (const t of tokens) {
    const m = t.type === 'paragraph' && t.raw.match(/^\*\*(.+?)\*\*\s+([\s\S]*)$/);
    if (m) rows.push(`<div class="row"><div class="mark">${String(rows.length + 1).padStart(2, '0')}</div><div class="k">${inline(m[1].replace(/\.$/, ''))}</div><p class="v">${inline(m[2])}</p></div>`);
    else rest.push(t);
  }
  return `<div class="ledger">${rows.join('')}</div>${rest.length ? marked.parser(rest) : ''}`;
}

function build() {
  const tokens = marked.lexer(fs.readFileSync(MD, 'utf8'));
  const sections = [];
  let cur = null;
  const preamble = [];
  for (const t of tokens) {
    if (t.type === 'hr') continue;
    if (t.type === 'heading' && t.depth === 2) { cur = { title: t.text, tokens: [] }; sections.push(cur); continue; }
    (cur ? cur.tokens : preamble).push(t);
  }
  const meta = preamble.filter((t) => t.type === 'paragraph');

  const parts = sections.map((s) => {
    const m = s.title.match(/^(\d+)\.\s+(.*)$/) || s.title.match(/^Appendix ([A-Z])\.\s+(.*)$/);
    const num = m ? m[1] : '';
    const title = m ? m[2] : s.title;
    const scene = SCENES[num];
    let body;
    if (num === '1') body = ledger(s.tokens);
    else body = marked.parser(s.tokens);
    if (num === 'B') body = `<div class="card">${body}</div>`;
    const fig = scene
      ? `<figure class="scene" data-scene="${scene[0]}" aria-label="${esc(scene[1])}"></figure><p class="figcap"><b>Fig. ${num}</b>  ${esc(scene[1])}</p>`
      : '<div style="height:6mm"></div>';
    const cls = title === 'Sources' ? 'part sources' : 'part';
    return `<section class="${cls}"><header class="part-head"><span class="num">${num || '·'}</span><h2>${inline(title)}</h2></header>${fig}<div class="body">${polish(body)}</div></section>`;
  });

  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<title>Greenlit business proposal</title>
<link rel="stylesheet" href="/web/node_modules/@fontsource-variable/newsreader/opsz.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource-variable/newsreader/opsz-italic.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource/ibm-plex-sans/400.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource/ibm-plex-sans/500.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource/ibm-plex-sans/600.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource/ibm-plex-mono/400.css">
<link rel="stylesheet" href="/web/node_modules/@fontsource/ibm-plex-mono/500.css">
<link rel="stylesheet" href="/docs/business/build/proposal.css">
<script type="importmap">{"imports":{"three":"/docs/business/build/node_modules/three/build/three.module.js"}}</script>
</head><body>
<div class="cover">
  <img class="logo" src="/Greenlit_Logo_Pack/greenlit-logo.svg" alt="Greenlit">
  <div class="eyebrow">Business proposal<br>Draft for review</div>
  <h1>Every fix retested.<br>Every release <em>signed off</em>.</h1>
  <p class="deck">Market, pricing and launch plan for Greenlit, the QA record that links requirements, tests, evidence and defects, and shows what is still open before a release ships.</p>
  <figure data-scene="cover" aria-label="The chain of custody: requirement, test case, run with evidence, retested fix, signed-off release."></figure>
  <div class="foot">
    <div><b>Date</b>26 November 2026</div>
    <div><b>For</b>Founders, advisors, investors and design partners</div>
    <div><b>Status</b>Figures marked <span class="chip draft">proposed</span> or <span class="chip draft">assumption</span> are not yet tested with customers</div>
  </div>
</div>
${parts.join('\n')}
<script type="module">import { renderAll } from '/docs/business/build/scenes.js'; renderAll().catch((e) => { window.__sceneError = String(e && e.stack || e); });</script>
</body></html>`;
  fs.mkdirSync(path.dirname(OUT_HTML), { recursive: true });
  fs.writeFileSync(OUT_HTML, html);
  return meta;
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png' };

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

build();
const server = await serve();
const port = server.address().port;
const browser = await chromium.launch(
  process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }
    : { channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
);
try {
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
  await page.emulateMedia({ media: 'print' });
  await page.goto(`http://127.0.0.1:${port}/docs/business/build/.out/proposal.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__scenesReady || window.__sceneError, null, { timeout: 180000 });
  const err = await page.evaluate(() => window.__sceneError);
  if (err) throw new Error(`3D render failed: ${err}`);
  await page.pdf({ path: OUT_PDF, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  console.log(`Wrote ${path.relative(ROOT, OUT_PDF)}`);
} finally {
  await browser.close();
  server.close();
}
