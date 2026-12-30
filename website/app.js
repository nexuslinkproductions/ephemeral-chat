/* Ephemeral Chat v3.3 Interactive Controller
 * Strict CSP safe: zero inline style mutations, pure class/attribute state and 2D canvas.
 */
(function () {
  "use strict";

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Yield heavy canvas and particle setup past the first painted frame so first paint and INP stay crisp.
  function afterFirstPaint(fn) {
    requestAnimationFrame(function () {
      setTimeout(fn, 0);
    });
  }

  /* ---------- Site Reading Mode (Architectural Slate Default | Cool Light) ---------- */
  const SITE_THEME_PREF = "eph_site_theme";
  const siteThemeToggle = document.getElementById("siteThemeToggle");
  const themeRedraws = [];

  function isSlateMode() {
    return document.documentElement.dataset.siteTheme !== "light";
  }

  function applySiteTheme(mode, persist) {
    const light = mode === "light";
    if (light) {
      document.documentElement.dataset.siteTheme = "light";
    } else {
      delete document.documentElement.dataset.siteTheme;
    }
    if (siteThemeToggle) {
      siteThemeToggle.setAttribute("aria-pressed", light ? "true" : "false");
    }
    if (persist) {
      try {
        localStorage.setItem(SITE_THEME_PREF, light ? "light" : "slate");
      } catch (_) {}
    }
    themeRedraws.forEach(function (fn) {
      try { fn(); } catch (_) {}
    });
  }

  try {
    const savedMode = localStorage.getItem(SITE_THEME_PREF);
    if (savedMode === "light") {
      applySiteTheme("light", false);
    } else if (siteThemeToggle) {
      siteThemeToggle.setAttribute("aria-pressed", "false");
    }
  } catch (_) {}

  if (siteThemeToggle) {
    siteThemeToggle.addEventListener("click", function () {
      applySiteTheme(isSlateMode() ? "light" : "slate", true);
    });
  }

  /* ---------- Shared Canvas Helpers ---------- */
  const PALETTE_LIGHT = {
    mint: "15, 118, 90",
    sand: "43, 90, 115",
    burn: "200, 59, 49",
    amber: "154, 101, 16",
    ink: "15, 23, 32",
    dim: "51, 65, 80",
    vaultBg: "#f3f6f9",
    vaultCard: "rgba(255, 255, 255, 0.94)",
    vaultPrism: "#ffffff",
    vaultRelay: "rgba(255, 255, 255, 0.94)",
    vaultPlainBg: "15, 23, 32",
    vaultPlainInk: "#ffffff",
    vaultLaserCore: "rgba(255, 245, 238, 0.95)",
    dotGrid: "rgba(15, 23, 32, 0.085)"
  };

  const PALETTE_SLATE = {
    mint: "106, 216, 180",
    sand: "224, 207, 169",
    burn: "232, 95, 84",
    amber: "234, 185, 92",
    ink: "243, 247, 250",
    dim: "202, 214, 224",
    vaultBg: "#121a24",
    vaultCard: "rgba(34, 49, 66, 0.92)",
    vaultPrism: "#293b4f",
    vaultRelay: "rgba(28, 40, 54, 0.92)",
    vaultPlainBg: "224, 207, 169",
    vaultPlainInk: "#121a24",
    vaultLaserCore: "rgba(255, 226, 214, 0.95)",
    dotGrid: "rgba(224, 207, 169, 0.09)"
  };

  function sitePalette() {
    return isSlateMode() ? PALETTE_SLATE : PALETTE_LIGHT;
  }

  function simFxPalette() {
    const lightSim = activeSimTheme === "limestone-paper" || activeSimTheme === "solarized-sand" || activeSimTheme === "swiss-ivory";
    return lightSim ? PALETTE_LIGHT : PALETTE_SLATE;
  }

  function readCssToken(name, fallback) {
    const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  }

  function rgba(rgb, a) {
    return "rgba(" + rgb + ", " + Math.max(0, Math.min(1, a)).toFixed(3) + ")";
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function smooth(v) {
    const x = clamp01(v);
    return x * x * (3 - 2 * x);
  }

  // Layout size, not getBoundingClientRect: scroll transforms must not leak into the backing store.
  function fitCanvas(cv, ctx) {
    const isMobile = window.innerWidth <= 860;
    const dpr = Math.min(isMobile ? 1.25 : 1.75, window.devicePixelRatio || 1);
    const w = Math.max(1, cv.clientWidth);
    const h = Math.max(1, cv.clientHeight);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h, dpr: dpr };
  }

  /* ---------- Mobile Nav Toggle ---------- */
  const navToggle = document.getElementById("navToggle");
  const primaryNav = document.getElementById("primaryNav");
  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", function () {
      const open = primaryNav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    primaryNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        primaryNav.classList.remove("is-open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ---------- Ambient Hero Mineral Light Canvas ---------- */
  const heroAmbient = document.getElementById("heroAmbient");
  if (heroAmbient && heroAmbient.getContext) {
    const hCtx = heroAmbient.getContext("2d");
    let pointerX = 0.72;
    let pointerY = 0.34;
    let rafHero = 0;

    let heroW = 320;
    let heroH = 240;

    function resizeHero() {
      const isMobile = window.innerWidth <= 860;
      const dpr = Math.min(isMobile ? 1.25 : 1.75, window.devicePixelRatio || 1);
      const rect = heroAmbient.getBoundingClientRect();
      heroW = Math.max(320, Math.floor(rect.width));
      heroH = Math.max(240, Math.floor(rect.height));
      heroAmbient.width = Math.round(heroW * dpr);
      heroAmbient.height = Math.round(heroH * dpr);
      hCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHeroAmbient();
    }

    function drawHeroAmbient() {
      const w = heroW;
      const h = heroH;
      const slate = isSlateMode();
      const pal = sitePalette();
      hCtx.clearRect(0, 0, w, h);

      const gx = w * pointerX;
      const gy = h * pointerY;
      const grad1 = hCtx.createRadialGradient(gx, gy, 10, gx, gy, Math.max(w, h) * 0.55);
      grad1.addColorStop(0, rgba(pal.mint, slate ? 0.13 : 0.08));
      grad1.addColorStop(0.55, rgba(pal.sand, slate ? 0.05 : 0.055));
      grad1.addColorStop(1, rgba(pal.mint, 0));
      hCtx.fillStyle = grad1;
      hCtx.fillRect(0, 0, w, h);

      const grad2 = hCtx.createRadialGradient(w * 0.14, h * 0.16, 10, w * 0.14, h * 0.16, Math.max(w, h) * 0.42);
      grad2.addColorStop(0, rgba(pal.burn, slate ? 0.08 : 0.045));
      grad2.addColorStop(1, rgba(pal.burn, 0));
      hCtx.fillStyle = grad2;
      hCtx.fillRect(0, 0, w, h);

      hCtx.fillStyle = slate ? "rgba(226, 236, 246, 0.075)" : "rgba(15, 23, 32, 0.07)";
      const step = 28;
      for (let y = 14; y < h; y += step) {
        for (let x = 14; x < w; x += step) {
          hCtx.fillRect(x, y, 1.5, 1.5);
        }
      }
    }

    afterFirstPaint(resizeHero);
    themeRedraws.push(drawHeroAmbient);
    window.addEventListener("resize", resizeHero, { passive: true });
    if (!reducedMotion) {
      const heroEl = document.getElementById("hero");
      if (heroEl) {
        heroEl.addEventListener("pointermove", function (e) {
          const rect = heroEl.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          pointerX = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
          pointerY = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
          if (!rafHero) {
            rafHero = requestAnimationFrame(function () {
              rafHero = 0;
              drawHeroAmbient();
            });
          }
        }, { passive: true });
      }
    }
  }

  /* ---------- Scroll-Scrubbed Pixel-Dither Segment Bridges ---------- */
  const bridgeCanvases = Array.from(document.querySelectorAll(".px-scroll-bridge"));
  if (bridgeCanvases.length) {
    const BAYER4 = [
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5]
    ];

    function resolveBridgeColor(token) {
      if (token === "bg") return readCssToken("--bg", "#16202b");
      if (token === "bg-alt") return readCssToken("--bg-alt", "#1c2836");
      if (token === "footer") return readCssToken("--footer-bg", "#121a24");
      return token || readCssToken("--bg", "#16202b");
    }

    function resolveBridgeAccent(name) {
      const pal = sitePalette();
      if (name === "sand") return [pal.sand, pal.mint];
      if (name === "crimson") return [pal.burn, pal.sand];
      return [pal.mint, pal.sand];
    }

    const bridges = bridgeCanvases.map(function (cv, idx) {
      return {
        cv: cv,
        ctx: cv.getContext("2d"),
        fromToken: cv.getAttribute("data-from") || "bg",
        toToken: cv.getAttribute("data-to") || "bg-alt",
        accentName: cv.getAttribute("data-accent") || "mint",
        phase: idx * 1.15,
        w: 0,
        h: 0,
        cell: 7,
        lastP: -1
      };
    }).filter(function (b) { return !!b.ctx; });

    function drawBridge(b, progress, force) {
      const p = clamp01(progress);
      if (!force && Math.abs(p - b.lastP) < 0.002) return;
      b.lastP = p;

      const ctx = b.ctx;
      const w = b.w;
      const h = b.h;
      const cell = b.cell;
      const fromColor = resolveBridgeColor(b.fromToken);
      const toColor = resolveBridgeColor(b.toToken);
      const accentPair = resolveBridgeAccent(b.accentName);
      const main = accentPair[0];
      const second = accentPair[1];
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      const scrollStep = Math.floor(p * 28);
      const open = smooth((p - 0.18) / 0.5);
      const seam = 0.5 + (0.5 - p) * 0.52;
      const veil = rgba(main, isSlateMode() ? 0.09 : 0.11);
      const sparkA = rgba(main, isSlateMode() ? 0.52 : 0.62);
      const sparkB = rgba(second, isSlateMode() ? 0.38 : 0.48);

      ctx.fillStyle = fromColor;
      ctx.fillRect(0, 0, w, h);

      // Dither curtain. First and last rows stay solid so both sections join seamlessly.
      for (let r = 0; r < rows; r++) {
        const ny = (r + 0.5) / rows;
        if (ny < 0.06) continue;
        if (ny > 0.94) {
          ctx.fillStyle = toColor;
          ctx.fillRect(0, r * cell, w, cell + 1);
          continue;
        }
        const bRow = BAYER4[r & 3];
        for (let c = 0; c < cols; c++) {
          const nx = (c + 0.5) / cols;
          const contour =
            Math.sin(nx * Math.PI * 2.8 + p * Math.PI * 1.7 + b.phase) * 0.10 +
            Math.cos(nx * Math.PI * 6.2 - p * Math.PI * 1.1 + b.phase * 0.7) * 0.045;
          const blend = (ny - (seam + contour - 0.3)) / 0.6;
          const threshold = (bRow[c & 3] + 0.5) / 16;

          if (blend > threshold) {
            ctx.fillStyle = toColor;
            ctx.fillRect(c * cell, r * cell, cell, cell);
          } else if (blend + 0.22 > threshold) {
            ctx.fillStyle = veil;
            ctx.fillRect(c * cell, r * cell, cell, cell);
          }

          if (Math.abs(blend - threshold) < 0.07 && ny > 0.12 && ny < 0.88) {
            const hVal = (c * 17 + r * 31 + scrollStep + Math.floor(b.phase * 10)) & 15;
            if (hVal === 0 || hVal === 5 || hVal === 11) {
              ctx.fillStyle = hVal === 11 ? sparkB : sparkA;
              ctx.fillRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
            }
          }
        }
      }

      // Twin shutter blades meet at center, then part. Parallel slants interlock when closed.
      const seamY = h * seam;
      const reach = w * (0.5 - open * 0.47);
      const half = h * 0.22 * (1 - open * 0.6);
      const slant = half * 0.7;
      [[0, reach], [w, w - reach]].forEach(function (blade) {
        const outer = blade[0];
        const tip = blade[1];
        const fill = ctx.createLinearGradient(outer, 0, tip, 0);
        fill.addColorStop(0, rgba(main, 0));
        fill.addColorStop(1, rgba(main, 0.24));
        ctx.beginPath();
        ctx.moveTo(outer, seamY - half);
        ctx.lineTo(tip + slant, seamY - half);
        ctx.lineTo(tip - slant, seamY + half);
        ctx.lineTo(outer, seamY + half);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = rgba(main, 0.3);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tip + slant, seamY - half);
        ctx.lineTo(tip - slant, seamY + half);
        ctx.strokeStyle = rgba(main, 0.95);
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      // Phosphor frontier: faint full-width beam, bright core inside the opened aperture.
      const glow = ctx.createLinearGradient(0, seamY - 14, 0, seamY + 14);
      glow.addColorStop(0, rgba(main, 0));
      glow.addColorStop(0.5, rgba(main, 0.34));
      glow.addColorStop(1, rgba(main, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(reach, seamY - 14, w - reach * 2, 28);
      ctx.fillStyle = rgba(main, 0.28);
      ctx.fillRect(0, seamY - 0.5, w, 1);
      const core = ctx.createLinearGradient(reach, 0, w - reach + 0.01, 0);
      core.addColorStop(0, rgba(second, 0.2));
      core.addColorStop(0.5, rgba(main, 1));
      core.addColorStop(1, rgba(second, 0.2));
      ctx.fillStyle = core;
      ctx.fillRect(reach, seamY - 1, w - reach * 2, 2);

      // Cipher ticks ride the seam.
      const count = w < 600 ? 4 : 9;
      ctx.font = "500 11px \"IBM Plex Mono\", monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (let i = 0; i < count; i++) {
        const f = ((i + 0.5) / count + p * 0.42) % 1;
        const x = f * w;
        const hex = "0x" + ((Math.floor(p * 90) * 7 + i * 37 + 0xA4) & 255).toString(16).toUpperCase().padStart(2, "0");
        const label = [hex, "GCM", "RAM", "0B"][i % 4];
        const lit = x > reach && x < w - reach ? 1 : 0.5;
        const alpha = lit * Math.min(1, f * 14, (1 - f) * 14);
        ctx.fillStyle = rgba(i % 2 ? second : main, alpha);
        ctx.fillRect(x - 0.5, seamY - 5, 1, 10);
        ctx.fillText(label, x, seamY - 9);
      }
    }

    function drawVisibleBridge(b, force) {
      const vh = window.innerHeight || 900;
      const rect = b.cv.getBoundingClientRect();
      if (rect.bottom < -120 || rect.top > vh + 120) {
        b.lastP = -1;
        return;
      }
      const p = reducedMotion ? 0.5 : (vh - rect.top) / (vh + rect.height);
      drawBridge(b, p, force);
    }

    function sizeBridge(b) {
      const box = fitCanvas(b.cv, b.ctx);
      b.w = box.w;
      b.h = box.h;
      // Snap cells to device pixels so fractional DPR never shows seams.
      b.cell = Math.round((box.w < 600 ? 6 : 7) * box.dpr) / box.dpr;
      drawVisibleBridge(b, true);
    }

    function sizeBridges() {
      bridges.forEach(sizeBridge);
    }

    let bridgeRaf = 0;
    function updateBridgesOnScroll() {
      bridgeRaf = 0;
      bridges.forEach(function (b) {
        drawVisibleBridge(b, false);
      });
    }

    // Size and paint one bridge per task after first paint so wide viewports never stack
    // six full-surface draws into one long main-thread task.
    afterFirstPaint(function () {
      let i = 0;
      (function nextBridge() {
        if (i >= bridges.length) return;
        sizeBridge(bridges[i++]);
        setTimeout(nextBridge, 0);
      })();
    });
    themeRedraws.push(function () {
      bridges.forEach(function (b) {
        drawVisibleBridge(b, true);
      });
    });
    window.addEventListener("resize", sizeBridges, { passive: true });
    if (!reducedMotion) {
      window.addEventListener("scroll", function () {
        if (!bridgeRaf) {
          bridgeRaf = requestAnimationFrame(updateBridgesOnScroll);
        }
      }, { passive: true });
    }
  }

  /* ---------- Crafted Section Reveal Entrances ---------- */
  // Native view() timelines own apertures and section heads. Dropping data-reveal hands them over.
  const nativeTimelines = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline", "view()"));
  if (nativeTimelines) {
    document.querySelectorAll(".cinema-aperture[data-reveal], .section-head[data-reveal]").forEach(function (el) {
      el.removeAttribute("data-reveal");
    });
  }
  const revealNodes = Array.from(document.querySelectorAll("[data-reveal]"));
  if (revealNodes.length && !reducedMotion && "IntersectionObserver" in window) {
    document.documentElement.classList.add("has-reveal");
    const vhInit = window.innerHeight || 900;
    const pending = [];

    revealNodes.forEach(function (el) {
      const r = el.getBoundingClientRect();
      if (r.top < vhInit * 0.96) {
        el.classList.add("is-revealed");
      } else {
        pending.push(el);
      }
    });

    if (pending.length) {
      const revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
            entry.target.classList.add("is-revealed");
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.05, rootMargin: "0px 0px -24px 0px" });

      pending.forEach(function (el) {
        revealObserver.observe(el);
      });
    }
  }

  /* ---------- Interactive Hero Simulator + Compact Theme Theater ---------- */
  const simShell = document.getElementById("simShell");
  const simCanvas = document.getElementById("simCanvas");
  const simFeed = document.getElementById("simFeed");
  const simSasPanel = document.getElementById("simSasPanel");
  const simBurnPanel = document.getElementById("simBurnPanel");
  const simActions = document.getElementById("simActions");
  const simDiskStat = document.getElementById("simDiskStat");
  const simMsgStat = document.getElementById("simMsgStat");
  const simStateLabel = document.getElementById("simStateLabel");
  const simSendBtn = document.getElementById("simSendBtn");
  const simVerifyBtn = document.getElementById("simVerifyBtn");
  const simBurnBtn = document.getElementById("simBurnBtn");
  const simResetBtn = document.getElementById("simResetBtn");
  const simThemeBtns = document.querySelectorAll("[data-sim-pick]");

  const theaterStage = document.getElementById("theaterStage");
  const theaterActiveTag = document.getElementById("theaterActiveTag");
  const themeActiveName = document.getElementById("themeActiveName");
  const theaterSwatches = Array.from(document.querySelectorAll("[data-theme-pick]"));
  const theaterPanicBtn = document.getElementById("theaterPanicBtn");
  const theaterRoomView = document.getElementById("theaterRoomView");
  const theaterDecoyView = document.getElementById("theaterDecoyView");

  const sampleMessages = [
    { who: "You (Tab RAM)", self: true, text: "Rotating ephemeral frame key. Wire details confirmed on voice." },
    { who: "Peer B", self: false, text: "Received in RAM. Ready to burn the room when you sign off." },
    { who: "You (Tab RAM)", self: true, text: "SHA-256 checksum matches latest.json. Closing local staging vault." },
    { who: "Peer B", self: false, text: "Zero trace left in cookies or storage. Trigger mutual burn now." }
  ];

  let activeSimTheme = "mineral-dusk";
  let msgCounter = 2;
  let sampleIndex = 0;
  let isBurned = false;
  let panicOn = false;
  let lastEscTs = 0;
  let forceRenderSim = null;

  function setPanic(nextState) {
    panicOn = nextState;
    if (!theaterStage || !theaterRoomView || !theaterDecoyView || !theaterPanicBtn) return;
    theaterStage.setAttribute("data-panic", panicOn ? "on" : "off");
    theaterRoomView.hidden = panicOn;
    theaterDecoyView.hidden = !panicOn;
    theaterPanicBtn.setAttribute("aria-pressed", panicOn ? "true" : "false");
    theaterPanicBtn.textContent = panicOn ? "Restore Room (Esc x2)" : "Panic Camouflage (Esc x2)";
    if (theaterActiveTag) {
      theaterActiveTag.textContent = panicOn ? "Camouflage Active" : "AES-256-GCM";
    }
  }

  function syncThemeChips(themeId) {
    let matchedName = themeId;
    theaterSwatches.forEach(function (btn) {
      const match = btn.getAttribute("data-theme-pick") === themeId;
      btn.classList.toggle("is-selected", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
      if (match) matchedName = btn.getAttribute("data-theme-name") || themeId;
    });
    if (themeActiveName) themeActiveName.textContent = matchedName;
  }

  function setSimTheme(themeId) {
    activeSimTheme = themeId;
    if (simShell) {
      simShell.setAttribute("data-sim-theme", themeId);
    }
    simThemeBtns.forEach(function (btn) {
      const match = btn.getAttribute("data-sim-pick") === themeId;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
    syncThemeChips(themeId);
    if (forceRenderSim) forceRenderSim();
  }

  simThemeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      const picked = btn.getAttribute("data-sim-pick");
      if (picked) setSimTheme(picked);
    });
  });

  theaterSwatches.forEach(function (btn) {
    btn.addEventListener("click", function () {
      const picked = btn.getAttribute("data-theme-pick");
      if (picked) setSimTheme(picked);
    });
  });

  if (theaterPanicBtn) {
    theaterPanicBtn.addEventListener("click", function () {
      setPanic(!panicOn);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    const now = Date.now();
    if (now - lastEscTs < 480) {
      setPanic(!panicOn);
      lastEscTs = 0;
    } else {
      lastEscTs = now;
    }
  });

  function appendSimMessage(item, num) {
    if (!simFeed) return;
    const article = document.createElement("article");
    article.className = "sim-msg " + (item.self ? "sim-msg-self" : "sim-msg-peer");

    const meta = document.createElement("div");
    meta.className = "sim-msg-meta";
    const span = document.createElement("span");
    span.textContent = item.who;
    const code = document.createElement("code");
    code.textContent = "GCM #" + String(num).padStart(2, "0");
    meta.appendChild(span);
    meta.appendChild(code);

    const p = document.createElement("p");
    p.textContent = item.text;

    article.appendChild(meta);
    article.appendChild(p);
    simFeed.appendChild(article);
    simFeed.scrollTop = simFeed.scrollHeight;
  }

  /* ---------- Simulator Canvas FX: ripple, sweep, cipher-ash burn ---------- */
  const simBurnFx = document.getElementById("simBurnFx");
  const fxReady = !reducedMotion && !!(simBurnFx && simBurnFx.getContext);
  let fxRaf = 0;

  function playSimFx(duration, draw) {
    if (!fxReady) return;
    const ctx = simBurnFx.getContext("2d");
    const box = fitCanvas(simBurnFx, ctx);
    const start = performance.now();
    cancelAnimationFrame(fxRaf);
    function frame(now) {
      const ms = Math.max(0, now - start);
      ctx.clearRect(0, 0, box.w, box.h);
      if (ms >= duration) return;
      draw(ctx, box.w, box.h, ms);
      fxRaf = requestAnimationFrame(frame);
    }
    fxRaf = requestAnimationFrame(frame);
  }

  function playSendFx() {
    const pal = simFxPalette();
    playSimFx(480, function (ctx, w, h, ms) {
      const front = smooth(ms / 480) * (w + 180);
      const trail = ctx.createLinearGradient(front - 180, 0, front, 0);
      trail.addColorStop(0, rgba(pal.mint, 0));
      trail.addColorStop(1, rgba(pal.mint, 0.9));
      ctx.fillStyle = trail;
      ctx.fillRect(front - 180, h - 3, 180, 3);
      ctx.font = "500 12px \"IBM Plex Mono\", monospace";
      ctx.textAlign = "center";
      for (let i = 0; i < 30; i++) {
        const x = (i + 0.5) / 30 * w;
        const d = (front - x) / 180;
        if (d < 0 || d > 1) continue;
        ctx.fillStyle = rgba(i % 4 ? pal.mint : pal.sand, (1 - d) * 0.9);
        ctx.fillText("0123456789ABCDEF"[(i * 7 + Math.floor(ms / 50)) % 16], x, h - 12 - Math.sin(d * Math.PI) * 26 - (i % 3) * 9);
      }
    });
  }

  function playVerifyFx() {
    const pal = simFxPalette();
    playSimFx(680, function (ctx, w, h, ms) {
      const k = 1 - Math.pow(1 - ms / 680, 3);
      const fade = 1 - Math.pow(ms / 680, 2);
      const r = 20 + k * Math.min(w, h) * 0.46;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.46, r, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(pal.mint, fade * 0.2);
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = rgba(pal.mint, fade * 0.9);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      for (let i = 0; i < 60; i++) {
        if (i / 60 > k * 1.2) break;
        const a = -Math.PI / 2 + i * Math.PI / 30;
        const len = i % 5 ? 7 : 14;
        ctx.beginPath();
        ctx.moveTo(w / 2 + Math.cos(a) * (r - 4), h * 0.46 + Math.sin(a) * (r - 4));
        ctx.lineTo(w / 2 + Math.cos(a) * (r - 4 - len), h * 0.46 + Math.sin(a) * (r - 4 - len));
        ctx.stroke();
      }
    });
  }

  function playBurnFx() {
    const TOTAL = 680;
    const SWEEP = 440;
    const pal = simFxPalette();
    const area = simBurnFx.getBoundingClientRect();
    const feed = simFeed.getBoundingClientRect();
    const ash = [pal.burn, pal.amber, pal.burn, pal.sand, pal.mint];
    // Three quarters of the shards are born inside the message pane, the rest anywhere in the room.
    const shards = Array.from({ length: 176 }, function (_, i) {
      const inFeed = i % 4 !== 0;
      const x = inFeed ? feed.left - area.left + Math.random() * feed.width : Math.random() * area.width;
      const y = inFeed ? feed.top - area.top + Math.random() * feed.height : Math.random() * area.height * 0.9;
      const born = y / area.height * SWEEP;
      return {
        x: x,
        y: y,
        born: born,
        life: Math.min(TOTAL - born, 240 + Math.random() * 260),
        vx: (Math.random() - 0.5) * 300,
        vy: -(50 + Math.random() * 260),
        size: 2 + Math.random() * 4,
        rgb: ash[i % ash.length],
        glyph: i % 5 < 3
      };
    });

    playSimFx(TOTAL, function (ctx, w, h, ms) {
      ctx.textAlign = "center";
      shards.forEach(function (s, i) {
        const age = ms - s.born;
        if (age < 0 || age >= s.life) return;
        const sec = age / 1000;
        const alpha = (1 - age / s.life) * (0.72 + Math.sin(ms * 0.05 + i) * 0.28);
        const x = s.x + s.vx * sec;
        const y = s.y + s.vy * sec;
        if (s.glyph) {
          ctx.font = "500 " + Math.round(9 + s.size * 1.8) + "px \"IBM Plex Mono\", monospace";
          ctx.fillStyle = rgba(s.rgb, alpha);
          ctx.fillText("0F#X"[(i + Math.floor(age / 70)) % 4], x, y);
        } else {
          ctx.fillStyle = rgba(s.rgb, alpha * 0.25);
          ctx.fillRect(x - s.size * 1.5, y - s.size * 1.5, s.size * 3, s.size * 3);
          ctx.fillStyle = rgba(s.rgb, alpha);
          ctx.fillRect(x - s.size / 2, y - s.size / 2, s.size, s.size);
        }
      });

      if (ms < SWEEP) {
        const y = ms / SWEEP * h;
        const heat = ctx.createLinearGradient(0, y - 90, 0, y + 12);
        heat.addColorStop(0, rgba(pal.burn, 0));
        heat.addColorStop(0.88, rgba(pal.burn, 0.52));
        heat.addColorStop(1, rgba(pal.burn, 0));
        ctx.fillStyle = heat;
        ctx.fillRect(0, y - 90, w, 102);
        ctx.fillStyle = rgba(pal.burn, 1);
        ctx.fillRect(0, y - 1.5, w, 3);
        ctx.fillStyle = rgba(pal.amber, 0.95);
        ctx.fillRect(0, y - 0.5, w, 1);
      }
    });
  }

  if (simSendBtn) {
    simSendBtn.addEventListener("click", function () {
      if (isBurned) return;
      msgCounter += 1;
      const item = sampleMessages[sampleIndex % sampleMessages.length];
      sampleIndex += 1;
      appendSimMessage(item, msgCounter);
      if (simMsgStat) simMsgStat.textContent = msgCounter + " RAM Frames";
      if (simDiskStat) simDiskStat.textContent = "0 Bytes on Disk";
      playSendFx();
    });
  }

  if (simVerifyBtn && simSasPanel) {
    simVerifyBtn.addEventListener("click", function () {
      if (isBurned) return;
      const nextHidden = !simSasPanel.hidden;
      simSasPanel.hidden = nextHidden;
      simVerifyBtn.textContent = nextHidden ? "Verify 60 Digits" : "SAS Code Verified";
      if (simStateLabel) {
        simStateLabel.textContent = nextHidden ? "AES-256-GCM" : "60-Digit Verified";
      }
      if (!nextHidden) playVerifyFx();
    });
  }

  if (simBurnBtn && simBurnPanel && simFeed && simActions) {
    const showBurned = function () {
      if (simShell) simShell.setAttribute("data-sim-state", "burned");
      if (simSasPanel) simSasPanel.hidden = true;
      simFeed.hidden = true;
      simActions.hidden = true;
      simBurnPanel.hidden = false;
      if (simStateLabel) simStateLabel.textContent = "KEYS ZEROED";
      if (simDiskStat) simDiskStat.textContent = "0 Bytes on Disk";
      if (simMsgStat) simMsgStat.textContent = "0 RAM Frames";
    };
    simBurnBtn.addEventListener("click", function () {
      if (isBurned) return;
      isBurned = true;
      if (!fxReady) {
        showBurned();
        return;
      }
      playBurnFx();
      setTimeout(showBurned, 220);
    });
  }

  if (simResetBtn && simBurnPanel && simFeed && simActions) {
    simResetBtn.addEventListener("click", function () {
      isBurned = false;
      msgCounter = 2;
      sampleIndex = 0;
      if (simShell) simShell.setAttribute("data-sim-state", "live");
      simBurnPanel.hidden = true;
      simFeed.hidden = false;
      simActions.hidden = false;
      if (simVerifyBtn) simVerifyBtn.textContent = "Verify 60 Digits";
      if (simStateLabel) simStateLabel.textContent = "AES-256-GCM";
      if (simDiskStat) simDiskStat.textContent = "0 Bytes on Disk";
      if (simMsgStat) simMsgStat.textContent = "2 RAM Frames";

      simFeed.textContent = "";
      appendSimMessage({
        who: "Peer B",
        self: false,
        text: "Fresh X25519 keys forged in RAM. Ready for new 60-digit verification."
      }, 1);
      appendSimMessage({
        who: "You (Tab RAM)",
        self: true,
        text: "New session live. Zero prior frames recoverable."
      }, 2);
    });
  }

  const ANIMATED_THEMES = {
    "matrix-rain": 1,
    "demon-ember": 1,
    "water-breathing": 1,
    "tactical-cs": 1,
    "blade-rain": 1,
    "nordic-aurora": 1,
    "ocean-sonar": 1,
    "amber-crt": 1
  };

  /* Shared Animated Theme Painter for Hero Simulator & Mini Cards */
  const matrixGlyphs = "0123456789ABCDEFアウエオカキクケコサシスセソタチツテト";

  function makeAnimState(w, h, dense) {
    const colStep = dense ? 16 : 15;
    const cols = new Array(Math.max(10, Math.floor(w / colStep))).fill(0).map(function () {
      return Math.random() * h;
    });
    const embers = new Array(dense ? 30 : 14).fill(0).map(function () {
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r: dense ? 1.2 + Math.random() * 2.1 : 1.2 + Math.random() * 1.4,
        vy: dense ? 0.5 + Math.random() * 0.9 : 0.4 + Math.random() * 0.7,
        vx: (Math.random() - 0.5) * 0.45,
        a: 0.30 + Math.random() * 0.55
      };
    });
    const drops = new Array(dense ? 44 : 20).fill(0).map(function () {
      return {
        x: Math.random() * (w + 60),
        y: Math.random() * h,
        len: dense ? 14 + Math.random() * 16 : 9 + Math.random() * 10,
        speed: dense ? 7 + Math.random() * 7 : 4.5 + Math.random() * 4,
        teal: Math.random() > 0.46
      };
    });
    return { cols: cols, embers: embers, drops: drops, colStep: colStep };
  }

  function paintAnimatedTheme(ctx, kind, w, h, tick, st, dense) {
    if (kind === "matrix-rain") {
      ctx.fillStyle = "rgba(4, 15, 9, 0.25)";
      ctx.fillRect(0, 0, w, h);
      ctx.font = (dense ? "14px" : "11px") + " IBM Plex Mono, monospace";
      for (let i = 0; i < st.cols.length; i++) {
        const x = i * st.colStep + 4;
        const y = st.cols[i];
        const chHead = matrixGlyphs[(i * 7 + tick) % matrixGlyphs.length];
        if (dense) {
          const chTail = matrixGlyphs[(i * 11 + tick + 3) % matrixGlyphs.length];
          ctx.fillStyle = "rgba(74, 222, 128, 0.48)";
          ctx.fillText(chTail, x, y - 16);
        }
        ctx.fillStyle = i % 4 === 0 ? "rgba(180, 255, 210, 0.94)" : "rgba(82, 238, 144, 0.78)";
        ctx.fillText(chHead, x, y);
        st.cols[i] = y > h + 16 ? -Math.random() * 32 : y + (dense ? 12 : 7);
      }
      return true;
    }

    ctx.clearRect(0, 0, w, h);

    if (kind === "demon-ember") {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#1c110e");
      bg.addColorStop(1, "#120a09");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Hinokami breath arcs
      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const y = h * 0.54 + Math.sin(x * 0.025 - tick * 0.07) * (h * 0.14);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(240, 179, 76, 0.28)";
      ctx.lineWidth = dense ? 2.2 : 1.5;
      ctx.stroke();

      ctx.beginPath();
      for (let x = 0; x <= w; x += 14) {
        const y = h * 0.68 + Math.sin(x * 0.02 + tick * 0.055 + 1.5) * (h * 0.11);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(232, 86, 52, 0.28)";
      ctx.lineWidth = dense ? 1.8 : 1.2;
      ctx.stroke();

      for (let i = 0; i < st.embers.length; i++) {
        const e = st.embers[i];
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0
          ? "rgba(240, 179, 76, " + e.a.toFixed(2) + ")"
          : "rgba(232, 86, 52, " + e.a.toFixed(2) + ")";
        ctx.fill();
        e.y -= e.vy;
        e.x += e.vx + Math.sin(tick * 0.04 + i) * 0.25;
        if (e.y < -6) {
          e.y = h + 6;
          e.x = Math.random() * w;
        }
      }
      return true;
    }

    if (kind === "water-breathing") {
      ctx.fillStyle = "#07141f";
      ctx.fillRect(0, 0, w, h);
      const waves = [
        { y: h * 0.42, amp: h * 0.09, freq: 0.024, sp: 0.06, fill: "rgba(46, 196, 214, 0.16)", stroke: "rgba(140, 236, 227, 0.48)" },
        { y: h * 0.66, amp: h * 0.10, freq: 0.019, sp: 0.045, fill: "rgba(24, 146, 174, 0.18)", stroke: "rgba(46, 196, 214, 0.52)" }
      ];
      for (let k = 0; k < waves.length; k++) {
        const wv = waves[k];
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 12) {
          const y = wv.y + Math.sin(x * wv.freq + tick * wv.sp + k * 2) * wv.amp;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = wv.fill;
        ctx.fill();

        ctx.beginPath();
        for (let x = 0; x <= w; x += 12) {
          const y = wv.y + Math.sin(x * wv.freq + tick * wv.sp + k * 2) * wv.amp;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = wv.stroke;
        ctx.lineWidth = dense ? 1.8 : 1.3;
        ctx.stroke();
      }
      return true;
    }

    if (kind === "tactical-cs") {
      ctx.fillStyle = "#0f1310";
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.min(w, h) * 0.44;
      ctx.strokeStyle = "rgba(143, 181, 136, 0.22)";
      ctx.lineWidth = 1;
      for (let r = 1; r <= 3; r++) {
        ctx.beginPath();
        ctx.arc(cx, cy, (maxR / 3) * r, 0, Math.PI * 2);
        ctx.stroke();
      }
      const ang = (tick * 0.055) % (Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, ang - 0.55, ang);
      ctx.closePath();
      ctx.fillStyle = "rgba(223, 160, 53, 0.18)";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
      ctx.strokeStyle = "rgba(223, 160, 53, 0.72)";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + Math.cos(1.1) * maxR * 0.55, cy + Math.sin(1.1) * maxR * 0.55, dense ? 3 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(223, 160, 53, 0.75)";
      ctx.fill();
      return true;
    }

    if (kind === "blade-rain") {
      ctx.fillStyle = "#081116";
      ctx.fillRect(0, 0, w, h);
      const b1 = ctx.createRadialGradient(w * 0.24, h * 0.3, 4, w * 0.24, h * 0.3, w * 0.36);
      b1.addColorStop(0, "rgba(230, 162, 60, 0.22)");
      b1.addColorStop(1, "rgba(8, 17, 22, 0)");
      ctx.fillStyle = b1;
      ctx.fillRect(0, 0, w, h);

      const b2 = ctx.createRadialGradient(w * 0.78, h * 0.72, 4, w * 0.78, h * 0.72, w * 0.38);
      b2.addColorStop(0, "rgba(71, 199, 191, 0.22)");
      b2.addColorStop(1, "rgba(8, 17, 22, 0)");
      ctx.fillStyle = b2;
      ctx.fillRect(0, 0, w, h);

      ctx.lineWidth = 1.2;
      for (let i = 0; i < st.drops.length; i++) {
        const d = st.drops[i];
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.25, d.y + d.len);
        ctx.strokeStyle = d.teal ? "rgba(71, 199, 191, 0.45)" : "rgba(230, 162, 60, 0.42)";
        ctx.stroke();
        d.y += d.speed;
        d.x -= d.speed * 0.25;
        if (d.y > h + 14 || d.x < -14) {
          d.y = -12;
          d.x = Math.random() * (w + 48);
        }
      }
      return true;
    }

    if (kind === "nordic-aurora") {
      ctx.fillStyle = "#09151d";
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "rgba(79, 212, 224, 0.28)");
      g.addColorStop(0.5, "rgba(123, 232, 196, 0.16)");
      g.addColorStop(1, "rgba(9, 21, 29, 0.02)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.56);
      for (let x = 0; x <= w; x += 16) {
        ctx.lineTo(x, h * 0.46 + Math.sin(x * 0.02 + tick * 0.045) * (h * 0.12));
      }
      ctx.lineTo(w, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      return true;
    }

    if (kind === "ocean-sonar") {
      ctx.fillStyle = "#06111a";
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.52;
      const maxR = Math.max(w, h) * 0.48;
      for (let k = 0; k < 3; k++) {
        const p = ((tick * 0.015) + k * 0.333) % 1;
        ctx.beginPath();
        ctx.arc(cx, cy, p * maxR, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(52, 209, 191, " + ((1 - p) * 0.55).toFixed(2) + ")";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(118, 232, 220, 0.72)";
      ctx.fill();
      return true;
    }

    if (kind === "amber-crt") {
      ctx.fillStyle = "#120e07";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(240, 168, 48, 0.08)";
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }
      const sy = (tick * (dense ? 3 : 2)) % (h + 24) - 12;
      const beam = ctx.createLinearGradient(0, sy - 16, 0, sy + 16);
      beam.addColorStop(0, "rgba(240, 168, 48, 0)");
      beam.addColorStop(0.5, "rgba(240, 168, 48, 0.22)");
      beam.addColorStop(1, "rgba(240, 168, 48, 0)");
      ctx.fillStyle = beam;
      ctx.fillRect(0, sy - 16, w, 32);
      return true;
    }

    return false;
  }

  function paintAnyTheme(ctx, themeId, w, h, tick, st, dense) {
    if (paintAnimatedTheme(ctx, themeId, w, h, tick, st, dense)) {
      return;
    }

    if (themeId === "limestone-paper" || themeId === "solarized-sand" || themeId === "swiss-ivory") {
      ctx.fillStyle = themeId === "solarized-sand" ? "#f6efe2" : (themeId === "swiss-ivory" ? "#f6f6f4" : "#f4f6f3");
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(24, 35, 31, 0.05)";
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      return;
    }

    if (themeId === "monaco-espresso") {
      ctx.fillStyle = "#14100d";
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w * 0.8, h * 0.18, 12, w * 0.8, h * 0.18, w * 0.72);
      g.addColorStop(0, "rgba(212, 175, 114, 0.16)");
      g.addColorStop(1, "rgba(20, 16, 13, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (themeId === "stealth-mono") {
      ctx.fillStyle = "#0d0f10";
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const mist = ctx.createRadialGradient(w * 0.8, h * 0.18, 12, w * 0.8, h * 0.18, w * 0.72);
    mist.addColorStop(0, "rgba(106, 216, 180, 0.16)");
    mist.addColorStop(0.55, "rgba(224, 207, 169, 0.06)");
    mist.addColorStop(1, "rgba(21, 32, 44, 0)");
    ctx.fillStyle = "#15202c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
  }

  /* Live Hero Simulator Background Canvas Engine */
  if (simCanvas && simCanvas.getContext) {
    const sCtx = simCanvas.getContext("2d");
    let simState = makeAnimState(360, 480, true);
    let simTick = 0;
    let simVisible = true;
    let simW = 360;
    let simH = 480;

    function resizeSimCanvas() {
      const isMobile = window.innerWidth <= 860;
      const dpr = Math.min(isMobile ? 1.25 : 1.75, window.devicePixelRatio || 1);
      const rect = simCanvas.getBoundingClientRect();
      simW = Math.max(260, Math.floor(rect.width));
      simH = Math.max(320, Math.floor(rect.height));
      simCanvas.width = Math.round(simW * dpr);
      simCanvas.height = Math.round(simH * dpr);
      sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      simState = makeAnimState(simW, simH, true);
      if (activeSimTheme === "matrix-rain") {
        sCtx.fillStyle = "#040f09";
        sCtx.fillRect(0, 0, simW, simH);
        for (let pre = 0; pre < 14; pre++) {
          simTick += 1;
          paintAnyTheme(sCtx, activeSimTheme, simW, simH, simTick, simState, true);
        }
      } else {
        renderSimFrame();
      }
    }

    function renderSimFrame() {
      simTick += 1;
      paintAnyTheme(sCtx, activeSimTheme, simW, simH, simTick, simState, true);
    }

    forceRenderSim = renderSimFrame;
    afterFirstPaint(function () {
      resizeSimCanvas();
      window.addEventListener("resize", resizeSimCanvas, { passive: true });
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          simVisible = entries[0] ? entries[0].isIntersecting : true;
        }, { threshold: 0.02 }).observe(simCanvas);
      }
      if (!reducedMotion) {
        let lastTs = 0;
        function loop(ts) {
          if (simVisible && ANIMATED_THEMES[activeSimTheme] && ts - lastTs >= 60) {
            lastTs = ts;
            renderSimFrame();
          }
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      }
    });
  }

  /* ---------- Platform Tabs & Copy Buttons ---------- */
  const platformTabs = Array.from(document.querySelectorAll(".platform-tab"));
  const platformPanels = Array.from(document.querySelectorAll(".platform-panel"));

  function activateTab(tab) {
    const targetId = tab.getAttribute("aria-controls");
    platformTabs.forEach(function (t) {
      const selected = t === tab;
      t.classList.toggle("is-active", selected);
      t.setAttribute("aria-selected", selected ? "true" : "false");
    });
    platformPanels.forEach(function (panel) {
      panel.hidden = panel.id !== targetId;
    });
  }

  platformTabs.forEach(function (tab, idx) {
    tab.addEventListener("click", function () {
      activateTab(tab);
    });
    tab.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = platformTabs[(idx + 1) % platformTabs.length];
        activateTab(next);
        next.focus();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = platformTabs[(idx - 1 + platformTabs.length) % platformTabs.length];
        activateTab(prev);
        prev.focus();
      }
    });
  });

  function execCopyFallback(text) {
    let ok = false;
    const prevActive = document.activeElement;
    const sx = window.scrollX;
    const sy = window.scrollY;
    const ta = document.createElement("textarea");
    ta.className = "sr-copy-buffer";
    ta.setAttribute("aria-hidden", "true");
    ta.setAttribute("tabindex", "-1");
    ta.value = text;
    ta.readOnly = false;
    document.body.appendChild(ta);
    try {
      try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); }
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (_) {}
      ok = document.execCommand("copy") === true;
      if (!ok) {
        ta.contentEditable = "true";
        ta.textContent = text;
        const range = document.createRange();
        range.selectNodeContents(ta);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        try { ta.setSelectionRange(0, text.length); } catch (_) {}
        ok = document.execCommand("copy") === true;
        if (sel) sel.removeAllRanges();
      }
    } catch (_) {
      ok = false;
    }
    ta.remove();
    try {
      if (prevActive && prevActive !== document.body && typeof prevActive.focus === "function") {
        prevActive.focus({ preventScroll: true });
      }
    } catch (_) {}
    if (window.scrollX !== sx || window.scrollY !== sy) {
      window.scrollTo(sx, sy);
    }
    return ok;
  }

  function selectCodeEl(codeEl) {
    try {
      const range = document.createRange();
      range.selectNodeContents(codeEl);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
    } catch (_) {}
    return false;
  }

  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    const origLabel = btn.textContent || "Copy Command";
    let resetTimer = 0;
    function flash(label, copied, ms) {
      btn.textContent = label;
      btn.classList.toggle("is-copied", !!copied);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function () {
        btn.textContent = origLabel;
        btn.classList.remove("is-copied");
      }, ms || 1800);
    }
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-copy-target");
      const codeEl = id ? document.getElementById(id) : null;
      if (!codeEl) return;
      const text = codeEl.textContent || "";
      if (!text) return;
      let settled = false;
      function finishOk() {
        if (settled) return;
        settled = true;
        flash("Copied", true, 1800);
      }
      function finishFail() {
        if (settled) return;
        settled = true;
        const selected = selectCodeEl(codeEl);
        flash(selected ? "Selected - Tap Copy" : "Copy Blocked", false, 2400);
      }
      // Step 1: synchronous copy inside the click gesture before any async boundary (Comet / WKWebView).
      const syncOk = execCopyFallback(text);
      // Step 2: same tick, race navigator.clipboard.writeText against a 600ms timeout.
      if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        let timer = 0;
        const timeoutP = new Promise(function (_, reject) {
          timer = setTimeout(function () { reject(new Error("clipboard_timeout")); }, 600);
        });
        try {
          Promise.race([Promise.resolve(navigator.clipboard.writeText(text)), timeoutP])
            .then(function () { clearTimeout(timer); finishOk(); })
            .catch(function () { clearTimeout(timer); if (syncOk) finishOk(); else finishFail(); });
        } catch (_) {
          clearTimeout(timer);
          if (syncOk) finishOk();
          else finishFail();
        }
      } else if (syncOk) {
        finishOk();
      } else {
        finishFail();
      }
    });
  });

  /* ---------- Real Browser WebCrypto Verification Bench ---------- */
  const runBenchBtn = document.getElementById("runBenchBtn");
  const benchKey = document.getElementById("benchKey");
  const benchAes = document.getElementById("benchAes");
  const benchDisk = document.getElementById("benchDisk");
  const benchTime = document.getElementById("benchTime");
  const benchSasWrap = document.getElementById("benchSasWrap");
  const benchSasCode = document.getElementById("benchSasCode");

  function bytesToSas60(buf) {
    const view = new Uint8Array(buf);
    let digits = "";
    for (let i = 0; i < view.length && digits.length < 60; i += 2) {
      const val = ((view[i] << 8) | (view[i + 1] || 0)) % 100000;
      digits += String(val).padStart(5, "0");
    }
    while (digits.length < 60) {
      digits += "0";
    }
    return digits.slice(0, 60).replace(/(.{5})/g, "$1 ").trim();
  }

  async function runLiveWebCryptoBench() {
    if (!window.crypto || !window.crypto.subtle) {
      if (benchKey) benchKey.textContent = "WebCrypto requires HTTPS";
      return;
    }

    const t0 = performance.now();
    if (runBenchBtn) {
      runBenchBtn.disabled = true;
      runBenchBtn.textContent = "Running WebCrypto Check...";
    }

    try {
      let algoLabel = "X25519";
      let sharedBits;
      let pubA;
      let pubB;

      try {
        const pairA = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
        const pairB = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
        sharedBits = await crypto.subtle.deriveBits({ name: "X25519", public: pairB.publicKey }, pairA.privateKey, 256);
        pubA = new Uint8Array(await crypto.subtle.exportKey("raw", pairA.publicKey));
        pubB = new Uint8Array(await crypto.subtle.exportKey("raw", pairB.publicKey));
      } catch (_) {
        algoLabel = "ECDH P-256 (Fallback)";
        const pairA = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
        const pairB = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
        sharedBits = await crypto.subtle.deriveBits({ name: "ECDH", public: pairB.publicKey }, pairA.privateKey, 256);
        pubA = new Uint8Array(await crypto.subtle.exportKey("raw", pairA.publicKey));
        pubB = new Uint8Array(await crypto.subtle.exportKey("raw", pairB.publicKey));
      }

      const hkdfKey = await crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const aesKey = await crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: salt, info: new TextEncoder().encode("ephemeral-v3-bench") },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );

      const iv = crypto.getRandomValues(new Uint8Array(12));
      const probeText = "ephemeral-chat-ram-probe";
      const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, aesKey, new TextEncoder().encode(probeText));
      const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, aesKey, cipher));
      const ok = plain === probeText;

      const sasInput = new Uint8Array(pubA.length + pubB.length);
      sasInput.set(pubA, 0);
      sasInput.set(pubB, pubA.length);
      const sasDigest1 = new Uint8Array(await crypto.subtle.digest("SHA-256", sasInput));
      const sasDigest2 = new Uint8Array(await crypto.subtle.digest("SHA-256", sasDigest1));
      const combined = new Uint8Array(64);
      combined.set(sasDigest1, 0);
      combined.set(sasDigest2, 32);
      const sas60 = bytesToSas60(combined);

      const ephKeys = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i) || "";
          if (/^eph/i.test(k) && k !== SITE_THEME_PREF) ephKeys.push(k);
        }
      } catch (_) {}

      const elapsed = (performance.now() - t0).toFixed(1);

      if (benchKey) benchKey.textContent = algoLabel + " OK";
      if (benchAes) benchAes.textContent = ok ? "Verified (" + cipher.byteLength + " B frame)" : "Failed";
      if (benchDisk) benchDisk.textContent = ephKeys.length === 0 ? "0 Ephemeral keys, 0 cookies" : ephKeys.length + " keys found";
      if (benchTime) benchTime.textContent = elapsed + " ms";
      if (benchSasCode && benchSasWrap) {
        benchSasCode.textContent = sas60;
        benchSasWrap.hidden = false;
      }
    } catch (err) {
      if (benchKey) benchKey.textContent = "Error: " + (err && err.message ? err.message : "blocked");
    } finally {
      if (runBenchBtn) {
        runBenchBtn.disabled = false;
        runBenchBtn.textContent = "Run Live X25519 + AES-256-GCM Check in This Browser";
      }
    }
  }

  if (runBenchBtn) {
    runBenchBtn.addEventListener("click", runLiveWebCryptoBench);
  }

  /* ---------- Pinned Volatile Lifecycle Vault ---------- */
  const lcTrack = document.getElementById("lifecycleTrack");
  const lcSticky = document.getElementById("lifecycleSticky");
  const lcStage = document.getElementById("lifecycleStage");
  const lcCanvas = document.getElementById("lifecycleCanvas");

  if (lcTrack && lcSticky && lcStage && lcCanvas && lcCanvas.getContext) {
    const ctx = lcCanvas.getContext("2d");
    const vaultTitle = document.getElementById("vaultTitle");
    const vaultMem = document.getElementById("vaultMem");
    const vaultRingArc = document.getElementById("vaultRingArc");
    const picks = Array.from(document.querySelectorAll("[data-stage-pick]"));
    const cards = Array.from(document.querySelectorAll("[data-stage-card]"));

    // Keep identical to the pinning media query in styles.css.
    const pinQuery = window.matchMedia("(min-width: 961px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)");
    const STAGES = [
      { title: "X25519 Keygen", mem: "RAM ACTIVE / 0 B DISK" },
      { title: "AES-256-GCM Seal", mem: "RAM ACTIVE / 0 B DISK" },
      { title: "60-Digit Voice SAS", mem: "RAM ACTIVE / 0 B DISK" },
      { title: "Zero-Disk RAM Shred", mem: "0 BYTES ON DISK" }
    ];
    // Progress each stage tab lands on: the most legible frame of that stage.
    const HOLD = [0.2, 0.43, 0.7, 0.985];
    const SAS = "48291 07364 91528 60417 32895 14062 77319 85240 61903 24581 93047 56128".split(" ");
    const HEX = "0123456789ABCDEF";
    const TAU = Math.PI * 2;
    const MONO = "\"IBM Plex Mono\", monospace";
    const DISPLAY = "\"Red Hat Display\", sans-serif";
    const ASH_KEYS = ["burn", "amber", "burn", "mint", "sand"];

    const particles = Array.from({ length: 156 }, function (_, i) {
      return {
        zone: i % 3,
        a: Math.random(),
        b: Math.random(),
        c: Math.random(),
        d: Math.random(),
        e: Math.random(),
        colorKey: ASH_KEYS[i % ASH_KEYS.length],
        glyph: i % 5 < 2 ? HEX[i % 16] : ""
      };
    });

    let P = sitePalette();

    let W = 1;
    let H = 1;
    let g = null;
    let shown = 0;
    let stageNow = 0;
    let stickyTop = 90;
    let manual = null;
    let manualY = 0;
    let visible = !("IntersectionObserver" in window);
    let raf = 0;
    let lastFrame = 0;

    function measure() {
      const box = fitCanvas(lcCanvas, ctx);
      W = box.w;
      H = box.h;
      const small = W < 480;
      const pad = small ? 14 : Math.min(34, Math.round(W * 0.036));
      const vw = Math.min(220, W * 0.27);
      const vy = H * 0.21;
      const vh = H * 0.5;
      g = {
        small: small,
        pad: pad,
        vw: vw,
        vy: vy,
        vh: vh,
        ax: pad,
        bx: W - pad - vw,
        cx: W / 2,
        cy: vy + vh / 2,
        dial: Math.min(W * 0.36, H * 0.37),
        dialSmall: Math.min(H * 0.37, W / 2 - pad - vw)
      };
      stickyTop = parseFloat(getComputedStyle(lcSticky).top) || 90;
    }

    /* Drawing primitives */
    function label(str, x, y, size, color, align, font) {
      ctx.font = (font || "500 " + size + "px " + MONO);
      ctx.textAlign = align || "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }

    function line(x0, y0, x1, y1, color, width) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    function box(x, y, w, h, r, fill, stroke) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }

    function dot(x, y, r, rgb, a) {
      ctx.fillStyle = rgba(rgb, a * 0.22);
      ctx.beginPath();
      ctx.arc(x, y, r * 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(rgb, a);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }

    // Wide soft pass under a crisp pass reads as glow without shadowBlur cost.
    function glowStroke(rgb, a, width) {
      ctx.strokeStyle = rgba(rgb, a * 0.18);
      ctx.lineWidth = width * 5;
      ctx.stroke();
      ctx.strokeStyle = rgba(rgb, a);
      ctx.lineWidth = width;
      ctx.stroke();
    }

    function layer(alpha, draw) {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      draw();
      ctx.restore();
    }

    // Stage visibility with a short crossfade at each inner boundary.
    function band(p, a, b) {
      const f = 0.02;
      const enter = a <= 0 ? 1 : smooth((p - a + f) / (2 * f));
      const leave = b >= 1 ? 1 : 1 - smooth((p - b + f) / (2 * f));
      return enter * leave;
    }

    function noise(t, i) {
      return Math.floor(Math.abs(Math.sin(Math.floor(t / 70) * 12.9898 + i * 78.233)) * 9973);
    }

    let backdropCache = null;
    let backdropKey = "";

    function drawBackdrop() {
      const key = lcCanvas.width + "x" + lcCanvas.height + ":" + (isSlateMode() ? "slate" : "light");
      if (!backdropCache || backdropKey !== key) {
        backdropCache = document.createElement("canvas");
        backdropCache.width = lcCanvas.width;
        backdropCache.height = lcCanvas.height;
        const bctx = backdropCache.getContext("2d");
        const scale = lcCanvas.width / W;
        bctx.setTransform(scale, 0, 0, scale, 0, 0);
        bctx.fillStyle = P.vaultBg;
        bctx.fillRect(0, 0, W, H);
        const mist = bctx.createRadialGradient(g.cx, g.cy, 10, g.cx, g.cy, W * 0.62);
        mist.addColorStop(0, rgba(P.mint, isSlateMode() ? 0.08 : 0.06));
        mist.addColorStop(1, rgba(P.mint, 0));
        bctx.fillStyle = mist;
        bctx.fillRect(0, 0, W, H);
        bctx.fillStyle = P.dotGrid;
        for (let y = 12; y < H; y += 22) {
          for (let x = 12; x < W; x += 22) bctx.fillRect(x, y, 1.2, 1.2);
        }
        backdropKey = key;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdropCache, 0, 0);
      ctx.restore();
    }

    function drawDiskLane(t) {
      const y = H - 20;
      const size = g.small ? 10 : 11.5;
      label("DISK", g.pad, y - 13, size, rgba(P.sand, 0.85), "left");
      label("0 B WRITTEN", W - g.pad, y - 13, size, rgba(P.mint, 0.96), "right");
      line(g.pad, y, W - g.pad, y, rgba(P.sand, 0.36), 1);
      const x = g.pad + ((t * 0.00016) % 1) * (W - g.pad * 2);
      line(Math.max(g.pad, x - 38), y, x, y, rgba(P.mint, 0.82), 1.5);
    }

    function drawPeer(x, name, key, fill, t, dir) {
      const cx = x + g.vw / 2;
      const cy = g.vy + g.vh * 0.5;
      const R = Math.min(g.vw * 0.32, g.vh * 0.27);
      const inset = g.small ? 8 : 14;
      box(x, g.vy, g.vw, g.vh, g.small ? 10 : 14, P.vaultCard, rgba(P.mint, 0.32 + fill * 0.42));
      label(name, x + inset, g.vy + (g.small ? 14 : 20), g.small ? 10 : 12, rgba(P.ink, 0.94), "left");

      const spin = t * 0.00022 * dir;
      for (let i = 0; i < 32; i++) {
        const on = i / 32 < fill;
        const a = (i / 32) * TAU + spin;
        const len = (i * i + (dir > 0 ? 1 : 2)) % 3 === 0 ? R * 0.3 : R * 0.16;
        line(
          cx + Math.cos(a) * R, cy + Math.sin(a) * R,
          cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len),
          on ? rgba(P.mint, 0.94) : rgba(P.sand, isSlateMode() ? 0.28 : 0.42), g.small ? 1.4 : 2
        );
      }
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.68, -spin * 2.4 + k * TAU / 3, -spin * 2.4 + k * TAU / 3 + 1.25 * Math.max(0.1, fill));
        glowStroke(P.sand, 0.78, 1.4);
      }
      dot(cx, cy, 2 + fill * (g.small ? 2 : 3.4), P.mint, 0.4 + fill * 0.6);

      let hex = "0x";
      for (let i = 0; i < 6; i++) {
        hex += (i + 0.5) / 6 < fill ? key[i] : HEX[noise(t, i + (dir > 0 ? 0 : 9)) % 16];
      }
      label(hex, cx, g.vy + g.vh - (g.small ? 13 : 18), g.small ? 10 : 13, rgba(P.mint, 0.65 + fill * 0.35));
    }

    function drawPeers(fill, t) {
      drawPeer(g.ax, g.small ? "PEER A" : "PEER A RAM", "9F3C7A", fill, t, 1);
      drawPeer(g.bx, g.small ? "PEER B" : "PEER B RAM", "4B81E2", fill, t, -1);
    }

    /* Stage 0: scalars forge while a y2 = x3 - 2x + 2 curve traces between both vaults */
    function drawKeygen(q, t) {
      const fill = smooth(q / 0.72);
      drawPeers(fill, t);

      const gap = g.small ? 8 : 22;
      const x0 = g.ax + g.vw + gap;
      const x1 = g.bx - gap;
      const root = -1.7693;
      const far = 2.1;

      function curvePoint(s) {
        const x = root + (far - root) * s * s;
        const y = (s < 0 ? -1 : 1) * Math.sqrt(Math.max(0, x * x * x - 2 * x + 2));
        return [x0 + (x - root) / (far - root) * (x1 - x0), g.cy - y / 2.7 * g.vh * 0.42];
      }

      line(x0, g.cy, x1, g.cy, rgba(P.sand, isSlateMode() ? 0.26 : 0.38), 1);
      line(g.cx, g.vy + 6, g.cx, g.vy + g.vh - 6, rgba(P.sand, isSlateMode() ? 0.26 : 0.38), 1);

      const steps = Math.max(2, Math.round(64 * smooth(q / 0.6)));
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const pt = curvePoint(-1 + k / 32);
        if (k === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      glowStroke(P.mint, 0.94, g.small ? 1.6 : 2.2);

      const s = Math.min(-1 + steps / 32, -1 + ((t * 0.00018) % 1) * 2);
      const head = curvePoint(s);
      const mirror = curvePoint(-s);
      line(head[0], head[1], mirror[0], mirror[1], rgba(P.sand, 0.48), 1);
      dot(head[0], head[1], g.small ? 2.4 : 3.6, P.sand, 0.95);

      const ax = g.ax + g.vw * 0.5;
      const bx = g.bx + g.vw * 0.5;
      ctx.save();
      ctx.setLineDash([4, 7]);
      for (let i = 0; i < 3; i++) {
        const lift = H * (0.1 + i * 0.045) * smooth((q - i * 0.08) / 0.5);
        ctx.lineDashOffset = -t * 0.018 * (i % 2 ? -1 : 1);
        ctx.beginPath();
        ctx.moveTo(ax, g.vy);
        ctx.quadraticCurveTo(g.cx, g.vy - lift * 2, bx, g.vy);
        glowStroke(i === 1 ? P.sand : P.mint, 0.68 - i * 0.14, 1.2);
      }
      ctx.restore();

      label("Curve25519", g.cx, g.vy + g.vh + (g.small ? 12 : 18), g.small ? 10 : 13, rgba(P.ink, 0.94));
    }

    /* Stage 1: plaintext enters the prism, sealed frames leave it, the relay only holds an opaque blob */
    function drawPacket(x, y, w, h, a) {
      const iv = w * 0.22;
      ctx.fillStyle = rgba(P.mint, a * 0.18);
      ctx.fillRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8);
      ctx.fillStyle = rgba(P.sand, a);
      ctx.fillRect(x - w / 2, y - h / 2, iv - 1, h);
      ctx.fillStyle = rgba(P.amber, a);
      ctx.fillRect(x - w / 2 + iv, y - h / 2, iv - 1, h);
      ctx.fillStyle = rgba(P.mint, a);
      ctx.fillRect(x - w / 2 + iv * 2, y - h / 2, w - iv * 2, h);
    }

    function drawSeal(q, t) {
      drawPeers(1, t);
      const xa = g.ax + g.vw;
      const xb = g.bx;
      const y = g.cy;
      const lane = g.small ? 11 : 17;
      const r = g.small ? 15 : 27;

      ctx.fillStyle = rgba(P.mint, 0.08);
      ctx.fillRect(xa, y - lane, xb - xa, lane * 2);
      line(xa, y - lane, xb, y - lane, rgba(P.mint, 0.58), 1.2);
      line(xa, y + lane, xb, y + lane, rgba(P.mint, 0.58), 1.2);
      ctx.save();
      ctx.setLineDash([3, 9]);
      ctx.lineDashOffset = -t * 0.04;
      line(xa, y, xb, y, rgba(P.sand, 0.5), 1.2);
      ctx.restore();

      const gate = smooth((q - 0.2) / 0.14);
      const from = g.cx + r;
      const to = g.bx + g.vw * 0.5;
      const pw = g.small ? 20 : 42;
      for (let i = 0; i < 3; i++) {
        const f = (t * 0.00026 + i / 3) % 1;
        const a = gate * Math.min(1, f * 6, (1 - f) * 6);
        const x = from + (to - from) * f;
        for (let s = 1; s <= 3; s++) {
          ctx.fillStyle = rgba(P.mint, a * (0.5 - s * 0.13));
          ctx.fillRect(x - pw / 2 - s * 6, y - 1 + Math.sin(t * 0.01 + s + i) * 4, 3, 2);
        }
        drawPacket(x, y, pw, g.small ? 9 : 14, a);
      }

      // Encryption prism
      const heat = smooth(q / 0.25);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * TAU / 6 + t * 0.0003;
        const px = g.cx + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = P.vaultPrism;
      ctx.fill();
      glowStroke(P.sand, 0.55 + heat * 0.45, 1.6);
      dot(g.cx, y, g.small ? 3 : 5, P.mint, 0.45 + heat * 0.55);

      // Plaintext frame slides in and is consumed
      const slide = smooth(q / 0.26);
      const fw = g.small ? 38 : 66;
      const fh = g.small ? 16 : 24;
      layer(1 - smooth((q - 0.2) / 0.08), function () {
        const x = g.ax + g.vw * 0.5 + (g.cx - g.ax - g.vw * 0.5) * slide;
        box(x - fw / 2, y - fh / 2, fw, fh, 4, rgba(P.vaultPlainBg, 0.95), null);
        label("PLAIN", x, y + 0.5, g.small ? 10 : 13, P.vaultPlainInk);
      });

      const small = g.small ? 10 : 12;
      label("DIRECT WEBRTC P2P", g.cx, g.vy + g.vh + (g.small ? 12 : 18), small, rgba(P.mint, 0.96));
      layer(gate, function () {
        label("IV + TAG + CT", g.cx, y + r + (g.small ? 13 : 18), small, rgba(P.ink, 0.92));
      });

      // Ghosted blind relay with a real countdown to purge
      const drain = smooth(q / 0.84);
      const ttl = Math.round(120 * (1 - drain));
      const purged = ttl === 0;
      const bw = Math.min(248, W * 0.54);
      const bh = g.small ? 36 : 48;
      const bx = g.cx - bw / 2;
      const by = g.small ? 8 : 14;
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.lineDashOffset = -t * 0.02;
      const link = rgba(P.sand, 0.6 * (1 - drain));
      line(g.ax + g.vw * 0.5, g.vy, bx, by + bh / 2, link, 1.2);
      line(bx + bw, by + bh / 2, g.bx + g.vw * 0.5, g.vy, link, 1.2);
      ctx.restore();
      layer(purged ? 0.68 : 0.94, function () {
        box(bx, by, bw, bh, 9, P.vaultRelay, rgba(P.sand, 0.45));
        label("BLIND RELAY", bx + 10, by + bh * 0.32, small, rgba(P.sand, 0.96), "left");
        label(purged ? "PURGED" : "TTL " + ttl + "s", bx + bw - 10, by + bh * 0.32, small, rgba(purged ? P.burn : P.amber, 1), "right");
        const blobs = Math.floor((bw - 20) / (small * 1.9));
        for (let i = 0; i < blobs; i++) {
          const byteText = HEX[(i * 7 + 3) % 16] + HEX[(i * 11 + 5) % 16];
          label(byteText, bx + 10 + i * small * 1.9, by + bh * 0.72, small, rgba(P.dim, 0.82 * (1 - smooth(drain * 1.6 - i / blobs * 0.6))), "left");
        }
      });
    }

    /* Stage 2: two 60-tick dials counter-rotate into phase lock */
    function drawDial(cx, cy, R, rot, rgb, lit) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.strokeStyle = rgba(rgb, 0.42);
      ctx.lineWidth = 1;
      ctx.stroke();
      for (let i = 0; i < 60; i++) {
        const a = rot - Math.PI / 2 + i * TAU / 60;
        const len = i % 5 === 0 ? R * 0.1 : R * 0.055;
        const on = i / 60 < lit;
        line(
          cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3),
          cx + Math.cos(a) * (R - 3 - len), cy + Math.sin(a) * (R - 3 - len),
          rgba(on ? rgb : P.sand, on ? 0.95 : 0.32), i % 5 === 0 ? 2 : 1
        );
      }
      const top = rot - Math.PI / 2;
      dot(cx + Math.cos(top) * R, cy + Math.sin(top) * R, 3, rgb, 1);
    }

    function drawSas(cx, cy, R, q, t) {
      if (R < 80) {
        label("60 / 60", cx, cy, 12, rgba(P.mint, 1));
        return;
      }
      const size = R * 0.094;
      const lh = size * 1.42;
      for (let i = 0; i < SAS.length; i++) {
        const done = (i + 0.5) / SAS.length < q;
        let group = SAS[i];
        if (!done) {
          group = "";
          for (let k = 0; k < 5; k++) group += String(noise(t, i * 5 + k) % 10);
        }
        const x = cx + (i % 2 ? 1 : -1) * size * 1.8;
        const y = cy - size * 0.7 + (Math.floor(i / 2) - 2.5) * lh;
        label(group, x, y, size, done ? rgba(P.ink, 0.98) : rgba(P.sand, 0.62));
      }
      label(q >= 1 ? "MATCHED" : "COMPARING", cx, cy + lh * 3.3, size, rgba(q >= 1 ? P.mint : P.amber, 1), "center", "700 " + size + "px " + MONO);
    }

    function drawVerify(q, t) {
      const lock = smooth(q / 0.55);
      const free = 1 - lock;
      const cy = H * 0.45;
      const R = g.dial;
      const off = free * W * 0.17;

      const halo = ctx.createRadialGradient(g.cx, cy, R * 0.2, g.cx, cy, R * 1.45);
      halo.addColorStop(0, rgba(P.mint, lock * 0.09));
      halo.addColorStop(0.62, rgba(P.mint, lock * (0.20 + Math.sin(t * 0.003) * 0.04)));
      halo.addColorStop(1, rgba(P.mint, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      drawDial(g.cx - off, cy, R, free * (3.2 + t * 0.0002), P.mint, 0.25 + lock * 0.75);
      drawDial(g.cx + off, cy, R * 0.84, -free * (3.2 + t * 0.0002), P.sand, 0.25 + lock * 0.75);

      layer(free, function () {
        const size = g.small ? 10 : 12;
        label("PEER A", g.cx - off - R * 0.5, cy + R + 10, size, rgba(P.mint, 1));
        label("PEER B", g.cx + off + R * 0.5, cy + R + 10, size, rgba(P.sand, 1));
      });

      layer(smooth((q - 0.5) / 0.1), function () {
        const pulse = (t * 0.00045) % 1;
        ctx.beginPath();
        ctx.arc(g.cx, cy, R * (1 + pulse * 0.2), 0, TAU);
        glowStroke(P.mint, (1 - pulse) * 0.8, 1.4);
        for (let k = 0; k < 2; k++) {
          const a = t * 0.0009 + k * Math.PI;
          dot(g.cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92, 2.6, P.ink, 0.95);
        }
      });

      drawSas(g.cx, cy, R, clamp01(q / 0.56), t);
    }

    /* Stage 3: everything below the laser still exists, everything above it is ash, then nothing */
    function drawShred(q, t) {
      const start = 0.04;
      const span = 0.54;
      const sweep = clamp01((q - start) / span);
      const ly = sweep * H;

      if (sweep < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, ly, W, H - ly);
        ctx.clip();
        drawPeers(1, t);
        drawDial(g.cx, g.cy, g.dialSmall, 0, P.mint, 1);
        drawSas(g.cx, g.cy, g.dialSmall, 1, t);
        ctx.restore();
      }

      // Pure function of scroll progress, so scrolling back up reassembles the vault.
      particles.forEach(function (pt, i) {
        const ox = pt.zone === 0 ? g.ax + pt.a * g.vw
          : pt.zone === 1 ? g.bx + pt.a * g.vw
          : g.cx + (pt.a - 0.5) * g.dialSmall * 2;
        const oy = g.vy + pt.b * g.vh;
        const age = (q - start - span * oy / H) / (0.3 + pt.c * 0.16);
        if (age <= 0 || age >= 1) return;
        const x = ox + (pt.e - 0.5) * 110 * age + Math.sin(t * 0.003 + i) * 5 * age;
        const y = oy - age * (50 + pt.d * H * 0.6);
        const a = (1 - age) * (0.78 + Math.sin(t * 0.02 + i * 1.7) * 0.22);
        const size = (g.small ? 2 : 2.6) + pt.c * 3.4;
        const rgb = P[pt.colorKey];
        if (pt.glyph) {
          label(pt.glyph, x, y, 9 + Math.round(pt.c * 7), rgba(rgb, a));
        } else {
          ctx.fillStyle = rgba(rgb, a * 0.24);
          ctx.fillRect(x - size * 1.5, y - size * 1.5, size * 3, size * 3);
          ctx.fillStyle = rgba(rgb, a);
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
      });

      if (sweep > 0 && sweep < 1) {
        const heat = ctx.createLinearGradient(0, ly - 64, 0, ly + 10);
        heat.addColorStop(0, rgba(P.burn, 0));
        heat.addColorStop(0.86, rgba(P.burn, 0.46));
        heat.addColorStop(1, rgba(P.burn, 0));
        ctx.fillStyle = heat;
        ctx.fillRect(0, ly - 64, W, 74);
        ctx.fillStyle = rgba(P.burn, 1);
        ctx.fillRect(0, ly - 1.5, W, 3);
        ctx.fillStyle = P.vaultLaserCore;
        ctx.fillRect(0, ly - 0.5, W, 1);
      }

      const stamp = smooth((q - 0.62) / 0.22);
      layer(stamp, function () {
        const size = g.small ? 28 : 48;
        const bw = size * 7.4;
        const bh = size * 2.7;
        const scale = 1.16 - stamp * 0.16;
        ctx.translate(g.cx, H * 0.44);
        ctx.scale(scale, scale);
        const c = size * 0.42;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (corner) {
          const x = corner[0] * bw / 2;
          const y = corner[1] * bh / 2;
          ctx.beginPath();
          ctx.moveTo(x - corner[0] * c, y);
          ctx.lineTo(x, y);
          ctx.lineTo(x, y - corner[1] * c);
          glowStroke(P.burn, 0.95, 2);
        });
        label("RAM ZEROED", 0, -size * 0.32, size, rgba(P.ink, 1), "center", "800 " + size + "px " + DISPLAY);
        label("0 BYTES ON DISK", 0, size * 0.62, size * 0.42, rgba(P.mint, 1));
      });
    }

    function drawScene(p, t) {
      P = sitePalette();
      drawBackdrop();
      layer(band(p, 0, 0.25), function () { drawKeygen(p * 4, t); });
      layer(band(p, 0.25, 0.5), function () { drawSeal(clamp01(p * 4 - 1), t); });
      layer(band(p, 0.5, 0.75), function () { drawVerify(clamp01(p * 4 - 2), t); });
      layer(band(p, 0.75, 1), function () { drawShred(clamp01(p * 4 - 3), t); });
      drawDiskLane(t);
    }

    /* State */
    function setStage(idx) {
      if (idx === stageNow) return;
      stageNow = idx;
      lcStage.setAttribute("data-stage", String(idx));
      if (vaultTitle) vaultTitle.textContent = STAGES[idx].title;
      if (vaultMem) vaultMem.textContent = STAGES[idx].mem;
      picks.forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-stage-pick") === String(idx) ? "true" : "false");
      });
      cards.forEach(function (card) {
        card.setAttribute("data-active", card.getAttribute("data-stage-card") === String(idx) ? "true" : "false");
      });
    }

    function pinTravel() {
      return Math.max(1, lcTrack.offsetHeight - lcSticky.offsetHeight);
    }

    function targetProgress() {
      if (pinQuery.matches) {
        manual = null;
        return clamp01((stickyTop - lcTrack.getBoundingClientRect().top) / pinTravel());
      }
      // Stacked layout: a tapped stage holds until the reader clearly scrolls on.
      if (manual !== null) {
        if (reducedMotion || Math.abs(window.scrollY - manualY) < 140) return manual;
        manual = null;
      }
      if (reducedMotion) return HOLD[0];
      const start = (window.innerHeight || 800) * 0.55;
      return clamp01((start - lcStage.getBoundingClientRect().top) / (start + 120));
    }

    function paint(now) {
      if (!g) return;
      const target = targetProgress();
      if (pinQuery.matches || reducedMotion || Math.abs(target - shown) < 0.0006) shown = target;
      else shown += (target - shown) * 0.12;
      setStage(Math.min(3, Math.floor(target * 4)));
      if (vaultRingArc) vaultRingArc.setAttribute("stroke-dashoffset", (100 - shown * 100).toFixed(1));
      drawScene(shown, reducedMotion ? 4000 : now);
    }

    function loop(now) {
      raf = 0;
      // Cap the vault to 30 fps so hero taps and scrolling keep the main thread responsive.
      if (now - lastFrame < 32) {
        if (visible && !reducedMotion) raf = requestAnimationFrame(loop);
        return;
      }
      lastFrame = now;
      paint(now);
      if (visible && !reducedMotion) raf = requestAnimationFrame(loop);
    }

    function wake() {
      if (!raf) raf = requestAnimationFrame(loop);
    }

    picks.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const idx = Number(btn.getAttribute("data-stage-pick"));
        if (pinQuery.matches) {
          const trackTop = lcTrack.getBoundingClientRect().top + window.scrollY;
          window.scrollTo({ top: trackTop - stickyTop + HOLD[idx] * pinTravel(), behavior: "smooth" });
          return;
        }
        manual = HOLD[idx];
        manualY = window.scrollY;
        shown = idx * 0.25 + 0.02;
        wake();
      });
    });

    themeRedraws.push(function () {
      paint(performance.now());
    });
    afterFirstPaint(function () {
      measure();
      paint(performance.now());
      if ("ResizeObserver" in window) {
        new ResizeObserver(function () {
          measure();
          paint(performance.now());
        }).observe(lcCanvas);
      } else {
        window.addEventListener("resize", function () {
          measure();
          paint(performance.now());
        }, { passive: true });
      }
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          visible = entries[entries.length - 1].isIntersecting;
          wake();
        }).observe(lcCanvas);
      } else {
        wake();
      }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(wake);
    });
  }

  /* ---------- Cipher Reveal Headings ---------- */
  const CIPHER_GLYPHS = "0123456789ABCDEF#/%*";

  function decodeHeading(heading) {
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    const total = heading.textContent.length;
    const words = [];
    const holders = [];
    let offset = 0;

    nodes.forEach(function (node) {
      const holder = document.createElement("span");
      node.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part.trim()) {
          holder.appendChild(document.createTextNode(part));
        } else {
          const word = document.createElement("span");
          const actual = document.createElement("span");
          const fake = document.createElement("span");
          word.className = "cipher-word";
          actual.className = "cipher-real";
          fake.className = "cipher-fake";
          fake.setAttribute("aria-hidden", "true");
          actual.textContent = part;
          word.appendChild(actual);
          word.appendChild(fake);
          holder.appendChild(word);
          words.push({ fake: fake, text: part, at: offset });
        }
        offset += part.length;
      });
      node.replaceWith(holder);
      holders.push([holder, node]);
    });

    const start = performance.now();
    let lastStep = -1;
    function step(now) {
      const k = clamp01((now - start) / 580);
      if (k >= 1) {
        holders.forEach(function (pair) { pair[0].replaceWith(pair[1]); });
        return;
      }
      const tick = Math.floor((now - start) / 40);
      if (tick !== lastStep) {
        lastStep = tick;
        words.forEach(function (word) {
          const solved = Math.max(0, Math.floor(k * total) - word.at);
          let out = word.text.slice(0, solved);
          while (out.length < word.text.length) {
            out += CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
          }
          word.fake.textContent = out;
        });
      }
      requestAnimationFrame(step);
    }
    step(start);
  }

  if (!reducedMotion && "IntersectionObserver" in window) {
    const cipherObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        cipherObserver.unobserve(entry.target);
        decodeHeading(entry.target);
      });
    }, { threshold: 0.5, rootMargin: "0px 0px -10% 0px" });
    document.querySelectorAll("[data-cipher-heading]").forEach(function (heading) {
      cipherObserver.observe(heading);
    });
  }

  /* ---------- Floating Chapter Dock ---------- */
  const chapterDock = document.getElementById("chapterDock");
  const dockToggle = document.getElementById("dockToggle");
  const dockLabel = document.getElementById("dockLabel");
  const dockRingArc = document.getElementById("dockRingArc");

  if (chapterDock && dockToggle) {
    const chapters = Array.from(chapterDock.querySelectorAll("[data-dock-jump]")).map(function (btn) {
      return { btn: btn, section: document.getElementById(btn.getAttribute("data-dock-jump")) };
    }).filter(function (c) { return !!c.section; });
    let activeChapter = null;
    let dockRaf = 0;

    function setDockOpen(open) {
      chapterDock.classList.toggle("is-open", open);
      dockToggle.setAttribute("aria-expanded", open ? "true" : "false");
    }

    function isDockOpen() {
      return chapterDock.classList.contains("is-open");
    }

    function updateDock() {
      dockRaf = 0;
      const vh = window.innerHeight || 900;
      const max = Math.max(1, document.documentElement.scrollHeight - vh);
      if (dockRingArc) {
        dockRingArc.setAttribute("stroke-dashoffset", (100 - clamp01(window.scrollY / max) * 100).toFixed(1));
      }
      let current = chapters[0];
      chapters.forEach(function (c) {
        if (c.section.getBoundingClientRect().top <= vh * 0.42) current = c;
      });
      if (!current || current === activeChapter) return;
      activeChapter = current;
      chapters.forEach(function (c) {
        c.btn.setAttribute("aria-current", c === current ? "true" : "false");
      });
      if (dockLabel) dockLabel.textContent = current.btn.getAttribute("data-dock-name");
    }

    function queueDock() {
      if (!dockRaf) dockRaf = requestAnimationFrame(updateDock);
    }

    dockToggle.addEventListener("click", function () {
      setDockOpen(!isDockOpen());
    });

    chapters.forEach(function (c) {
      c.btn.addEventListener("click", function () {
        setDockOpen(false);
        c.section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      });
    });

    document.addEventListener("click", function (e) {
      if (isDockOpen() && !chapterDock.contains(e.target)) setDockOpen(false);
    });

    // Capture phase: an Escape that closes the dock never counts toward the Esc x2 panic gesture.
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !isDockOpen()) return;
      e.stopImmediatePropagation();
      setDockOpen(false);
      dockToggle.focus();
    }, true);

    window.addEventListener("scroll", queueDock, { passive: true });
    window.addEventListener("resize", queueDock, { passive: true });
    updateDock();
  }

  /* ---------- Interactive v3.6.0 Preview-Only Vault & Shield Sandbox ---------- */
  const vaultSandbox = document.getElementById("vaultSandbox");
  if (vaultSandbox) {
    const reqBtn = document.getElementById("vaultDemoReqBtn");
    const approveBtn = document.getElementById("vaultDemoApproveBtn");
    const useBtn = document.getElementById("vaultDemoUseBtn");
    const resetBtn = document.getElementById("vaultDemoResetBtn");
    const stateEl = document.getElementById("vaultDemoState");
    const auditEl = document.getElementById("vaultDemoAudit");
    const badgeEl = document.getElementById("vaultDemoBadge");
    const curtainBtn = document.getElementById("vaultDemoCurtainBtn");
    const curtainEl = document.getElementById("vaultDemoCurtain");
    const resumeBtn = document.getElementById("vaultDemoResumeBtn");

    function setVaultDemoStep(step) {
      if (!reqBtn || !approveBtn || !useBtn || !resetBtn || !stateEl || !auditEl) return;
      reqBtn.hidden = step !== "locked";
      approveBtn.hidden = step !== "requested";
      useBtn.hidden = step !== "approved";
      resetBtn.hidden = step !== "consumed";
      if (step === "locked") {
        stateEl.textContent = "Locked in RAM \u00b7 Preview only";
        auditEl.textContent = "Default state: zero Save links exist. Every file stays in volatile RAM until approved or burned.";
      } else if (step === "requested") {
        stateEl.textContent = "Pending sender approval...";
        auditEl.textContent = "Encrypted dl-req frame sent. Host sees an inline Allow Once / Deny bar inside the room.";
      } else if (step === "approved") {
        stateEl.textContent = "1x download approved by host";
        auditEl.textContent = "Host clicked Allow Once (dl-res). Peer now gets a single-use transient download trigger.";
      } else if (step === "consumed") {
        stateEl.textContent = "Downloaded (1x permission used)";
        auditEl.textContent = "Transient blob URL revoked after save, export locked again, and host received dl-used audit confirmation.";
      }
    }

    if (reqBtn) reqBtn.addEventListener("click", function () { setVaultDemoStep("requested"); });
    if (approveBtn) approveBtn.addEventListener("click", function () { setVaultDemoStep("approved"); });
    if (useBtn) useBtn.addEventListener("click", function () { setVaultDemoStep("consumed"); });
    if (resetBtn) resetBtn.addEventListener("click", function () { setVaultDemoStep("locked"); });

    if (curtainBtn && curtainEl) {
      curtainBtn.addEventListener("click", function () {
        curtainEl.hidden = false;
        if (badgeEl) badgeEl.textContent = "Curtain Engaged";
      });
    }
    if (resumeBtn && curtainEl) {
      resumeBtn.addEventListener("click", function () {
        curtainEl.hidden = true;
        if (badgeEl) badgeEl.textContent = "Shield Ready";
      });
    }
  }
})();
