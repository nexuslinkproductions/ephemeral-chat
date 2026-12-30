// Small DOM helpers, memory-only 14-Theme Studio, dark-luxury live canvas engine,
// and volatile Panic Camouflage shared by the app. Zero disk writes, zero external assets.
export function $(id) {
  return document.getElementById(id);
}

let toastTimer = 0;
export function toast(msg, ms) {
  const t = $('toast');
  if (!t) return;
  t.textContent = String(msg);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms || 3200);
}

export function randHex(byteLen) {
  const b = new Uint8Array(byteLen);
  crypto.getRandomValues(b);
  let out = '';
  for (const x of b) out += x.toString(16).padStart(2, '0');
  return out;
}

const THEMES = {
  // Animated Dark-Luxury Live Canvas (9)
  'matrix-rain': {
    label: 'Matrix Rain',
    cat: 'animated',
    dots: ['#060d09', '#3ee885'],
    ramBg: '#060d09',
    ramPrimary: 'rgba(62, 232, 133, 0.78)',
    ramSpark: '#b9ffd6',
    qrFg: '#3ee885',
    qrBg: '#060d09'
  },
  'tetris-stage': {
    label: 'Tetris Stage',
    cat: 'animated',
    dots: ['#07080f', '#4de2f2'],
    ramBg: '#07080f',
    ramPrimary: 'rgba(77, 226, 242, 0.76)',
    ramSpark: '#f2a849',
    qrFg: '#7beaf5',
    qrBg: '#07080f'
  },
  'topo-contour': {
    label: 'Topo Contour',
    cat: 'animated',
    dots: ['#080d12', '#7ec8e3'],
    ramBg: '#080d12',
    ramPrimary: 'rgba(126, 200, 227, 0.74)',
    ramSpark: '#d7e9f2',
    qrFg: '#a8d8ea',
    qrBg: '#080d12'
  },
  'cipher-hex': {
    label: 'Cipher Hex',
    cat: 'animated',
    dots: ['#090c12', '#68d5c8'],
    ramBg: '#090c12',
    ramPrimary: 'rgba(104, 213, 200, 0.74)',
    ramSpark: '#c7f5ef',
    qrFg: '#68d5c8',
    qrBg: '#090c12'
  },
  'aurora-silk': {
    label: 'Aurora Silk',
    cat: 'animated',
    dots: ['#070b14', '#5ee0c6'],
    ramBg: '#070b14',
    ramPrimary: 'rgba(94, 224, 198, 0.74)',
    ramSpark: '#9b96f5',
    qrFg: '#8ae9d7',
    qrBg: '#070b14'
  },
  'deep-orbit': {
    label: 'Deep Orbit',
    cat: 'animated',
    dots: ['#07090f', '#9ec5fe'],
    ramBg: '#07090f',
    ramPrimary: 'rgba(158, 197, 254, 0.70)',
    ramSpark: '#e8eef8',
    qrFg: '#bdd7ff',
    qrBg: '#07090f'
  },
  'noir-rain': {
    label: 'Noir Rain',
    cat: 'animated',
    dots: ['#080c10', '#8faec4'],
    ramBg: '#080c10',
    ramPrimary: 'rgba(143, 174, 196, 0.72)',
    ramSpark: '#e2b979',
    qrFg: '#b8d0e0',
    qrBg: '#080c10'
  },
  'ember-drift': {
    label: 'Ember Drift',
    cat: 'animated',
    dots: ['#0d0a09', '#e88b4c'],
    ramBg: '#0d0a09',
    ramPrimary: 'rgba(232, 139, 76, 0.76)',
    ramSpark: '#f7cc86',
    qrFg: '#f4b07d',
    qrBg: '#0d0a09'
  },
  'caustic-glass': {
    label: 'Caustic Glass',
    cat: 'animated',
    dots: ['#060f13', '#49c5cf'],
    ramBg: '#060f13',
    ramPrimary: 'rgba(73, 197, 207, 0.74)',
    ramSpark: '#b7f2f5',
    qrFg: '#7de0e6',
    qrBg: '#060f13'
  },
  // Architectural Dark (3)
  'mineral-dusk': {
    label: 'Mineral Dusk',
    cat: 'dark',
    dots: ['#0c1219', '#6ad8b4'],
    ramBg: '#0c1219',
    ramPrimary: 'rgba(106, 216, 180, 0.72)',
    ramSpark: '#d8c8b0',
    qrFg: '#9ae8cd',
    qrBg: '#0c1219'
  },
  'monaco-espresso': {
    label: 'Monaco Espresso',
    cat: 'dark',
    dots: ['#14100d', '#d4af72'],
    ramBg: '#14100d',
    ramPrimary: 'rgba(212, 175, 114, 0.74)',
    ramSpark: '#e8cfa0',
    qrFg: '#e8cfa0',
    qrBg: '#14100d'
  },
  'stealth-mono': {
    label: 'Stealth Mono',
    cat: 'dark',
    dots: ['#0d0f10', '#c5ced4'],
    ramBg: '#0d0f10',
    ramPrimary: 'rgba(197, 206, 212, 0.64)',
    ramSpark: '#8f99a0',
    qrFg: '#d4dade',
    qrBg: '#0d0f10'
  },
  // Daylight Paper (3)
  'limestone-paper': {
    label: 'Limestone Paper',
    cat: 'light',
    dots: ['#f4f6f3', '#17684f'],
    ramBg: '#ebefe9',
    ramPrimary: 'rgba(23, 104, 79, 0.72)',
    ramSpark: '#8a7962',
    qrFg: '#17684f',
    qrBg: '#fbfcf9'
  },
  'solarized-sand': {
    label: 'Solarized Sand',
    cat: 'light',
    dots: ['#f6efe2', '#b8661f'],
    ramBg: '#ede3d0',
    ramPrimary: 'rgba(184, 102, 31, 0.74)',
    ramSpark: '#1f7a6e',
    qrFg: '#2a2319',
    qrBg: '#fcf8f0'
  },
  'swiss-ivory': {
    label: 'Swiss Ivory',
    cat: 'light',
    dots: ['#f6f6f4', '#d93b26'],
    ramBg: '#ecece8',
    ramPrimary: 'rgba(217, 59, 38, 0.74)',
    ramSpark: '#2b2e33',
    qrFg: '#171819',
    qrBg: '#fffffd'
  }
};

