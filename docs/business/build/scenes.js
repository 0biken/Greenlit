// 3D illustrations for the proposal PDF. Each scene is rendered once with Three.js,
// turned into a PNG and swapped in for its <figure>, so the printed page holds a still image.
// Brand rule: green (tick) is for verified or ready to go, nothing else.
import * as THREE from 'three';

const C = {
  ink: '#161812', ink2: '#4a4c40', ink3: '#686a5e',
  paper: '#f2efe4', paper2: '#e8e4d3', sheet: '#faf8f0', rule: '#cbc8b5',
  tick: '#22a049', tickDeep: '#15692c', stop: '#c93a22', hold: '#d9a21b',
  pencil: '#3556a8', graphite: '#8c8f84', draft: '#dfe4f1', glass: '#dfe4f1',
};

// ---------- building blocks ----------

function labelTexture(w, d, fill, { label, sub, ink = C.ink, align = 'left' }) {
  const ppu = 220; // pixels per world unit
  const cw = Math.max(64, Math.round(w * ppu)), ch = Math.max(64, Math.round(d * ppu));
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d');
  g.fillStyle = fill; g.fillRect(0, 0, cw, ch);
  const pad = Math.min(cw, ch) * 0.14;
  g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = align;
  const x = align === 'center' ? cw / 2 : pad;
  if (sub) {
    g.font = `500 ${Math.round(ch * 0.13)}px "IBM Plex Mono"`;
    g.globalAlpha = 0.72;
    g.fillText(sub.toUpperCase(), x, pad + ch * 0.12);
    g.globalAlpha = 1;
  }
  if (label) {
    let size = Math.round(ch * 0.27);
    g.font = `500 ${size}px "Newsreader Variable"`;
    while (g.measureText(label).width > cw - pad * 2 && size > 10) {
      size -= 2; g.font = `500 ${size}px "Newsreader Variable"`;
    }
    g.fillText(label, x, ch - pad);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...opts });
}

function edges(mesh, color = C.ink, opacity = 0.55) {
  const e = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
  mesh.add(e);
}

// A slab: a box with an optional printed top face. y is the bottom of the slab.
function slab(s) {
  const { x = 0, y = 0, z = 0, w = 2, d = 1.4, h = 0.18, color = C.sheet, side, rot = [0, 0, 0],
    label, sub, ink, opacity, edge = true, align } = s;
  const geo = new THREE.BoxGeometry(w, h, d);
  const sideM = mat(side || shade(color, -0.12), opacity ? { transparent: true, opacity } : {});
  const topM = label || sub
    ? new THREE.MeshStandardMaterial({ map: labelTexture(w, d, color, { label, sub, ink, align }), roughness: 0.95 })
    : mat(color, opacity ? { transparent: true, opacity } : {});
  const m = new THREE.Mesh(geo, [sideM, sideM, topM, sideM, sideM, sideM]);
  m.position.set(x, y + h / 2, z);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = !opacity; m.receiveShadow = true;
  if (edge) edges(m, C.ink, opacity ? 0.25 : 0.5);
  return m;
}

// The Greenlit tick lying on a surface, as two extruded strokes.
function tick({ x = 0, y = 0, z = 0, size = 0.8, color = C.tick, rotY = 0 }) {
  const g = new THREE.Group();
  const t = size * 0.2, hgt = size * 0.14;
  const m = mat(color, { roughness: 0.6 });
  const short = new THREE.Mesh(new THREE.BoxGeometry(size * 0.42, hgt, t), m);
  short.position.set(-size * 0.2, hgt / 2, size * 0.02); short.rotation.y = -Math.PI / 4;
  const long = new THREE.Mesh(new THREE.BoxGeometry(size * 0.85, hgt, t), m);
  long.position.set(size * 0.16, hgt / 2, -size * 0.14); long.rotation.y = Math.PI / 4;
  for (const p of [short, long]) { p.castShadow = true; g.add(p); }
  g.position.set(x, y, z); g.rotation.y = rotY;
  return g;
}

