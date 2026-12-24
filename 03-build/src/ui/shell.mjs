// Small DOM helpers, memory-only 14-Theme Studio, live canvas engine,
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
  // Animated Live Canvas (8)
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
  'demon-ember': {
    label: 'Demon Ember',
    cat: 'animated',
    dots: ['#120c0b', '#e85634'],
    ramBg: '#120c0b',
    ramPrimary: 'rgba(232, 86, 52, 0.78)',
    ramSpark: '#f0b34c',
    qrFg: '#f4eae2',
    qrBg: '#120c0b'
  },
  'water-breathing': {
    label: 'Water Breathing',
    cat: 'animated',
    dots: ['#07141f', '#2ec4d6'],
    ramBg: '#07141f',
    ramPrimary: 'rgba(46, 196, 214, 0.78)',
    ramSpark: '#8cece3',
    qrFg: '#8cece3',
    qrBg: '#07141f'
  },
  'tactical-cs': {
    label: 'Tactical Radar',
    cat: 'animated',
    dots: ['#0f1310', '#dfa035'],
    ramBg: '#0f1310',
    ramPrimary: 'rgba(223, 160, 53, 0.76)',
    ramSpark: '#8fb588',
    qrFg: '#dfa035',
    qrBg: '#0f1310'
  },
  'blade-rain': {
    label: 'Blade Rain',
    cat: 'animated',
    dots: ['#081116', '#e6a23c'],
    ramBg: '#081116',
    ramPrimary: 'rgba(71, 199, 191, 0.76)',
    ramSpark: '#e6a23c',
    qrFg: '#47c7bf',
    qrBg: '#081116'
  },
  'nordic-aurora': {
    label: 'Nordic Aurora',
    cat: 'animated',
    dots: ['#09151d', '#4fd4e0'],
    ramBg: '#09151d',
    ramPrimary: 'rgba(79, 212, 224, 0.76)',
    ramSpark: '#7be8c4',
    qrFg: '#7be8c4',
    qrBg: '#09151d'
  },
  'ocean-sonar': {
    label: 'Ocean Sonar',
    cat: 'animated',
    dots: ['#06111a', '#34d1bf'],
    ramBg: '#06111a',
    ramPrimary: 'rgba(52, 209, 191, 0.76)',
    ramSpark: '#76e8dc',
    qrFg: '#34d1bf',
    qrBg: '#06111a'
  },
  'amber-crt': {
    label: 'Amber CRT',
    cat: 'animated',
    dots: ['#120e07', '#f0a830'],
    ramBg: '#120e07',
    ramPrimary: 'rgba(240, 168, 48, 0.78)',
    ramSpark: '#f7cf74',
    qrFg: '#f0a830',
    qrBg: '#120e07'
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

let currentTheme = 'mineral-dusk';
let bgCanvasEnabled = true;
let camoActive = false;
let reducedMotion = false;
let bgRaf = 0;
let bgLastTime = 0;
let bgResizePending = true;

let matrixDrops = [];
let matrixFontSize = 15;
let embers = [];
let rainDrops = [];
let bokehOrbs = [];
let radarBlips = [];
let sonarPings = [];
let animT = 0;
let crtScanY = 0;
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

function resetThemeParticles(w, h) {
  const cols = Math.max(12, Math.floor(w / matrixFontSize));
  matrixDrops = new Array(cols);
  for (let i = 0; i < cols; i++) {
    matrixDrops[i] = {
      y: Math.random() * (h / matrixFontSize),
      speed: 0.35 + Math.random() * 0.65
    };
  }

  const emberCount = Math.min(72, Math.max(26, Math.floor((w * h) / 22000)));
  embers = new Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    embers[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.0 + Math.random() * 2.5,
      vy: 0.32 + Math.random() * 0.72,
      vx: (Math.random() - 0.5) * 0.42,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() > 0.52
    };
  }

  const rainCount = Math.min(110, Math.max(42, Math.floor(w / 14)));
  rainDrops = new Array(rainCount);
  for (let i = 0; i < rainCount; i++) {
    rainDrops[i] = {
      x: Math.random() * (w + 180),
      y: Math.random() * h,
      len: 14 + Math.random() * 24,
      speed: 240 + Math.random() * 260,
      teal: Math.random() > 0.45,
      a: 0.12 + Math.random() * 0.24
    };
  }

  bokehOrbs = new Array(14);
  for (let i = 0; i < bokehOrbs.length; i++) {
    bokehOrbs[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 36 + Math.random() * 84,
      amber: i % 2 === 0,
      phase: Math.random() * Math.PI * 2,
      drift: 0.25 + Math.random() * 0.35
    };
  }

  radarBlips = [
    { ang: 0.65, dist: 0.32 },
    { ang: 2.15, dist: 0.58 },
    { ang: 3.70, dist: 0.44 },
    { ang: 4.95, dist: 0.72 },
    { ang: 5.80, dist: 0.28 }
  ];

  sonarPings = [
    { cx: 0.26, cy: 0.32, r: 0.15, speed: 0.18 },
    { cx: 0.76, cy: 0.68, r: 0.58, speed: 0.15 },
    { cx: 0.50, cy: 0.48, r: 0.85, speed: 0.16 }
  ];

  crtScanY = 0;
}

