// Small DOM helpers and memory-only premium visual effects shared by the app.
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

function initPremiumShell() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const btnTheme = $('btnTheme');
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      if (next === 'light') {
        document.documentElement.dataset.theme = 'light';
        btnTheme.setAttribute('aria-pressed', 'true');
      } else {
        delete document.documentElement.dataset.theme;
        btnTheme.setAttribute('aria-pressed', 'false');
      }
      renderRamFrame(0);
    });
  }

  const panel = $('forgePanel');
  if (panel && !reduced) {
    panel.addEventListener('pointermove', (e) => {
      const r = panel.getBoundingClientRect();
      panel.style.setProperty('--mx', (e.clientX - r.left).toFixed(1) + 'px');
      panel.style.setProperty('--my', (e.clientY - r.top).toFixed(1) + 'px');
    });
  }

  const wipe = $('forgeWipe');
  let wipeTimer = 0;
  if (wipe && !reduced) {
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
    const isLight = document.documentElement.dataset.theme === 'light';
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = isLight ? '#edf2f6' : '#06090c';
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
          if (hot) {
            ctx.fillStyle = isLight ? '#b91c1c' : '#e63946';
          } else {
            ctx.fillStyle = isLight ? 'rgba(4, 120, 87, 0.72)' : 'rgba(94, 232, 183, 0.72)';
          }
          ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  if (canvas) {
    renderRamFrame(0);
    if (!reduced) {
      setInterval(() => {
        tick = (tick + 1) & 1023;
        renderRamFrame(tick);
      }, 60);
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
