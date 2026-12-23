// Small DOM helpers, memory-only Multi-Theme Studio, animated canvas engine,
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
  'mineral-dusk': {
    label: 'Mineral Dusk',
    dots: ['#0c1219', '#6ad8b4'],
    ramBg: '#0c1219',
    ramPrimary: 'rgba(106, 216, 180, 0.72)',
    ramSpark: '#d8c8b0',
    qrFg: '#9ae8cd',
    qrBg: '#0c1219'
  },
  'limestone-paper': {
    label: 'Limestone Paper',
    dots: ['#f4f6f3', '#17684f'],
    ramBg: '#ebefe9',
    ramPrimary: 'rgba(23, 104, 79, 0.72)',
    ramSpark: '#8a7962',
    qrFg: '#17684f',
    qrBg: '#fbfcf9'
  },
  'matrix-rain': {
    label: 'Matrix Rain',
    dots: ['#060d09', '#3ee885'],
    ramBg: '#060d09',
    ramPrimary: 'rgba(62, 232, 133, 0.78)',
    ramSpark: '#b9ffd6',
    qrFg: '#3ee885',
    qrBg: '#060d09'
  },
  'kyoto-ember': {
    label: 'Kyoto Ember',
    dots: ['#120e0d', '#e25a3c'],
    ramBg: '#120e0d',
    ramPrimary: 'rgba(226, 90, 60, 0.78)',
    ramSpark: '#e3b15b',
    qrFg: '#f0e7df',
    qrBg: '#120e0d'
  },
  'arctic-glass': {
    label: 'Arctic Glass',
    dots: ['#0a141c', '#52d3e0'],
    ramBg: '#0a141c',
    ramPrimary: 'rgba(82, 211, 224, 0.76)',
    ramSpark: '#9ae8f0',
    qrFg: '#9ae8f0',
    qrBg: '#0a141c'
  },
  'tactical-carbon': {
    label: 'Tactical Carbon',
    dots: ['#111315', '#e0a238'],
    ramBg: '#111315',
    ramPrimary: 'rgba(224, 162, 56, 0.76)',
    ramSpark: '#c2cbd4',
    qrFg: '#e0a238',
    qrBg: '#111315'
  },
  'stealth-mono': {
    label: 'Stealth Mono',
    dots: ['#0d0f10', '#c5ced4'],
    ramBg: '#0d0f10',
    ramPrimary: 'rgba(197, 206, 212, 0.64)',
    ramSpark: '#8f99a0',
    qrFg: '#d4dade',
    qrBg: '#0d0f10'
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
let auroraT = 0;
let hudScanY = 0;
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
  const emberCount = Math.min(68, Math.max(24, Math.floor((w * h) / 24000)));
  embers = new Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    embers[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.1 + Math.random() * 2.4,
      vy: 0.25 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() > 0.58
    };
  }
  hudScanY = 0;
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
  } else if (currentTheme === 'limestone-paper') {
    const g = ctx.createRadialGradient(w * 0.82, h * 0.12, 10, w * 0.82, h * 0.12, Math.max(w, h) * 0.52);
    g.addColorStop(0, 'rgba(23, 104, 79, 0.07)');
    g.addColorStop(1, 'rgba(23, 104, 79, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (currentTheme === 'stealth-mono') {
    ctx.strokeStyle = 'rgba(197, 206, 212, 0.025)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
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
  } else if (currentTheme === 'kyoto-ember') {
    ctx.clearRect(0, 0, w, h);
    const warm = ctx.createRadialGradient(w * 0.5, h * 1.05, 10, w * 0.5, h * 1.05, Math.max(w, h) * 0.72);
    warm.addColorStop(0, 'rgba(226, 90, 60, 0.14)');
    warm.addColorStop(0.55, 'rgba(227, 177, 91, 0.05)');
    warm.addColorStop(1, 'rgba(18, 14, 13, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < embers.length; i++) {
      const p = embers[i];
      p.phase += dt * 1.8;
      p.y -= p.vy * (dt * 42);
      p.x += (p.vx + Math.sin(p.phase) * 0.25) * (dt * 42);
      if (p.y < -12) {
        p.y = h + 12;
        p.x = Math.random() * w;
      }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
      const alpha = 0.24 + 0.32 * (0.5 + 0.5 * Math.sin(p.phase * 1.3));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.gold
        ? 'rgba(227, 177, 91, ' + alpha.toFixed(3) + ')'
        : 'rgba(226, 90, 60, ' + alpha.toFixed(3) + ')';
      ctx.fill();
    }
  } else if (currentTheme === 'arctic-glass') {
    auroraT += dt * 0.42;
    ctx.clearRect(0, 0, w, h);
    const bands = [
      { yBase: h * 0.24, amp: 44, freq: 0.0024, c1: 'rgba(82, 211, 224, 0.14)', c2: 'rgba(82, 211, 224, 0)' },
      { yBase: h * 0.46, amp: 58, freq: 0.0019, c1: 'rgba(94, 232, 183, 0.11)', c2: 'rgba(94, 232, 183, 0)' },
      { yBase: h * 0.68, amp: 38, freq: 0.0028, c1: 'rgba(154, 232, 240, 0.09)', c2: 'rgba(154, 232, 240, 0)' }
    ];
    for (let b = 0; b < bands.length; b++) {
      const band = bands[b];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y = band.yBase +
          Math.sin(x * band.freq + auroraT + b * 1.4) * band.amp +
          Math.cos(x * band.freq * 0.6 - auroraT * 0.8) * (band.amp * 0.45);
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
  } else if (currentTheme === 'tactical-carbon') {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(194, 203, 212, 0.04)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }
    hudScanY = (hudScanY + dt * 36) % (h + 120);
    const sy = hudScanY - 60;
    const scanGrad = ctx.createLinearGradient(0, sy - 36, 0, sy + 36);
    scanGrad.addColorStop(0, 'rgba(224, 162, 56, 0)');
    scanGrad.addColorStop(0.5, 'rgba(224, 162, 56, 0.075)');
    scanGrad.addColorStop(1, 'rgba(224, 162, 56, 0)');
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, sy - 36, w, 72);
  } else if (currentTheme === 'mineral-dusk') {
    auroraT += dt * 0.22;
    ctx.clearRect(0, 0, w, h);
    const x1 = w * (0.18 + Math.sin(auroraT) * 0.04);
    const y1 = h * (0.16 + Math.cos(auroraT * 0.8) * 0.03);
    const g1 = ctx.createRadialGradient(x1, y1, 10, x1, y1, Math.max(w, h) * 0.52);
    g1.addColorStop(0, 'rgba(106, 216, 180, 0.085)');
    g1.addColorStop(1, 'rgba(106, 216, 180, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    const x2 = w * (0.84 + Math.cos(auroraT * 0.7) * 0.04);
    const y2 = h * (0.82 + Math.sin(auroraT * 0.9) * 0.03);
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
