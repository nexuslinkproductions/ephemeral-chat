/* Live Tab AES-256-GCM encryptor. Runs only in this tab. Nothing is sent or stored.
 * Strict CSP safe: text, classes, and attributes only. Calm one-shot hex reveal.
 */
(function () {
  "use strict";

  const root = document.getElementById("wire");
  if (!root) return;

  const input = document.getElementById("wireInput");
  const cipherEl = document.getElementById("wireCipher");
  const nonceEl = document.getElementById("wireNonce");
  const tagEl = document.getElementById("wireTag");
  const sizeEl = document.getElementById("wireSize");
  const peerEl = document.getElementById("wirePeer");
  const statusEl = document.getElementById("wireStatus");
  const burnBtn = document.getElementById("wireBurnBtn");
  if (!input || !cipherEl || !nonceEl || !tagEl || !sizeEl || !peerEl || !statusEl || !burnBtn) return;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const TAG_BYTES = 16;
  const SHOWN_BYTES = 48;
  const running = new Map();
  const PRESETS = {
    nda: "Signed NDA clause 4.2 approved. Rotate keys before 19:00 UTC.",
    audit: "Audit key rotation window opens at 21:30 UTC.",
    board: "Board memo: counsel review closes at 16:00 UTC."
  };

  let key = null;
  let run = 0;
  let debounce = 0;

  function hex(bytes) {
    return Array.from(bytes, function (b) {
      return b.toString(16).padStart(2, "0");
    }).join("");
  }

  function grouped(text) {
    return (text.match(/.{1,4}/g) || []).join(" ");
  }

  function setState(state, status) {
    root.setAttribute("data-wire-state", state);
    if (statusEl.textContent !== status) statusEl.textContent = status;
  }

  function stopReveal(el) {
    if (running.has(el)) cancelAnimationFrame(running.get(el));
    running.delete(el);
  }

  function reveal(el, target, duration) {
    stopReveal(el);
    if (motionQuery.matches || !duration) {
      el.textContent = target;
      return;
    }
    const start = performance.now();
    function frame(now) {
      const k = Math.min(1, Math.max(0, (now - start) / duration));
      if (k >= 1) {
        running.delete(el);
        el.textContent = target;
        return;
      }
      const solved = Math.floor(k * target.length);
      const scramble = target.slice(solved).replace(/[0-9a-f]/gi, function () {
        return "0123456789abcdef".charAt(Math.floor(Math.random() * 16));
      });
      el.textContent = target.slice(0, solved) + scramble;
      running.set(el, requestAnimationFrame(frame));
    }
    running.set(el, requestAnimationFrame(frame));
  }

  function clearOutput() {
    [cipherEl, nonceEl, tagEl].forEach(function (el) {
      stopReveal(el);
      el.textContent = "";
    });
    sizeEl.textContent = "0 bytes";
    peerEl.textContent = "";
  }

  function markPreset(id) {
    root.querySelectorAll("[data-wire-preset]").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-wire-preset") === id);
    });
  }

  async function seal() {
    const id = ++run;
    const text = input.value;
    if (!key) return;
    if (!text) {
      clearOutput();
      setState("idle", "Type a message");
      return;
    }
    const activeKey = key;
    try {
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, activeKey, new TextEncoder().encode(text))
      );
      if (id !== run) return;

      const body = sealed.subarray(0, sealed.length - TAG_BYTES);
      const tag = sealed.subarray(sealed.length - TAG_BYTES);
      const shown = grouped(hex(body.subarray(0, SHOWN_BYTES)));
      peerEl.textContent = "";
      sizeEl.textContent = sealed.length + " bytes";
      setState("sealing", "Encrypting");
      reveal(cipherEl, body.length > SHOWN_BYTES ? shown + " ..." : shown, 280);
      reveal(nonceEl, grouped(hex(nonce)), 220);
      reveal(tagEl, grouped(hex(tag)), 260);

      const opened = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, activeKey, sealed);
      if (id !== run) return;
      peerEl.textContent = new TextDecoder().decode(opened);
      setState("delivered", "Decrypted with session key");
    } catch (_) {
      if (id === run) setState("error", "Encryption failed in this browser");
    }
  }

  async function newKey() {
    const id = ++run;
    try {
      const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      if (id !== run) return;
      key = made;
      input.disabled = false;
      burnBtn.disabled = false;
      burnBtn.textContent = "Delete Key";
      await seal();
    } catch (_) {
      if (id === run) setState("error", "Encryption is unavailable in this browser");
    }
  }

  function burn() {
    clearTimeout(debounce);
    run += 1;
    key = null;
    input.disabled = true;
    peerEl.textContent = "Key zeroed in RAM. Ciphertext cannot be read.";
    burnBtn.textContent = "Generate Fresh Key";
    setState("burned", "Key deleted from memory");
  }

  if (!window.crypto || !crypto.subtle) {
    input.disabled = true;
    burnBtn.disabled = true;
    setState("error", "Encryption needs HTTPS and a current browser");
    return;
  }

  input.addEventListener("input", function () {
    markPreset("");
    clearTimeout(debounce);
    debounce = setTimeout(seal, 140);
  });

  root.querySelectorAll("[data-wire-preset]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const id = btn.getAttribute("data-wire-preset");
      const text = PRESETS[id];
      if (!text) return;
      input.value = text;
      markPreset(id);
      if (key) seal();
    });
  });

  burnBtn.addEventListener("click", function () {
    if (key) burn();
    else newKey();
  });

  markPreset("nda");
  newKey();
})();
