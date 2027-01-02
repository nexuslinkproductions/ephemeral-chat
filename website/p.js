/* Nexus Pulse v3 Universal Cookieless Telemetry Tracker (about 19 KiB gzipped)
 * Usage: <script defer src="https://nexus-pulse.vercel.app/pulse.js" data-site="maltakings"></script>
 */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var W = window, D = document, L = location, N = navigator;
  if (N.webdriver || L.protocol === "file:") return;

  function ga(el, k) { return el && el.getAttribute ? el.getAttribute(k) || "" : ""; }
  function on(t, ev, fn, opt) { t.addEventListener(ev, fn, opt); }

  var script = D.currentScript;
  if (!script) return;
  var siteId = ga(script, "data-site").trim().toLowerCase();
  if (!siteId) return;

  // Never pollute production analytics or diagnostics from localhost, LAN IPs, or preview deploy domains
  // unless the script explicitly opts in with data-allow-preview="true" or data-allow-dev="true".
  var allowPreview = ga(script, "data-allow-preview") === "true" || ga(script, "data-allow-dev") === "true";
  var curHost = String(L.hostname || L.host || "").replace(/:\d+$/, "").toLowerCase();
  var isDevOrPreviewHost =
    !curHost ||
    curHost === "localhost" ||
    curHost === "127.0.0.1" ||
    curHost === "::1" ||
    curHost === "[::1]" ||
    curHost === "0.0.0.0" ||
    /\.(local|localhost|internal)$/.test(curHost) ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(curHost) ||
    /\.(pages\.dev|vercel\.app|netlify\.app|workers\.dev)$/.test(curHost);
  if (isDevOrPreviewHost && !allowPreview) return;

  var rawEp = ga(script, "data-endpoint").trim();
  var endpoint = "";
  try { endpoint = rawEp ? new URL(rawEp, L.href).toString() : new URL("/api/p", script.src).toString(); }
  catch (_) { endpoint = rawEp || "/api/p"; }
  var oFetch = typeof W.fetch === "function" ? W.fetch : null;
  var sBase = (script.src || "").split("?")[0].toLowerCase();
  var eBase = endpoint.split("?")[0].toLowerCase();

  var queue = [], flushTimer = null, searchTimer = null, flushScheduled = false, lastPath = "", pageStart = 0, maxScroll = 0, sentEngage = false;
  var activeMs = 0, lastAct = 0, activeMark = 0, pageClicks = 0, firstSource = "";
  var clickTimes = [], returning = false, visitNum = 1, diagSeen = Object.create(null), errSeen = Object.create(null), tForms = [];
  var sAband = false, deadPending = false, deadTimer = null, lastSearchKey = "", last404Path = "", flushVitalsFn = null, isUnloading = false, lastNavClickTs = 0;
  var errKey = "np_err_" + siteId, errSeenKey = "np_es_" + siteId, deadKey = "np_dead_" + siteId, diagKey = "np_diag_" + siteId, frzKey = "np_frz_" + siteId, slwKey = "np_slw_" + siteId, copyKey = "np_cpy_" + siteId;
  var MSG_DEAD = "Cursor shows pointer, but clicking triggered no route or UI change";
  var MSG_RAGE = "Element did not respond to repeated clicks (check click handler or overlay)";
  function normText(s, n) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, n); }

  function getSS(k) { try { return parseInt(sessionStorage.getItem(k) || "0", 10) || 0; } catch (_) { return 0; } }
  function setSS(k, v) { try { sessionStorage.setItem(k, String(v)); } catch (_) {} }

  try {
    var rKey = "np_seen_" + siteId;
    var stKey = "np_st_" + siteId;
    var nowInit = Date.now();
    var lastSt = parseInt(localStorage.getItem(stKey) || "0", 10) || 0;
    var isNewVisitWindow = !lastSt || (nowInit - lastSt) > 1800000;
    var rawV = parseInt(localStorage.getItem("np_v") || "0", 10) || 0;
    if (localStorage.getItem(rKey)) {
      returning = isNewVisitWindow || rawV > 1;
    } else {
      localStorage.setItem(rKey, "1");
    }
    if (!sessionStorage.getItem("np_sc")) {
      if (isNewVisitWindow || rawV === 0) {
        visitNum = rawV + 1;
        localStorage.setItem("np_v", String(visitNum));
      } else {
        visitNum = rawV;
      }
      sessionStorage.setItem("np_sc", "1");
    } else {
      visitNum = rawV > 0 ? rawV : 1;
    }
    localStorage.setItem(stKey, String(nowInit));
  } catch (_) {}

  var errCount = getSS(errKey), deadCount = getSS(deadKey), diagCount = getSS(diagKey), freezeCount = getSS(frzKey), slowCount = getSS(slwKey), copyCount = getSS(copyKey);
  try {
    var savedErrs = (sessionStorage.getItem(errSeenKey) || "").split("\n");
    for (var ei = 0; ei < savedErrs.length; ei++) if (savedErrs[ei]) errSeen[savedErrs[ei]] = 1;
  } catch (_) {}

  function isoWeek(ts) {
    var d = new Date(ts || Date.now());
    if (isNaN(d.getTime())) d = new Date();
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    var wk = Math.ceil((((t - y0) / 86400000) + 1) / 7);
    return t.getUTCFullYear() + "-W" + (wk < 10 ? "0" + wk : String(wk));
  }
  var cohort = (function () {
    var ts = 0, vc = 1;
    try {
      var raw = String(localStorage.getItem("np_ft") || "").trim();
      if (/^\d{10,16}$/.test(raw)) {
        ts = parseInt(raw, 10);
        if (ts < 1000000000000) ts *= 1000;
        if (!localStorage.getItem("np_ftts")) localStorage.setItem("np_ftts", String(ts));
      }
      if (!ts) {
        var savedTs = parseInt(localStorage.getItem("np_ftts") || "0", 10) || 0;
        if (savedTs > 0) ts = savedTs < 1000000000000 ? savedTs * 1000 : savedTs;
        else { ts = Date.now(); localStorage.setItem("np_ftts", String(ts)); }
      }
      if (!sessionStorage.getItem("np_vcs")) {
        vc = Math.min(99, (parseInt(localStorage.getItem("np_vc") || "0", 10) || 0) + 1);
        localStorage.setItem("np_vc", String(vc));
        sessionStorage.setItem("np_vcs", "1");
      } else {
        vc = Math.max(1, Math.min(99, parseInt(localStorage.getItem("np_vc") || "1", 10) || 1));
      }
    } catch (_) {}
    return { firstSeenWeek: isoWeek(ts || Date.now()), visitCount: vc, tzOffsetMin: -new Date().getTimezoneOffset() };
  })();
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (_) { return ""; } }
  function lang() { return (D.documentElement.lang || N.language || "en").toLowerCase().slice(0, 5); }
  function scheme() { try { return W.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch (_) { return "light"; } }

  // Read-only theme detection: never writes cookies or storage.
  // pref = what the visitor chose (auto | dark | light); resolved = the mode actually shown.
  function detectThemeState() {
    var pref = "auto", resolved = "";
    try {
      var de = D.documentElement;
      var rawPref = String((de && (ga(de, "data-theme-mode") || ga(de, "data-color-mode"))) || "auto").toLowerCase().trim();
      pref = rawPref === "dark" ? "dark" : rawPref === "light" ? "light" : "auto";
      var rawTheme = de ? String(ga(de, "data-theme") || "").toLowerCase().trim() : "";
      if (rawTheme === "dark" || rawTheme === "light") resolved = rawTheme;
    } catch (_) {}
    if (!resolved) resolved = scheme();
    return { pref: pref, resolved: resolved };
  }
  function displayMode() {
    try {
      if ((W.matchMedia && W.matchMedia("(display-mode: standalone)").matches) || N.standalone) return "standalone";
      if (D.referrer && D.referrer.indexOf("android-app://") === 0) return "twa";
    } catch (_) {}
    return "browser";
  }
  function netInfo() {
    try {
      var c = N.connection || N.mozConnection || N.webkitConnection;
      var t = c && typeof c.effectiveType === "string" ? c.effectiveType.toLowerCase() : "";
      var nt = /^(4g|3g|2g|slow-2g)$/.test(t) ? t : "";
      var rtt = c && typeof c.rtt === "number" && isFinite(c.rtt) && c.rtt >= 0 ? Math.round(c.rtt / 25) * 25 : 0;
      var sd = !!(c && c.saveData);
      return { netType: nt, rttMs: Math.min(10000, rtt), saveData: sd };
    } catch (_) { return { netType: "", rttMs: 0, saveData: false }; }
  }
  function ssStr(k) { try { return sessionStorage.getItem(k) || ""; } catch (_) { return ""; } }

  // Hardware and device model: bucketed, no identifiers, cached for this tab only.
  var uaHi = null, gpu = ssStr("np_gpu");
  try { uaHi = JSON.parse(ssStr("np_ua") || "null"); } catch (_) {}

  // Portrait CSS points. Apple hides the model, so this is a model family, not a serial truth.
  var IPHONE = { "320x568": "iPhone SE (1st gen)", "375x667": "iPhone SE / 8", "414x736": "iPhone 8 Plus", "375x812": "iPhone X / 11 Pro / 13 mini", "414x896": "iPhone XR / 11", "390x844": "iPhone 12 / 13 / 14", "393x852": "iPhone 14 Pro / 15 / 16", "402x874": "iPhone 16 Pro / 17", "420x912": "iPhone Air", "428x926": "iPhone 13 Pro Max / 14 Plus", "430x932": "iPhone 15 Pro Max / 16 Plus", "440x956": "iPhone 16 Pro Max / 17 Pro Max" };
  var IPAD = { "744x1133": "iPad mini", "768x1024": "iPad 9.7", "810x1080": "iPad 10.2", "820x1180": "iPad / iPad Air 11", "834x1112": "iPad Air / Pro 10.5", "834x1194": "iPad Pro 11", "834x1210": "iPad Pro 11 (M4)", "1024x1366": "iPad Pro 12.9 / Air 13", "1032x1376": "iPad Pro 13 (M4)" };
  var BRANDS = [[/^pixel/i, "Google "], [/^(redmi|poco|mi )/i, "Xiaomi "], [/^moto/i, "Motorola "]];
  var CODES = [[/^(M2\d{3}|2\d{5,})/i, "Xiaomi"], [/^CPH/i, "OPPO"], [/^RMX/i, "Realme"], [/^V\d{4}/i, "vivo"], [/^(ONEPLUS|LE2|KB2|NE2)/i, "OnePlus"], [/-(LX|AL|L)\d/i, "Huawei"]];

  function androidName(m) {
    var s = /^SM-([A-Z])(\d{3})/i.exec(m), i;
    if (s) {
      var k = s[1].toUpperCase(), d = s[2], g = "Samsung Galaxy ";
      if (k === "S") return g + (d.charAt(0) === "9" ? "S" + (22 + Number(d.charAt(1))) : "S FE");
      if (k === "G") return g + (/^99/.test(d) ? "S21" : /^98/.test(d) ? "S20" : /^97/.test(d) ? "S10" : "");
      if (k === "A" || k === "M") return g + k + d.slice(0, 2);
      if (k === "F") return g + (d.charAt(0) === "9" ? "Z Fold" : "Z Flip");
      return g + (k === "N" ? "Note" : /[XTP]/.test(k) ? "Tab" : "");
    }
    for (i = 0; i < BRANDS.length; i++) if (BRANDS[i][0].test(m)) return BRANDS[i][1] + m;
    for (i = 0; i < CODES.length; i++) if (CODES[i][0].test(m)) return CODES[i][1];
    return m;
  }

  function screenKey() {
    var sc = W.screen || {}, a = sc.width || W.innerWidth || 0, b = sc.height || W.innerHeight || 0;
    return Math.min(a, b) + "x" + Math.max(a, b);
  }

  function syncDeviceModel() {
    var ua = String(N.userAgent || ""), key = screenKey(), h = uaHi || {};
    if (/Android/i.test(ua)) {
      var am = ua.match(/Android [^;]+;\s*([^;)]+?)(?:\s+Build\/|\))/i);
      var m = h.m || (am && !/^(K|Mobile|wv)$/.test(am[1].trim()) ? am[1] : "");
      m = String(m).replace(/\s+/g, " ").trim().slice(0, 48);
      return m ? androidName(m) : "Android " + key;
    }
    if (/iPhone|iPod/.test(ua)) return key === "414x896" && W.devicePixelRatio >= 3 ? "iPhone XS Max / 11 Pro Max" : IPHONE[key] || "iPhone " + key;
    var mac = /Macintosh/.test(ua);
    if (/iPad/.test(ua) || (mac && N.maxTouchPoints > 1)) return IPAD[key] || "iPad " + key;
    if (mac) return h.a === "arm" || /\|M$/.test(gpu) ? "Apple Silicon Mac" : h.a === "x86" || /^(Intel|AMD|NVIDIA)/.test(gpu) ? "Intel Mac" : "Mac";
    if (/Windows/.test(ua)) return "Windows " + (h.v ? (parseInt(h.v, 10) >= 13 ? "11 " : "10 ") : "") + "PC";
    return /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux PC" : "";
  }

  function gpuBucket(r) {
    var m;
    if (/swiftshader|llvmpipe|software|basic render/i.test(r)) return "Software";
    if (/apple/i.test(r)) return "Apple GPU";
    if ((m = r.match(/adreno\D*(\d)\d\d/i))) return "Adreno " + m[1] + "xx";
    if ((m = r.match(/mali-?g(\d)/i))) return "Mali-G" + m[1] + "x";
    if (/mali/i.test(r)) return "Mali";
    if (/rtx/i.test(r)) return "NVIDIA RTX";
    if (/nvidia|geforce|quadro/i.test(r)) return "NVIDIA";
    if (/intel/i.test(r)) return /\barc\b|iris/i.test(r) ? "Intel Arc/Iris" : "Intel HD/UHD";
    if (/radeon|amd/i.test(r)) return "AMD Radeon";
    if (/xclipse/i.test(r)) return "Samsung Xclipse";
    return /powervr/i.test(r) ? "PowerVR" : "Other";
  }

  function readGpu() {
    if (gpu) return;
    gpu = "none";
    try {
      var cv = D.createElement("canvas"), gl = cv.getContext("webgl") || cv.getContext("experimental-webgl");
      if (gl) {
        var ext = gl.getExtension("WEBGL_debug_renderer_info");
        var raw = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
        gpu = gpuBucket(raw) + (/Apple M\d/.test(raw) ? "|M" : "");
        var lose = gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      }
    } catch (_) {}
    setSS("np_gpu", gpu);
  }

  // Async hardware facts arrive after the first pageview is queued: patch it before it flushes.
  function patchQueued() {
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].type !== "pageview") continue;
      var hw = hwInfo();
      queue[i].deviceModel = hw.deviceModel;
      queue[i].elAnchor = hw.tag;
    }
  }
  try {
    if (!uaHi && N.userAgentData && typeof N.userAgentData.getHighEntropyValues === "function") {
      N.userAgentData.getHighEntropyValues(["model", "platform", "platformVersion", "architecture"]).then(function (v) {
        uaHi = { m: String((v && v.model) || "").slice(0, 48), v: String((v && v.platformVersion) || "").slice(0, 16), a: String((v && v.architecture) || "").slice(0, 8) };
        setSS("np_ua", JSON.stringify(uaHi));
        patchQueued();
      }).catch(function () {});
    }
  } catch (_) {}
  function idleGpu() { readGpu(); patchQueued(); }
  if (typeof W.requestIdleCallback === "function") W.requestIdleCallback(idleGpu, { timeout: 800 });
  else setTimeout(idleGpu, 0);

  function hwInfo() {
    var cpuCores = typeof N.hardwareConcurrency === "number" && isFinite(N.hardwareConcurrency) ? Math.max(1, Math.min(64, Math.round(N.hardwareConcurrency))) : 0;
    var ramGb = typeof N.deviceMemory === "number" && isFinite(N.deviceMemory) ? Math.max(0.25, Math.min(32, N.deviceMemory)) : 0;
    var dpr = Math.round((W.devicePixelRatio || 1) * 10) / 10;
    var ni = netInfo();
    var vw = W.innerWidth || 0;
    var isMob = vw > 0 && vw <= 640;
    var tier = "unknown";
    if ((ramGb > 0 && ramGb <= 3) || (cpuCores > 0 && cpuCores <= 4 && isMob) || ni.netType === "2g" || ni.netType === "slow-2g" || ni.netType === "3g" || ni.saveData || ni.rttMs >= 400) {
      tier = "low";
    } else if (ramGb >= 8 || (cpuCores >= 8 && (ramGb === 0 || ramGb >= 6))) {
      tier = "high";
    } else if (ramGb > 0 || cpuCores > 0 || ni.netType !== "") {
      tier = "mid";
    }
    // hwClass is the device itself (network excluded): flagship, mid or entry.
    var model = syncDeviceModel(), apple = /^(iPhone|iPad|Apple|Mac)/.test(model);
    var hwClass = /Pro\b|Galaxy (S2[3-9]|Z Fold)|Pixel ([89]|1\d)|Apple Silicon/.test(model) || /RTX|Adreno [78]/.test(gpu) || tier === "high" ? "flagship"
      : (ramGb > 0 && ramGb <= 3) || (!apple && isMob && cpuCores > 0 && cpuCores <= 4) || gpu === "Software" ? "entry" : "mid";
    var tag = "np:hw;tier=" + hwClass + (gpu && gpu !== "none" ? ";gpu=" + gpu.split("|")[0] : "") + ";scr=" + screenKey() + ";tp=" + (N.maxTouchPoints || 0) + (uaHi && uaHi.a ? ";arch=" + uaHi.a : "");
    return {
      cpuCores: cpuCores,
      ramGb: ramGb,
      dpr: dpr,
      netType: ni.netType,
      rttMs: ni.rttMs,
      saveData: ni.saveData,
      deviceModel: model,
      hwTier: tier,
      tag: tag
    };
  }

  // Touchpoint chain: which surfaces, spots and businesses this tab clicked, so a conversion traces back to them.
  var TP_ATTRS = ["data-pulse-surface", "data-pulse-spot", "data-pulse-business", "data-pulse-goal"];
  var TP_SEL = "[data-pulse-goal],[data-pulse-spot],[data-pulse-business],[data-pulse-surface],[data-pulse-partner],a[href*='mk_ref='],a[href*='from=']";
  var tpKey = "np_tp_" + siteId, ppKey = "np_pp_" + siteId, chain = [], prevPath = "";
  try { chain = JSON.parse(ssStr(tpKey) || "[]"); } catch (_) {}
  if (!Array.isArray(chain)) chain = [];

  function tpClean(v) { return String(v || "").replace(/[^A-Za-z0-9_\/.-]+/g, "-").slice(0, 32); }
  function refParam(href) {
    var m = /[?&](?:mk_ref|from)=([A-Za-z0-9_-]{1,32})(?:&|#|$)/.exec(String(href || ""));
    return m ? m[1] : "";
  }
  // Entry layout: surface~spot~business~goal~ref
  function addTouch(parts) {
    var entry = parts.join("~").replace(/~+$/, "");
    if (!entry || chain[chain.length - 1] === entry) return;
    chain.push(entry);
    if (chain.length > 6) chain.shift();
    setSS(tpKey, JSON.stringify(chain));
  }
  function recordTouch(t) {
    var n = t.closest(TP_SEL);
    if (!n) return;
    var p = TP_ATTRS.map(function (a) { var x = n.closest("[" + a + "]"); return x ? tpClean(ga(x, a)) : ""; });
    if (p[2] === p[1]) p[2] = "";
    if (p[1] || p[2]) p[3] = "";
    var a = n.closest("a");
    p.push(a ? refParam(ga(a, "href")) : "");
    addTouch(p);
  }
  function touchTag() {
    var list = chain.slice(), head = "np:tp;" + (prevPath ? "pp=" + prevPath.slice(0, 48) + ";" : "");
    while (list.length && (head + "c=" + list.join(">")).length > 180) list.shift();
    return list.length ? head + "c=" + list.join(">") : prevPath ? head : "";
  }
  var landRef = refParam(L.search);
  if (landRef) addTouch(["", "", "", "", landRef]);

  function scrubPii(val, max) {
    var s = String(val || "").replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return "";
    s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted]");
    s = s.replace(/\+?\d[\d\s().-]{6,}\d/g, "[redacted]");
    return s.slice(0, max || 160);
  }

  function cleanFile(raw) { return raw ? scrubPii(String(raw).split("?")[0].split("#")[0], 180) : ""; }

  function isPulseUrl(raw) {
    if (!raw) return false;
    var s = String(raw);
    try { s = new URL(s, L.href).href; } catch (_) {}
    var low = s.toLowerCase();
    return low.indexOf("nexus-pulse") > -1 || low.indexOf("/pulse.js") > -1 || low.indexOf("/p.js") > -1 || low.indexOf("/pulse-lens.js") > -1 || low.indexOf("/lens.js") > -1 || low.indexOf("/api/collect") > -1 || low.indexOf("/api/p") > -1 || (!!eBase && low.indexOf(eBase) === 0) || (!!sBase && low.indexOf(sBase) === 0);
  }

  function isIgnoredNoiseUrl(raw) {
    if (!raw) return false;
    var low = String(raw).toLowerCase();
    return low.indexOf("/cdn-cgi/rum") > -1 || low.indexOf("cloudflareinsights.com") > -1 || low.indexOf("connect.facebook.net") > -1;
  }

  function hasHeader(headers, name) {
    if (!headers) return "";
    var low = name.toLowerCase();
    try {
      if (typeof headers.get === "function") return headers.get(name) || headers.get(low) || "";
      if (Array.isArray(headers)) {
        for (var i = 0; i < headers.length; i++) {
          if (headers[i] && String(headers[i][0] || "").toLowerCase() === low) return String(headers[i][1] || "");
        }
        return "";
      }
      if (typeof headers === "object") {
        for (var k in headers) {
          if (Object.prototype.hasOwnProperty.call(headers, k) && k.toLowerCase() === low) return String(headers[k] || "");
        }
      }
    } catch (_) {}
    return "";
  }

  function isNextPrefetchRequest(raw, input, init) {
    if (!raw) return false;
    if (/[?&]_rsc=/.test(raw)) return true;
    var hdrs = (init && init.headers) || (input && input.headers) || null;
    if (hdrs) {
      if (hasHeader(hdrs, "next-router-prefetch")) return true;
      if (hasHeader(hdrs, "rsc")) return true;
      if (String(hasHeader(hdrs, "purpose")).toLowerCase() === "prefetch") return true;
    }
    return false;
  }

  function isSameOriginPageNav(raw) {
    if (!raw) return false;
    try {
      var u = new URL(raw, L.href);
      if (u.origin !== L.origin) return false;
      var p = u.pathname || "/";
      if (p.indexOf("/api/") === 0 || p === "/api") return false;
      var last = p.split("/").pop() || "";
      return last.indexOf(".") === -1 || /\.html?$/i.test(last);
    } catch (_) { return false; }
  }

  function isSearchOrIgnoredForm(form) {
    if (!form) return true;
    try {
      if (form.hasAttribute && form.hasAttribute("data-pulse-ignore-abandon")) return true;
      if (form.closest && form.closest("[data-pulse-ignore-abandon]")) return true;
      if (ga(form, "role").toLowerCase() === "search") return true;
      var fid = (typeof form.id === "string" ? form.id : ga(form, "id")).toLowerCase();
      if (fid.indexOf("search") > -1) return true;
      if (form.querySelector && form.querySelector('input[type="search"]')) return true;
    } catch (_) {}
    return false;
  }

  function sanitizeResourceUrl(raw) {
    if (!raw) return "";
    var s = String(raw).trim();
    if (!s || /^(data|blob|javascript):/i.test(s)) return "";
    try {
      var u = new URL(s, L.href);
      if (u.protocol !== "http:" && u.protocol !== "https:") return "";
      var p = (u.pathname || "/").replace(/(?:^|\/)(?:eyJ[A-Za-z0-9_.-]{20,}|[0-9a-fA-F]{32,}|[A-Za-z0-9_]{36,})(?=\/|$)/g, "/[token]");
      return scrubPii(u.origin + p, 180);
    } catch (_) { return cleanFile(s); }
  }

  function isFormField(el) { return !!(el && el.tagName && /^(INPUT|SELECT|TEXTAREA)$/.test(String(el.tagName).toUpperCase())); }
  function getFieldName(el) {
    return scrubPii(ga(el, "name") || ga(el, "aria-label") || ga(el, "placeholder") || (el && (el.id || el.type || (el.tagName || "").toLowerCase())) || "field", 48) || "field";
  }

  function refParts() {
    if (!D.referrer) return {};
    try {
      var u = new URL(D.referrer);
      if (u.host === L.host) return {};
      return { referrerHost: u.hostname.toLowerCase().slice(0, 120), referrerPath: (u.pathname || "/").slice(0, 120) };
    } catch (_) { return {}; }
  }

  function utms() {
    var out = {};
    try {
      var sp = new URLSearchParams(L.search);
      var keys = ["source", "medium", "campaign", "content", "term"];
      for (var i = 0; i < keys.length; i++) {
        var v = sp.get("utm_" + keys[i]);
        if (v) out["utm" + keys[i][0].toUpperCase() + keys[i].slice(1)] = v.trim().slice(0, 64);
      }
    } catch (_) {}
    return out;
  }

  // Push ad network macros (zone/placement, creative, click id, cost) captured on landing and sticky for the session
  var adAtt = null;
  function adVal(q, keys) {
    for (var i = 0; i < keys.length; i++) {
      var v = q[keys[i]];
      if (!v) continue;
      v = normText(v, 96);
      if (v && !/[{}[\]]/.test(v)) return v;
    }
    return "";
  }
  function adFromSearch() {
    var out = { p: "", c: "", i: "", s: 0 };
    try {
      var sp = new URLSearchParams(L.search), q = Object.create(null);
      sp.forEach(function (v, k) {
        k = String(k || "").toLowerCase();
        if (!q[k]) q[k] = String(v || "");
      });
      out.p = adVal(q, ["zone", "zoneid", "zone_id", "placement", "site_id", "pub", "pub_id", "spot_id", "source_id", "sub1", "utm_content"]);
      out.c = adVal(q, ["creative", "creative_id", "bannerid", "banner_id", "adid", "ad_id", "sub2"]);
      out.i = adVal(q, ["np_cid", "clickid", "click_id", "cid", "subid", "sub_id", "fbclid", "gclid"]);
      var ck = ["cost", "cpc", "bid"];
      for (var i = 0; i < ck.length; i++) {
        var raw = q[ck[i]];
        if (!raw || /[{}[\]]/.test(raw)) continue;
        var n = Number(raw);
        if (isFinite(n) && n >= 0 && n <= 500) { out.s = Math.round(n * 10000) / 10000; break; }
      }
    } catch (_) {}
    return out;
  }
  function getAdAtt() {
    if (adAtt) return adAtt;
    var url = adFromSearch(), stored = null, storedCid = "";
    try {
      var saved = sessionStorage.getItem("np_ad");
      if (saved) stored = JSON.parse(saved);
      storedCid = normText(sessionStorage.getItem("np_cid") || "", 96);
    } catch (_) {}
    adAtt = { p: "", c: "", i: "", s: 0 };
    if (stored && stored.length === 4) {
      adAtt.p = String(stored[0] || "").slice(0, 96);
      adAtt.c = String(stored[1] || "").slice(0, 96);
      adAtt.i = String(stored[2] || "").slice(0, 96);
      adAtt.s = typeof stored[3] === "number" && isFinite(stored[3]) && stored[3] >= 0 && stored[3] <= 500 ? stored[3] : 0;
    }
    if (!adAtt.i && storedCid && !/[{}[\]]/.test(storedCid)) adAtt.i = storedCid;
    if (url.p) adAtt.p = url.p;
    if (url.c) adAtt.c = url.c;
    if (url.i) adAtt.i = url.i;
    if (url.s > 0) adAtt.s = url.s;
    try {
      sessionStorage.setItem("np_ad", JSON.stringify([adAtt.p, adAtt.c, adAtt.i, adAtt.s]));
      if (adAtt.i) sessionStorage.setItem("np_cid", adAtt.i);
    } catch (_) {}
    return adAtt;
  }

  function getFirstSource() {
    if (firstSource) return firstSource;
    try {
      var saved = localStorage.getItem("np_ft");
      if (saved && saved.trim() && !/^\d{10,16}$/.test(saved.trim())) { firstSource = saved.trim().slice(0, 80); return firstSource; }
    } catch (_) {}
    var u = utms(), rp = refParts();
    var src = (u.utmSource || rp.referrerHost || "Direct").trim().slice(0, 80) || "Direct";
    firstSource = src;
    try { localStorage.setItem("np_ft", src); } catch (_) {}
    return firstSource;
  }

  function detectVariant(el) {
    var v = "";
    if (el && el.closest) {
      var ve = el.closest("[data-pulse-variant]");
      if (ve) v = ga(ve, "data-pulse-variant").trim();
    }
    if (!v && D.documentElement) v = ga(D.documentElement, "data-pulse-variant").trim();
    if (!v) {
      try {
        var sp = new URLSearchParams(L.search);
        v = (sp.get("variant") || sp.get("ab") || "").trim();
      } catch (_) {}
    }
    return v ? normText(v, 40) : "";
  }

  function isVis() { return !D.visibilityState || D.visibilityState === "visible"; }
  function syncActive(now) {
    if (activeMark && lastAct) {
      var end = Math.min(now, lastAct + 30000);
      if (end > activeMark) activeMs += end - activeMark;
    }
    activeMark = isVis() && lastAct && now < lastAct + 30000 ? now : 0;
  }
  function markActive() {
    var now = Date.now();
    if (!isVis()) { syncActive(now); return; }
    if (activeMark && now - lastAct < 500) { lastAct = now; return; }
    syncActive(now);
    lastAct = now;
    activeMark = now;
  }

  function scrollPct() {
    var d = D.documentElement, vh = W.innerHeight || 0;
    if (!d || d.scrollHeight <= vh + 24) return 0;
    var max = Math.max(0, d.scrollHeight - vh);
    if (max <= 0) return 0;
    var p = ((W.scrollY || 0) / max) * 100;
    return p >= 95 ? 100 : p >= 90 ? 90 : p >= 75 ? 75 : p >= 50 ? 50 : p >= 25 ? 25 : 0;
  }

  function getMilestones(m) {
    var all = [25, 50, 75, 90, 100], out = [];
    for (var i = 0; i < all.length; i++) if (m >= all[i]) out.push(all[i]);
    return out;
  }

  function inferSection(el) {
    if (!el || !el.closest) return "page";
    var ex = el.closest("[data-pulse-section],[data-surface]");
    if (ex) return (ga(ex, "data-pulse-section") || ga(ex, "data-surface") || "page").slice(0, 48);
    var sec = el.closest("section[id],aside[aria-label],nav[aria-label],header,footer,main");
    if (!sec) return "page";
    var tag = sec.tagName.toLowerCase();
    return tag === "header" || tag === "footer" ? tag : (ga(sec, "id") || (ga(sec, "aria-label") || tag).toLowerCase().replace(/[^a-z0-9]+/g, "-")).slice(0, 48);
  }

  function convChannel(href) {
    var h = String(href || "").trim().toLowerCase();
    if (h.indexOf("tel:") === 0) return "phone";
    if (h.indexOf("mailto:") === 0) return "email";
    if (h.indexOf("https://wa.me/") === 0 || h.indexOf("https://api.whatsapp.com/") === 0) return "whatsapp";
    if (h.indexOf("https://maps.google.") === 0 || h.indexOf("https://www.google.com/maps") === 0) return "directions";
    if (/(^|\/\/|\.)calendly\.com(\/|\?|$)/.test(h)) return "booking";
    return "";
  }

  function inferChannel(href, el) {
    var low = String(href || "").toLowerCase(), dc = ga(el, "data-contact").toLowerCase();
    if (dc) return dc;
    var cc = convChannel(low);
    if (cc) return cc;
    if (/maps\.apple\.com\/\?daddr=/.test(low)) return "directions";
    if (/google\.com\/maps|maps\.apple\.com/.test(low)) return "maps";
    return "web";
  }

  function snap5(v) { return Math.max(0, Math.min(100, Math.round(v / 5) * 5)); }

  function clickZone(e, usePage) {
    var iw = Math.max(1, W.innerWidth || 1);
    var ih = Math.max(1, usePage ? ((D.documentElement && D.documentElement.scrollHeight) || W.innerHeight || 1) : (W.innerHeight || 1));
    var yRaw = usePage ? (e.clientY || 0) + (W.scrollY || 0) : (e.clientY || 0);
    var xPct = snap5(((e.clientX || 0) / iw) * 100);
    var yPct = snap5((yRaw / ih) * 100);
    return { xPct: xPct, yPct: yPct, coords: xPct + "%," + yPct + "%" };
  }

  function parseStackLoc(stack) {
    if (typeof stack !== "string" || !stack) return null;
    var m = stack.match(/(https?:\/\/[^\s)]+|\/[^\s):]+):(\d+):\d+/);
    return m ? { file: m[1], line: parseInt(m[2], 10) || 0 } : null;
  }

  function isDisabledEl(el) {
    return !!el && (!!el.disabled || ga(el, "aria-disabled") === "true" || !!(el.closest && el.closest('[disabled],[aria-disabled="true"]')));
  }

  function isDeadHref(a) {
    if (!a || !a.getAttribute) return false;
    var h = ga(a, "href").trim().toLowerCase();
    return !h || h === "#" || h.indexOf("javascript:void") === 0 || h === "javascript:;";
  }

  function buildSelector(el) {
    if (!el || !el.tagName) return "";
    var parts = [], cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 3) {
      var tag = (cur.tagName || "").toLowerCase();
      if (!tag || tag === "body" || tag === "html") break;
      var id = typeof cur.id === "string" ? cur.id.trim() : "";
      if (id && /^[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(id)) {
        parts.unshift((tag === "div" || tag === "span" ? "" : tag) + "#" + id);
        break;
      }
      var cls = (typeof cur.className === "string" ? cur.className : ga(cur, "class")).trim().split(/\s+/), picked = [];
      for (var i = 0; i < cls.length && picked.length < 2; i++) {
        if (cls[i] && /^[A-Za-z_-][A-Za-z0-9_-]{0,30}$/.test(cls[i])) picked.push(cls[i]);
      }
      parts.unshift(tag + (picked.length ? "." + picked.join(".") : ""));
      cur = cur.parentElement;
    }
    return scrubPii(parts.join(" > "), 160);
  }

  function diagnoseClick(el, isRage) {
    if (!el) return isRage ? MSG_RAGE : MSG_DEAD;
    if (isDisabledEl(el)) return "Disabled button or control clicked repeatedly";
    var anchor = el.closest ? el.closest("a") : el.tagName === "A" ? el : null;
    if (anchor && isDeadHref(anchor)) return "Link has empty or placeholder href (#)";
    var tag = (el.tagName || "").toLowerCase(), cursor = "";
    try { cursor = W.getComputedStyle ? W.getComputedStyle(el).cursor || "" : ""; } catch (_) {}
    var hasAct = !!(el.closest && el.closest('a,button,[role="button"]'));
    var inCard = !!(el.closest && el.closest('[class*="card"],article,figure,[data-card]'));
    var inForm = !!(el.closest && el.closest("form"));
    if (!hasAct && !inForm && /^(img|svg|path|h[1-6]|div|span|figure|p)$/.test(tag) && (cursor === "pointer" || inCard || /^(img|svg|path|h[1-6])$/.test(tag))) {
      return "Looks clickable (card/image/text) but has no link or click handler";
    }
    return !isRage && cursor === "pointer" ? MSG_DEAD : MSG_RAGE;
  }

  function flush() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (!queue.length) return;
    var body = JSON.stringify({ siteId: siteId, events: queue.splice(0, 20) });
    try { if (N.sendBeacon && N.sendBeacon(endpoint, new Blob([body], { type: "text/plain" }))) return; } catch (_) {}
    try { if (oFetch) oFetch.call(W, endpoint, { method: "POST", body: body, keepalive: true, mode: "cors" }).catch(function () {}); } catch (_) {}
  }

  function normPath(raw) {
    var p = String(raw || L.pathname || "/").split("?")[0].split("#")[0] || "/";
    if (p.charAt(0) !== "/") p = "/" + p;
    if (p.length > 1) p = p.replace(/\/+$/, "") || "/";
    return p;
  }

  function push(ev) {
    ev.path = normPath(ev.path);
    ev.lang = lang();
    ev.timezone = tz();
    ev.viewportW = W.innerWidth || 0;
    ev.viewportH = W.innerHeight || 0;
    var themeState = detectThemeState();
    ev.colorScheme = themeState.resolved;
    ev.themePref = themeState.pref;
    ev.returning = returning;
    ev.displayMode = displayMode();
    ev.visitNum = visitNum;
    if (ev.type === "pageview" || ev.type === "click" || ev.type === "goal") {
      ev.firstSource = getFirstSource();
      if (!ev.variant) {
        var pv = detectVariant(null);
        if (pv) ev.variant = pv;
      }
    }
    if (ev.type === "pageview" || ev.type === "engagement") {
      ev.firstSeenWeek = cohort.firstSeenWeek;
      ev.visitCount = cohort.visitCount;
      ev.tzOffsetMin = cohort.tzOffsetMin;
    }
    var aa = getAdAtt();
    if (aa.p) ev.adPlacement = aa.p;
    if (aa.c) ev.adCreative = aa.c;
    if (aa.i) ev.adClickId = aa.i;
    if (aa.s > 0) ev.adCost = aa.s;
    var hw = hwInfo();
    if (hw.netType) ev.netType = hw.netType;
    if (ev.type === "pageview" || ev.type === "diagnostic" || ev.type === "vital") {
      if (hw.cpuCores) ev.cpuCores = hw.cpuCores;
      if (hw.ramGb) ev.ramGb = hw.ramGb;
      if (hw.dpr) ev.dpr = hw.dpr;
      if (hw.rttMs) ev.rttMs = hw.rttMs;
      if (hw.saveData) ev.saveData = true;
      if (hw.deviceModel) ev.deviceModel = hw.deviceModel;
      if (hw.hwTier) ev.hwTier = hw.hwTier;
      if (ev.type === "pageview") ev.elAnchor = hw.tag;
    }
    if ((ev.type === "click" || ev.type === "goal") && !ev.selector) {
      var tt = touchTag();
      if (tt) ev.selector = tt;
    }
    queue.push(ev);
    if (isUnloading) {
      if (!flushScheduled) {
        flushScheduled = true;
        if (typeof Promise === "function") Promise.resolve().then(function () { flushScheduled = false; flush(); });
        else flush();
      }
      return;
    }
    if (queue.length >= 8) flush();
    else if (!flushTimer) flushTimer = setTimeout(flush, 1800);
  }

  function isIgnoredNoiseError(msg, ln) {
    var raw = String(msg || "").trim();
    if (!raw) return false;
    if (/^object not found matching id:/i.test(raw)) return true;
    var low = raw.toLowerCase();
    if (
      low.indexOf("resizeobserver loop completed with undelivered notifications") > -1 ||
      low.indexOf("resizeobserver loop limit exceeded") > -1
    ) return true;
    if ((low === "script error." || low === "script error") && (!ln || ln === 0)) return true;
    return false;
  }

  function sendError(message, sourceFile, line) {
    if (errCount >= 5) return;
    var cleanMsg = scrubPii(message, 200);
    if (!cleanMsg) return;
    var sf = cleanFile(sourceFile) || "unknown";
    var ln = typeof line === "number" && isFinite(line) && line >= 0 ? Math.round(line) : 0;
    if (isIgnoredNoiseError(cleanMsg, ln)) return;
    var ek = cleanMsg + "|" + sf + "|" + ln;
    if (errSeen[ek]) return;
    errSeen[ek] = 1;
    try {
      var prev = sessionStorage.getItem(errSeenKey) || "";
      sessionStorage.setItem(errSeenKey, (prev ? prev + "\n" : "") + ek.slice(0, 260));
    } catch (_) {}
    setSS(errKey, ++errCount);
    push({ type: "error", message: cleanMsg, sourceFile: sf, line: ln });
  }

  function emitDiagnostic(kind, sev, key, d) {
    if (diagCount >= 8) return false;
    var dk = kind + "|" + (key || "");
    if (diagSeen[dk]) return false;
    diagSeen[dk] = 1;
    setSS(diagKey, ++diagCount);
    var ev = { type: "diagnostic", diagKind: kind, severity: sev, diagnosis: scrubPii((d && d.diagnosis) || kind, 200) };
    if (d) {
      if (d.path) ev.path = d.path;
      if (d.selector) ev.selector = scrubPii(d.selector, 160);
      if (d.resourceUrl) ev.resourceUrl = d.resourceUrl;
      if (d.sourceFile) ev.sourceFile = cleanFile(d.sourceFile);
      if (d.detail) ev.detail = scrubPii(d.detail, 120);
      if (typeof d.statusCode === "number" && isFinite(d.statusCode)) ev.statusCode = Math.round(d.statusCode);
      if (typeof d.metricMs === "number" && isFinite(d.metricMs) && d.metricMs >= 0) ev.metricMs = Math.round(d.metricMs);
    }
    push(ev);
    return true;
  }

  function flushFormAbandon() {
    if (sAband || !tForms.length) return;
    for (var i = tForms.length - 1; i >= 0; i--) {
      var f = tForms[i];
      if (f && f.dirty && !f.submitted && !isSearchOrIgnoredForm(f.form)) {
        sAband = true;
        emitDiagnostic("form_abandon", "warning", f.selector || f.path, {
          path: f.path, selector: f.selector, detail: f.lastField,
          diagnosis: "Visitor started form and left without submitting (last field: " + f.lastField + ")",
        });
        flush();
        break;
      }
    }
  }

  function trackUrlSearch() {
    try {
      var sp = new URLSearchParams(L.search);
      var q = scrubPii(sp.get("q") || sp.get("search") || sp.get("query") || "", 80).trim();
      if (q.length < 2) return;
      var sKey = (L.pathname || "/") + "|" + q.toLowerCase();
      if (sKey === lastSearchKey) return;
      lastSearchKey = sKey;
      var ev = { type: "search", query: q };
      if (D.querySelector && D.querySelector("[data-pulse-zero-results]")) ev.resultsCount = 0;
      push(ev);
    } catch (_) {}
  }

  function queueUrlSearch() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { searchTimer = null; trackUrlSearch(); }, 550);
  }

  function checkNotFound() {
    var p = L.pathname || "/";
    if (p === last404Path) return;
    if ((D.querySelector && D.querySelector('meta[name="pulse:status"][content="404"]')) || /(^|\b)404\s*[:|-]|this page could not be found/i.test(D.title || "")) {
      last404Path = p;
      sendError("404 Not Found", "http:404", 404);
    }
  }

  function sendEngagement() {
    if (!lastPath || sentEngage || !pageStart) return;
    var now = Date.now();
    syncActive(now);
    var dur = Math.min(3600, Math.max(0, Math.round((now - pageStart) / 1000)));
    var act = Math.min(dur, Math.max(0, Math.round(activeMs / 1000)));
    if (dur < 1 && maxScroll < 25) return;
    sentEngage = true;
    push({ type: "engagement", path: lastPath, durationSec: dur, activeSec: act, scrollDepth: maxScroll, scrollMilestones: getMilestones(maxScroll) });
    flush();
  }

  function trackPage() {
    queueUrlSearch();
    var p = normPath(L.pathname || "/");
    if (p === lastPath) return;
    if (lastPath) sendEngagement();
    prevPath = lastPath || ssStr(ppKey);
    setSS(ppKey, p);
    lastPath = p;
    pageStart = Date.now();
    maxScroll = scrollPct();
    activeMs = 0;
    lastAct = 0;
    activeMark = 0;
    pageClicks = 0;
    sentEngage = false;
    var ev = { type: "pageview", path: p, title: (D.title || "").slice(0, 120) };
    var rp = refParts();
    if (rp.referrerHost) ev.referrerHost = rp.referrerHost;
    if (rp.referrerPath) ev.referrerPath = rp.referrerPath;
    var u = utms();
    for (var k in u) ev[k] = u[k];
    push(ev);
    setTimeout(checkNotFound, 50);
  }

  on(W, "scroll", function () { markActive(); var s = scrollPct(); if (s > maxScroll) maxScroll = s; }, { passive: true });
  on(D, "pointermove", markActive, { passive: true });
  on(D, "keydown", markActive, { passive: true });
  on(D, "touchstart", markActive, { passive: true });

  on(D, "copy", function (e) {
    try {
      if (copyCount >= 4) return;
      var sel = W.getSelection ? W.getSelection() : null;
      var txt = sel ? String(sel.toString() || "").trim() : "";
      if (!txt) return;
      var lbl = /@[a-z0-9.-]+\.[a-z]{2,}/i.test(txt) ? "email"
        : /\bMK-[A-Z0-9-]{3,}/i.test(txt) ? "referral_code"
        : /\+?\d[\d\s\-()]{6,}/.test(txt) ? "phone"
        : txt.length >= 4 ? "text" : "";
      if (!lbl) return;
      var node = e && e.target && e.target.closest ? e.target : (sel && sel.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement) : null);
      setSS(copyKey, ++copyCount);
      push({ type: "copy", path: L.pathname || "/", section: inferSection(node), label: lbl });
    } catch (_) {}
  }, { passive: true });

  on(D, "click", function (e) {
    markActive();
    var t = e.target;
    if (!t || !t.closest) return;
    recordTouch(t);

    var navA = t.closest("a[href]");
    if (navA && !(navA.hasAttribute && navA.hasAttribute("download")) && ga(navA, "target") !== "_blank") {
      var navHref = ga(navA, "href").trim();
      if (navHref && navHref.charAt(0) !== "#" && !/^(mailto|tel|javascript):/i.test(navHref)) {
        lastNavClickTs = Date.now();
      }
    }

    var ignoreRage = t.closest("[data-pulse-ignore-rage]");
    var ctrl = t.closest('button, a, input, select, textarea, label, [role="tab"], [role="button"], [role="slider"], [role="spinbutton"]');
    var isActive = !!ignoreRage || (!!ctrl && !isDisabledEl(ctrl) && !(ctrl.tagName === "A" && isDeadHref(ctrl)));

    var firedRage = false;
    if (!isActive) {
      var now = Date.now();
      clickTimes = clickTimes.filter(function (x) { return now - x.t <= 800; });
      clickTimes.push({ t: now, x: e.clientX, y: e.clientY });
      var near = 0;
      for (var ci = 0; ci < clickTimes.length; ci++) {
        var dx = clickTimes[ci].x - e.clientX, dy = clickTimes[ci].y - e.clientY;
        if (dx * dx + dy * dy <= 1024) near += 1;
      }
      if (near >= 4) {
        clickTimes = [];
        firedRage = true;
        if (deadTimer) { clearTimeout(deadTimer); deadTimer = null; deadPending = false; }
        var rt = ctrl || t;
        var rz = clickZone(e, false);
        push({
          type: "rage_click",
          section: inferSection(rt),
          label: normText(rt.textContent || ga(rt, "aria-label") || ga(rt, "alt") || rt.tagName, 60),
          selector: buildSelector(rt),
          tagName: (rt.tagName || "").toLowerCase().slice(0, 24),
          diagnosis: diagnoseClick(rt, true),
          coords: rz.coords,
          xPct: rz.xPct,
          yPct: rz.yPct,
        });
      }
    } else {
      clickTimes = [];
    }

    if (!firedRage && !ignoreRage && deadCount < 3 && !deadPending) {
      var deadCtrl = ctrl && (isDisabledEl(ctrl) || (ctrl.tagName === "A" && isDeadHref(ctrl))) ? ctrl : null;
      var dt = (t.closest && t.closest("canvas")) ? null : (deadCtrl || (!ctrl ? t : null));
      if (dt) {
        var dTag = (dt.tagName || "").toLowerCase();
        var shouldWatchDead = !!deadCtrl;
        if (!shouldWatchDead && /^(div|img|span|p|h2|h3|figure)$/.test(dTag) && !dt.closest("[data-pulse-goal],[data-contact]")) {
          var cur = "";
          try { cur = W.getComputedStyle ? W.getComputedStyle(dt).cursor || "" : ""; } catch (_) {}
          if (cur === "pointer") shouldWatchDead = true;
        }
        if (shouldWatchDead) {
          deadPending = true;
          var href0 = L.href, dom0 = D.body ? D.body.innerHTML.length : 0, ae0 = D.activeElement, dPath = L.pathname || "/";
          var dSec = inferSection(dt), dLbl = normText(dt.textContent || ga(dt, "aria-label") || ga(dt, "alt") || dTag, 60);
          var dSel = buildSelector(dt), dz = clickZone(e, false), dDiag = diagnoseClick(dt, false);
          deadTimer = setTimeout(function () {
            deadTimer = null; deadPending = false;
            if (deadCount >= 3) return;
            if (L.href === href0 && (D.body ? D.body.innerHTML.length : 0) === dom0 && D.activeElement === ae0) {
              setSS(deadKey, ++deadCount);
              push({ type: "dead_click", path: dPath, section: dSec, label: dLbl, selector: dSel, tagName: dTag, diagnosis: dDiag, coords: dz.coords, xPct: dz.xPct, yPct: dz.yPct });
            }
          }, 450);
        }
      }
    }

    var pz = clickZone(e, true);

    var goalEl = t.closest("[data-pulse-goal]");
    if (goalEl) {
      var gEv = { type: "goal", goalName: (ga(goalEl, "data-pulse-goal") || "conversion").slice(0, 64), section: inferSection(goalEl), label: normText(ga(goalEl, "data-pulse-label") || goalEl.textContent, 60), coords: pz.coords, xPct: pz.xPct, yPct: pz.yPct };
      var gv = detectVariant(goalEl);
      if (gv) gEv.variant = gv;
      push(gEv);
    }

    if (goalEl && !goalEl.closest("a[href]")) {
      var gh = ga(goalEl, "href") || ga(goalEl, "data-href") || (goalEl.href ? String(goalEl.href) : "");
      var gch = convChannel(gh);
      if (gch) {
        var gHost = gch;
        if (/^https?:/i.test(gh)) {
          try { gHost = new URL(gh, L.href).hostname.toLowerCase().slice(0, 120) || gch; } catch (_) {}
        }
        var gcEv = { type: "click", section: inferSection(goalEl), label: normText(ga(goalEl, "data-pulse-label") || ga(goalEl, "aria-label") || goalEl.textContent || goalEl.tagName, 64) || "link", channel: gch, targetHost: gHost, targetRel: "dofollow", coords: pz.coords, xPct: pz.xPct, yPct: pz.yPct };
        var gcv = detectVariant(goalEl);
        if (gcv) gcEv.variant = gcv;
        push(gcEv);
        return;
      }
    }

    var dlA = t.closest("a");
    if (dlA) {
      var dlHref = ga(dlA, "href").trim();
      var hasDl = !!(dlA.hasAttribute && dlA.hasAttribute("download"));
      if (dlHref || hasDl) {
        var dlPath = "";
        try {
          if (dlHref && !/^(javascript|mailto|tel):/i.test(dlHref)) dlPath = new URL(dlHref, L.href).pathname || "";
        } catch (_) { dlPath = dlHref.split("?")[0].split("#")[0]; }
        var dlM = dlPath.match(/\.([a-z0-9]{2,5})$/i);
        var dlExt = dlM ? dlM[1].toLowerCase() : "";
        if (hasDl || /^(pdf|ics|csv|zip|docx|xlsx|pptx|dmg|apk)$/.test(dlExt)) {
          var dlName = (hasDl && ga(dlA, "download").trim()) || dlPath.split("/").pop() || "";
          try { dlName = decodeURIComponent(dlName); } catch (_) {}
          if (!dlExt && dlName) {
            var nmM = dlName.match(/\.([a-z0-9]{2,5})$/i);
            if (nmM) dlExt = nmM[1].toLowerCase();
          }
          push({ type: "download", path: L.pathname || "/", label: normText(dlName || dlA.textContent || "file", 80) || "file", targetHost: dlExt || "file", section: inferSection(dlA) });
        }
      }
    }

    var a = t.closest('a[href^="http"],a[href^="tel:"],a[href^="mailto:"],a[href*="/go/"],a[href*="/api/referral/go"],[data-contact],a[href*="calendly.com"]');
    if (a) {
      var href = ga(a, "href"), isContact = /^(tel:|mailto:)/i.test(href) || !!(a.hasAttribute && a.hasAttribute("data-contact")), isRef = href.indexOf("/go/") > -1 || href.indexOf("/api/referral/go") > -1, conv = !!convChannel(href), targetHost = "", targetPath = "", isOutbound = false;
      if (/^https?:/i.test(href)) {
        try {
          var parsed = new URL(href);
          if (parsed.origin !== L.origin || isRef) {
            targetHost = parsed.hostname.toLowerCase().slice(0, 120);
            targetPath = scrubPii(parsed.pathname || "/", 120);
            isOutbound = true;
          }
        } catch (_) {}
      } else if (isContact || isRef || conv) {
        isOutbound = true;
      }
      if (isOutbound) {
        var lbl = normText(ga(a, "data-pulse-label") || ga(a, "aria-label") || a.textContent || ga(a, "title"), 64);
        var ch = inferChannel(href, a);
        var relAttr = normText(ga(a, "rel").toLowerCase(), 64) || "dofollow";
        var cEv = { type: "click", section: inferSection(a), label: lbl || targetHost || "link", channel: ch, targetHost: targetHost || ch, targetRel: relAttr, coords: pz.coords, xPct: pz.xPct, yPct: pz.yPct };
        if (targetPath) cEv.targetPath = targetPath;
        var av = detectVariant(a);
        if (av) cEv.variant = av;
        push(cEv);
        return;
      }
    }

    if (pageClicks < 15) {
      var ic = t.closest('button, a, [role="button"], [data-pulse-spot], [data-pulse-business], [data-pulse-partner]');
      if (ic && !isDisabledEl(ic)) {
        pageClicks++;
        var iLbl = normText(ga(ic, "data-pulse-label") || ga(ic, "aria-label") || ic.textContent || ga(ic, "title") || ic.tagName, 64);
        var iEv = { type: "click", section: inferSection(ic), label: iLbl || "button", channel: "internal", targetHost: "internal", coords: pz.coords, xPct: pz.xPct, yPct: pz.yPct };
        var iv = detectVariant(ic);
        if (iv) iEv.variant = iv;
        push(iEv);
      }
    }
  }, { capture: true, passive: true });

  on(D, "submit", function (e) {
    var form = e.target;
    if (!form) return;
    for (var fi = 0; fi < tForms.length; fi++) if (tForms[fi].form === form) tForms[fi].submitted = true;
    if (!form.querySelector) return;
    var input = form.querySelector('input[type="search"],input[name="q"],input[data-pulse-search]');
    if (input && input.value && input.value.trim()) {
      var q = scrubPii(input.value, 80);
      if (!q) return;
      lastSearchKey = (L.pathname || "/") + "|" + q.toLowerCase();
      var ev = { type: "search", query: q };
      var rcRaw = ga(form, "data-pulse-results") || ga(input, "data-pulse-results");
      if (rcRaw !== "") { var rc = parseInt(rcRaw, 10); if (!isNaN(rc) && rc >= 0) ev.resultsCount = rc; }
      push(ev);
    }
  }, { capture: true, passive: true });

  // Site Diagnostics: broken_image, broken_asset
  on(W, "error", function (e) {
    try {
      var el = e && e.target;
      if (!el || el === W || !el.tagName) return;
      var tag = String(el.tagName).toUpperCase();
      if (tag !== "IMG" && tag !== "SCRIPT" && tag !== "LINK") return;
      var raw = tag === "LINK" ? el.href || ga(el, "href") : el.currentSrc || el.src || ga(el, "src");
      if (!raw || isPulseUrl(raw) || isIgnoredNoiseUrl(raw)) return;
      var url = sanitizeResourceUrl(raw), sel = buildSelector(el), isImg = tag === "IMG";
      emitDiagnostic(isImg ? "broken_image" : "broken_asset", "critical", url || sel || tag, {
        selector: sel, resourceUrl: url,
        diagnosis: isImg ? "Image failed to load (404 or broken URL)" : "Stylesheet or script failed to load",
      });
    } catch (_) {}
  }, { capture: true, passive: true });

  // Site Diagnostics: api_error (non-intrusive fetch wrapper)
  if (oFetch) {
    W.fetch = function (input, init) {
      var raw = typeof input === "string" ? input : (input && (input.url || input.href)) || "";
      var isPrefetch = isNextPrefetchRequest(raw, input, init);
      var reqSignal = (init && init.signal) || (input && input.signal) || null;
      var reqMethod = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      var p = oFetch.apply(this, arguments);
      if (!raw || isPrefetch || isPulseUrl(raw) || isIgnoredNoiseUrl(raw) || !p || typeof p.then !== "function") return p;
      var t0 = Date.now();
      try {
        p.then(function (res) {
          try {
            if (res && res.status >= 400) {
              // Expected unauthenticated status probes (/api/auth/me, /api/auth/session) should not trigger critical api_error noise.
              if (res.status === 401 && /\/api\/auth\/(?:me|session)(?:[/?#]|$)/i.test(res.url || raw)) return;
              var u = sanitizeResourceUrl(res.url || raw);
              if (u && !isPulseUrl(u) && !isIgnoredNoiseUrl(u)) {
                emitDiagnostic("api_error", "critical", u + "|" + res.status, {
                  resourceUrl: u, statusCode: res.status, metricMs: Math.max(0, Date.now() - t0),
                  detail: "HTTP " + res.status, diagnosis: "API request failed with HTTP " + res.status,
                });
              }
            }
          } catch (_) {}
        }, function (err) {
          try {
            if (err && err.name === "AbortError") return;
            if (reqSignal && reqSignal.aborted) return;
            if (isUnloading || D.visibilityState === "hidden") return;
            if (lastNavClickTs && Date.now() - lastNavClickTs < 2000) return;
            if (reqMethod === "GET" && isSameOriginPageNav(raw)) return;
            var u = sanitizeResourceUrl(raw);
            if (u && !isPulseUrl(u) && !isIgnoredNoiseUrl(u)) {
              emitDiagnostic("api_error", "critical", u + "|0", {
                resourceUrl: u, statusCode: 0, metricMs: Math.max(0, Date.now() - t0),
                detail: "Network/CORS", diagnosis: "Network request failed or blocked by CORS",
              });
            }
          } catch (_) {}
        });
      } catch (_) {}
      return p;
    };
  }

  // Site Diagnostics: form_error & form_abandon (zero PII)
  on(D, "invalid", function (e) {
    try {
      var el = e && e.target;
      if (!isFormField(el) || !(el.form || (el.closest && el.closest("form")))) return;
      var fn = getFieldName(el), msg = String(el.validationMessage || "invalid value");
      if (typeof el.value === "string" && el.value.length >= 2 && msg.indexOf(el.value) > -1) msg = msg.split(el.value).join("[input]");
      var sel = buildSelector(el);
      emitDiagnostic("form_error", "warning", sel + "|" + fn, {
        selector: sel, detail: fn, diagnosis: "Form submission blocked on field " + fn + " (" + (scrubPii(msg, 80) || "invalid value") + ")",
      });
    } catch (_) {}
  }, { capture: true, passive: true });

  function recordFormTouch(el, edited) {
    try {
      if (!isFormField(el)) return;
      if (String(el.tagName).toUpperCase() === "INPUT" && /^(hidden|submit|button|reset)$/i.test(el.type || "")) return;
      var form = el.form || (el.closest && el.closest("form"));
      if (!form || isSearchOrIgnoredForm(form)) return;
      var fn = getFieldName(el);
      var hasVal = edited && (el.type === "checkbox" || el.type === "radio" ? true : String(el.value || "").trim().length > 0);
      for (var i = 0; i < tForms.length; i++) {
        if (tForms[i].form === form) {
          tForms[i].lastField = fn;
          if (hasVal) { tForms[i].dirty = true; tForms[i].submitted = false; }
          return;
        }
      }
      if (tForms.length < 10) {
        tForms.push({ form: form, selector: buildSelector(form), lastField: fn, path: L.pathname || "/", submitted: false, dirty: Boolean(hasVal) });
      }
    } catch (_) {}
  }

  on(D, "focusin", function (e) { recordFormTouch(e && e.target, false); }, { passive: true });
  on(D, "input", function (e) { recordFormTouch(e && e.target, true); }, { passive: true });
  on(D, "change", function (e) { recordFormTouch(e && e.target, true); }, { passive: true });

  // Site Diagnostics: layout_overflow (idle, once per page load, max 120 nodes)
  function checkLayoutOverflow() {
    try {
      if (!W.innerWidth || W.innerWidth < 200 || D.visibilityState !== "visible") return;
      var iw = W.innerWidth, docEl = D.documentElement;
      if (!docEl) return;
      var ov = (docEl.scrollWidth || 0) - iw;
      if (ov <= 4) return;
      var worstEl = null, worstRight = 0, root = D.body || docEl;
      var nodes = root.querySelectorAll ? root.querySelectorAll("*") : root.children || [];
      for (var i = 0, lim = Math.min(nodes.length, 120); i < lim; i++) {
        var el = nodes[i];
        if (!el || el.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|META|NOSCRIPT)$/.test(String(el.tagName).toUpperCase())) continue;
        var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (!r || (!r.width && !r.height)) continue;
        var right = typeof r.right === "number" ? r.right : (r.left || 0) + (r.width || 0);
        if (right - iw > 4 && right >= worstRight) { worstRight = right; ov = Math.round(right - iw); worstEl = el; }
      }
      var px = Math.round(ov), sel = worstEl ? buildSelector(worstEl) : "html";
      emitDiagnostic("layout_overflow", "warning", (L.pathname || "/") + "|" + sel, {
        selector: sel, detail: "+" + px + "px",
        diagnosis: "Horizontal page overflow detected (+" + px + "px wider than " + iw + "px viewport)",
      });
    } catch (_) {}
  }

  if (typeof W.requestIdleCallback === "function") W.requestIdleCallback(checkLayoutOverflow, { timeout: 2500 });
  else setTimeout(checkLayoutOverflow, 1500);

  on(W, "beforeunload", function () { isUnloading = true; }, { passive: true });
  on(W, "pageshow", function () { isUnloading = false; }, { passive: true });
  on(W, "pagehide", function () { isUnloading = true; if (flushVitalsFn) flushVitalsFn(); flushFormAbandon(); sendEngagement(); flush(); }, { passive: true });
  on(D, "visibilitychange", function () { syncActive(Date.now()); if (D.visibilityState === "hidden") { if (flushVitalsFn) flushVitalsFn(); sendEngagement(); } else { try { localStorage.setItem("np_st_" + siteId, String(Date.now())); } catch (_) {} } }, { passive: true });

  // Runtime JS Error & Unhandled Promise Rejection Monitor (max 5/session, deduped)
  on(W, "error", function (e) {
    try {
      var msg = (e && (e.message || (e.error && e.error.message))) || "";
      if (!msg) return;
      var src = (e && e.filename) || "", ln = (e && e.lineno) || 0;
      if ((!src || !ln) && e && e.error && e.error.stack) {
        var loc = parseStackLoc(e.error.stack);
        if (loc) { src = src || loc.file; ln = ln || loc.line; }
      }
      sendError(msg, src || L.pathname || "unknown", ln);
    } catch (_) {}
  });

  on(W, "unhandledrejection", function (e) {
    try {
      var r = e && e.reason, msg = "", src = "promise", ln = 0;
      if (typeof r === "string") msg = r;
      else if (r && typeof r === "object") {
        msg = r.message || String(r);
        var loc = parseStackLoc(r.stack);
        if (loc) { src = loc.file; ln = loc.line; }
      }
      sendError(msg || "Unhandled promise rejection", src, ln);
    } catch (_) {}
  });

  // Core Web Vitals (LCP, CLS, INP, TTFB, FCP) + Performance & 404 Resource Diagnostics
  try {
    if (typeof PerformanceObserver !== "undefined") {
      var lcpVal = 0, clsVal = 0, inpVal = 0, fcpVal = 0;
      var obs = function (tp, fn, extra) {
        try {
          var cfg = { type: tp, buffered: true };
          if (extra) cfg.durationThreshold = extra;
          new PerformanceObserver(function (list) { fn(list.getEntries()); }).observe(cfg);
        } catch (_) {}
      };
      obs("largest-contentful-paint", function (es) { if (es.length) lcpVal = Math.round(es[es.length - 1].startTime); });
      obs("paint", function (es) { for (var i = 0; i < es.length; i++) if (es[i].name === "first-contentful-paint" && es[i].startTime > 0) fcpVal = Math.round(es[i].startTime); });
      obs("layout-shift", function (es) { es.forEach(function (en) { if (!en.hadRecentInput) clsVal += en.value || 0; }); });
      obs("event", function (es) { es.forEach(function (en) { if (en.duration && (en.interactionId || en.interactionId === undefined) && en.duration > inpVal) inpVal = Math.round(en.duration); }); }, 40);
      var loafOk = false;
      try {
        loafOk = !!(PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf("long-animation-frame") > -1);
      } catch (_) {}
      var navStart = 0;
      try {
        var navE0 = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (navE0 && navE0.startTime) navStart = navE0.startTime;
      } catch (_) {}
      function noteFreeze(ms, startTime, scripts) {
        var d = Math.round(ms || 0);
        if (!d) return;
        var sinceNav = Math.max(0, (startTime || 0) - navStart);
        var boot = sinceNav < 2500;
        if (d < (boot ? 600 : 350)) return;
        var culprit = "";
        try {
          var sc = scripts && scripts[0];
          if (sc && sc.sourceURL) culprit = sanitizeResourceUrl(sc.sourceURL);
        } catch (_) {}
        var detail = (boot ? "boot \u00b7 " : "") + "main-thread" + (culprit ? " \u00b7 " + culprit : "");
        if (emitDiagnostic("ui_freeze", "perf", L.pathname || "/", {
          sourceFile: culprit || undefined, metricMs: d, detail: detail,
          diagnosis: "Main thread froze " + d + "ms" + (boot ? " during page boot" : " (causes laggy scroll/taps)"),
        })) setSS(frzKey, ++freezeCount);
      }
      obs(loafOk ? "long-animation-frame" : "longtask", function (es) {
        if (D.visibilityState !== "visible") return;
        for (var i = 0; i < es.length && freezeCount < 2 && diagCount < 8; i++) {
          var en = es[i];
          var ms = loafOk ? (typeof en.blockingDuration === "number" ? en.blockingDuration : 0) : (en.duration || 0);
          noteFreeze(ms, en.startTime, en.scripts);
          if (freezeCount >= 2 || diagCount >= 8) break;
        }
      });
      obs("resource", function (es) {
        if (D.visibilityState !== "visible") return;
        var conn = "";
        try { conn = String((N.connection && N.connection.effectiveType) || "").toLowerCase(); } catch (_) {}
        if (conn === "2g" || conn === "slow-2g") return;
        for (var i = 0; i < es.length && diagCount < 8; i++) {
          var en = es[i], d = Math.round(en.duration || 0), nm = en.name || "";
          if (!nm || isPulseUrl(nm) || isIgnoredNoiseUrl(nm)) continue;
          var rs = typeof en.responseStatus === "number" ? en.responseStatus : 0;
          if (rs >= 400) {
            var bu = sanitizeResourceUrl(nm), it = String(en.initiatorType || "").toLowerCase();
            if (bu) {
              var bKind = it === "img" || it === "image" ? "broken_image" : (it === "fetch" || it === "xmlhttprequest") ? "api_error" : "broken_asset";
              emitDiagnostic(bKind, "critical", bKind === "api_error" ? bu + "|" + rs : bu, {
                resourceUrl: bu, statusCode: rs, metricMs: d,
                detail: "HTTP " + rs + (it ? " (" + it + ")" : ""),
                diagnosis: (bKind === "broken_image" ? "Image" : bKind === "api_error" ? "API request" : "Asset") + " returned HTTP " + rs,
              });
            }
            continue;
          }
          if (slowCount >= 2 || d <= 3500 || /^(video|audio|media|beacon)$/i.test(en.initiatorType || "") || /\.(mp4|webm|ogg|mov|m3u8|mp3|wav|m4a|flac)(\?|#|$)/i.test(nm)) continue;
          var tx = typeof en.transferSize === "number" && isFinite(en.transferSize) && en.transferSize > 0 ? en.transferSize : 0;
          var wait = typeof en.responseStart === "number" && typeof en.requestStart === "number" && en.responseStart > en.requestStart ? en.responseStart - en.requestStart : 0;
          if (tx > 0 && tx < 45000 && wait < 1200) continue;
          if (!(tx >= 45000 || tx === 0 || wait >= 1200)) continue;
          var u = sanitizeResourceUrl(nm), sec = (d / 1000).toFixed(1);
          var bits = [sec + "s"];
          if (tx >= 45000) bits.push(Math.round(tx / 1024) + " KB");
          else if (tx === 0) bits.push("cross-origin");
          if (wait >= 1200) bits.push("server " + (wait / 1000).toFixed(1) + "s");
          if (conn) bits.push(conn);
          if (u && emitDiagnostic("slow_resource", "perf", u, {
            resourceUrl: u, metricMs: d, detail: bits.join(" \u00b7 "),
            diagnosis: "Slow asset took " + sec + "s to load (" + (tx >= 45000 ? Math.round(tx / 1024) + " KB" : tx === 0 ? "cross-origin" : "slow server") + ")",
          })) setSS(slwKey, ++slowCount);
        }
      });

      var sentVitals = false;
      flushVitalsFn = function () {
        if (sentVitals) return;
        sentVitals = true;
        if (!fcpVal && performance.getEntriesByName) {
          var fcpE = performance.getEntriesByName("first-contentful-paint")[0];
          if (fcpE && fcpE.startTime > 0) fcpVal = Math.round(fcpE.startTime);
        }
        if (lcpVal > 0 && lcpVal < 60000) push({ type: "vital", vitalName: "LCP", vitalValue: lcpVal });
        if (fcpVal > 0 && fcpVal < 60000) push({ type: "vital", vitalName: "FCP", vitalValue: fcpVal });
        if (clsVal >= 0 && clsVal < 10) push({ type: "vital", vitalName: "CLS", vitalValue: Math.round(clsVal * 1000) / 1000 });
        if (inpVal > 0 && inpVal < 60000) push({ type: "vital", vitalName: "INP", vitalValue: inpVal });
        var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (nav && nav.responseStart > 0 && nav.responseStart < 30000) push({ type: "vital", vitalName: "TTFB", vitalValue: Math.round(nav.responseStart) });
        flush();
      };
    }
  } catch (_) {}

  // SPA navigation hook
  var origPush = history.pushState;
  if (origPush) history.pushState = function () { var r = origPush.apply(this, arguments); setTimeout(trackPage, 0); return r; };
  var origReplace = history.replaceState;
  if (origReplace) history.replaceState = function () { var r = origReplace.apply(this, arguments); setTimeout(queueUrlSearch, 0); return r; };
  on(W, "popstate", function () { setTimeout(trackPage, 0); }, { passive: true });

  // Public helpers
  W.nexusPulse = function (goalName, label) {
    push({ type: "goal", goalName: String(goalName || "goal").slice(0, 64), label: label ? String(label).slice(0, 64) : undefined });
  };
  var lastThemeKey = "";
  (function () { var t0 = detectThemeState(); lastThemeKey = t0.pref + ":" + t0.resolved; })();
  function trackTheme(pref, resolved) {
    var p = String(pref || "").toLowerCase().trim();
    p = p === "dark" ? "dark" : p === "light" ? "light" : "auto";
    var r = String(resolved || "").toLowerCase().trim();
    if (r !== "dark" && r !== "light") r = detectThemeState().resolved;
    var key = p + ":" + r;
    if (key === lastThemeKey) return false;
    lastThemeKey = key;
    push({ type: "click", goalName: "theme_mode", section: "theme", label: key, colorScheme: r, themePref: p });
    flush();
    return true;
  }
  on(W, "nexus:theme", function (e) {
    var d = e && e.detail;
    if (d && typeof d === "object") trackTheme(d.pref || d.themePref || d.mode, d.resolved || d.colorScheme);
    else trackTheme(typeof d === "string" ? d : "", "");
  });
  W.nexusPulse = Object.assign(W.nexusPulse || {}, { trackTheme: trackTheme });
  W.nexusPulseSearch = function (query, resultsCount) {
    var q = scrubPii(query, 80);
    if (!q) return;
    var ev = { type: "search", query: q };
    if (typeof resultsCount === "number" && isFinite(resultsCount) && resultsCount >= 0) ev.resultsCount = Math.round(resultsCount);
    push(ev);
  };
  W.nexusPulseError = function (message, sourceFile, line) {
    sendError(message, sourceFile || L.pathname, line || 0);
  };

  function normAnchor(s) {
    return String(s || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  }
  function sibIndex(el) {
    var i = 1, s = el.previousElementSibling;
    while (s) { if (s.tagName === el.tagName) i++; s = s.previousElementSibling; }
    return i;
  }
  function anchorKey(el) {
    if (!el || !el.closest) return "page";
    var node = el;
    while (node && node.nodeType === 1) {
      var tag = (node.tagName || "").toLowerCase();
      if (tag === "body" || tag === "html") break;
      var dp = node.getAttribute ? node.getAttribute("data-pulse-section") : "";
      if (dp) { var dk = normAnchor(dp); if (dk) return tag + ":" + dk; }
      if (tag === "section" || tag === "article") {
        var id = normAnchor(node.id);
        if (id) return tag + "#" + id;
        if (node.parentElement && (node.parentElement.tagName || "").toLowerCase() === "main") return "main>" + tag + ":" + sibIndex(node);
        return tag + ":" + sibIndex(node);
      }
      if (tag === "header" || tag === "footer" || tag === "nav") {
        var hid = normAnchor(node.id);
        return tag + (hid ? "#" + hid : "");
      }
      if (node.parentElement && (node.parentElement.tagName || "").toLowerCase() === "main") {
        var mid = normAnchor(node.id);
        if (mid) return "main>#" + mid;
      }
      node = node.parentElement;
    }
    return "page";
  }
  function lensPushEvent(ev) {
    if (!ev || typeof ev !== "object" || typeof ev.type !== "string" || !ev.type) return false;
    var out = {};
    for (var k in ev) if (Object.prototype.hasOwnProperty.call(ev, k)) out[k] = ev[k];
    out.type = out.type.slice(0, 40);
    push(out);
    return true;
  }
  W.__npLensBridge = {
    pushEvent: lensPushEvent,
    getPath: function () { return normPath(L.pathname || "/"); },
    getViewport: function () {
      return { w: W.innerWidth || 0, h: W.innerHeight || 0, sy: W.scrollY || 0, sp: scrollPct() };
    },
    getAnchor: function (el) { return anchorKey(typeof el === "string" ? (D.querySelector ? D.querySelector(el) : null) : el); }
  };

  if (ga(script, "data-lens").trim().toLowerCase() !== "off") {
    setTimeout(function () {
      var addLens = function () {
        try {
          var ls = D.createElement("script");
          ls.async = true;
          ls.src = new URL("/lens.js", script.src).toString();
          (D.head || D.documentElement).appendChild(ls);
        } catch (_) {}
      };
      if (typeof W.requestIdleCallback === "function") W.requestIdleCallback(addLens, { timeout: 2500 });
      else addLens();
    }, 1200);
  }

  trackPage();
})();