function thread({ points, color = C.tick, radius = 0.035, dashed = false }) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2);
  const group = new THREE.Group();
  if (!dashed) {
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, radius, 12, false), mat(color, { roughness: 0.5 }));
    m.castShadow = true; group.add(m);
    return group;
  }
  const n = 14;
  for (let i = 0; i < n; i += 1) {
    if (i % 2) continue;
    const a = i / n, b = (i + 0.8) / n;
    const pts = [];
    for (let k = 0; k <= 8; k += 1) pts.push(curve.getPoint(a + ((b - a) * k) / 8));
    const seg = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, radius, 8, false),
      mat(color, { roughness: 0.5 }),
    );
    seg.castShadow = true; group.add(seg);
  }
  return group;
}

function ring({ x = 0, y = 0, z = 0, r = 1.6, tube = 0.22, from = 0, arc = Math.PI * 2, color = C.paper2, rot = [Math.PI / 2, 0, 0] }) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 32, 160, arc), mat(color, { roughness: 0.7 }));
  m.position.set(x, y, z); m.rotation.set(rot[0], rot[1], rot[2]); m.rotateZ(from);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return `#${c.getHexString()}`;
}

// ---------- the scenes ----------
// Each returns { objects, view, target? }. view = half the height of the visible world.

const S = {
  // Cover: the chain of custody, requirement to signed release.
  cover() {
    const steps = [
      { sub: 'REQ-14', label: 'Requirement' },
      { sub: 'TC-31 · v1.2', label: 'Test case' },
      { sub: 'RUN-08', label: 'Run + evidence' },
      { sub: 'BUG-05', label: 'Fix retested' },
      { sub: 'RPT-02', label: 'Signed off' },
    ];
    const o = []; const tops = [];
    steps.forEach((s, i) => {
      const x = -4.8 + i * 2.4, z = 1.6 - i * 0.8, y = i * 0.55;
      const last = i === steps.length - 1;
      // a short stack of sheets under each step: the record builds up
      for (let k = 0; k < 2 + i; k += 1) {
        o.push(slab({ x, y: k * 0.12, z, w: 2, d: 1.45, h: 0.1, color: k % 2 ? C.paper : C.paper2, edge: true }));
      }
      const base = (2 + i) * 0.12;
      o.push(slab({ x, y: base, z, w: 2, d: 1.45, h: 0.16 + y * 0.0, color: last ? C.ink : C.sheet, ink: last ? C.sheet : C.ink, ...s }));
      tops.push([x + 0.95, base + 0.2, z]);
      if (last) o.push(tick({ x: x + 0.45, y: base + 0.16, z: z + 0.1, size: 0.75, color: '#52d274' }));
    });
    const pts = [];
    tops.forEach(([x, y, z], i) => {
      pts.push([x - 1.9, y + 0.02, z]);
      pts.push([x, y + 0.3, z - 0.1]);
      if (i < tops.length - 1) pts.push([x + 0.25, y + 0.05, z - 0.4]);
    });
    o.push(thread({ points: pts.slice(1, -1), radius: 0.04 }));
    return { objects: o, view: 3.4, target: [0, 0.6, 0] };
  },

  // Problem: the record scattered and drifting.
  scatter() {
    const o = [];
    const sheets = [
      [-3.0, 0.0, 0.6, 0.0, 0.3, 0.0, C.sheet, 'Test plan v3_final.xlsx', 'SPREADSHEET'],
      [-0.6, 0.5, -0.8, 0.12, -0.45, 0.05, C.paper, 'IMG_2231.png', 'SCREENSHOT'],
      [1.9, 0.2, 0.5, -0.08, 0.6, -0.1, C.paper2, 'Release report.docx', 'WORD'],
      [0.6, 1.4, 1.6, 0.25, 0.2, 0.18, C.sheet, '“fixed, pls check”', 'CHAT'],
      [-2.2, 1.2, -1.6, -0.2, -0.2, 0.15, C.paper, 'BUG-212  Fixed', 'TRACKER'],
    ];
    for (const [x, y, z, rx, ry, rz, color, label, sub] of sheets) {
      o.push(slab({ x, y, z, w: 2.1, d: 1.3, h: 0.08, color, label, sub, rot: [rx, ry, rz] }));
    }
    o.push(slab({ x: 3.6, y: 1.0, z: -1.3, w: 1.9, d: 1.1, h: 0.08, color: C.stop, ink: C.sheet, label: 'Shipped', sub: 'known bug', rot: [0.1, -0.3, -0.12] }));
    o.push(thread({ points: [[-3, 0.2, 0.6], [-1.6, 1.0, -0.2], [-0.6, 0.7, -0.8]], color: C.graphite, radius: 0.025, dashed: true }));
    o.push(thread({ points: [[1.9, 0.4, 0.5], [2.8, 1.3, -0.3], [3.6, 1.2, -1.3]], color: C.graphite, radius: 0.025, dashed: true }));
    return { objects: o, view: 2.6, target: [0.3, 0.6, 0] };
  },

  // Customer: one agency, each client walled off.
  agency() {
    const o = [];
    o.push(slab({ x: 0, y: 0, z: 0, w: 2.2, d: 1.6, h: 0.55, color: C.ink, ink: C.sheet, label: 'Your agency', sub: 'one workspace' }));
    const clients = [[-3.4, 1.6, 'Client A'], [3.2, 1.6, 'Client B'], [0, -2.6, 'Client C'], [3.4, -1.6, 'Client D']];
    for (const [x, z, label] of clients) {
      o.push(slab({ x, y: 0, z, w: 1.9, d: 1.3, h: 0.2, color: C.sheet, label, sub: 'project' }));
      // glass wall: each client's data walled off
      o.push(slab({ x, y: 0, z, w: 2.3, d: 1.7, h: 0.75, color: C.glass, opacity: 0.22, edge: true }));
      o.push(thread({ points: [[0, 0.5, 0], [x * 0.5, 0.75, z * 0.5], [x, 0.5, z]], color: C.ink3, radius: 0.025 }));
    }
    return { objects: o, view: 3.0, target: [0, 0.3, -0.3] };
  },

  // Positioning: closing the loop.
  loop() {
    const o = [];
    o.push(slab({ x: 0, y: 0, z: 0, w: 5.2, d: 5.2, h: 0.12, color: C.paper2, edge: true }));
    o.push(ring({ y: 0.45, r: 1.75, tube: 0.2, arc: Math.PI * 1.62, color: C.sheet }));
    o.push(ring({ y: 0.45, r: 1.75, tube: 0.2, arc: Math.PI * 0.38, from: Math.PI * 1.62, color: C.tick }));
    const marks = [[0, 'Found'], [1, 'Filed'], [2, 'Fixed'], [3, 'Retested'], [4, 'Verified']];
    for (const [i, label] of marks) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2 + 0.6;
      const x = Math.cos(a) * 2.75, z = Math.sin(a) * 2.75;
      o.push(slab({ x, y: 0.12, z, w: 1.25, d: 0.55, h: 0.08, color: i === 4 ? C.ink : C.sheet, ink: i === 4 ? C.sheet : C.ink, label, align: 'center' }));
    }
    o.push(tick({ x: 0, y: 0.12, z: 0, size: 1.2, color: C.tick, rotY: Math.PI / 4 }));
    return { objects: o, view: 2.9, target: [0, 0.2, 0] };
  },

  // Excel and Jira: spreadsheets come in once; the tracker stays and syncs.
  bridge() {
    const o = [];
    for (let k = 0; k < 4; k += 1) {
      o.push(slab({ x: -3.6 + k * 0.08, y: k * 0.1, z: 0.4 - k * 0.06, w: 1.8, d: 1.3, h: 0.08, color: k % 2 ? C.paper : C.sheet, rot: [0, 0.15 * k, 0], ...(k === 3 ? { label: 'Spreadsheets', sub: 'import once' } : {}) }));
    }
    o.push(slab({ x: 0, y: 0, z: 0, w: 2.4, d: 1.7, h: 0.6, color: C.ink, ink: C.sheet, label: 'Greenlit', sub: 'QA record' }));
    o.push(slab({ x: 3.7, y: 0, z: -0.4, w: 2, d: 1.4, h: 0.45, color: C.paper2, label: 'Tracker', sub: 'Jira · stays' }));
    o.push(thread({ points: [[-2.7, 0.45, 0.3], [-1.9, 0.75, 0.25], [-1.2, 0.5, 0.15]], color: C.ink3, radius: 0.03 }));
    o.push(thread({ points: [[1.2, 0.55, -0.1], [1.9, 0.95, -0.15], [2.7, 0.5, -0.25]], color: C.pencil, radius: 0.03 }));
    o.push(thread({ points: [[2.7, 0.3, -0.05], [1.9, 0.6, 0.15], [1.2, 0.3, 0.2]], color: C.pencil, radius: 0.03 }));
    return { objects: o, view: 2.2, target: [0, 0.3, 0] };
  },

  // Pricing: three plans, seats as small blocks; developers and clients free.
  tiers() {
    const o = [];
    const plans = [[-3, 0.35, 'Solo', 'free', 1], [0, 0.75, 'Team', '$19 / QA seat', 3], [3, 1.15, 'Agency', '$29 / QA seat', 5]];
    for (const [x, h, label, sub, seats] of plans) {
      o.push(slab({ x, y: 0, z: 0, w: 2.4, d: 2.1, h, color: label === 'Agency' ? C.ink : C.sheet, ink: label === 'Agency' ? C.sheet : C.ink, label, sub }));
      for (let i = 0; i < seats; i += 1) {
        const sx = x - 0.75 + (i % 3) * 0.5, sz = -0.35 - Math.floor(i / 3) * 0.5;
        o.push(slab({ x: sx, y: h, z: sz, w: 0.32, d: 0.32, h: 0.32, color: C.pencil, side: shade(C.pencil, -0.12) }));
      }
      for (let i = 0; i < 3; i += 1) {
        o.push(slab({ x: x - 0.75 + i * 0.5, y: h, z: 0.55, w: 0.28, d: 0.28, h: 0.18, color: C.sheet, side: C.paper2 }));
      }
    }
    return { objects: o, view: 2.4, target: [0, 0.7, 0] };
  },

  // Validation: the commitment ladder.
  ladder() {
    const o = [];
    const steps = [['Time', 'a follow-up'], ['Reputation', 'an introduction'], ['Money', 'a signed pilot']];
    steps.forEach(([label, sub], i) => {
      o.push(slab({ x: -2.6 + i * 2.5, y: 0, z: 0.8 - i * 0.8, w: 2.4, d: 1.7, h: 0.35 + i * 0.55, color: i === 2 ? C.ink : C.sheet, ink: i === 2 ? C.sheet : C.ink, label, sub }));
    });
    o.push(slab({ x: -4.9, y: 0, z: 1.6, w: 1.6, d: 1.2, h: 0.1, color: C.paper2, label: '“Great idea!”', sub: 'not a signal' }));
    return { objects: o, view: 2.3, target: [0, 0.5, 0] };
  },

  // Launch: phases rising to general launch.
  launch() {
    const o = []; const pts = [];
    const ph = [['0', 'Validate'], ['1', 'Customer zero'], ['2', 'Design partners'], ['3', 'Private beta'], ['4', 'Launch']];
    ph.forEach(([n, label], i) => {
      const x = -5.2 + i * 2.6, z = 1.2 - i * 0.6, h = 0.25 + i * 0.4;
      const last = i === 4;
      o.push(slab({ x, y: 0, z, w: 2.2, d: 1.5, h, color: last ? C.ink : C.sheet, ink: last ? C.sheet : C.ink, label, sub: `Phase ${n}` }));
      pts.push([x + 0.9, h + 0.15, z - 0.55]);
      if (last) o.push(tick({ x: x + 0.55, y: h, z: z + 0.05, size: 0.7, color: '#52d274' }));
    });
    o.push(thread({ points: pts, color: C.ink3, radius: 0.03, dashed: true }));
    return { objects: o, view: 2.6, target: [0, 0.8, 0] };
  },

  // Metrics: a dial, not a chart (the numbers are targets, not results).
  dial() {
    const o = [];
    o.push(slab({ x: 0, y: 0, z: 0.2, w: 5.4, d: 3.4, h: 0.15, color: C.paper2 }));
    o.push(ring({ y: 0.4, z: 0.9, r: 1.9, tube: 0.24, arc: Math.PI, color: C.sheet, rot: [-Math.PI / 2.4, 0, 0] }));
    o.push(ring({ y: 0.4, z: 0.9, r: 1.9, tube: 0.26, arc: Math.PI * 0.32, color: C.ink, rot: [-Math.PI / 2.4, 0, 0] }));
    const needle = slab({ x: 0.55, y: 0.25, z: 0.3, w: 1.9, d: 0.12, h: 0.12, color: C.pencil, rot: [0, -0.9, 0] });
    o.push(needle);
    o.push(slab({ x: 0, y: 0.15, z: 1.15, w: 0.5, d: 0.5, h: 0.2, color: C.ink }));
    return { objects: o, view: 2.0, target: [0, 0.4, 0.4] };
  },

  // Risks: a stack with one block out of line.
  stack() {
    const o = [];
    for (let i = 0; i < 6; i += 1) {
      const across = i % 2 === 0;
      for (let k = -1; k <= 1; k += 1) {
        const off = i === 3 && k === 1 ? 0.55 : 0;
        o.push(slab({
          x: across ? k * 0.62 : off, z: across ? 0 : k * 0.62 + (i === 3 && k === 1 ? 0.55 : 0), y: i * 0.36,
          w: across ? 0.56 : 1.8, d: across ? 1.8 : 0.56, h: 0.34,
          color: i === 3 && k === 1 ? C.hold : (i + k) % 2 ? C.sheet : C.paper2,
        }));
      }
    }
    return { objects: o, view: 1.9, target: [0, 1.1, 0] };
  },

  // The asks: three sheets, one per reader.
  asks() {
    const o = [];
    [['Advisors', 'introductions'], ['Investors', 'runway'], ['Design partners', 'one real release']].forEach(([label, sub], i) => {
      o.push(slab({ x: -3.2 + i * 3.2, y: 0.2 + i * 0.05, z: 0, w: 2.7, d: 1.8, h: 0.12, color: C.sheet, label, sub }));
      o.push(slab({ x: -3.2 + i * 3.2, y: 0, z: 0, w: 2.7, d: 1.8, h: 0.2, color: C.paper2 }));
    });
    return { objects: o, view: 2.0, target: [0, 0.2, 0] };
  },
};

