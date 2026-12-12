#!/usr/bin/env node
/**
 * Greenlit Intro Film — Frame & Still Renderer (Zero external npm deps)
 *
 * Uses locally installed Chrome/Edge in headless mode to capture pixel-exact
 * 1920x1080 PNGs from greenlit-intro-film/index.html via ?render=1&t=<sec>.
 *
 * Usage:
 *   node greenlit-intro-film/render.mjs --stills          # Render 6 beat stills into stills/
 *   node greenlit-intro-film/render.mjs --mp4 [fps=30]    # Render all frames + encode MP4 (requires ffmpeg)
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_HTML = path.join(__dirname, 'index.html');
const STILLS_DIR = path.join(__dirname, 'stills');
const FRAMES_DIR = path.join(__dirname, 'frames');
const AUDIO_WAV = path.join(__dirname, 'audio.wav');
const OUTPUT_MP4 = path.join(__dirname, 'greenlit-intro.mp4');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge. Set CHROME_PATH to your browser executable.');
}

function captureFrame(chrome, tSec, outPng) {
  const url = `${pathToFileURL(INDEX_HTML).href}?render=1&t=${tSec.toFixed(4)}`;
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1920,1080',
      `--screenshot=${outPng}`,
      url,
    ],
    { stdio: 'pipe' }
  );
}

const args = process.argv.slice(2);
const chrome = findChrome();

if (args.includes('--stills') || args.length === 0) {
  fs.mkdirSync(STILLS_DIR, { recursive: true });
  const beats = [
    { name: '01-the-gap.png', t: 3.4 },
    { name: '02-qa-inbox.png', t: 9.8 },
    { name: '03-the-record.png', t: 18.2 },
    { name: '04-verification.png', t: 26.6 },
    { name: '05a-sign-off.png', t: 29.8 },
    { name: '05b-end-card.png', t: 33.8 },
  ];
  console.log(`Rendering ${beats.length} stills with ${path.basename(chrome)}...`);
  for (const b of beats) {
    const out = path.join(STILLS_DIR, b.name);
    captureFrame(chrome, b.t, out);
    console.log(`  ✓ ${b.name} (t=${b.t}s)`);
  }
  console.log(`Done. Stills saved to ${STILLS_DIR}`);
} else if (args.includes('--mp4')) {
  const fpsArg = args.find((a) => /^\d+$/.test(a));
  const fps = fpsArg ? parseInt(fpsArg, 10) : 30;
  const duration = 35.0;
  const totalFrames = Math.round(duration * fps);

  const ffCheck = spawnSync('ffmpeg', ['-version'], { stdio: 'pipe' });
  if (ffCheck.status !== 0) {
    console.error('✗ ffmpeg not found on PATH. Install it first (e.g. winget install Gyan.FFmpeg).');
    process.exit(1);
  }

  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  console.log(`Rendering ${totalFrames} frames at ${fps} fps...`);
  for (let f = 0; f < totalFrames; f++) {
    const t = f / fps;
    const out = path.join(FRAMES_DIR, `frame-${String(f).padStart(5, '0')}.png`);
    captureFrame(chrome, t, out);
    if (f % fps === 0) {
      process.stdout.write(`\r  ${(t).toFixed(1)}s / ${duration.toFixed(1)}s`);
    }
  }
  console.log('\nEncoding MP4 with ffmpeg...');
  const ffArgs = [
    '-y',
    '-framerate', String(fps),
    '-i', path.join(FRAMES_DIR, 'frame-%05d.png'),
  ];
  if (fs.existsSync(AUDIO_WAV)) {
    ffArgs.push('-i', AUDIO_WAV, '-c:a', 'aac', '-b:a', '192k', '-shortest');
  }
  ffArgs.push(
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-crf', '18',
    '-movflags', '+faststart',
    OUTPUT_MP4
  );
  execFileSync('ffmpeg', ffArgs, { stdio: 'inherit' });
  console.log(`✓ Rendered ${OUTPUT_MP4}`);
}