let currentTheme = 'matrix-rain';
let bgCanvasEnabled = true;
let camoActive = false;
let reducedMotion = false;
let bgRaf = 0;
let bgLastTime = 0;
let bgResizePending = true;
let lastCanvasW = 0;
let lastCanvasH = 0;
let lastRenderedTheme = '';
let matrixNeedsSeed = true;

let matrixDrops = [];
let matrixFontSize = 15;
let driftSparks = [];
let noirStreaks = [];
let noirBeads = [];
let orbitStars = [];
let hexPulses = [];
let tetrisBlocks = [];
let tetrisRipples = [];
let animT = 0;
let ramFrameFn = null;

const MATRIX_GLYPHS = '0123456789ABCDEFｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ';

export function getActiveTheme() {
  return currentTheme;
}

export function getQrPalette() {
  const meta = THEMES[currentTheme] || THEMES['mineral-dusk'];
  return { fg: meta.qrFg, bg: meta.qrBg };
}

export function isCamoActive() {
  return camoActive;
}

export function setCamo(on) {
  const next = Boolean(on);
  camoActive = next;
  const overlay = $('camoOverlay');
  const btnCamo = $('btnCamo');
  if (overlay) overlay.hidden = !next;
  if (btnCamo) btnCamo.setAttribute('aria-pressed', next ? 'true' : 'false');
  if (typeof document !== 'undefined') {
    document.title = next ? 'Infrastructure Maintenance Notes - Release 4.2.1' : 'Ephemeral Chat';
    if (next) {
      const pop = $('themePopover');
      if (pop) pop.hidden = true;
      const btnTheme = $('btnTheme');
      if (btnTheme) btnTheme.setAttribute('aria-expanded', 'false');
    }
  }
  syncCanvasLoop();
}

export function toggleCamo() {
  setCamo(!camoActive);
}

function setCategoryTab(scope, cat) {
  const tabAttr = scope === 'pop' ? 'data-pop-tab' : 'data-drawer-tab';
  const grid = scope === 'pop' ? $('themePopGrid') : $('drawerSwatches');
  document.querySelectorAll('[' + tabAttr + ']').forEach((tab) => {
    tab.setAttribute('aria-selected', tab.getAttribute(tabAttr) === cat ? 'true' : 'false');
  });
  if (grid) {
    grid.querySelectorAll('[data-theme-cat]').forEach((item) => {
      item.hidden = item.getAttribute('data-theme-cat') !== cat;
    });
  }
}

export function setTheme(name) {
  if (!THEMES[name]) return;
  currentTheme = name;
  const meta = THEMES[name];
  document.documentElement.dataset.theme = name;

  const label = $('activeThemeName');
  if (label) label.textContent = meta.label;
  const dotsWrap = $('activeThemeDots');
  if (dotsWrap) {
    const spans = dotsWrap.querySelectorAll('span');
    if (spans[0]) spans[0].style.background = meta.dots[0];
    if (spans[1]) spans[1].style.background = meta.dots[1];
  }

  document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.themePick === name ? 'true' : 'false');
  });

  setCategoryTab('pop', meta.cat);
  setCategoryTab('drawer', meta.cat);

  bgResizePending = true;
  matrixNeedsSeed = true;
  if (ramFrameFn) ramFrameFn(0);
  syncCanvasLoop();
}

export function setBgCanvasEnabled(on) {
  bgCanvasEnabled = Boolean(on);
  const b1 = $('btnBgCanvas');
  const b2 = $('btnBgCanvasDrawer');
  const c = $('themeBgCanvas');
  if (b1) b1.setAttribute('aria-pressed', bgCanvasEnabled ? 'true' : 'false');
  if (b2) b2.setAttribute('aria-pressed', bgCanvasEnabled ? 'true' : 'false');
  if (c) c.classList.toggle('paused', !bgCanvasEnabled);
  syncCanvasLoop();
}

function getCanvasViewport() {
  const w = Math.max(1, Math.round(window.innerWidth));
  const h = Math.max(1, Math.round(window.innerHeight));
  return { w, h };
}