function drawStaticBackdrop(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (currentTheme === 'mineral-dusk') {
    const g1 = ctx.createRadialGradient(w * 0.16, h * 0.14, 10, w * 0.16, h * 0.14, Math.max(w, h) * 0.55);
    g1.addColorStop(0, 'rgba(106, 216, 180, 0.09)');
    g1.addColorStop(1, 'rgba(106, 216, 180, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
    const g2 = ctx.createRadialGradient(w * 0.84, h * 0.82, 10, w * 0.84, h * 0.82, Math.max(w, h) * 0.48);
    g2.addColorStop(0, 'rgba(216, 200, 176, 0.08)');
    g2.addColorStop(1, 'rgba(216, 200, 176, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'monaco-espresso') {
    const g = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, Math.max(w, h) * 0.55);
    g.addColorStop(0, 'rgba(212, 175, 114, 0.10)');
    g.addColorStop(1, 'rgba(212, 175, 114, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'limestone-paper') {
    const g = ctx.createRadialGradient(w * 0.82, h * 0.12, 10, w * 0.82, h * 0.12, Math.max(w, h) * 0.52);
    g.addColorStop(0, 'rgba(23, 104, 79, 0.07)');
    g.addColorStop(1, 'rgba(23, 104, 79, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'solarized-sand') {
    const g = ctx.createRadialGradient(w * 0.18, h * 0.12, 10, w * 0.18, h * 0.12, Math.max(w, h) * 0.54);
    g.addColorStop(0, 'rgba(184, 102, 31, 0.08)');
    g.addColorStop(1, 'rgba(184, 102, 31, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'swiss-ivory') {
    ctx.strokeStyle = 'rgba(23, 24, 25, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
  } else if (currentTheme === 'stealth-mono') {
    ctx.strokeStyle = 'rgba(197, 206, 212, 0.025)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
  } else if (currentTheme === 'demon-ember') {
    const warm = ctx.createRadialGradient(w * 0.5, h * 1.02, 10, w * 0.5, h * 1.02, Math.max(w, h) * 0.72);
    warm.addColorStop(0, 'rgba(232, 86, 52, 0.16)');
    warm.addColorStop(0.55, 'rgba(240, 179, 76, 0.06)');
    warm.addColorStop(1, 'rgba(18, 12, 11, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'water-breathing') {
    const sea = ctx.createRadialGradient(w * 0.72, h * 0.24, 10, w * 0.72, h * 0.24, Math.max(w, h) * 0.65);
    sea.addColorStop(0, 'rgba(46, 196, 214, 0.14)');
    sea.addColorStop(1, 'rgba(7, 20, 31, 0)');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'tactical-cs') {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.44;
    ctx.strokeStyle = 'rgba(143, 181, 136, 0.12)';
    ctx.lineWidth = 1;
    for (let k = 1; k <= 4; k++) {
      ctx.beginPath(); ctx.arc(cx, cy, (maxR / 4) * k, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (currentTheme === 'blade-rain') {
    const g1 = ctx.createRadialGradient(w * 0.2, h * 0.2, 10, w * 0.2, h * 0.2, Math.max(w, h) * 0.5);
    g1.addColorStop(0, 'rgba(230, 162, 60, 0.11)');
    g1.addColorStop(1, 'rgba(8, 17, 22, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'nordic-aurora') {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(79, 212, 224, 0.12)');
    g.addColorStop(1, 'rgba(123, 232, 196, 0.04)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'ocean-sonar') {
    ctx.strokeStyle = 'rgba(52, 209, 191, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.28, 0, Math.PI * 2); ctx.stroke();
  } else if (currentTheme === 'amber-crt') {
    ctx.fillStyle = 'rgba(240, 168, 48, 0.045)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  }
}

function stepBgCanvas(now) {
  bgRaf = 0;
  const canvas = $('themeBgCanvas');
  if (!canvas || !bgCanvasEnabled || camoActive) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (bgResizePending || canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    resetThemeParticles(w, h);
    ctx.clearRect(0, 0, w, h);
    if (currentTheme === 'matrix-rain') {
      ctx.fillStyle = '#060d09';
      ctx.fillRect(0, 0, w, h);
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
    ctx.fillStyle = 'rgba(6, 13, 9, 0.09)';
    ctx.fillRect(0, 0, w, h);
    ctx.font = matrixFontSize + 'px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    for (let i = 0; i < matrixDrops.length; i++) {
      const drop = matrixDrops[i];
      const ch = MATRIX_GLYPHS[Math.floor(Math.random() * MATRIX_GLYPHS.length)];
      const x = i * matrixFontSize;
      const y = drop.y * matrixFontSize;
      ctx.fillStyle = Math.random() > 0.90 ? 'rgba(186, 255, 214, 0.85)' : 'rgba(62, 232, 133, 0.46)';
      ctx.fillText(ch, x, y);
      drop.y += drop.speed * (dt * 28);
      if (y > h && Math.random() > 0.972) {
        drop.y = 0;
        drop.speed = 0.35 + Math.random() * 0.65;
      }
    }
  } else if (currentTheme === 'demon-ember') {
    ctx.clearRect(0, 0, w, h);
    const warm = ctx.createRadialGradient(w * 0.5, h * 1.06, 10, w * 0.5, h * 1.06, Math.max(w, h) * 0.74);
    warm.addColorStop(0, 'rgba(232, 86, 52, 0.18)');
    warm.addColorStop(0.5, 'rgba(240, 179, 76, 0.06)');
    warm.addColorStop(1, 'rgba(18, 12, 11, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    // Hinokami golden-vermilion breath arcs
    for (let a = 0; a < 2; a++) {
      ctx.beginPath();
      const baseY = h * (0.34 + a * 0.30);
      for (let x = 0; x <= w; x += 26) {
        const y = baseY + Math.sin(x * 0.0045 - animT * (0.9 + a * 0.25) + a * 2.1) * 38
          + Math.cos(x * 0.002 + animT * 0.5) * 18;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = a === 0 ? 'rgba(240, 179, 76, 0.14)' : 'rgba(232, 86, 52, 0.14)';
      ctx.lineWidth = a === 0 ? 2.2 : 1.6;
      ctx.stroke();
    }

    for (let i = 0; i < embers.length; i++) {
      const p = embers[i];
      p.phase += dt * 2.0;
      p.y -= p.vy * (dt * 48);
      p.x += (p.vx + Math.sin(p.phase) * 0.34) * (dt * 44);
      if (p.y < -12) {
        p.y = h + 12;
        p.x = Math.random() * w;
      }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
      const alpha = 0.26 + 0.38 * (0.5 + 0.5 * Math.sin(p.phase * 1.4));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.gold
        ? 'rgba(240, 179, 76, ' + alpha.toFixed(3) + ')'
        : 'rgba(232, 86, 52, ' + alpha.toFixed(3) + ')';
      ctx.fill();
    }
  } else if (currentTheme === 'water-breathing') {
    ctx.clearRect(0, 0, w, h);
    const layers = [
      { y: h * 0.28, amp: 28, freq: 0.0055, speed: 0.72, fill: 'rgba(46, 196, 214, 0.08)', stroke: 'rgba(140, 236, 227, 0.24)' },
      { y: h * 0.52, amp: 36, freq: 0.0042, speed: 0.54, fill: 'rgba(28, 152, 180, 0.09)', stroke: 'rgba(46, 196, 214, 0.28)' },
      { y: h * 0.74, amp: 24, freq: 0.0064, speed: 0.88, fill: 'rgba(140, 236, 227, 0.06)', stroke: 'rgba(184, 227, 230, 0.22)' }
    ];
    for (let l = 0; l < layers.length; l++) {
      const L = layers[l];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 20) {
        const y = L.y + Math.sin(x * L.freq + animT * L.speed + l * 1.7) * L.amp
          + Math.sin(x * L.freq * 2.1 - animT * L.speed * 0.7) * (L.amp * 0.28);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = L.fill;
      ctx.fill();

      ctx.beginPath();
      for (let x = 0; x <= w; x += 20) {
        const y = L.y + Math.sin(x * L.freq + animT * L.speed + l * 1.7) * L.amp
          + Math.sin(x * L.freq * 2.1 - animT * L.speed * 0.7) * (L.amp * 0.28);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = L.stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  } else if (currentTheme === 'tactical-cs') {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.hypot(w, h) * 0.44;

    // Subtle olive-gunmetal grid
    ctx.strokeStyle = 'rgba(143, 181, 136, 0.045)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }

    // Concentric topographic range rings
    ctx.strokeStyle = 'rgba(143, 181, 136, 0.11)';
    for (let k = 1; k <= 5; k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (maxR / 5) * k, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.strokeStyle = 'rgba(223, 160, 53, 0.08)';
    ctx.beginPath(); ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR); ctx.stroke();

    // Rotating radar sweep cone
    const sweepAng = (animT * 0.55) % (Math.PI * 2);
    const trail = 0.55;
    const steps = 14;
    for (let s = 0; s < steps; s++) {
      const a0 = sweepAng - (trail * (s + 1)) / steps;
      const a1 = sweepAng - (trail * s) / steps;
      const alpha = (1 - s / steps) * 0.095;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(223, 160, 53, ' + alpha.toFixed(4) + ')';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweepAng) * maxR, cy + Math.sin(sweepAng) * maxR);
    ctx.strokeStyle = 'rgba(223, 160, 53, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Decaying radar contact blips
    for (let b = 0; b < radarBlips.length; b++) {
      const bl = radarBlips[b];
      let delta = (sweepAng - bl.ang) % (Math.PI * 2);
      if (delta < 0) delta += Math.PI * 2;
      const fade = Math.max(0, 1 - delta / 2.6);
      if (fade > 0.02) {
        const bx = cx + Math.cos(bl.ang) * (maxR * bl.dist);
        const by = cy + Math.sin(bl.ang) * (maxR * bl.dist);
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(223, 160, 53, ' + (fade * 0.55).toFixed(3) + ')';
        ctx.fill();
      }
    }
  } else if (currentTheme === 'blade-rain') {
    ctx.clearRect(0, 0, w, h);
    // Soft warm amber & teal bokeh orbs
    for (let i = 0; i < bokehOrbs.length; i++) {
      const o = bokehOrbs[i];
      const ox = o.x + Math.sin(animT * o.drift + o.phase) * 14;
      const oy = o.y + Math.cos(animT * o.drift * 0.8 + o.phase) * 10;
      const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, o.r);
      if (o.amber) {
        g.addColorStop(0, 'rgba(230, 162, 60, 0.09)');
        g.addColorStop(1, 'rgba(230, 162, 60, 0)');
      } else {
        g.addColorStop(0, 'rgba(71, 199, 191, 0.09)');
        g.addColorStop(1, 'rgba(71, 199, 191, 0)');
      }
      ctx.fillStyle = g;
      ctx.fillRect(ox - o.r, oy - o.r, o.r * 2, o.r * 2);
    }

    // Diagonal midnight rain streaks
    ctx.lineWidth = 1.1;
    for (let i = 0; i < rainDrops.length; i++) {
      const d = rainDrops[i];
      d.y += d.speed * dt;
      d.x -= d.speed * 0.24 * dt;
      if (d.y > h + 30 || d.x < -30) {
        d.y = -20 - Math.random() * 80;
        d.x = Math.random() * (w + 180);
      }
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * 0.24, d.y + d.len);
      ctx.strokeStyle = d.teal
        ? 'rgba(71, 199, 191, ' + d.a.toFixed(3) + ')'
        : 'rgba(230, 162, 60, ' + (d.a * 0.85).toFixed(3) + ')';
      ctx.stroke();
    }
  } else if (currentTheme === 'nordic-aurora') {
    const t = animT * 0.42;
    ctx.clearRect(0, 0, w, h);
    const bands = [
      { yBase: h * 0.24, amp: 44, freq: 0.0024, c1: 'rgba(79, 212, 224, 0.14)', c2: 'rgba(79, 212, 224, 0)' },
      { yBase: h * 0.46, amp: 58, freq: 0.0019, c1: 'rgba(123, 232, 196, 0.11)', c2: 'rgba(123, 232, 196, 0)' },
      { yBase: h * 0.68, amp: 38, freq: 0.0028, c1: 'rgba(164, 234, 242, 0.09)', c2: 'rgba(164, 234, 242, 0)' }
    ];
    for (let b = 0; b < bands.length; b++) {
      const band = bands[b];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y = band.yBase +
          Math.sin(x * band.freq + t + b * 1.4) * band.amp +
          Math.cos(x * band.freq * 0.6 - t * 0.8) * (band.amp * 0.45);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, band.yBase - band.amp * 1.4, 0, band.yBase + 190);
      grad.addColorStop(0, band.c1);
      grad.addColorStop(1, band.c2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
  } else if (currentTheme === 'ocean-sonar') {
    ctx.clearRect(0, 0, w, h);
    const maxR = Math.max(w, h) * 0.52;
    ctx.strokeStyle = 'rgba(52, 209, 191, 0.04)';
    ctx.lineWidth = 1;
    for (let y = 32; y < h; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
    for (let i = 0; i < sonarPings.length; i++) {
      const p = sonarPings[i];
      p.r += p.speed * dt;
      if (p.r > 1) p.r = 0;
      const px = w * p.cx;
      const py = h * p.cy;
      const radius = p.r * maxR;
      const alpha = (1 - p.r) * 0.34;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(52, 209, 191, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (p.r > 0.16) {
        const r2 = (p.r - 0.16) * maxR;
        const a2 = (1 - p.r) * 0.16;
        ctx.beginPath();
        ctx.arc(px, py, r2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(118, 232, 220, ' + a2.toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(52, 209, 191, 0.35)';
      ctx.fill();
    }
  } else if (currentTheme === 'amber-crt') {
    ctx.clearRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, Math.max(w, h) * 0.65);
    glow.addColorStop(0, 'rgba(240, 168, 48, 0.08)');
    glow.addColorStop(1, 'rgba(18, 14, 7, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(240, 168, 48, 0.038)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    crtScanY = (crtScanY + dt * 48) % (h + 100);
    const sy = crtScanY - 50;
    const beam = ctx.createLinearGradient(0, sy - 28, 0, sy + 28);
    beam.addColorStop(0, 'rgba(240, 168, 48, 0)');
    beam.addColorStop(0.5, 'rgba(240, 168, 48, 0.085)');
    beam.addColorStop(1, 'rgba(240, 168, 48, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, sy - 28, w, 56);
  } else if (currentTheme === 'mineral-dusk') {
    const t = animT * 0.22;
    ctx.clearRect(0, 0, w, h);
    const x1 = w * (0.18 + Math.sin(t) * 0.04);
    const y1 = h * (0.16 + Math.cos(t * 0.8) * 0.03);
    const g1 = ctx.createRadialGradient(x1, y1, 10, x1, y1, Math.max(w, h) * 0.52);
    g1.addColorStop(0, 'rgba(106, 216, 180, 0.085)');
    g1.addColorStop(1, 'rgba(106, 216, 180, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const x2 = w * (0.84 + Math.cos(t * 0.7) * 0.04);
    const y2 = h * (0.82 + Math.sin(t * 0.9) * 0.03);
    const g2 = ctx.createRadialGradient(x2, y2, 10, x2, y2, Math.max(w, h) * 0.46);
    g2.addColorStop(0, 'rgba(216, 200, 176, 0.075)');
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
  bgCanvasEnabled = !reducedMotion;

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

  window.addEventListener('resize', () => {
    bgResizePending = true;
    if (bgCanvasEnabled && !camoActive && !bgRaf) syncCanvasLoop();
  });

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

  setTheme('mineral-dusk');
  setBgCanvasEnabled(!reducedMotion);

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
