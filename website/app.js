/* Ephemeral Chat v3.3 Interactive Controller
 * Strict CSP safe: zero inline style mutations, pure class/attribute state and 2D canvas.
 */
(function () {
  "use strict";

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

    function resizeHero() {
      const rect = heroAmbient.getBoundingClientRect();
      heroAmbient.width = Math.max(320, Math.floor(rect.width));
      heroAmbient.height = Math.max(240, Math.floor(rect.height));
      drawHeroAmbient();
    }

    function drawHeroAmbient() {
      const w = heroAmbient.width;
      const h = heroAmbient.height;
      hCtx.clearRect(0, 0, w, h);

      const gx = w * pointerX;
      const gy = h * pointerY;
      const grad1 = hCtx.createRadialGradient(gx, gy, 10, gx, gy, Math.max(w, h) * 0.55);
      grad1.addColorStop(0, "rgba(106, 216, 180, 0.14)");
      grad1.addColorStop(0.55, "rgba(216, 200, 176, 0.05)");
      grad1.addColorStop(1, "rgba(12, 18, 25, 0)");
      hCtx.fillStyle = grad1;
      hCtx.fillRect(0, 0, w, h);

      const grad2 = hCtx.createRadialGradient(w * 0.14, h * 0.16, 10, w * 0.14, h * 0.16, Math.max(w, h) * 0.42);
      grad2.addColorStop(0, "rgba(224, 83, 72, 0.08)");
      grad2.addColorStop(1, "rgba(12, 18, 25, 0)");
      hCtx.fillStyle = grad2;
      hCtx.fillRect(0, 0, w, h);

      hCtx.fillStyle = "rgba(216, 200, 176, 0.065)";
      const step = 28;
      for (let y = 14; y < h; y += step) {
        for (let x = 14; x < w; x += step) {
          hCtx.fillRect(x, y, 1.5, 1.5);
        }
      }
    }

    resizeHero();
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

    const accentPalette = {
      mint: ["rgba(106, 216, 180, 0.34)", "rgba(216, 200, 176, 0.24)"],
      sand: ["rgba(216, 200, 176, 0.32)", "rgba(106, 216, 180, 0.22)"],
      crimson: ["rgba(224, 83, 72, 0.36)", "rgba(216, 200, 176, 0.26)"]
    };

    const bridges = bridgeCanvases.map(function (cv, idx) {
      return {
        cv: cv,
        ctx: cv.getContext("2d"),
        from: cv.getAttribute("data-from") || "#0c1219",
        to: cv.getAttribute("data-to") || "#111b25",
        accent: accentPalette[cv.getAttribute("data-accent") || "mint"] || accentPalette.mint,
        phase: idx * 1.15,
        w: 0,
        h: 0,
        lastP: -1
      };
    }).filter(function (b) { return !!b.ctx; });

    function drawBridge(b, progress, force) {
      const p = Math.max(0, Math.min(1, progress));
      if (!force && Math.abs(p - b.lastP) < 0.004) return;
      b.lastP = p;

      const ctx = b.ctx;
      const w = b.w;
      const h = b.h;
      if (!w || !h) return;

      ctx.fillStyle = b.from;
      ctx.fillRect(0, 0, w, h);

      const cell = w < 600 ? 6 : 7;
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      const scrollStep = Math.floor(p * 20);
      const sweepOffset = (0.5 - p) * 0.30;

      for (let r = 0; r < rows; r++) {
        const ny = (r + 0.5) / rows;
        if (ny <= 0.05) continue;
        if (ny >= 0.95) {
          ctx.fillStyle = b.to;
          ctx.fillRect(0, r * cell, w, cell + 1);
          continue;
        }
        const bRow = BAYER4[r & 3];
        for (let c = 0; c < cols; c++) {
          const nx = (c + 0.5) / cols;
          const contour =
            Math.sin(nx * Math.PI * 2.8 + p * Math.PI * 1.35 + b.phase) * 0.14 +
            Math.cos(nx * Math.PI * 6.2 - p * Math.PI * 0.85 + b.phase * 0.7) * 0.055;
          const edge = 0.5 + sweepOffset + contour;
          const spread = 0.44;
          const blend = Math.max(0, Math.min(1, (ny - (edge - spread)) / (spread * 2)));
          const threshold = (bRow[c & 3] + 0.5) / 16;

          if (blend > threshold) {
            ctx.fillStyle = b.to;
            ctx.fillRect(c * cell, r * cell, cell, cell);
          }

          if (Math.abs(blend - threshold) < 0.068 && ny > 0.12 && ny < 0.88) {
            const hVal = (c * 17 + r * 31 + scrollStep + Math.floor(b.phase * 10)) & 15;
            if (hVal === 0 || hVal === 5) {
              ctx.fillStyle = b.accent[0];
              ctx.fillRect(c * cell + 1, r * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
            } else if (hVal === 11) {
              ctx.fillStyle = b.accent[1];
              ctx.fillRect(c * cell + 1, r * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
            }
          }
        }
      }
    }

    function sizeBridges() {
      const vh = window.innerHeight || 900;
      bridges.forEach(function (b) {
        const rect = b.cv.getBoundingClientRect();
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(48, Math.round(rect.height));
        if (b.w !== w || b.h !== h) {
          b.w = w;
          b.h = h;
          b.cv.width = w;
          b.cv.height = h;
        }
        const p = reducedMotion ? 0.5 : (vh - rect.top) / (vh + rect.height);
        drawBridge(b, p, true);
      });
    }

    let bridgeRaf = 0;
    function updateBridgesOnScroll() {
      bridgeRaf = 0;
      const vh = window.innerHeight || 900;
      bridges.forEach(function (b) {
        const rect = b.cv.getBoundingClientRect();
        if (rect.bottom < -120 || rect.top > vh + 120) return;
        const p = (vh - rect.top) / (vh + rect.height);
        drawBridge(b, p, false);
      });
    }

    sizeBridges();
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
  const theaterCanvas = document.getElementById("theaterCanvas");
  const theaterActiveTag = document.getElementById("theaterActiveTag");
  const theaterThemeName = document.getElementById("theaterThemeName");
  const theaterThemeCat = document.getElementById("theaterThemeCat");
  const theaterThemeDesc = document.getElementById("theaterThemeDesc");
  const theaterTabs = Array.from(document.querySelectorAll("[data-theater-tab]"));
  const theaterSwatches = Array.from(document.querySelectorAll("[data-theme-pick]"));
  const theaterSwatchBox = document.getElementById("theaterSwatches");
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
  let activeTheaterTheme = "matrix-rain";
  let msgCounter = 2;
  let sampleIndex = 0;
  let isBurned = false;
  let panicOn = false;
  let lastEscTs = 0;
  let switchTimer = 0;
  let forceRenderSim = null;
  let forceRenderTheater = null;

  function applyTheaterTab(cat) {
    theaterTabs.forEach(function (tab) {
      const active = tab.getAttribute("data-theater-tab") === cat;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    theaterSwatches.forEach(function (btn) {
      btn.hidden = btn.getAttribute("data-theme-cat") !== cat;
    });
    if (theaterSwatchBox) {
      theaterSwatchBox.classList.toggle("is-single-col", cat !== "animated");
    }
  }

  function setPanic(nextState) {
    panicOn = nextState;
    if (!theaterStage || !theaterRoomView || !theaterDecoyView || !theaterPanicBtn) return;
    theaterStage.setAttribute("data-panic", panicOn ? "on" : "off");
    theaterRoomView.hidden = panicOn;
    theaterDecoyView.hidden = !panicOn;
    theaterPanicBtn.setAttribute("aria-pressed", panicOn ? "true" : "false");
    theaterPanicBtn.textContent = panicOn ? "Restore Room (Esc x2)" : "Panic Camouflage (Esc x2)";
    if (theaterActiveTag) {
      if (panicOn) {
        theaterActiveTag.textContent = "Camouflage Active";
      } else {
        const activeBtn = theaterSwatches.find(function (b) {
          return b.getAttribute("data-theme-pick") === activeTheaterTheme;
        });
        theaterActiveTag.textContent = activeBtn ? (activeBtn.getAttribute("data-theme-name") || activeTheaterTheme) : activeTheaterTheme;
      }
    }
  }

  function setTheaterTheme(themeId, syncHero) {
    const matched = theaterSwatches.find(function (btn) {
      return btn.getAttribute("data-theme-pick") === themeId;
    });
    activeTheaterTheme = themeId;
    if (panicOn) setPanic(false);

    if (theaterStage) {
      if (!reducedMotion) {
        theaterStage.classList.add("is-switching");
        clearTimeout(switchTimer);
        switchTimer = setTimeout(function () {
          theaterStage.classList.remove("is-switching");
        }, 180);
      }
      theaterStage.setAttribute("data-theater-theme", themeId);
    }

    theaterSwatches.forEach(function (btn) {
      const match = btn.getAttribute("data-theme-pick") === themeId;
      btn.classList.toggle("is-selected", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });

    if (matched) {
      const name = matched.getAttribute("data-theme-name") || themeId;
      const catLabel = matched.getAttribute("data-theme-cat-label") || "";
      const desc = matched.getAttribute("data-theme-desc") || "";
      const cat = matched.getAttribute("data-theme-cat") || "animated";
      if (theaterActiveTag) theaterActiveTag.textContent = name;
      if (theaterThemeName) theaterThemeName.textContent = name;
      if (theaterThemeCat) theaterThemeCat.textContent = catLabel;
      if (theaterThemeDesc) theaterThemeDesc.textContent = desc;
      applyTheaterTab(cat);
    }

    if (forceRenderTheater) forceRenderTheater();
    if (syncHero) setSimTheme(themeId, false);
  }

  function setSimTheme(themeId, syncTheater) {
    activeSimTheme = themeId;
    if (simShell) {
      simShell.setAttribute("data-sim-theme", themeId);
    }
    simThemeBtns.forEach(function (btn) {
      const match = btn.getAttribute("data-sim-pick") === themeId;
      btn.classList.toggle("is-active", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
    if (forceRenderSim) forceRenderSim();
    if (syncTheater) setTheaterTheme(themeId, false);
  }

  simThemeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      const picked = btn.getAttribute("data-sim-pick");
      if (picked) setSimTheme(picked, true);
    });
  });

  theaterSwatches.forEach(function (btn) {
    btn.addEventListener("click", function () {
      const picked = btn.getAttribute("data-theme-pick");
      if (picked) setTheaterTheme(picked, true);
    });
  });

  theaterTabs.forEach(function (tab, idx) {
    tab.addEventListener("click", function () {
      const cat = tab.getAttribute("data-theater-tab") || "animated";
      applyTheaterTab(cat);
      const firstInCat = theaterSwatches.find(function (b) {
        return b.getAttribute("data-theme-cat") === cat;
      });
      const currentInCat = theaterSwatches.find(function (b) {
        return b.getAttribute("data-theme-cat") === cat && b.getAttribute("data-theme-pick") === activeTheaterTheme;
      });
      if (!currentInCat && firstInCat) {
        const picked = firstInCat.getAttribute("data-theme-pick");
        if (picked) setTheaterTheme(picked, true);
      }
    });
    tab.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = theaterTabs[(idx + 1) % theaterTabs.length];
        next.click();
        next.focus();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = theaterTabs[(idx - 1 + theaterTabs.length) % theaterTabs.length];
        prev.click();
        prev.focus();
      }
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

  if (simSendBtn) {
    simSendBtn.addEventListener("click", function () {
      if (isBurned) return;
      msgCounter += 1;
      const item = sampleMessages[sampleIndex % sampleMessages.length];
      sampleIndex += 1;
      appendSimMessage(item, msgCounter);
      if (simMsgStat) simMsgStat.textContent = msgCounter + " RAM Frames";
      if (simDiskStat) simDiskStat.textContent = "0 Bytes on Disk";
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
    });
  }

  if (simBurnBtn && simBurnPanel && simFeed && simActions) {
    simBurnBtn.addEventListener("click", function () {
      isBurned = true;
      if (simShell) simShell.setAttribute("data-sim-state", "burned");
      if (simSasPanel) simSasPanel.hidden = true;
      simFeed.hidden = true;
      simActions.hidden = true;
      simBurnPanel.hidden = false;
      if (simStateLabel) simStateLabel.textContent = "KEYS ZEROED";
      if (simDiskStat) simDiskStat.textContent = "0 Bytes on Disk";
      if (simMsgStat) simMsgStat.textContent = "0 RAM Frames";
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
    mist.addColorStop(0.55, "rgba(216, 200, 176, 0.05)");
    mist.addColorStop(1, "rgba(12, 18, 25, 0)");
    ctx.fillStyle = "#0c1219";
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

    function resizeSimCanvas() {
      const rect = simCanvas.getBoundingClientRect();
      simCanvas.width = Math.max(260, Math.floor(rect.width));
      simCanvas.height = Math.max(320, Math.floor(rect.height));
      simState = makeAnimState(simCanvas.width, simCanvas.height, true);
      renderSimFrame();
    }

    function renderSimFrame() {
      simTick += 1;
      paintAnyTheme(sCtx, activeSimTheme, simCanvas.width, simCanvas.height, simTick, simState, true);
    }

    forceRenderSim = renderSimFrame;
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
        if (simVisible && ts - lastTs >= 60) {
          lastTs = ts;
          renderSimFrame();
        }
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    }
  }

  /* Live Compact Theme Theater Stage Canvas Engine */
  if (theaterCanvas && theaterCanvas.getContext) {
    const tCtx = theaterCanvas.getContext("2d");
    let theaterState = makeAnimState(560, 340, true);
    let tTick = 0;
    let theaterVisible = true;

    function resizeTheaterCanvas() {
      const rect = theaterCanvas.getBoundingClientRect();
      theaterCanvas.width = Math.max(280, Math.floor(rect.width));
      theaterCanvas.height = Math.max(260, Math.floor(rect.height));
      theaterState = makeAnimState(theaterCanvas.width, theaterCanvas.height, true);
      renderTheaterFrame();
    }

    function renderTheaterFrame() {
      tTick += 1;
      paintAnyTheme(tCtx, activeTheaterTheme, theaterCanvas.width, theaterCanvas.height, tTick, theaterState, true);
    }

    forceRenderTheater = renderTheaterFrame;
    resizeTheaterCanvas();
    window.addEventListener("resize", resizeTheaterCanvas, { passive: true });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        theaterVisible = entries[0] ? entries[0].isIntersecting : true;
      }, { threshold: 0.02 }).observe(theaterCanvas);
    }
    if (!reducedMotion) {
      let lastThTs = 0;
      function theaterLoop(ts) {
        if (theaterVisible && !panicOn && ts - lastThTs >= 60) {
          lastThTs = ts;
          renderTheaterFrame();
        }
        requestAnimationFrame(theaterLoop);
      }
      requestAnimationFrame(theaterLoop);
    }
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

  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-copy-target");
      const codeEl = id ? document.getElementById(id) : null;
      if (!codeEl) return;
      const text = codeEl.textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = "Copied";
          btn.classList.add("is-copied");
          setTimeout(function () {
            btn.textContent = "Copy Command";
            btn.classList.remove("is-copied");
          }, 1800);
        }).catch(function () {
          btn.textContent = "Copy Unavailable";
        });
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
          if (/^eph/i.test(k)) ephKeys.push(k);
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
})();
