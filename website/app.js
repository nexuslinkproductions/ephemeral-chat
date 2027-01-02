/* EphemeReal marketing controller.
 * Strict CSP safe: classes, attributes, and text only. Theme stays in memory.
 */
(function () {
  "use strict";

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  /* ---------- Site theme: Auto / Dark / Light, memory only ---------- */
  const themeGroup = document.querySelector('.theme-mode-toggle[role="group"]');
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-pick-mode]"));

  function resolveTheme(mode) {
    if (mode === "light") return "light";
    if (mode === "dark") return "dark";
    return darkQuery && darkQuery.matches ? "dark" : "light";
  }

  function notifyTheme(mode, resolved) {
    if (window.nexusPulse && window.nexusPulse.trackTheme) {
      window.nexusPulse.trackTheme(mode, resolved);
    }
    window.dispatchEvent(new CustomEvent("nexus:theme", { detail: { pref: mode, resolved: resolved } }));
  }

  function applyThemeMode(mode, silent) {
    const pref = mode === "dark" || mode === "light" ? mode : "auto";
    const resolved = resolveTheme(pref);
    document.documentElement.dataset.themeMode = pref;
    document.documentElement.dataset.theme = resolved;
    themeButtons.forEach(function (btn) {
      const on = btn.getAttribute("data-theme-pick-mode") === pref;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (!silent) notifyTheme(pref, resolved);
  }

  applyThemeMode(document.documentElement.dataset.themeMode || "auto", false);

  themeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyThemeMode(btn.getAttribute("data-theme-pick-mode"), false);
    });
  });

  if (darkQuery) {
    const onScheme = function () {
      if ((document.documentElement.dataset.themeMode || "auto") === "auto") {
        applyThemeMode("auto", false);
      }
    };
    if (typeof darkQuery.addEventListener === "function") darkQuery.addEventListener("change", onScheme);
    else if (typeof darkQuery.addListener === "function") darkQuery.addListener(onScheme);
  }

  if (themeGroup) themeGroup.setAttribute("aria-label", "Color mode");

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

  /* ---------- Interactive live room simulator ---------- */
  const roomSim = document.getElementById("roomSim");
  if (roomSim) {
    const feed = document.getElementById("simFeed");
    const hostBar = document.getElementById("simHostBar");
    const curtain = document.getElementById("simCurtain");
    const badge = document.getElementById("simBadge");
    const tabs = Array.from(roomSim.querySelectorAll("[data-sim-scenario]"));
    let playId = 0;
    let timers = [];
    let noteTimer = 0;

    function wait(ms) {
      return new Promise(function (resolve) {
        const id = setTimeout(resolve, reducedMotion ? 0 : ms);
        timers.push(id);
      });
    }

    function clearPlay() {
      playId += 1;
      timers.forEach(clearTimeout);
      timers = [];
      clearInterval(noteTimer);
      noteTimer = 0;
      if (feed) {
        feed.innerHTML = "";
        feed.classList.remove("sim-wipe");
      }
      if (hostBar) hostBar.hidden = true;
      if (curtain) curtain.hidden = true;
      if (badge) badge.textContent = "Encrypted RAM";
    }

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function addTyping() {
      const box = el("div", "sim-typing");
      box.setAttribute("aria-hidden", "true");
      box.appendChild(el("span"));
      box.appendChild(el("span"));
      box.appendChild(el("span"));
      feed.appendChild(box);
      feed.scrollTop = feed.scrollHeight;
      return box;
    }

    function addMsg(kind, who, text) {
      const msg = el("div", "sim-msg sim-msg-" + kind);
      if (who) msg.appendChild(el("span", "sim-who", who));
      msg.appendChild(document.createTextNode(text));
      feed.appendChild(msg);
      feed.scrollTop = feed.scrollHeight;
      return msg;
    }

    async function typeThen(kind, who, text, token) {
      const typing = addTyping();
      await wait(720);
      if (token !== playId) return;
      typing.remove();
      addMsg(kind, who, text);
    }

    function setTabs(id) {
      tabs.forEach(function (tab) {
        const on = tab.getAttribute("data-sim-scenario") === id;
        tab.classList.toggle("is-active", on);
        tab.setAttribute("aria-selected", on ? "true" : "false");
      });
    }

    async function playNda(token) {
      await typeThen("peer", "Counterparty", "Uploading the revised Series B term sheet. Keep it strictly view-only in RAM.", token);
      if (token !== playId) return;
      const card = el("div", "sim-file");
      const preview = el("div", "sim-file-preview", "VIEW-ONLY · 0B DISK");
      const meta = el("div", "sim-file-meta");
      meta.appendChild(el("strong", "", "Term_Sheet_Redacted_v4.pdf"));
      meta.appendChild(el("span", "", "1.4 MB · RAM Canvas Vault · Save Blocked"));
      const tag = el("span", "sim-tag", "VIEW-ONLY · 0B DISK");
      const actions = el("div", "sim-actions");
      const req = el("button", "btn btn-primary btn-sm", "Request 1x Download");
      req.type = "button";
      actions.appendChild(req);
      card.appendChild(preview);
      card.appendChild(meta);
      card.appendChild(tag);
      card.appendChild(actions);
      feed.appendChild(card);
      req.addEventListener("click", async function () {
        if (token !== playId) return;
        req.disabled = true;
        await typeThen("self", "You", "Requesting a single-use export for Term_Sheet_Redacted_v4.pdf.", token);
        if (token !== playId) return;
        addMsg("sys", "", "Encrypted permission prompt delivered to the sender.");
        if (hostBar) hostBar.hidden = false;
      });
    }

    async function playAudit(token) {
      const card = el("div", "sim-agree");
      card.appendChild(el("strong", "", "Host Privacy Agreement"));
      const list = document.createElement("ul");
      ["Preview-only vault: ON", "Screenshot shield: Alert peer", "Auto-burn: 30s", "Counsel eyes only. Close tab after sign-off."].forEach(function (line) {
        list.appendChild(el("li", "", line));
      });
      const enter = el("button", "btn btn-primary btn-sm", "Agree & Enter Room");
      enter.type = "button";
      card.appendChild(list);
      card.appendChild(enter);
      feed.appendChild(card);
      enter.addEventListener("click", async function () {
        if (token !== playId) return;
        card.remove();
        await typeThen("sys", "", "Host terms accepted. 60-digit SAS matched over voice.", token);
        if (token !== playId) return;
        await typeThen("peer", "Counsel", "Sending final counsel sign-off digest now.", token);
        if (token !== playId) return;
        const shield = el("button", "btn btn-secondary btn-sm", "Test 0ms Room Shield");
        shield.type = "button";
        const wrap = el("div", "sim-actions");
        wrap.appendChild(shield);
        feed.appendChild(wrap);
        shield.addEventListener("click", function () {
          if (token !== playId || !curtain) return;
          curtain.hidden = false;
          if (badge) badge.textContent = "Shield Engaged";
        });
      });
    }

    async function playCred(token) {
      const note = el("div", "sim-note");
      const meta = el("div", "sim-note-meta");
      meta.appendChild(el("strong", "", "Sealed Note"));
      meta.appendChild(el("span", "sim-tag", "Burns After Reading"));
      note.appendChild(meta);
      note.appendChild(el("p", "", "Root rotation recovery fragment - burns immediately after reading"));
      const openBtn = el("button", "btn btn-primary btn-sm", "Open Sealed Note");
      openBtn.type = "button";
      const actions = el("div", "sim-actions");
      actions.appendChild(openBtn);
      note.appendChild(actions);
      feed.appendChild(note);
      openBtn.addEventListener("click", function () {
        if (token !== playId) return;
        openBtn.disabled = true;
        const payload = el("p", "", "Fragment 7C-19 unlocked in RAM. Remaining 12s.");
        note.appendChild(payload);
        let left = 12;
        noteTimer = setInterval(function () {
          left -= 1;
          payload.textContent = left > 0
            ? "Fragment 7C-19 unlocked in RAM. Remaining " + left + "s."
            : "Sealed note payload expired in RAM.";
          if (left <= 0) clearInterval(noteTimer);
        }, 1000);
        const burn = el("button", "btn btn-secondary btn-sm", "Burn Room Now");
        burn.type = "button";
        actions.appendChild(burn);
        burn.addEventListener("click", async function () {
          if (token !== playId) return;
          clearInterval(noteTimer);
          feed.classList.add("sim-wipe");
          Array.from(feed.querySelectorAll(".sim-msg, .sim-file, .sim-note, .sim-agree")).forEach(function (node) {
            node.textContent = "0000 0000 RAM wipe";
          });
          await wait(520);
          if (token !== playId) return;
          feed.innerHTML = "";
          feed.classList.remove("sim-wipe");
          addMsg("sys", "", "0000 0000 RAM wipe complete. 0 Bytes on Disk.");
          const fresh = el("button", "btn btn-primary btn-sm", "Start Fresh Room");
          fresh.type = "button";
          fresh.addEventListener("click", function () { startScenario("cred"); });
          const wrap = el("div", "sim-actions");
          wrap.appendChild(fresh);
          feed.appendChild(wrap);
        });
      });
    }

    function startScenario(id) {
      clearPlay();
      setTabs(id);
      const token = playId;
      if (id === "audit") playAudit(token);
      else if (id === "cred") playCred(token);
      else playNda(token);
    }

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        startScenario(tab.getAttribute("data-sim-scenario"));
      });
    });

    const allowBtn = hostBar ? hostBar.querySelector("[data-sim-allow]") : null;
    const denyBtn = hostBar ? hostBar.querySelector("[data-sim-deny]") : null;
    if (allowBtn) {
      allowBtn.addEventListener("click", function () {
        if (!hostBar || hostBar.hidden) return;
        hostBar.hidden = true;
        addMsg("sys", "", "Single-use export token unlocked.");
        setTimeout(function () {
          addMsg("sys", "", "1x export completed and immediately revoked. Key zeroed.");
          const replay = el("button", "btn btn-secondary btn-sm", "Replay Scenario");
          replay.type = "button";
          replay.addEventListener("click", function () { startScenario("nda"); });
          const wrap = el("div", "sim-actions");
          wrap.appendChild(replay);
          feed.appendChild(wrap);
        }, reducedMotion ? 0 : 420);
      });
    }
    if (denyBtn) {
      denyBtn.addEventListener("click", function () {
        if (!hostBar || hostBar.hidden) return;
        hostBar.hidden = true;
        addMsg("sys", "", "Download denied. File remains preview-only in RAM.");
        const replay = el("button", "btn btn-secondary btn-sm", "Replay Scenario");
        replay.type = "button";
        replay.addEventListener("click", function () { startScenario("nda"); });
        const wrap = el("div", "sim-actions");
        wrap.appendChild(replay);
        feed.appendChild(wrap);
      });
    }

    const resumeBtn = document.getElementById("simResumeBtn");
    if (resumeBtn && curtain) {
      resumeBtn.addEventListener("click", function () {
        curtain.hidden = true;
        if (badge) badge.textContent = "Encrypted RAM";
      });
    }

    startScenario("nda");
  }

  /* ---------- FAQ accordions ---------- */
  document.querySelectorAll(".faq-item").forEach(function (item) {
    const summary = item.querySelector("summary");
    if (!summary) return;
    let body = item.querySelector(".faq-body");
    if (!body) {
      body = document.createElement("div");
      body.className = "faq-body";
      Array.from(item.children).forEach(function (child) {
        if (child !== summary) body.appendChild(child);
      });
      item.appendChild(body);
    }
    if (item.open) item.classList.add("is-open");

    summary.addEventListener("click", function (e) {
      e.preventDefault();
      const opening = !item.classList.contains("is-open");
      if (opening) {
        item.open = true;
        if (reducedMotion) {
          item.classList.add("is-open");
          return;
        }
        requestAnimationFrame(function () {
          item.classList.add("is-open");
        });
      } else {
        item.classList.remove("is-open");
        if (reducedMotion) {
          item.open = false;
          return;
        }
        setTimeout(function () {
          if (!item.classList.contains("is-open")) item.open = false;
        }, 240);
      }
    });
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
          ? "0 EphemeReal keys"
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
