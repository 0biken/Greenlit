#!/usr/bin/env node
/**
 * Fast MP4 renderer: one headless Chrome session driven over the DevTools
 * protocol (Node's built-in WebSocket, no npm packages). Each frame calls
 * window.seek(t), waits a paint, screenshots, and pipes the PNG into ffmpeg.
 *
 * Usage: node greenlit-intro-film/render-fast.mjs [fps=30]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FPS = parseInt(process.argv[2] || '30', 10);
const DURATION = 35.0;
const TOTAL = Math.round(DURATION * FPS);
const PORT = 9333;
const OUT = path.join(__dirname, 'greenlit-intro.mp4');
const AUDIO = path.join(__dirname, 'audio.wav');
const url = `${pathToFileURL(path.join(__dirname, 'index.html')).href}?render=1&t=0`;

const chromePath = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean).find((p) => fs.existsSync(p));
if (!chromePath) throw new Error('Chrome/Edge not found; set CHROME_PATH');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'greenlit-render-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
  '--force-device-scale-factor=1', '--window-size=1920,1080',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, url,
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getPageWs() {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch (_) {}
    await sleep(200);
  }
  throw new Error('Could not connect to Chrome DevTools');
}

const ws = new WebSocket(await getPageWs());
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
// Wait for the film script and embedded fonts
for (let i = 0; i < 100; i++) {
  const r = await evaluate('typeof window.seek === "function" && document.readyState === "complete"');
  if (r.result.value) break;
  await sleep(100);
}
await evaluate('document.fonts.ready.then(() => true)');

const ffArgs = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-'];
if (fs.existsSync(AUDIO)) ffArgs.push('-i', AUDIO, '-c:a', 'aac', '-b:a', '192k', '-shortest');
ffArgs.push('-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', OUT);
const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
const ffDone = new Promise((r) => ff.on('close', r));

const t0 = Date.now();
for (let f = 0; f < TOTAL; f++) {
  const t = f / FPS;
  await evaluate(`(window.seek(${t}), new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))`);
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 } });
  const buf = Buffer.from(shot.data, 'base64');
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % FPS === 0) process.stdout.write(`\r  ${t.toFixed(0).padStart(2)}s / ${DURATION}s  (${((Date.now() - t0) / 1000).toFixed(0)}s elapsed)`);
}
ff.stdin.end();
const code = await ffDone;
ws.close();
chrome.kill();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
console.log(code === 0 ? `\n✓ ${OUT}` : `\n✗ ffmpeg exited with ${code}`);
process.exit(code);
