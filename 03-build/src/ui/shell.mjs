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
let lastCanvasW = 0;
let lastCanvasH = 0;
let lastRenderedTheme = '';
let matrixNeedsSeed = true;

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
  const vv = window.visualViewport;
  const w = Math.max(1, Math.round(window.innerWidth));
  const h = Math.max(1, Math.round(Math.max(window.innerHeight, vv ? vv.height : 0)));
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

  const emberCount = Math.min(82, Math.max(34, Math.floor((w * h) / (isMobile ? 9500 : 18000))));
  embers = new Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    embers[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: (isMobile ? 1.3 : 1.1) + Math.random() * 2.8,
      vy: 0.36 + Math.random() * 0.78,
      vx: (Math.random() - 0.5) * 0.44,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() > 0.46
    };
  }

  const rainCount = Math.min(120, Math.max(54, Math.floor(w / (isMobile ? 7 : 12))));
  rainDrops = new Array(rainCount);
  for (let i = 0; i < rainCount; i++) {
    rainDrops[i] = {
      x: Math.random() * (w + 180),
      y: Math.random() * h,
      len: (isMobile ? 16 : 18) + Math.random() * 28,
      speed: 260 + Math.random() * 280,
      teal: Math.random() > 0.42,
      a: 0.30 + Math.random() * 0.28
    };
  }

  const minDim = Math.min(w, h);
  bokehOrbs = new Array(isMobile ? 12 : 16);
  for (let i = 0; i < bokehOrbs.length; i++) {
    bokehOrbs[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: minDim * (0.09 + Math.random() * 0.14),
      amber: i % 2 === 0,
      phase: Math.random() * Math.PI * 2,
      drift: 0.25 + Math.random() * 0.35
    };
  }

  radarBlips = [
    { ang: 0.65, dist: 0.32 },
    { ang: 2.15, dist: 0.60 },
    { ang: 3.70, dist: 0.46 },
    { ang: 4.95, dist: 0.74 },
    { ang: 5.80, dist: 0.28 }
  ];

  sonarPings = [
    { cx: 0.28, cy: 0.30, r: 0.18, speed: 0.18 },
    { cx: 0.74, cy: 0.68, r: 0.56, speed: 0.15 },
    { cx: 0.50, cy: 0.48, r: 0.84, speed: 0.16 }
  ];

  crtScanY = h * 0.28;
}

function clampThemeParticles(w, h) {
  for (let i = 0; i < embers.length; i++) {
    if (embers[i].x > w + 12) embers[i].x = embers[i].x % Math.max(1, w);
    if (embers[i].y > h + 12) embers[i].y = embers[i].y % Math.max(1, h);
  }
  for (let i = 0; i < rainDrops.length; i++) {
    if (rainDrops[i].y > h + 30) rainDrops[i].y = rainDrops[i].y % Math.max(1, h);
  }
  for (let i = 0; i < bokehOrbs.length; i++) {
    if (bokehOrbs[i].x > w) bokehOrbs[i].x = bokehOrbs[i].x % Math.max(1, w);
    if (bokehOrbs[i].y > h) bokehOrbs[i].y = bokehOrbs[i].y % Math.max(1, h);
  }
}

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

function drawStaticBackdrop(ctx, w, h) {
  const isMobile = w <= 860;
  ctx.clearRect(0, 0, w, h);
  if (currentTheme === 'matrix-rain') {
    seedMatrixCanvas(ctx, w, h);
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
  } else if (currentTheme === 'demon-ember') {
    renderDemonEmber(ctx, w, h, 0, 0);
  } else if (currentTheme === 'water-breathing') {
    renderWaterBreathing(ctx, w, h, 0);
  } else if (currentTheme === 'tactical-cs') {
    renderTacticalRadar(ctx, w, h, 0.9, isMobile);
  } else if (currentTheme === 'blade-rain') {
    renderBladeRain(ctx, w, h, 0, 0, true);
  } else if (currentTheme === 'nordic-aurora') {
    renderNordicAurora(ctx, w, h, 0);
  } else if (currentTheme === 'ocean-sonar') {
    renderOceanSonar(ctx, w, h, 0, isMobile);
  } else if (currentTheme === 'amber-crt') {
    renderAmberCrt(ctx, w, h, 0, true);
  }
}