// ---------- rendering ----------

function render(name, cssW, cssH) {
  const spec = S[name]();
  const scale = 3; // print resolution
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(scale);
  renderer.setSize(cssW, cssH, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const aspect = cssW / cssH, v = spec.view;
  const cam = new THREE.OrthographicCamera(-v * aspect, v * aspect, v, -v, 0.1, 100);
  const t = new THREE.Vector3(...(spec.target || [0, 0, 0]));
  cam.position.set(t.x + 9, t.y + 8.5, t.z + 11);
  cam.lookAt(t);

  scene.add(new THREE.HemisphereLight('#ffffff', '#d8d3c0', 1.9));
  const sun = new THREE.DirectionalLight('#fffdf5', 2.1);
  sun.position.set(-6, 12, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 40 });
  sun.shadow.radius = 6; sun.shadow.bias = -0.0004;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  for (const obj of spec.objects) scene.add(obj);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.dispose();
  renderer.forceContextLoss();
  return url;
}

export async function renderAll() {
  await document.fonts.ready;
  for (const fig of document.querySelectorAll('figure[data-scene]')) {
    const r = fig.getBoundingClientRect();
    const img = new Image();
    img.alt = fig.getAttribute('aria-label') || '';
    img.src = render(fig.dataset.scene, Math.round(r.width), Math.round(r.height));
    await img.decode();
    fig.replaceChildren(img);
  }
  window.__scenesReady = true;
}