function resetThemeParticles(w, h) {
  const isMobile = w <= 860;
  matrixFontSize = isMobile ? 14 : 15;
  const cols = Math.max(12, Math.floor(w / matrixFontSize));
  matrixDrops = new Array(cols);
  const rows = Math.max(12, Math.ceil(h / matrixFontSize));
  for (let i = 0; i < cols; i++) {
    matrixDrops[i] = {
      y: Math.random() * rows,
      speed: 0.42 + Math.random() * 0.72
    };
  }
  matrixNeedsSeed = true;

  // Ember Drift: delicate crisp volumetric micro-sparks
  const sparkCount = Math.min(72, Math.max(30, Math.floor((w * h) / (isMobile ? 12000 : 20000))));
  driftSparks = new Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    driftSparks[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.7 + Math.random() * 1.45,
      vy: 14 + Math.random() * 28,
      seed: Math.random() * Math.PI * 2,
      warm: Math.random() > 0.35
    };
  }

  // Noir Rain: minimalist smoked-glass streaks + tiny resting micro-beads
  const streakCount = Math.min(86, Math.max(36, Math.floor(w / (isMobile ? 10 : 16))));
  noirStreaks = new Array(streakCount);
  for (let i = 0; i < streakCount; i++) {
    noirStreaks[i] = {
      x: Math.random() * (w + 140),
      y: Math.random() * h,
      len: 26 + Math.random() * 54,
      speed: 190 + Math.random() * 220,
      a: 0.08 + Math.random() * 0.16,
      tint: Math.random() > 0.85
    };
  }
  const beadCount = isMobile ? 22 : 34;
  noirBeads = new Array(beadCount);
  for (let i = 0; i < beadCount; i++) {
    noirBeads[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.0 + Math.random() * 1.9,
      warm: i % 5 === 0,
      phase: Math.random() * Math.PI * 2
    };
  }

  // Deep Orbit: aerospace starfield dust
  const starCount = Math.min(110, Math.max(48, Math.floor((w * h) / (isMobile ? 9000 : 14000))));
  orbitStars = new Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const depth = 0.25 + Math.random() * 0.75;
    orbitStars[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.5 + depth * 1.15,
      speed: 2.5 + depth * 7.5,
      phase: Math.random() * Math.PI * 2,
      a: 0.22 + depth * 0.52
    };
  }

  // Cipher Hex: moving signal pulses across architectural hex mesh
  hexPulses = [
    { x: w * 0.2, y: h * 0.3, vx: 42, vy: 22, r: Math.min(w, h) * 0.34 },
    { x: w * 0.78, y: h * 0.66, vx: -36, vy: -26, r: Math.min(w, h) * 0.30 },
    { x: w * 0.52, y: h * 0.18, vx: -28, vy: 32, r: Math.min(w, h) * 0.26 }
  ];

  // Tetris Stage: isometric 3D extruded beveled tetrominoes across 3 depth planes
  const SHAPES = [
    [[0, 0], [1, 0], [2, 0], [3, 0]], // I
    [[0, 0], [1, 0], [0, 1], [1, 1]], // O
    [[1, 0], [0, 1], [1, 1], [2, 1]], // T
    [[1, 0], [2, 0], [0, 1], [1, 1]], // S
    [[0, 0], [1, 0], [1, 1], [2, 1]], // Z
    [[0, 0], [0, 1], [1, 1], [2, 1]], // J
    [[2, 0], [0, 1], [1, 1], [2, 1]]  // L
  ];
  const COLORS = [
    { top: 'rgba(77, 226, 242, 0.24)', side: 'rgba(34, 138, 168, 0.22)', edge: 'rgba(130, 242, 255, 0.42)' },
    { top: 'rgba(242, 168, 73, 0.23)', side: 'rgba(166, 98, 28, 0.22)', edge: 'rgba(255, 210, 128, 0.40)' },
    { top: 'rgba(155, 138, 255, 0.22)', side: 'rgba(84, 68, 168, 0.22)', edge: 'rgba(202, 192, 255, 0.36)' },
    { top: 'rgba(78, 226, 178, 0.20)', side: 'rgba(30, 136, 102, 0.20)', edge: 'rgba(148, 248, 212, 0.36)' }
  ];
  const count = isMobile ? 10 : 14;
  tetrisBlocks = new Array(count);
  for (let i = 0; i < count; i++) {
    const depth = i < count * 0.4 ? 0.52 : (i < count * 0.78 ? 0.78 : 1.04);
    tetrisBlocks[i] = {
      shape: SHAPES[i % SHAPES.length],
      pal: COLORS[i % COLORS.length],
      x: Math.random() * w,
      y: Math.random() * h * 0.92,
      vy: (10 + Math.random() * 14) * depth,
      rot: (Math.random() - 0.5) * 0.55,
      vrot: (Math.random() - 0.5) * 0.14,
      cell: (isMobile ? 14 : 18) * depth,
      depth
    };
  }
  tetrisRipples = [
    { p: 0.15, warm: false },
    { p: 0.65, warm: true }
  ];
}

function clampThemeParticles(w, h) {
  for (let i = 0; i < driftSparks.length; i++) {
    if (driftSparks[i].x > w) driftSparks[i].x %= Math.max(1, w);
    if (driftSparks[i].y > h) driftSparks[i].y %= Math.max(1, h);
  }
  for (let i = 0; i < noirStreaks.length; i++) {
    if (noirStreaks[i].y > h + 60) noirStreaks[i].y %= Math.max(1, h);
  }
  for (let i = 0; i < orbitStars.length; i++) {
    if (orbitStars[i].x > w) orbitStars[i].x %= Math.max(1, w);
    if (orbitStars[i].y > h) orbitStars[i].y %= Math.max(1, h);
  }
}

/* ---------- 1. Matrix Rain (KEPT UNTOUCHED) ---------- */
function seedMatrixCanvas(ctx, w, h) {
  ctx.fillStyle = '#060d09';
  ctx.fillRect(0, 0, w, h);
  ctx.font = matrixFontSize + 'px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const rows = Math.ceil(h / matrixFontSize);
  for (let i = 0; i < matrixDrops.length; i++) {
    const x = i * matrixFontSize;
    const headRow = Math.floor(matrixDrops[i].y) % rows;
    const tailLen = 8 + (i % 9);
    for (let t = tailLen; t >= 0; t--) {
      const ry = headRow - t;
      if (ry < 0) continue;
      const y = ry * matrixFontSize;
      const ch = MATRIX_GLYPHS[(i * 13 + ry * 7 + t) % MATRIX_GLYPHS.length];
      if (t === 0) {
        ctx.fillStyle = 'rgba(204, 255, 226, 0.94)';
      } else {
        const fade = Math.max(0.10, (1 - t / tailLen) * 0.66);
        ctx.fillStyle = 'rgba(62, 232, 133, ' + fade.toFixed(3) + ')';
      }
      ctx.fillText(ch, x, y);
    }
  }
  matrixNeedsSeed = false;
}