function renderDemonEmber(ctx, w, h, dt, t) {
  ctx.clearRect(0, 0, w, h);
  const warm = ctx.createRadialGradient(w * 0.5, h * 1.02, 10, w * 0.5, h * 1.02, Math.max(w, h) * 0.78);
  warm.addColorStop(0, 'rgba(232, 86, 52, 0.30)');
  warm.addColorStop(0.45, 'rgba(240, 179, 76, 0.12)');
  warm.addColorStop(1, 'rgba(18, 12, 11, 0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);

  const upperGlow = ctx.createRadialGradient(w * 0.5, h * 0.24, 8, w * 0.5, h * 0.24, Math.min(w, h) * 0.65);
  upperGlow.addColorStop(0, 'rgba(240, 179, 76, 0.10)');
  upperGlow.addColorStop(1, 'rgba(240, 179, 76, 0)');
  ctx.fillStyle = upperGlow;
  ctx.fillRect(0, 0, w, h);

  // 2 glowing Hinokami golden-vermilion breath arcs
  const freq = w <= 860 ? 0.011 : 0.0045;
  for (let a = 0; a < 2; a++) {
    const baseY = h * (0.28 + a * 0.30);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = baseY + Math.sin(x * freq - t * (0.9 + a * 0.25) + a * 2.1) * 34
        + Math.cos(x * freq * 0.5 + t * 0.5) * 16;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = a === 0 ? 'rgba(240, 179, 76, 0.16)' : 'rgba(232, 86, 52, 0.16)';
    ctx.lineWidth = a === 0 ? 11 : 9;
    ctx.stroke();

    ctx.strokeStyle = a === 0 ? 'rgba(240, 179, 76, 0.40)' : 'rgba(232, 86, 52, 0.34)';
    ctx.lineWidth = a === 0 ? 2.6 : 2.1;
    ctx.stroke();
  }

  for (let i = 0; i < embers.length; i++) {
    const p = embers[i];
    if (dt > 0) {
      p.phase += dt * 2.0;
      p.y -= p.vy * (dt * 48);
      p.x += (p.vx + Math.sin(p.phase) * 0.34) * (dt * 44);
      if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
    }
    const alpha = 0.45 + 0.43 * (0.5 + 0.5 * Math.sin(p.phase * 1.4));
    if (p.r > 2.0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.8, 0, Math.PI * 2);
      ctx.fillStyle = p.gold
        ? 'rgba(240, 179, 76, ' + (alpha * 0.22).toFixed(3) + ')'
        : 'rgba(232, 86, 52, ' + (alpha * 0.22).toFixed(3) + ')';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.gold
      ? 'rgba(255, 206, 108, ' + alpha.toFixed(3) + ')'
      : 'rgba(240, 104, 68, ' + alpha.toFixed(3) + ')';
    ctx.fill();
  }
}

function renderWaterBreathing(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  const fScale = w <= 860 ? 2.1 : 1.0;
  const layers = [
    { y: h * 0.24, amp: 24, freq: 0.0052 * fScale, speed: 0.72, fill: 'rgba(46, 196, 214, 0.16)', stroke: 'rgba(140, 236, 227, 0.52)', foam: 'rgba(214, 250, 248, 0.28)' },
    { y: h * 0.52, amp: 30, freq: 0.0042 * fScale, speed: 0.54, fill: 'rgba(28, 152, 180, 0.22)', stroke: 'rgba(46, 196, 214, 0.62)', foam: 'rgba(184, 242, 244, 0.30)' },
    { y: h * 0.78, amp: 22, freq: 0.0060 * fScale, speed: 0.88, fill: 'rgba(140, 236, 227, 0.16)', stroke: 'rgba(184, 227, 230, 0.48)', foam: 'rgba(220, 252, 250, 0.24)' }
  ];
  for (let l = 0; l < layers.length; l++) {
    const L = layers[l];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 14) {
      const y = L.y + Math.sin(x * L.freq + t * L.speed + l * 1.7) * L.amp
        + Math.sin(x * L.freq * 2.1 - t * L.speed * 0.7) * (L.amp * 0.26);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = L.fill;
    ctx.fill();

    ctx.beginPath();
    for (let x = 0; x <= w; x += 14) {
      const y = L.y + Math.sin(x * L.freq + t * L.speed + l * 1.7) * L.amp
        + Math.sin(x * L.freq * 2.1 - t * L.speed * 0.7) * (L.amp * 0.26);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = L.stroke;
    ctx.lineWidth = 2.0;
    ctx.stroke();

    ctx.strokeStyle = L.foam;
    ctx.lineWidth = 5.5;
    ctx.stroke();
  }
}

function renderTacticalRadar(ctx, w, h, t, isMobile) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = isMobile ? Math.min(w, h) * 0.46 : Math.hypot(w, h) * 0.44;

  // Olive-gunmetal tactical grid
  ctx.strokeStyle = 'rgba(143, 181, 136, 0.085)';
  ctx.lineWidth = 1;
  const step = isMobile ? 48 : 64;
  for (let x = 0; x < w; x += step) {
    ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
  }
  for (let y = 0; y < h; y += step) {
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
  }

  // Soft center ambient tint
  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR * 1.1);
  core.addColorStop(0, 'rgba(143, 181, 136, 0.10)');
  core.addColorStop(1, 'rgba(15, 19, 16, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  // Concentric range rings
  ctx.strokeStyle = 'rgba(143, 181, 136, 0.22)';
  ctx.lineWidth = 1.1;
  const ringCount = isMobile ? 4 : 5;
  for (let k = 1; k <= ringCount; k++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (maxR / ringCount) * k, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crosshairs
  ctx.strokeStyle = 'rgba(223, 160, 53, 0.16)';
  ctx.beginPath(); ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR); ctx.stroke();

  // Rotating amber sweep cone
  const sweepAng = (t * 0.62) % (Math.PI * 2);
  const trail = 0.68;
  const steps = 16;
  for (let s = 0; s < steps; s++) {
    const a0 = sweepAng - (trail * (s + 1)) / steps;
    const a1 = sweepAng - (trail * s) / steps;
    const alpha = (1 - s / steps) * 0.22;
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
  ctx.strokeStyle = 'rgba(244, 186, 76, 0.62)';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Glowing contact blips
  for (let b = 0; b < radarBlips.length; b++) {
    const bl = radarBlips[b];
    let delta = (sweepAng - bl.ang) % (Math.PI * 2);
    if (delta < 0) delta += Math.PI * 2;
    const fade = Math.max(0.22, 1 - delta / 3.2);
    const bx = cx + Math.cos(bl.ang) * (maxR * bl.dist);
    const by = cy + Math.sin(bl.ang) * (maxR * bl.dist);
    ctx.beginPath();
    ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(223, 160, 53, ' + (fade * 0.26).toFixed(3) + ')';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 204, 98, ' + (fade * 0.82).toFixed(3) + ')';
    ctx.fill();
  }
}

function renderBladeRain(ctx, w, h, dt, t, staticMode) {
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < bokehOrbs.length; i++) {
    const o = bokehOrbs[i];
    const ox = staticMode ? o.x : o.x + Math.sin(t * o.drift + o.phase) * 14;
    const oy = staticMode ? o.y : o.y + Math.cos(t * o.drift * 0.8 + o.phase) * 10;
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, o.r);
    if (o.amber) {
      g.addColorStop(0, 'rgba(230, 162, 60, 0.24)');
      g.addColorStop(1, 'rgba(230, 162, 60, 0)');
    } else {
      g.addColorStop(0, 'rgba(71, 199, 191, 0.22)');
      g.addColorStop(1, 'rgba(71, 199, 191, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(ox - o.r, oy - o.r, o.r * 2, o.r * 2);
  }

  ctx.lineWidth = 1.3;
  for (let i = 0; i < rainDrops.length; i++) {
    const d = rainDrops[i];
    if (!staticMode && dt > 0) {
      d.y += d.speed * dt;
      d.x -= d.speed * 0.24 * dt;
      if (d.y > h + 30 || d.x < -30) {
        d.y = -20 - Math.random() * 80;
        d.x = Math.random() * (w + 180);
      }
    }
    const alpha = Math.max(0.28, Math.min(0.58, d.a));
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.24, d.y + d.len);
    ctx.strokeStyle = d.teal
      ? 'rgba(71, 199, 191, ' + alpha.toFixed(3) + ')'
      : 'rgba(230, 162, 60, ' + (alpha * 0.90).toFixed(3) + ')';
    ctx.stroke();
  }
}

function renderNordicAurora(ctx, w, h, t) {
  const s = t * 0.45;
  const fScale = w <= 860 ? 2.2 : 1.0;
  ctx.clearRect(0, 0, w, h);

  // Subtle polar sky shimmer bars
  const barStep = w <= 860 ? 26 : 38;
  for (let x = 0; x < w; x += barStep) {
    const intensity = 0.04 + 0.06 * (0.5 + 0.5 * Math.sin(x * 0.03 + s * 1.3));
    const bh = h * (0.36 + 0.14 * Math.sin(x * 0.018 - s));
    const bg = ctx.createLinearGradient(0, 0, 0, bh);
    bg.addColorStop(0, 'rgba(79, 212, 224, 0)');
    bg.addColorStop(0.5, 'rgba(123, 232, 196, ' + intensity.toFixed(3) + ')');
    bg.addColorStop(1, 'rgba(79, 212, 224, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(x, 0, Math.max(6, barStep * 0.45), bh);
  }

  const bands = [
    { yBase: h * 0.18, drop: 210, amp: 36, freq: 0.0024 * fScale, c1: 'rgba(79, 212, 224, 0.36)', c2: 'rgba(79, 212, 224, 0)' },
    { yBase: h * 0.40, drop: 230, amp: 46, freq: 0.0020 * fScale, c1: 'rgba(123, 232, 196, 0.30)', c2: 'rgba(123, 232, 196, 0)' },
    { yBase: h * 0.64, drop: 210, amp: 32, freq: 0.0028 * fScale, c1: 'rgba(150, 238, 246, 0.24)', c2: 'rgba(150, 238, 246, 0)' }
  ];
  for (let b = 0; b < bands.length; b++) {
    const band = bands[b];
    ctx.beginPath();
    ctx.moveTo(0, band.yBase + band.drop);
    for (let x = 0; x <= w; x += 18) {
      const y = band.yBase
        + Math.sin(x * band.freq + s + b * 1.4) * band.amp
        + Math.cos(x * band.freq * 0.6 - s * 0.8) * (band.amp * 0.42);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, band.yBase + band.drop);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, band.yBase - band.amp * 1.2, 0, band.yBase + band.drop);
    grad.addColorStop(0, band.c1);
    grad.addColorStop(0.55, band.c1.replace(/0\.\d+\)$/, '0.14)'));
    grad.addColorStop(1, band.c2);
    ctx.fillStyle = grad;
    ctx.fill();
  }
}

