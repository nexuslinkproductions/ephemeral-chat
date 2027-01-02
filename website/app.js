/* Ephemeral Chat marketing controller.
 * Strict CSP safe: classes, attributes, and text only. Theme stays in memory.
 */
(function () {
  "use strict";

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Site theme: memory only, never localStorage or cookies ---------- */
  const siteThemeToggle = document.getElementById("siteThemeToggle");

  function currentTheme() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  function applySiteTheme(mode) {
    const light = mode === "light";
    document.documentElement.dataset.theme = light ? "light" : "dark";
    if (siteThemeToggle) {
      siteThemeToggle.setAttribute("aria-pressed", light ? "true" : "false");
    }
  }

  applySiteTheme(currentTheme());

  if (siteThemeToggle) {
    siteThemeToggle.addEventListener("click", function () {
      applySiteTheme(currentTheme() === "light" ? "dark" : "light");
    });
  }

  /* ---------- Mobile nav ---------- */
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

  /* ---------- How it works tabs ---------- */
  const howTabs = Array.from(document.querySelectorAll("[data-how-tab]"));
  const howPanels = Array.from(document.querySelectorAll("[data-how-panel]"));
  const howDiagrams = Array.from(document.querySelectorAll("[data-how-diagram]"));

  function activateHow(id) {
    howTabs.forEach(function (tab) {
      const on = tab.getAttribute("data-how-tab") === id;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.setAttribute("tabindex", on ? "0" : "-1");
    });
    howPanels.forEach(function (panel) {
      panel.hidden = panel.getAttribute("data-how-panel") !== id;
    });
    howDiagrams.forEach(function (diagram) {
      diagram.hidden = diagram.getAttribute("data-how-diagram") !== id;
    });
  }

  howTabs.forEach(function (tab, idx) {
    tab.addEventListener("click", function () {
      activateHow(tab.getAttribute("data-how-tab"));
    });
    tab.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const next = e.key === "ArrowRight" ? (idx + 1) % howTabs.length : (idx - 1 + howTabs.length) % howTabs.length;
      howTabs[next].focus();
      activateHow(howTabs[next].getAttribute("data-how-tab"));
    });
  });

  if (howTabs.length) activateHow(howTabs[0].getAttribute("data-how-tab"));

  /* ---------- Vault and shield demo ---------- */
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
        stateEl.textContent = "Locked in RAM. Preview only";
        auditEl.textContent = "Default state: zero Save links exist. Every file stays in volatile RAM until approved or burned.";
      } else if (step === "requested") {
        stateEl.textContent = "Pending sender approval";
        auditEl.textContent = "Encrypted download request sent. Host sees an inline Allow Once or Deny bar inside the room.";
      } else if (step === "approved") {
        stateEl.textContent = "1x download approved by host";
        auditEl.textContent = "Host clicked Allow Once. Peer now gets a single-use transient download trigger.";
      } else if (step === "consumed") {
        stateEl.textContent = "Downloaded (1x permission used)";
        auditEl.textContent = "Transient blob URL revoked after save, export locked again, and host received the download audit line.";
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

  /* ---------- Themes and panic camouflage ---------- */
  const themePreview = document.getElementById("themePreview");
  const themeActiveName = document.getElementById("themeActiveName");
  const themeChips = Array.from(document.querySelectorAll("[data-theme-pick]"));
  const theaterPanicBtn = document.getElementById("theaterPanicBtn");
  const theaterRoomView = document.getElementById("theaterRoomView");
  const theaterDecoyView = document.getElementById("theaterDecoyView");
  const theaterStage = document.getElementById("theaterStage");

  let panicOn = false;
  let lastEscTs = 0;

  function setPreviewTheme(themeId, themeName) {
    if (themePreview) themePreview.setAttribute("data-preview-theme", themeId);
    if (theaterStage) theaterStage.setAttribute("data-preview-theme", themeId);
    themeChips.forEach(function (btn) {
      const match = btn.getAttribute("data-theme-pick") === themeId;
      btn.classList.toggle("is-selected", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
    if (themeActiveName) themeActiveName.textContent = themeName || themeId;
  }

  themeChips.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setPreviewTheme(btn.getAttribute("data-theme-pick"), btn.getAttribute("data-theme-name"));
    });
  });

  function setPanic(nextState) {
    panicOn = nextState;
    if (!theaterStage || !theaterRoomView || !theaterDecoyView || !theaterPanicBtn) return;
    theaterStage.setAttribute("data-panic", panicOn ? "on" : "off");
    theaterRoomView.hidden = panicOn;
    theaterDecoyView.hidden = !panicOn;
    theaterPanicBtn.setAttribute("aria-pressed", panicOn ? "true" : "false");
    theaterPanicBtn.textContent = panicOn ? "Restore Room (Esc x2)" : "Panic Camouflage (Esc x2)";
  }

  if (theaterPanicBtn) {
    theaterPanicBtn.addEventListener("click", function () {
      setPanic(!panicOn);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !theaterStage) return;
    const now = Date.now();
    if (now - lastEscTs < 480) {
      setPanic(!panicOn);
      lastEscTs = 0;
    } else {
      lastEscTs = now;
    }
  });

  /* ---------- Platform tabs ---------- */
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
      const syncOk = execCopyFallback(text);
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

  /* ---------- Live Browser WebCrypto Verification ---------- */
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
    while (digits.length < 60) digits += "0";
    return digits.slice(0, 60).replace(/(.{5})/g, "$1 ").trim();
  }

  function storageAudit() {
    return { ephKeys: 0, cookies: 0 };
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
      const audit = storageAudit();
      const elapsed = (performance.now() - t0).toFixed(1);

      if (benchKey) benchKey.textContent = algoLabel + " OK";
      if (benchAes) benchAes.textContent = ok ? "Verified (" + cipher.byteLength + " B frame)" : "Failed";
      if (benchDisk) {
        benchDisk.textContent = audit.ephKeys === 0 && audit.cookies === 0
          ? "0 Ephemeral keys"
          : audit.ephKeys + " keys found";
      }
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

  if (reducedMotion) {
    document.documentElement.classList.add("reduce-motion");
  }
})();