/* ---------- 2. Topographic Contour ---------- */
function renderTopoContour(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(w * 0.72, h * 0.24, 10, w * 0.72, h * 0.24, Math.max(w, h) * 0.72);
  bg.addColorStop(0, 'rgba(126, 200, 227, 0.08)');
  bg.addColorStop(1, 'rgba(8, 13, 18, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const lines = 15;
  const stepX = w <= 860 ? 18 : 24;
  ctx.lineWidth = 1;
  for (let l = 0; l < lines; l++) {
    const ny = (l + 0.5) / lines;
    const baseY = ny * h * 1.12 - h * 0.06;
    const major = l % 4 === 0;
    ctx.beginPath();
    for (let x = -stepX; x <= w + stepX; x += stepX) {
      const nx = x / Math.max(1, w);
      const ridge =
        Math.sin(nx * 5.2 + t * 0.16 + l * 0.34) * 26 +
        Math.cos(nx * 9.8 - t * 0.11 + l * 0.22) * 12 +
        Math.sin((nx + ny) * 4.0 + t * 0.09) * 18;
      const y = baseY + ridge;
      if (x === -stepX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = major
      ? 'rgba(168, 216, 234, 0.21)'
      : 'rgba(126, 200, 227, 0.09)';
    ctx.stroke();
  }
}

/* ---------- 3. Cipher Hex ---------- */
function renderCipherHex(ctx, w, h, dt, t) {
  ctx.clearRect(0, 0, w, h);
  if (dt > 0) {
    for (const p of hexPulses) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < 0 || p.x > w) p.vx = -p.vx;
      if (p.y < 0 || p.y > h) p.vy = -p.vy;
    }
  }
  const r = w <= 860 ? 28 : 34;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  const cols = Math.ceil(w / dx) + 2;
  const rows = Math.ceil(h / dy) + 2;
  ctx.lineWidth = 1;
  for (let c = -1; c < cols; c++) {
    const cx = c * dx;
    const yOff = (c & 1) ? dy * 0.5 : 0;
    for (let row = -1; row < rows; row++) {
      const cy = row * dy + yOff;
      let energy = 0;
      for (let i = 0; i < hexPulses.length; i++) {
        const p = hexPulses[i];
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < p.r) energy = Math.max(energy, 1 - d / p.r);
      }
      const shimmer = 0.032 + energy * 0.22 + 0.015 * Math.sin(t * 1.2 + c * 0.7 + row * 0.9);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = cx + Math.cos(a) * (r - 1.5);
        const py = cy + Math.sin(a) * (r - 1.5);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(104, 213, 200, ' + shimmer.toFixed(3) + ')';
      ctx.stroke();
      if (energy > 0.55) {
        ctx.fillStyle = 'rgba(104, 213, 200, ' + ((energy - 0.55) * 0.10).toFixed(3) + ')';
        ctx.fill();
      }
    }
  }
}