function renderOceanSonar(ctx, w, h, dt, isMobile) {
  ctx.clearRect(0, 0, w, h);
  const maxR = isMobile ? Math.min(w, h) * 0.54 : Math.max(w, h) * 0.52;
  ctx.strokeStyle = 'rgba(52, 209, 191, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 32; y < h; y += 56) {
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
  }
  for (let i = 0; i < sonarPings.length; i++) {
    const p = sonarPings[i];
    if (dt > 0) {
      p.r += p.speed * dt;
      if (p.r > 1) p.r = 0;
    }
    const px = w * p.cx;
    const py = h * p.cy;
    const radius = p.r * maxR;
    const alpha = Math.max(0.08, (1 - p.r) * 0.55);
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(52, 209, 191, ' + alpha.toFixed(3) + ')';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    if (p.r > 0.16) {
      const r2 = (p.r - 0.16) * maxR;
      const a2 = (1 - p.r) * 0.30;
      ctx.beginPath();
      ctx.arc(px, py, r2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(118, 232, 220, ' + a2.toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(52, 209, 191, 0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(118, 232, 220, 0.72)';
    ctx.fill();
  }
}

function renderAmberCrt(ctx, w, h, dt, staticMode) {
  ctx.clearRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, Math.max(w, h) * 0.68);
  glow.addColorStop(0, 'rgba(240, 168, 48, 0.18)');
  glow.addColorStop(0.55, 'rgba(214, 140, 42, 0.06)');
  glow.addColorStop(1, 'rgba(18, 14, 7, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(240, 168, 48, 0.085)';
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }

  if (!staticMode && dt > 0) crtScanY = (crtScanY + dt * 58) % (h + 120);
  const sy = (crtScanY || h * 0.35) - 60;
  const beam = ctx.createLinearGradient(0, sy - 38, 0, sy + 38);
  beam.addColorStop(0, 'rgba(240, 168, 48, 0)');
  beam.addColorStop(0.5, 'rgba(247, 207, 116, 0.24)');
  beam.addColorStop(1, 'rgba(240, 168, 48, 0)');
  ctx.fillStyle = beam;
  ctx.fillRect(0, sy - 38, w, 76);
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
  const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.75);
  const minFrameMs = isMobile ? 28 : 16;

  // Throttle frame rate gently on mobile to stay cool and smooth during typing/scrolling.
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

  // OS reduced-motion still paints ONE rich static frame of the chosen theme instead of hiding blank.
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
  } else if (currentTheme === 'demon-ember') {
    renderDemonEmber(ctx, w, h, dt, animT);
  } else if (currentTheme === 'water-breathing') {
    renderWaterBreathing(ctx, w, h, animT);
  } else if (currentTheme === 'tactical-cs') {
    renderTacticalRadar(ctx, w, h, animT, isMobile);
  } else if (currentTheme === 'blade-rain') {
    renderBladeRain(ctx, w, h, dt, animT, false);
  } else if (currentTheme === 'nordic-aurora') {
    renderNordicAurora(ctx, w, h, animT);
  } else if (currentTheme === 'ocean-sonar') {
    renderOceanSonar(ctx, w, h, dt, isMobile);
  } else if (currentTheme === 'amber-crt') {
    renderAmberCrt(ctx, w, h, dt, false);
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
    bgResizePending = true;
    if (bgCanvasEnabled && !camoActive && !bgRaf) syncCanvasLoop();
  };
  window.addEventListener('resize', onViewportResize, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewportResize, { passive: true });
  }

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