/* ---------- 4. Aurora Silk ---------- */
function renderAuroraSilk(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  const ribbons = [
    { y: 0.28, amp: 52, freq: 2.3, spd: 0.22, col: 'rgba(94, 224, 198, ', hSpan: 0.34, phase: 0.0 },
    { y: 0.44, amp: 64, freq: 1.9, spd: -0.17, col: 'rgba(116, 130, 246, ', hSpan: 0.38, phase: 1.8 },
    { y: 0.62, amp: 46, freq: 2.7, spd: 0.14, col: 'rgba(72, 184, 214, ', hSpan: 0.30, phase: 3.4 }
  ];
  const stepX = w <= 860 ? 22 : 28;
  for (let r = 0; r < ribbons.length; r++) {
    const rb = ribbons[r];
    const baseY = h * rb.y;
    const bandH = h * rb.hSpan;
    ctx.beginPath();
    for (let x = 0; x <= w + stepX; x += stepX) {
      const nx = x / Math.max(1, w);
      const y = baseY + Math.sin(nx * Math.PI * rb.freq + t * rb.spd + rb.phase) * rb.amp
        + Math.cos(nx * Math.PI * 1.3 - t * rb.spd * 0.7) * (rb.amp * 0.38);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(w + stepX, baseY + bandH);
    ctx.lineTo(0, baseY + bandH);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, baseY - rb.amp, 0, baseY + bandH);
    g.addColorStop(0, rb.col + '0.16)');
    g.addColorStop(0.42, rb.col + '0.07)');
    g.addColorStop(1, rb.col + '0)');
    ctx.fillStyle = g;
    ctx.fill();

    // Fine optical edge crest
    ctx.beginPath();
    for (let x = 0; x <= w + stepX; x += stepX) {
      const nx = x / Math.max(1, w);
      const y = baseY + Math.sin(nx * Math.PI * rb.freq + t * rb.spd + rb.phase) * rb.amp
        + Math.cos(nx * Math.PI * 1.3 - t * rb.spd * 0.7) * (rb.amp * 0.38);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rb.col + '0.28)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

/* ---------- 5. Deep Orbit ---------- */
function renderDeepOrbit(ctx, w, h, dt, t) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.52;
  const cy = h * 0.48;
  const minD = Math.min(w, h);
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, minD * 0.78);
  halo.addColorStop(0, 'rgba(110, 152, 224, 0.08)');
  halo.addColorStop(1, 'rgba(7, 9, 15, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Hairline aerospace orbital ellipses
  const rings = [0.24, 0.38, 0.54, 0.72];
  ctx.lineWidth = 0.9;
  for (let i = 0; i < rings.length; i++) {
    const rx = Math.max(w, h) * rings[i] * 0.62;
    const ry = rx * 0.36;
    const rot = -0.34 + i * 0.14 + Math.sin(t * 0.06 + i) * 0.04;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(158, 197, 254, ' + (0.055 + (i === 1 ? 0.045 : 0)).toFixed(3) + ')';
    ctx.stroke();
    // Moving satellite node
    const ang = t * (0.14 + i * 0.04) * (i % 2 ? -1 : 1) + i * 1.9;
    const sx = Math.cos(ang) * rx;
    const sy = Math.sin(ang) * ry;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(216, 232, 255, 0.65)';
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < orbitStars.length; i++) {
    const s = orbitStars[i];
    if (dt > 0) {
      s.x += s.speed * dt * 0.25;
      s.y -= s.speed * dt * 0.12;
      if (s.x > w + 4) s.x = -4;
      if (s.y < -4) s.y = h + 4;
    }
    const tw = s.a * (0.7 + 0.3 * Math.sin(t * 1.4 + s.phase));
    ctx.fillStyle = 'rgba(214, 228, 248, ' + tw.toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------- 6. Noir Rain ---------- */
function renderNoirRain(ctx, w, h, dt, t, staticMode) {
  ctx.clearRect(0, 0, w, h);
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, 'rgba(30, 48, 64, 0.14)');
  wash.addColorStop(1, 'rgba(8, 12, 16, 0.04)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < noirBeads.length; i++) {
    const b = noirBeads[i];
    const alpha = 0.04 + 0.03 * Math.sin(t * 0.9 + b.phase);
    const g = ctx.createRadialGradient(b.x, b.y, 0.5, b.x, b.y, b.r * 16);
    g.addColorStop(0, b.warm ? 'rgba(226, 185, 121, ' + (alpha * 1.6).toFixed(3) + ')' : 'rgba(143, 174, 196, ' + alpha.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(8, 12, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(b.x - b.r * 16, b.y - b.r * 16, b.r * 32, b.r * 32);
  }

  ctx.lineWidth = 1;
  for (let i = 0; i < noirStreaks.length; i++) {
    const d = noirStreaks[i];
    if (!staticMode && dt > 0) {
      d.y += d.speed * dt;
      d.x -= d.speed * 0.12 * dt;
      if (d.y > h + 60 || d.x < -40) {
        d.y = -40 - Math.random() * 120;
        d.x = Math.random() * (w + 140);
      }
    }
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.12, d.y + d.len);
    ctx.strokeStyle = d.tint
      ? 'rgba(226, 185, 121, ' + (d.a * 0.85).toFixed(3) + ')'
      : 'rgba(182, 208, 224, ' + d.a.toFixed(3) + ')';
    ctx.stroke();
  }
}

/* ---------- 7. Ember Drift ---------- */
function renderEmberDrift(ctx, w, h, dt, t) {
  ctx.clearRect(0, 0, w, h);
  const base = ctx.createRadialGradient(w * 0.5, h * 1.05, 10, w * 0.5, h * 1.05, Math.max(w, h) * 0.7);
  base.addColorStop(0, 'rgba(232, 139, 76, 0.12)');
  base.addColorStop(0.55, 'rgba(180, 82, 42, 0.04)');
  base.addColorStop(1, 'rgba(13, 10, 9, 0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < driftSparks.length; i++) {
    const p = driftSparks[i];
    if (dt > 0) {
      const curlX = Math.sin(p.y * 0.008 + t * 0.55 + p.seed) * 18;
      p.y -= p.vy * dt;
      p.x += curlX * dt;
      if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
    }
    const life = Math.max(0, Math.min(1, 1 - p.y / Math.max(1, h)));
    const a = (0.18 + 0.52 * Math.sin(t * 2.1 + p.seed) * 0.5 + 0.25) * (0.28 + 0.72 * (1 - life * 0.7));
    if (p.r > 1.35) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 3.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 139, 76, ' + (a * 0.16).toFixed(3) + ')';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.warm
      ? 'rgba(247, 204, 134, ' + a.toFixed(3) + ')'
      : 'rgba(232, 139, 76, ' + a.toFixed(3) + ')';
    ctx.fill();
  }
}

/* ---------- 8. Caustic Glass ---------- */
function renderCausticGlass(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(w * 0.24, h * 0.18, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
  bg.addColorStop(0, 'rgba(73, 197, 207, 0.09)');
  bg.addColorStop(0.55, 'rgba(18, 62, 74, 0.06)');
  bg.addColorStop(1, 'rgba(6, 15, 19, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle refractive caustic filaments intersecting gently
  const filaments = 9;
  const stepX = w <= 860 ? 20 : 26;
  for (let f = 0; f < filaments; f++) {
    const ny = (f + 0.5) / filaments;
    const baseY = h * ny;
    ctx.beginPath();
    for (let x = 0; x <= w + stepX; x += stepX) {
      const nx = x / Math.max(1, w);
      const y = baseY
        + Math.sin(nx * 6.8 + t * (0.28 + f * 0.03) + f * 1.3) * 28
        + Math.sin(nx * 13.4 - t * 0.21 + f * 0.7) * 9;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const alpha = 0.06 + 0.055 * (0.5 + 0.5 * Math.sin(t * 0.65 + f * 1.1));
    ctx.strokeStyle = 'rgba(142, 232, 238, ' + alpha.toFixed(3) + ')';
    ctx.lineWidth = f % 3 === 0 ? 1.5 : 0.9;
    ctx.stroke();
  }
}

/* ---------- 9. Tetris Stage (Smash / Tetris Effect 2.5D/3D) ---------- */
function drawIsoBevelCube(ctx, x, y, s, pal) {
  const d = s * 0.36;
  // Front face
  ctx.fillStyle = pal.top;
  ctx.fillRect(x, y, s, s);
  // Right extruded depth bevel
  ctx.fillStyle = pal.side;
  ctx.beginPath();
  ctx.moveTo(x + s, y);
  ctx.lineTo(x + s + d, y - d * 0.65);
  ctx.lineTo(x + s + d, y + s - d * 0.65);
  ctx.lineTo(x + s, y + s);
  ctx.closePath();
  ctx.fill();
  // Top extruded bevel
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + d, y - d * 0.65);
  ctx.lineTo(x + s + d, y - d * 0.65);
  ctx.lineTo(x + s, y);
  ctx.closePath();
  ctx.fill();
  // Crisp hairline bevel rim
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 0.85;
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  // Subtle inner glossy bevel highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(x + 2, y + 2, s - 4, Math.max(2, s * 0.22));
}

function renderTetrisStage(ctx, w, h, dt, t) {
  ctx.clearRect(0, 0, w, h);
  const horizonY = h * 0.72;
  const cx = w * 0.5;

  // Deep volumetric zenith light shafts (restrained dark-luxury luminance)
  const shaft = ctx.createRadialGradient(cx, -h * 0.08, 20, cx, horizonY, Math.max(w, h) * 0.88);
  shaft.addColorStop(0, 'rgba(77, 226, 242, 0.13)');
  shaft.addColorStop(0.45, 'rgba(26, 36, 72, 0.09)');
  shaft.addColorStop(1, 'rgba(7, 8, 15, 0)');
  ctx.fillStyle = shaft;
  ctx.fillRect(0, 0, w, h);

  const warmPool = ctx.createRadialGradient(cx, horizonY + 12, 8, cx, horizonY + 12, w * 0.52);
  warmPool.addColorStop(0, 'rgba(242, 168, 73, 0.11)');
  warmPool.addColorStop(1, 'rgba(7, 8, 15, 0)');
  ctx.fillStyle = warmPool;
  ctx.fillRect(0, horizonY - 120, w, h - horizonY + 120);

  // Subtle diagonal light beams behind stage
  for (let b = -1; b <= 1; b++) {
    const bx = cx + b * (w * 0.22);
    const beam = ctx.createLinearGradient(bx, 0, bx + b * 60, horizonY);
    beam.addColorStop(0, b === 0 ? 'rgba(77, 226, 242, 0.07)' : 'rgba(242, 168, 73, 0.045)');
    beam.addColorStop(1, 'rgba(7, 8, 15, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(bx - 36, 0);
    ctx.lineTo(bx + 36, 0);
    ctx.lineTo(bx + 120 + b * 30, horizonY);
    ctx.lineTo(bx - 120 + b * 30, horizonY);
    ctx.closePath();
    ctx.fill();
  }

  // Perspective 3D depth well grid converging toward center horizon
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(77, 226, 242, 0.08)';
  const cols = 10;
  for (let i = -cols; i <= cols; i++) {
    const xBottom = cx + i * (w * 0.11);
    const xTop = cx + i * (w * 0.025);
    ctx.beginPath();
    ctx.moveTo(xTop, horizonY);
    ctx.lineTo(xBottom, h);
    ctx.stroke();
  }
  for (let r = 0; r < 7; r++) {
    const f = ((r / 7) + (t * 0.08)) % 1;
    const y = horizonY + Math.pow(f, 1.85) * (h - horizonY);
    ctx.strokeStyle = 'rgba(77, 226, 242, ' + (0.04 + f * 0.09).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Drifting isometric 3D extruded beveled tetrominoes
  for (let i = 0; i < tetrisBlocks.length; i++) {
    const b = tetrisBlocks[i];
    if (dt > 0) {
      b.y += b.vy * dt;
      b.rot += b.vrot * dt;
      if (b.y > h + 80) {
        b.y = -80 - Math.random() * 60;
        b.x = Math.random() * w;
      }
    }
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    for (let k = 0; k < b.shape.length; k++) {
      const [gx, gy] = b.shape[k];
      drawIsoBevelCube(ctx, (gx - 1.5) * b.cell, (gy - 1.0) * b.cell, b.cell - 1.2, b.pal);
    }
    ctx.restore();
  }

  // Line-clear cyan/amber ripple waves expanding across horizon
  for (let i = 0; i < tetrisRipples.length; i++) {
    const rp = tetrisRipples[i];
    if (dt > 0) {
      rp.p += dt * 0.16;
      if (rp.p > 1) rp.p = 0;
    }
    const ry = horizonY - rp.p * (horizonY * 0.42);
    const alpha = Math.sin(rp.p * Math.PI) * 0.24;
    ctx.fillStyle = rp.warm
      ? 'rgba(242, 168, 73, ' + alpha.toFixed(3) + ')'
      : 'rgba(77, 226, 242, ' + alpha.toFixed(3) + ')';
    ctx.fillRect(0, ry, w, 1.5);
  }

  // Sleek Smash-style suspended dark-obsidian horizon platform (foreground plane)
  const platW = Math.min(w * 0.78, 560);
  const platH = 14;
  const px = cx - platW * 0.5;
  ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
  ctx.beginPath();
  ctx.moveTo(px + 20, horizonY);
  ctx.lineTo(px + platW - 20, horizonY);
  ctx.lineTo(px + platW, horizonY + platH);
  ctx.lineTo(px, horizonY + platH);
  ctx.closePath();
  ctx.fill();
  const edgeGrad = ctx.createLinearGradient(px, horizonY, px + platW, horizonY);
  edgeGrad.addColorStop(0, 'rgba(77, 226, 242, 0.08)');
  edgeGrad.addColorStop(0.5, 'rgba(77, 226, 242, 0.62)');
  edgeGrad.addColorStop(1, 'rgba(242, 168, 73, 0.22)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(px + 18, horizonY - 1, platW - 36, 2);
}

function drawStaticBackdrop(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (currentTheme === 'matrix-rain') {
    seedMatrixCanvas(ctx, w, h);
  } else if (currentTheme === 'tetris-stage') {
    renderTetrisStage(ctx, w, h, 0, 0);
  } else if (currentTheme === 'tetris-stage') {
    renderTetrisStage(ctx, w, h, dt, animT);
  } else if (currentTheme === 'topo-contour') {
    renderTopoContour(ctx, w, h, 0);
  } else if (currentTheme === 'cipher-hex') {
    renderCipherHex(ctx, w, h, 0, 0);
  } else if (currentTheme === 'aurora-silk') {
    renderAuroraSilk(ctx, w, h, 0);
  } else if (currentTheme === 'deep-orbit') {
    renderDeepOrbit(ctx, w, h, 0, 0);
  } else if (currentTheme === 'noir-rain') {
    renderNoirRain(ctx, w, h, 0, 0, true);
  } else if (currentTheme === 'ember-drift') {
    renderEmberDrift(ctx, w, h, 0, 0);
  } else if (currentTheme === 'caustic-glass') {
    renderCausticGlass(ctx, w, h, 0);
  } else if (currentTheme === 'mineral-dusk') {
    const g1 = ctx.createRadialGradient(w * 0.16, h * 0.14, 10, w * 0.16, h * 0.14, Math.max(w, h) * 0.62);
    g1.addColorStop(0, 'rgba(106, 216, 180, 0.15)');
    g1.addColorStop(1, 'rgba(106, 216, 180, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
    const g2 = ctx.createRadialGradient(w * 0.84, h * 0.82, 10, w * 0.84, h * 0.82, Math.max(w, h) * 0.56);
    g2.addColorStop(0, 'rgba(216, 200, 176, 0.13)');
    g2.addColorStop(1, 'rgba(216, 200, 176, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'monaco-espresso') {
    const g1 = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, Math.max(w, h) * 0.62);
    g1.addColorStop(0, 'rgba(212, 175, 114, 0.18)');
    g1.addColorStop(1, 'rgba(212, 175, 114, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
    const g2 = ctx.createRadialGradient(w * 0.18, h * 0.84, 10, w * 0.18, h * 0.84, Math.max(w, h) * 0.52);
    g2.addColorStop(0, 'rgba(176, 134, 88, 0.12)');
    g2.addColorStop(1, 'rgba(176, 134, 88, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'limestone-paper') {
    const g = ctx.createRadialGradient(w * 0.82, h * 0.14, 10, w * 0.82, h * 0.14, Math.max(w, h) * 0.58);
    g.addColorStop(0, 'rgba(23, 104, 79, 0.12)');
    g.addColorStop(1, 'rgba(23, 104, 79, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(24, 35, 31, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
  } else if (currentTheme === 'solarized-sand') {
    const g = ctx.createRadialGradient(w * 0.18, h * 0.14, 10, w * 0.18, h * 0.14, Math.max(w, h) * 0.60);
    g.addColorStop(0, 'rgba(184, 102, 31, 0.14)');
    g.addColorStop(1, 'rgba(184, 102, 31, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const g2 = ctx.createRadialGradient(w * 0.85, h * 0.84, 10, w * 0.85, h * 0.84, Math.max(w, h) * 0.50);
    g2.addColorStop(0, 'rgba(31, 122, 110, 0.10)');
    g2.addColorStop(1, 'rgba(31, 122, 110, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'swiss-ivory') {
    ctx.strokeStyle = 'rgba(23, 24, 25, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    const g = ctx.createRadialGradient(w * 0.86, h * 0.10, 8, w * 0.86, h * 0.10, Math.min(w, h) * 0.45);
    g.addColorStop(0, 'rgba(217, 59, 38, 0.09)');
    g.addColorStop(1, 'rgba(217, 59, 38, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'stealth-mono') {
    ctx.strokeStyle = 'rgba(197, 206, 212, 0.055)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 26) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
    const g = ctx.createRadialGradient(w * 0.5, h * 0.35, 10, w * 0.5, h * 0.35, Math.max(w, h) * 0.55);
    g.addColorStop(0, 'rgba(197, 206, 212, 0.07)');
    g.addColorStop(1, 'rgba(197, 206, 212, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

function stepBgCanvas(now) {
  bgRaf = 0;
  const canvas = $('themeBgCanvas');
  if (!canvas || !bgCanvasEnabled || camoActive) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const vp = getCanvasViewport();
  const w = vp.w;
  const h = vp.h;
  const isMobile = w <= 860;
  const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2.0);
  const minFrameMs = isMobile ? 24 : 16;

  if (!bgResizePending && bgLastTime && (now - bgLastTime) < minFrameMs && !reducedMotion) {
    bgRaf = window.requestAnimationFrame(stepBgCanvas);
    return;
  }

  const targetW = Math.floor(w * dpr);
  const targetH = Math.floor(h * dpr);
  const themeChanged = currentTheme !== lastRenderedTheme;
  const needSize = canvas.width !== targetW || canvas.height !== targetH;
  if (bgResizePending || themeChanged || needSize) {
    if (needSize) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const majorResize = lastCanvasW === 0 || Math.abs(w - lastCanvasW) > 24 || Math.abs(h - lastCanvasH) > 180;
    if (themeChanged || majorResize) {
      resetThemeParticles(w, h);
    } else {
      clampThemeParticles(w, h);
      matrixNeedsSeed = currentTheme === 'matrix-rain';
    }
    lastCanvasW = w;
    lastCanvasH = h;
    lastRenderedTheme = currentTheme;
    if (currentTheme === 'matrix-rain' && (matrixNeedsSeed || needSize)) {
      seedMatrixCanvas(ctx, w, h);
    } else if (needSize || themeChanged) {
      ctx.clearRect(0, 0, w, h);
    }
    bgResizePending = false;
  }

  const dt = Math.min(0.06, Math.max(0.008, (now - (bgLastTime || now)) / 1000));
  bgLastTime = now;
  animT += dt;

  if (reducedMotion) {
    drawStaticBackdrop(ctx, w, h);
    return;
  }

  if (currentTheme === 'matrix-rain') {
    if (matrixNeedsSeed) seedMatrixCanvas(ctx, w, h);
    ctx.fillStyle = 'rgba(6, 13, 9, 0.08)';
    ctx.fillRect(0, 0, w, h);
    ctx.font = matrixFontSize + 'px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    for (let i = 0; i < matrixDrops.length; i++) {
      const drop = matrixDrops[i];
      const ch = MATRIX_GLYPHS[Math.floor(Math.random() * MATRIX_GLYPHS.length)];
      const x = i * matrixFontSize;
      const y = drop.y * matrixFontSize;
      ctx.fillStyle = Math.random() > 0.82 ? 'rgba(204, 255, 226, 0.94)' : 'rgba(62, 232, 133, 0.62)';
      ctx.fillText(ch, x, y);
      drop.y += drop.speed * (dt * 26);
      if (y > h && Math.random() > 0.968) {
        drop.y = 0;
        drop.speed = 0.42 + Math.random() * 0.72;
      }
    }
  } else if (currentTheme === 'tetris-stage') {
    renderTetrisStage(ctx, w, h, dt, animT);
  } else if (currentTheme === 'topo-contour') {
    renderTopoContour(ctx, w, h, animT);
  } else if (currentTheme === 'cipher-hex') {
    renderCipherHex(ctx, w, h, dt, animT);
  } else if (currentTheme === 'aurora-silk') {
    renderAuroraSilk(ctx, w, h, animT);
  } else if (currentTheme === 'deep-orbit') {
    renderDeepOrbit(ctx, w, h, dt, animT);
  } else if (currentTheme === 'noir-rain') {
    renderNoirRain(ctx, w, h, dt, animT, false);
  } else if (currentTheme === 'ember-drift') {
    renderEmberDrift(ctx, w, h, dt, animT);
  } else if (currentTheme === 'caustic-glass') {
    renderCausticGlass(ctx, w, h, animT);
  } else if (currentTheme === 'mineral-dusk') {
    const t = animT * 0.22;
    ctx.clearRect(0, 0, w, h);
    const x1 = w * (0.18 + Math.sin(t) * 0.04);
    const y1 = h * (0.16 + Math.cos(t * 0.8) * 0.03);
    const g1 = ctx.createRadialGradient(x1, y1, 10, x1, y1, Math.max(w, h) * 0.58);
    g1.addColorStop(0, 'rgba(106, 216, 180, 0.14)');
    g1.addColorStop(1, 'rgba(106, 216, 180, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const x2 = w * (0.84 + Math.cos(t * 0.7) * 0.04);
    const y2 = h * (0.82 + Math.sin(t * 0.9) * 0.03);
    const g2 = ctx.createRadialGradient(x2, y2, 10, x2, y2, Math.max(w, h) * 0.52);
    g2.addColorStop(0, 'rgba(216, 200, 176, 0.12)');
    g2.addColorStop(1, 'rgba(216, 200, 176, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else {
    drawStaticBackdrop(ctx, w, h);
    return;
  }

  bgRaf = window.requestAnimationFrame(stepBgCanvas);
}

function syncCanvasLoop() {
  if (typeof window === 'undefined') return;
  if (bgRaf) {
    window.cancelAnimationFrame(bgRaf);
    bgRaf = 0;
  }
  const canvas = $('themeBgCanvas');
  if (!canvas) return;
  if (!bgCanvasEnabled || camoActive) {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  bgLastTime = 0;
  bgRaf = window.requestAnimationFrame(stepBgCanvas);
}

function initPremiumShell() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  bgCanvasEnabled = true;

  const btnTheme = $('btnTheme');
  const pop = $('themePopover');
  const btnCloseTheme = $('btnCloseTheme');
  const setPopOpen = (open) => {
    if (!pop || !btnTheme) return;
    pop.hidden = !open;
    btnTheme.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  if (btnTheme && pop) {
    btnTheme.addEventListener('click', (e) => {
      e.stopPropagation();
      setPopOpen(pop.hidden);
    });
    if (btnCloseTheme) btnCloseTheme.addEventListener('click', () => setPopOpen(false));
    document.addEventListener('click', (e) => {
      if (!pop.hidden && !pop.contains(e.target) && !btnTheme.contains(e.target)) {
        setPopOpen(false);
      }
    });
  }

  document.querySelectorAll('[data-pop-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      setCategoryTab('pop', tab.getAttribute('data-pop-tab'));
    });
  });

  document.querySelectorAll('[data-drawer-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      setCategoryTab('drawer', tab.getAttribute('data-drawer-tab'));
    });
  });

  document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTheme(btn.dataset.themePick);
    });
  });

  const onToggleCanvas = () => {
    if (reducedMotion && !bgCanvasEnabled) {
      toast('Reduced motion is enabled in your OS settings. Static backdrop active.');
    }
    setBgCanvasEnabled(!bgCanvasEnabled);
  };
  const b1 = $('btnBgCanvas');
  const b2 = $('btnBgCanvasDrawer');
  if (b1) b1.addEventListener('click', onToggleCanvas);
  if (b2) b2.addEventListener('click', onToggleCanvas);

  const onViewportResize = () => {
    // Do not thrash/reallocate the fixed backdrop canvas when the mobile keyboard opens during live chat.
    const w = Math.round(window.innerWidth);
    if (document.body.classList.contains('phase-live') && lastCanvasW > 0 && Math.abs(w - lastCanvasW) <= 4) {
      return;
    }
    bgResizePending = true;
    if (bgCanvasEnabled && !camoActive && !bgRaf) syncCanvasLoop();
  };
  window.addEventListener('resize', onViewportResize, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (bgRaf) { window.cancelAnimationFrame(bgRaf); bgRaf = 0; }
    } else if (bgCanvasEnabled && !camoActive) {
      syncCanvasLoop();
    }
  });

  const panel = $('forgePanel');
  if (panel && !reducedMotion) {
    panel.addEventListener('pointermove', (e) => {
      const r = panel.getBoundingClientRect();
      panel.style.setProperty('--mx', (e.clientX - r.left).toFixed(1) + 'px');
      panel.style.setProperty('--my', (e.clientY - r.top).toFixed(1) + 'px');
    });
  }

  const wipe = $('forgeWipe');
  let wipeTimer = 0;
  if (wipe && !reducedMotion) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 128; i++) {
      const cell = document.createElement('span');
      const delay = ((i % 16) * 14 + Math.floor(i / 16) * 11) % 160;
      const cls = i % 17 === 0 ? 'px-cell crimson' : (i % 11 === 0 ? 'px-cell accent' : 'px-cell');
      cell.className = cls;
      cell.style.animationDelay = delay + 'ms';
      frag.appendChild(cell);
    }
    wipe.appendChild(frag);
    const triggerWipe = () => {
      wipe.classList.remove('active');
      void wipe.offsetWidth;
      wipe.classList.add('active');
      clearTimeout(wipeTimer);
      wipeTimer = setTimeout(() => wipe.classList.remove('active'), 420);
    };
    document.querySelectorAll('.mode-tab, .role-btn').forEach((btn) => {
      btn.addEventListener('click', triggerWipe);
    });
  }

  const canvas = $('appKeyCanvas');
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];
  let tick = 0;
  function renderRamFrame(step) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const meta = THEMES[currentTheme] || THEMES['mineral-dusk'];
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = meta.ramBg;
    ctx.fillRect(0, 0, w, h);

    const cell = 6;
    const cols = Math.floor(w / cell);
    const rows = Math.floor(h / cell);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const wave = Math.sin((x + step * 0.6) * 0.24) * Math.cos((y - step * 0.2) * 0.38);
        const val = 0.5 + 0.5 * wave;
        const threshold = (bayer[y & 3][x & 3] + 0.5) / 16;
        if (val > threshold) {
          const hot = ((x * 7 + y * 13 + step) % 29) === 0;
          ctx.fillStyle = hot ? meta.ramSpark : meta.ramPrimary;
          ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        }
      }
    }
  }
  ramFrameFn = renderRamFrame;

  setTheme('matrix-rain');
  setBgCanvasEnabled(true);

  if (canvas) {
    renderRamFrame(0);
    if (!reducedMotion) {
      setInterval(() => {
        if (document.hidden || camoActive) return;
        tick = (tick + 1) & 1023;
        renderRamFrame(tick);
      }, 65);
    }
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPremiumShell, { once: true });
  } else {
    initPremiumShell();
  }
}
