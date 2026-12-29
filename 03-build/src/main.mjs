// Ephemeral Chat v3+v4 unified application. Wires WebCrypto E2EE, WebRTC transport,
// SAS verification, relay signaling, invite fragments, chunked E2EE file/photo transfer,
// voice notes, burn-after-read TTL, bulletproof Comet/Safari copy, and mobile live chat.
import {
  TE, TD, Z32, concat, b64u, ub64u, sha256, hkdf, hkdfKey, genKeyPair, pickSuite,
  deriveShared, roomKeymat, hmac
} from '../crypto/core.mjs';
import { sasFrom, groupSas } from '../crypto/sas.mjs';
import {
  sealEnvelope, openEnvelope, buildKeyFragment, parseKeyFragment,
  buildSlotFragment, parseSlotFragment
} from '../crypto/fragment.mjs';
import { putOffer, getOffer, putAnswer, getAnswer, burnRoom } from '../signal/relay.mjs';
import { qrEncode, qrDraw } from './qr.mjs';
import { $, toast, randHex, isCamoActive, setCamo, toggleCamo, getQrPalette } from './ui/shell.mjs';
import { checkForUpdate, downloadVerified } from '../update.mjs';

// Filled in by build-v3.mjs.
const APP_VERSION = '__APP_VERSION__';
const APP_COMMIT = '__APP_COMMIT__';
const APP_BUILD_SHA256 = '__APP_BUILD_SHA256__';
const LAUNCHER_RAW = 'https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/main/';
const DEFAULT_RELAY_URL = 'https://ephemeral-relay.aleksbusiness1.workers.dev';

const VPS_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PEER_CFG = { iceCandidatePoolSize: 2 };
const CHUNK_SIZE = 16 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const DC_MAX_BUFFERED = 256 * 1024;
const DC_LOW_THRESHOLD = 64 * 1024;

// ---- session state ----
let phase = 'forge';
let role = 'offer';           // 'offer' host, 'join' peer
let pc = null;
let dc = null;
let sid = '';
let myEph = null;
let myStat = null;
let suite = '';
let rk = null;
let ckS = null;
let ckR = null;
let nS = 0;
let nR = 0;
let sendDir = 0;
let recvDir = 1;
let sasText = '';
let localConfirmed = false;
let peerConfirmed = false;
let sasOkSent = false;
let unlocked = false;
let pendingFrames = [];
let relayUrl = '';
let relaySlot = '';
let relayWrapBytes = null;
let relayClean = '';
let relayToken = '';
let pollTimer = 0;
let lastOfferCode = '';
let lastAnswerCode = '';
let lastDirectLink = '';
let ended = false;
let v3SendChain = Promise.resolve();

// ---- unified live room state (shared by v3 Direct Code & v4 Relay) ----
let v4Transport = null; // { mode: 'v4', sendObj, lock, nuke, getShareInfo, onTyping }
let liveLocked = false;
let liveNuked = false;
let activeTtl = 0;
let peerOnline = false;
let peerTyping = false;
let transportLabel = 'Idle';
let peerTypingClearTimer = 0;
let localTypingTimer = 0;
let lastLocalTypingSent = 0;
const pendingTransfers = new Map();
let sessionObjectUrls = [];
const activeBurnTimers = new Set();

// ---- replies, reactions & emoji picker state ----
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '👀'];
const MORE_EMOJIS = ['🎉', '🙌', '🤝', '💯', '✨', '😎', '🤔', '😢', '👏', '🙏', '⚡', '🔒'];
const COMPOSER_EMOJIS = [
  '👍', '❤️', '😂', '🔥', '👀', '✨', '😊', '😎',
  '🙌', '🤝', '💯', '🎉', '🤔', '😢', '👏', '🙏',
  '😉', '😍', '🥳', '😅', '🤯', '😴', '🫡', '🫶',
  '⚡', '🔒', '🛡️', '✅', '🚀', '💬', '📎', '👋'
];
const msgIndex = new Map();
let pendingReply = null;
let openQuickBarEl = null;
let safetyVerified = false;

// ---- voice recorder state ----
let voiceRecording = false;
let voiceStream = null;
let voiceRecorder = null;
let voiceRecChunks = [];
let voiceMime = '';
let voiceStartedAt = 0;
let voiceTimerId = 0;
let voiceAudioCtx = null;
let voiceSourceNode = null;
let voiceProcNode = null;
let voicePcmChunks = [];
let voiceSampleRate = 16000;

// ---- dom refs (filled in boot) ----
const el = {};
function cacheEls() {
  const ids = [
    'stageForge', 'stageVerify', 'stageLive', 'sasGrid', 'sasState', 'sasMatch', 'sasMismatch', 'copySas',
    'verifyReplyBox', 'verifyReplyOut', 'copyVerifyReply', 'shareVerifyReply',
    'chatLog', 'chatInput', 'chatSend', 'offerOut', 'offerState', 'answerIn', 'hostState',
    'connectBtn', 'offerIn', 'joinState', 'replyBtn', 'answerOut', 'copyReply', 'copyOffer',
    'shareOffer', 'shareReply', 'createInviteBtn', 'directLink', 'copyDirectLink', 'shareDirectLink', 'directLinkRow',
    'relayUrl', 'relayCreate', 'relayRoomCode', 'relayCopyCode', 'relayShareCode', 'relayInviteLink', 'relayCopyLink', 'relayShareLink',
    'relayHostOut', 'relayHostState', 'relayRoomIn', 'relayJoin', 'relayJoinState', 'relayQr', 'relayQrWrap', 'btnToggleRelayQr',
    'btnShowManualCode', 'btnShowManualCodeJoin', 'btnBackToLink',
    'btnDrawer', 'btnCloseDrawer', 'drawer', 'scrim', 'btnLock', 'btnBurn', 'btnPanic', 'drawerSuite', 'toast',
    'btnCamo', 'btnDrawerCamo', 'btnCamoResume', 'btnCamoWipe', 'themePopover', 'btnTheme',
    'drawerRelayUrl', 'btnApplyRelay', 'btnClearRelay', 'drawerRelayState', 'buildShaStamp', 'btnCopyBuildSha',
    'btnUpdate', 'updateState', 'updateResult', 'btnUpdateGet', 'updateCmd', 'updateCmdCopy',
    'v4LiveBar', 'v4PresenceDot', 'v4PresenceText', 'v4TransportTag',
    'v4VerifyPill', 'v4VerifyLabel', 'safetyModal', 'safetyModalTitle', 'safetyModalDesc', 'safetySasGrid', 'safetyCopyBtn', 'safetyConfirmBtn', 'safetyCloseBtn',
    'v4ToolsToggle', 'v4TtlPill', 'v4ToolsTray', 'v4TtlSelect',
    'v4QrBtn', 'v4QrBtnInline', 'v4LockBtn', 'v4LockBtnInline', 'v4NukeBtn',
    'v4NukeBanner', 'v4NukeText', 'v4NewRoomBtn',
    'v4FileBtn', 'v4FileInput', 'v4VoiceBtn', 'v4FileProgress',
    'liveTransferBar', 'liveTransferFill', 'liveVoiceBar', 'voiceRecTimer', 'voiceCancelBtn', 'voiceSendBtn',
    'replyComposeBar', 'replyComposeWho', 'replyComposeText', 'replyCancelBtn',
    'emojiPickerBar', 'btnEmojiPicker',
    'v4DropOverlay', 'v4QrModal', 'v4QrTitle', 'v4QrDesc', 'v4TransferQr', 'v4TransferLink', 'v4QrCopy', 'v4QrShare', 'v4QrClose'
  ];
  for (const id of ids) el[id] = $(id);
}

// ---- visualViewport live shell lock ----
function syncVisualViewport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const vv = window.visualViewport;
  const vh = vv ? Math.round(vv.height) : window.innerHeight;
  const vtop = vv ? Math.round(vv.offsetTop) : 0;
  if (vh > 100) {
    document.documentElement.style.setProperty('--app-vh', vh + 'px');
    document.documentElement.style.setProperty('--app-vtop', vtop + 'px');
  }
  if (phase === 'live') {
    if (window.scrollY !== 0) {
      try { window.scrollTo(0, 0); } catch (_) {}
    }
    const log = el.chatLog;
    if (log && log.scrollHeight - log.scrollTop - log.clientHeight < 140) {
      log.scrollTop = log.scrollHeight;
    }
  }
}

// ---- stage machine ----
function setPhase(p) {
  phase = p;
  document.documentElement.dataset.phase = p;
  document.body.classList.toggle('phase-live', p === 'live');
  const map = { forge: 'stageForge', verify: 'stageVerify', live: 'stageLive' };
  for (const key of Object.keys(map)) {
    const sec = el[map[key]];
    if (sec) sec.hidden = key !== p;
  }
  if (p === 'verify' || p === 'live') {
    if (el.btnLock) el.btnLock.disabled = false;
    if (el.btnBurn) el.btnBurn.disabled = false;
  }
  const order = ['forge', 'verify', 'live'];
  const idx = order.indexOf(p);
  document.querySelectorAll('.stage-dot').forEach((d, i) => {
    d.classList.toggle('on', i === idx);
    d.classList.toggle('done', i < idx);
  });
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    try { window.scrollTo(0, 0); } catch (_) {}
  }
  syncVisualViewport();
  updateLiveChrome();
}

function isLiveReady() {
  if (liveLocked || liveNuked) return false;
  if (v4Transport) return true;
  return Boolean(dc && dc.readyState === 'open' && ckS);
}

function updateSafetyPill() {
  if (!el.v4VerifyPill || !el.v4VerifyLabel) return;
  if (!sasText || liveNuked) {
    el.v4VerifyPill.hidden = true;
    return;
  }
  const shortCode = sasText.slice(0, 5);
  el.v4VerifyPill.hidden = false;
  el.v4VerifyPill.classList.toggle('verified', safetyVerified);
  el.v4VerifyLabel.textContent = safetyVerified ? 'Verified' : ('Unverified · ' + shortCode);
}

function updateLiveChrome() {
  const ready = isLiveReady();
  const disabled = !ready;
  if (el.chatInput) el.chatInput.disabled = disabled;
  if (el.chatSend) el.chatSend.disabled = disabled;
  if (el.v4FileBtn) el.v4FileBtn.disabled = disabled;
  if (el.v4VoiceBtn) el.v4VoiceBtn.disabled = disabled;
  if (el.btnEmojiPicker) el.btnEmojiPicker.disabled = disabled;
  if (el.v4PresenceDot) {
    el.v4PresenceDot.classList.toggle('offline', !peerOnline || liveNuked);
    el.v4PresenceDot.classList.toggle('typing', peerTyping && !liveLocked && !liveNuked);
  }
  if (el.v4PresenceText) {
    if (liveNuked) el.v4PresenceText.textContent = 'Room burned';
    else if (liveLocked) el.v4PresenceText.textContent = 'Room locked';
    else if (peerTyping) el.v4PresenceText.textContent = 'Peer typing...';
    else if (peerOnline) el.v4PresenceText.textContent = 'Peer online';
    else el.v4PresenceText.textContent = 'Waiting for peer';
  }
  if (el.v4TransportTag) {
    if (liveNuked) el.v4TransportTag.textContent = 'Wiped';
    else el.v4TransportTag.textContent = transportLabel || (v4Transport ? 'E2EE Relay' : 'P2P Direct');
  }
  if (el.v4TtlPill) {
    if (activeTtl > 0) {
      el.v4TtlPill.textContent = activeTtl >= 60 ? (activeTtl / 60) + 'm' : activeTtl + 's';
      el.v4TtlPill.hidden = false;
    } else {
      el.v4TtlPill.hidden = true;
    }
  }
  if (el.v4NukeBanner) el.v4NukeBanner.hidden = !liveNuked;
  updateSafetyPill();
}

// ---- crypto helpers ----
async function initKeys(prefer) {
  suite = prefer || (await pickSuite());
  if (suite !== 'P-256') {
    try {
      myEph = await genKeyPair('X25519');
      myStat = await genKeyPair('X25519');
      suite = 'X25519';
    } catch (_) {
      suite = 'P-256';
    }
  }
  if (suite === 'P-256') {
    myEph = await genKeyPair('P-256');
    myStat = await genKeyPair('P-256');
  }
  return { eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite };
}

function fpOf(sdp) {
  const m = /a=fingerprint:sha-256\s+([0-9A-Fa-f:]+)/.exec(String(sdp || ''));
  return m ? m[1].replace(/:/g, '').toLowerCase() : '';
}

async function deriveKeys(r, env) {
  const ephPeer = ub64u(env.eph);
  const statPeer = ub64u(env.stat);
  let d1, d2, d3;
  if (r === 'offer') {
    d1 = await deriveShared(myEph.priv, ephPeer, suite);
    d2 = await deriveShared(myEph.priv, statPeer, suite);
    d3 = await deriveShared(myStat.priv, ephPeer, suite);
  } else {
    d1 = await deriveShared(myEph.priv, ephPeer, suite);
    d2 = await deriveShared(myStat.priv, ephPeer, suite);
    d3 = await deriveShared(myEph.priv, statPeer, suite);
  }
  if (env.suite && env.suite !== suite) throw new Error('Incompatible cipher suite');
  const fps = [String(env.fpSelf || '').toLowerCase(), String(env.fpPeer || '').toLowerCase()].sort();
  const ephs = [b64u(myEph.pub), env.eph].sort();
  const stats = [b64u(myStat.pub), env.stat].sort();
  const th = await sha256(concat(
    TE.encode('eph-v3-transcript'),
    TE.encode(fps[0]), TE.encode(fps[1]),
    TE.encode(ephs[0]), TE.encode(ephs[1]),
    TE.encode(stats[0]), TE.encode(stats[1]),
    TE.encode(suite)
  ));
  sasText = await sasFrom(th);
  rk = await hkdf(concat(d1, d2, d3), Z32, TE.encode('eph-v3-root'), 32);
  d1.fill(0); d2.fill(0); d3.fill(0);
  const o2j = await hkdf(TE.encode('eph-v3-chain'), rk, TE.encode('o2j'), 32);
  const j2o = await hkdf(TE.encode('eph-v3-chain'), rk, TE.encode('j2o'), 32);
  if (r === 'offer') { ckS = o2j; ckR = j2o; } else { ckS = j2o; ckR = o2j; }
  sendDir = r === 'offer' ? 0 : 1;
  recvDir = 1 - sendDir;
  nS = 0; nR = 0;
  return sasText;
}

async function stepSend() {
  const mk = await hmac(ckS, Uint8Array.of(1));
  const next = await hmac(ckS, Uint8Array.of(2));
  ckS.fill(0);
  ckS = next;
  return { mk, counter: nS++ };
}

function frameIv(counter, dir) {
  const b = new Uint8Array(12);
  b[0] = dir;
  new DataView(b.buffer).setBigUint64(4, BigInt(counter));
  return b;
}

// ---- codes ----
function packCode(env) {
  return 'E3.1.' + b64u(TE.encode(JSON.stringify(env)));
}

function unpackCode(text) {
  let t = String(text || '').trim();
  t = t.replace(/^```[a-z0-9]*\s*/i, '').replace(/\s*```$/i, '').replace(/[`'"]/g, '').replace(/\s+/g, '');
  const parts = t.split('.');
  if (parts.length !== 3 || parts[0] !== 'E3' || parts[1] !== '1') throw new Error('That is not a v3 code');
  let env;
  try { env = JSON.parse(TD.decode(ub64u(parts[2]))); } catch (_) { throw new Error('That code is damaged'); }
  if (!env || env.v !== 3) throw new Error('That code is from a different version');
  return env;
}

// ---- webrtc ----
function newPeer() {
  return new RTCPeerConnection(PEER_CFG);
}

function iceDone(p) {
  return new Promise((resolve) => {
    if (p.iceGatheringState === 'complete') return resolve();
    const to = setTimeout(done, 2500);
    function done() { p.removeEventListener('icegatheringstatechange', check); clearTimeout(to); resolve(); }
    function check() { if (p.iceGatheringState === 'complete') done(); }
    p.addEventListener('icegatheringstatechange', check);
  });
}

async function waitChannelDrain(channel) {
  if (!channel || channel.readyState !== 'open') return;
  if (channel.bufferedAmount <= DC_MAX_BUFFERED) return;
  try { channel.bufferedAmountLowThreshold = DC_LOW_THRESHOLD; } catch (_) {}
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      channel.removeEventListener('bufferedamountlow', finish);
      clearInterval(poll);
      resolve();
    };
    channel.addEventListener('bufferedamountlow', finish);
    const poll = setInterval(() => {
      if (!channel || channel.readyState !== 'open' || channel.bufferedAmount <= DC_LOW_THRESHOLD) finish();
    }, 20);
  });
}

function bindChannel(ch) {
  dc = ch;
  ch.onopen = () => {
    peerOnline = true;
    transportLabel = 'P2P Direct';
    if (ckS && !liveLocked && !liveNuked) {
      unlocked = true;
      setPhase('live');
      addSys('Encrypted P2P channel active. Tap the shield badge to compare safety digits.');
      for (const t of pendingFrames) addBubble({ mine: false, kind: 'text', text: t, ttlSec: 0 });
      pendingFrames = [];
    } else {
      addSys('P2P channel open.');
    }
    if (localConfirmed && !sasOkSent) {
      sasOkSent = true;
      sendMsg({ t: 'sas-ok' }).catch(() => { sasOkSent = false; });
    }
    updateLiveChrome();
    if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
  };
  ch.onmessage = (ev) => onFrame(ev.data);
  ch.onclose = () => {
    peerOnline = false;
    peerTyping = false;
    if (!ended && !liveNuked) addSys('Connection closed.');
    updateLiveChrome();
  };
}

async function onFrame(data) {
  let f;
  try {
    const o = JSON.parse(data);
    if (!o || o.t !== 'f' || typeof o.iv !== 'string' || typeof o.ct !== 'string' || typeof o.c !== 'number') return;
    f = o;
  } catch (_) { return; }
  if (!ckR || f.c !== nR) {
    addSys('A frame failed sequence check.');
    return;
  }
  let mk;
  let next;
  try {
    mk = await hmac(ckR, Uint8Array.of(1));
    const key = await hkdfKey(mk, Z32, TE.encode('eph-v3-aead'));
    const iv = ub64u(f.iv);
    const aad = TE.encode('eph-v3|' + recvDir + '|' + nR);
    const plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad }, key, ub64u(f.ct)
    ));
    next = await hmac(ckR, Uint8Array.of(2));
    ckR.fill(0);
    ckR = next;
    nR++;
    const obj = JSON.parse(TD.decode(plain));
    mk.fill(0);
    handleObj(obj);
  } catch (_) {
    if (mk) mk.fill(0);
    if (next) next.fill(0);
    addSys('A frame failed to authenticate.');
  }
}

function handleObj(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (obj.t === 'sas-ok') {
    peerConfirmed = true;
    if (safetyVerified) toast('Both sides verified the safety number.');
    maybeUnlock();
    return;
  }
  handleLiveObj(obj, null);
}

function sendMsg(obj) {
  const task = v3SendChain.then(async () => {
    if (!dc || dc.readyState !== 'open') throw new Error('Not connected');
    await waitChannelDrain(dc);
    const plain = TE.encode(JSON.stringify(obj));
    const step = await stepSend();
    const key = await hkdfKey(step.mk, Z32, TE.encode('eph-v3-aead'));
    const iv = frameIv(step.counter, sendDir);
    const aad = TE.encode('eph-v3|' + sendDir + '|' + step.counter);
    const ct = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad }, key, plain
    ));
    dc.send(JSON.stringify({ t: 'f', c: step.counter, iv: b64u(iv), ct: b64u(ct) }));
    step.mk.fill(0);
    return { seq: step.counter, crcHex: '' };
  });
  v3SendChain = task.catch(() => {});
  return task;
}

async function sendLiveObj(obj, frameType, ttlSec) {
  if (v4Transport) {
    return v4Transport.sendObj(obj, frameType || 1, ttlSec || 0);
  }
  return sendMsg(obj);
}

// ---- formatting & burn timers ----
function fmtBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(2) + ' MB';
}

function fmtDur(ms) {
  const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function trackObjectUrl(url) {
  sessionObjectUrls.push(url);
  return url;
}

function scheduleBurn(div, ttlSec, labelEl, rawBufferRef, urlToRevoke) {
  if (!ttlSec || ttlSec <= 0) return;
  let rem = ttlSec;
  if (labelEl) labelEl.textContent = rem + 's';
  const id = setInterval(() => {
    rem -= 1;
    if (rem <= 0) {
      clearInterval(id);
      activeBurnTimers.delete(id);
      try { if (rawBufferRef && rawBufferRef.fill) rawBufferRef.fill(0); } catch (_) {}
      if (urlToRevoke) { try { URL.revokeObjectURL(urlToRevoke); } catch (_) {} }
      div.textContent = '[burned after ' + ttlSec + 's]';
      div.classList.add('v4-msg-burned');
      div.dataset.burned = 'true';
    } else if (labelEl) {
      labelEl.textContent = rem + 's';
    }
  }, 1000);
  activeBurnTimers.add(id);
}

function showTransferProgress(label, pct) {
  if (!el.liveTransferBar) return;
  if (!label) {
    el.liveTransferBar.hidden = true;
    if (el.v4FileProgress) el.v4FileProgress.textContent = '';
    if (el.liveTransferFill) el.liveTransferFill.style.width = '0%';
    return;
  }
  el.liveTransferBar.hidden = false;
  if (el.v4FileProgress) el.v4FileProgress.textContent = label;
  if (el.liveTransferFill) el.liveTransferFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
}

// ---- rendering, replies, reactions & emoji picker ----
function closeQuickBar() {
  if (openQuickBarEl) {
    openQuickBarEl.hidden = true;
    const more = openQuickBarEl.parentElement && openQuickBarEl.parentElement.querySelector('.quick-more-strip');
    if (more) more.hidden = true;
    openQuickBarEl = null;
  }
}

function setPendingReply(target) {
  if (!target || !target.id) {
    pendingReply = null;
    if (el.replyComposeBar) el.replyComposeBar.hidden = true;
    return;
  }
  pendingReply = {
    id: target.id,
    who: target.who || 'Peer',
    text: String(target.text || '').slice(0, 80)
  };
  if (el.replyComposeWho) el.replyComposeWho.textContent = 'Replying to ' + pendingReply.who;
  if (el.replyComposeText) el.replyComposeText.textContent = pendingReply.text;
  if (el.replyComposeBar) el.replyComposeBar.hidden = false;
  closeQuickBar();
  if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
}

function applyReaction(targetId, emoji, actor) {
  const entry = msgIndex.get(targetId);
  if (!entry || !emoji) return;
  let set = entry.reactions.get(emoji);
  if (!set) {
    set = new Set();
    entry.reactions.set(emoji, set);
  }
  if (actor.on === false) set.delete(actor.who);
  else if (actor.on === true) set.add(actor.who);
  else {
    if (set.has(actor.who)) set.delete(actor.who);
    else set.add(actor.who);
  }
  if (set.size === 0) entry.reactions.delete(emoji);
  renderReactions(targetId);
}

function toggleMyReaction(targetId, emoji) {
  const entry = msgIndex.get(targetId);
  if (!entry || !isLiveReady()) return;
  const set = entry.reactions.get(emoji);
  const nextOn = !(set && set.has('me'));
  applyReaction(targetId, emoji, { who: 'me', on: nextOn });
  sendLiveObj({ t: 'react', targetId, emoji, on: nextOn }, 1, 0).catch(() => {
    toast('Could not send reaction');
  });
  closeQuickBar();
}

function renderReactions(targetId) {
  const entry = msgIndex.get(targetId);
  if (!entry || !entry.reactRow) return;
  entry.reactRow.textContent = '';
  for (const [emoji, actors] of entry.reactions.entries()) {
    if (actors.size === 0) continue;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'react-pill' + (actors.has('me') ? ' is-mine' : '');
    pill.textContent = emoji + ' ' + actors.size;
    pill.setAttribute('aria-label', emoji + ' ' + actors.size + ' reaction' + (actors.size === 1 ? '' : 's'));
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMyReaction(targetId, emoji);
    });
    entry.reactRow.appendChild(pill);
  }
}

function jumpToMessage(targetId) {
  const entry = msgIndex.get(targetId);
  if (!entry || !entry.bubble) return;
  entry.bubble.scrollIntoView({ behavior: 'smooth', block: 'center' });
  entry.bubble.classList.remove('msg-highlight');
  void entry.bubble.offsetWidth;
  entry.bubble.classList.add('msg-highlight');
  setTimeout(() => entry.bubble.classList.remove('msg-highlight'), 1400);
}

function addSys(text) {
  if (!el.chatLog) return;
  const div = document.createElement('div');
  div.className = 'msg sys';
  div.textContent = String(text);
  el.chatLog.appendChild(div);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

function addBubble(opts) {
  if (!el.chatLog) return;
  const msgId = opts.id || ('m' + randHex(4));
  const snippet = opts.kind === 'voice'
    ? ('Voice note (' + fmtDur(opts.durationMs || 1000) + ')')
    : (opts.kind === 'file' ? (opts.fileName || 'Encrypted file') : String(opts.text || '').slice(0, 80));
  const whoLabel = opts.mine ? 'You' : 'Peer';

  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap' + (opts.mine ? ' me' : '');
  wrap.dataset.msgId = msgId;

  const div = document.createElement('div');
  div.className = 'msg' + (opts.mine ? ' me' : '');
  div.dataset.kind = opts.kind || 'text';
  div.dataset.msgId = msgId;
  if (opts.seq != null) div.dataset.seq = String(opts.seq);

  const meta = document.createElement('div');
  meta.className = 'v4-msg-meta';
  const who = document.createElement('span');
  who.textContent = (opts.mine ? 'YOU' : 'PEER') + (opts.crcHex ? '  CRC:' + opts.crcHex : '');
  meta.appendChild(who);

  const actHint = document.createElement('button');
  actHint.type = 'button';
  actHint.className = 'msg-act-hint';
  actHint.textContent = '⋯';
  actHint.setAttribute('aria-label', 'Reply or react');
  meta.appendChild(actHint);

  let ttlSpan = null;
  if (opts.ttlSec > 0) {
    ttlSpan = document.createElement('span');
    ttlSpan.className = 'v4-ttl-badge';
    ttlSpan.textContent = opts.ttlSec + 's';
    meta.appendChild(ttlSpan);
  }
  div.appendChild(meta);

  if (opts.replyTo && opts.replyTo.id) {
    const origEntry = msgIndex.get(opts.replyTo.id);
    const resolvedWho = origEntry ? origEntry.who : (opts.replyTo.who || 'Peer');
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'msg-reply-quote';
    const qWho = document.createElement('span');
    qWho.className = 'msg-reply-who';
    qWho.textContent = resolvedWho;
    const qText = document.createElement('span');
    qText.className = 'msg-reply-snippet';
    qText.textContent = String(opts.replyTo.text || '').slice(0, 80);
    quote.appendChild(qWho);
    quote.appendChild(qText);
    quote.addEventListener('click', (e) => {
      e.stopPropagation();
      jumpToMessage(opts.replyTo.id);
    });
    div.appendChild(quote);
  }

  let objUrl = '';
  if (opts.kind === 'voice') {
    const wrapCard = document.createElement('div');
    wrapCard.className = 'v4-voice-card';
    const head = document.createElement('div');
    head.className = 'v4-voice-head';
    const lbl = document.createElement('span');
    lbl.textContent = 'Voice note (' + fmtDur(opts.durationMs || 1000) + ')';
    const mime = opts.mime || 'audio/wav';
    const blob = new Blob([opts.bytes], { type: mime });
    objUrl = trackObjectUrl(URL.createObjectURL(blob));
    const saveLink = document.createElement('a');
    saveLink.className = 'v4-file-link';
    saveLink.href = objUrl;
    saveLink.download = opts.fileName || ('voice-note.' + extForAudioMime(mime));
    saveLink.textContent = 'Save';
    saveLink.addEventListener('click', (e) => e.stopPropagation());
    head.appendChild(lbl);
    head.appendChild(saveLink);
    wrapCard.appendChild(head);

    const audio = document.createElement('audio');
    audio.controls = true;
    audio.setAttribute('playsinline', '');
    audio.preload = 'metadata';
    audio.src = objUrl;
    audio.addEventListener('click', (e) => e.stopPropagation());
    wrapCard.appendChild(audio);
    div.appendChild(wrapCard);
    scheduleBurn(div, opts.ttlSec || 0, ttlSpan, opts.bytes, objUrl);
  } else if (opts.kind === 'file') {
    const card = document.createElement('div');
    card.className = 'v4-file-card';
    const mime = opts.mime || 'application/octet-stream';
    const blob = new Blob([opts.bytes], { type: mime });
    objUrl = trackObjectUrl(URL.createObjectURL(blob));
    const isSafeImage = /^image\/(png|jpeg|jpg|webp|gif|avif|bmp)$/i.test(mime);
    if (isSafeImage) {
      const img = document.createElement('img');
      img.className = 'chat-img-preview';
      img.src = objUrl;
      img.alt = opts.fileName || 'Encrypted image';
      img.loading = 'lazy';
      card.appendChild(img);
    }
    const row = document.createElement('div');
    row.className = 'v4-file-row';
    const info = document.createElement('span');
    info.className = 'v4-file-info';
    info.textContent = (opts.fileName || 'file') + ' (' + fmtBytes(opts.bytes.length) + ')';
    const a = document.createElement('a');
    a.className = 'v4-file-link';
    a.href = objUrl;
    a.download = opts.fileName || 'file.bin';
    a.textContent = 'Save';
    a.addEventListener('click', (e) => e.stopPropagation());
    row.appendChild(info);
    row.appendChild(a);
    card.appendChild(row);
    div.appendChild(card);
    scheduleBurn(div, opts.ttlSec || 0, ttlSpan, opts.bytes, objUrl);
  } else {
    const body = document.createElement('div');
    body.className = 'v4-msg-body';
    body.textContent = String(opts.text || '');
    div.appendChild(body);
    scheduleBurn(div, opts.ttlSec || 0, ttlSpan, null, '');
  }

  const reactRow = document.createElement('div');
  reactRow.className = 'msg-reactions';

  const quickBar = document.createElement('div');
  quickBar.className = 'msg-quick-bar';
  quickBar.hidden = true;

  const replyBtn = document.createElement('button');
  replyBtn.type = 'button';
  replyBtn.className = 'quick-reply-btn';
  replyBtn.textContent = 'Reply';
  replyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPendingReply({ id: msgId, who: whoLabel, text: snippet });
  });
  quickBar.appendChild(replyBtn);

  for (const em of QUICK_EMOJIS) {
    const eb = document.createElement('button');
    eb.type = 'button';
    eb.className = 'quick-emoji-btn';
    eb.textContent = em;
    eb.setAttribute('aria-label', 'React with ' + em);
    eb.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMyReaction(msgId, em);
    });
    quickBar.appendChild(eb);
  }

  const moreStrip = document.createElement('div');
  moreStrip.className = 'quick-more-strip';
  moreStrip.hidden = true;
  for (const em of MORE_EMOJIS) {
    const mb = document.createElement('button');
    mb.type = 'button';
    mb.className = 'quick-emoji-btn';
    mb.textContent = em;
    mb.setAttribute('aria-label', 'React with ' + em);
    mb.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMyReaction(msgId, em);
    });
    moreStrip.appendChild(mb);
  }

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'quick-emoji-btn';
  moreBtn.textContent = '+';
  moreBtn.setAttribute('aria-label', 'More emojis');
  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    moreStrip.hidden = !moreStrip.hidden;
  });
  quickBar.appendChild(moreBtn);

  const toggleQuick = (e) => {
    if (div.dataset.burned === 'true') return;
    e.stopPropagation();
    const opening = quickBar.hidden;
    closeQuickBar();
    if (opening) {
      quickBar.hidden = false;
      openQuickBarEl = quickBar;
    }
  };
  actHint.addEventListener('click', toggleQuick);
  div.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('a, audio, .msg-reply-quote, .msg-act-hint')) return;
    toggleQuick(e);
  });

  wrap.appendChild(div);
  wrap.appendChild(reactRow);
  wrap.appendChild(quickBar);
  wrap.appendChild(moreStrip);

  msgIndex.set(msgId, { wrap, bubble: div, reactRow, who: whoLabel, text: snippet, reactions: new Map() });
  el.chatLog.appendChild(wrap);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

function handleLiveObj(obj, meta) {
  if (!obj || typeof obj !== 'object') return;
  const crcHex = (meta && meta.crcHex) || '';
  const seq = meta && meta.seq != null ? meta.seq : null;
  if (obj.t === 'msg') {
    peerTyping = false;
    updateLiveChrome();
    addBubble({
      id: obj.id || ('m' + randHex(4)),
      mine: false,
      kind: 'text',
      text: String(obj.text || ''),
      replyTo: obj.replyTo && obj.replyTo.id ? obj.replyTo : null,
      ttlSec: Number(obj.ttl || (meta && meta.ttlSec) || 0),
      seq,
      crcHex
    });
  } else if (obj.t === 'react') {
    if (obj.targetId && obj.emoji) {
      applyReaction(String(obj.targetId), String(obj.emoji), { who: 'peer', on: obj.on });
    }
  } else if (obj.t === 'sas-ok') {
    peerConfirmed = true;
    if (safetyVerified) toast('Both sides verified the safety number.');
  } else if (obj.t === 'typing') {
    peerTyping = Boolean(obj.on);
    clearTimeout(peerTypingClearTimer);
    if (peerTyping) {
      peerTypingClearTimer = setTimeout(() => {
        peerTyping = false;
        updateLiveChrome();
      }, 2800);
    }
    updateLiveChrome();
  } else if (obj.t === 'voice') {
    // Legacy single-frame voice support
    try {
      const bytes = ub64u(obj.data);
      addBubble({
        mine: false,
        kind: 'voice',
        bytes,
        mime: obj.mime || 'audio/wav',
        fileName: obj.name || ('voice-note.' + extForAudioMime(obj.mime || 'audio/wav')),
        durationMs: Number(obj.dur || 1000),
        ttlSec: Number(obj.ttl || 0),
        seq,
        crcHex
      });
    } catch (_) {
      addSys('Could not decode incoming voice note.');
    }
  } else if (obj.t === 'file-chunk') {
    try {
      const id = String(obj.id || '');
      const total = Math.max(1, Number(obj.total) || 1);
      const idx = Number(obj.idx) || 0;
      if (!id || idx < 0 || idx >= total) return;
      let entry = pendingTransfers.get(id);
      if (!entry) {
        entry = {
          msgId: obj.msgId ? String(obj.msgId) : ('m' + randHex(4)),
          kind: obj.kind === 'voice' ? 'voice' : 'file',
          name: String(obj.name || (obj.kind === 'voice' ? 'voice-note.webm' : 'file.bin')),
          mime: String(obj.mime || 'application/octet-stream'),
          dur: Number(obj.dur || 0),
          total,
          chunks: new Array(total),
          got: 0,
          ttl: Number(obj.ttl || 0)
        };
        pendingTransfers.set(id, entry);
      }
      if (!entry.chunks[idx]) {
        entry.chunks[idx] = ub64u(obj.data);
        entry.got += 1;
      }
      const pct = Math.round((entry.got / entry.total) * 100);
      if (entry.got < entry.total) {
        showTransferProgress('Receiving ' + entry.name + ' (' + pct + '%)', pct);
        return;
      }
      showTransferProgress('', 0);
      let totalLen = 0;
      for (const c of entry.chunks) totalLen += c.length;
      const merged = new Uint8Array(totalLen);
      let off = 0;
      for (const c of entry.chunks) { merged.set(c, off); off += c.length; }
      pendingTransfers.delete(id);
      if (entry.kind === 'voice') {
        addBubble({
          id: entry.msgId,
          mine: false,
          kind: 'voice',
          bytes: merged,
          mime: entry.mime,
          fileName: entry.name,
          durationMs: entry.dur || 1000,
          ttlSec: entry.ttl,
          seq,
          crcHex
        });
      } else {
        addBubble({
          id: entry.msgId,
          mine: false,
          kind: 'file',
          fileName: entry.name,
          mime: entry.mime,
          bytes: merged,
          ttlSec: entry.ttl,
          seq,
          crcHex
        });
      }
    } catch (_) {
      showTransferProgress('', 0);
      addSys('Failed to reassemble encrypted transfer.');
    }
  } else if (obj.t === 'lock') {
    applyLiveLock(false);
  } else if (obj.t === 'nuke') {
    applyLiveBurn('Peer burned the room', false);
  }
}

function renderSas() {
  el.sasGrid.textContent = '';
  for (const g of groupSas(sasText)) {
    const cell = document.createElement('div');
    cell.className = 'sas-cell';
    cell.textContent = g;
    el.sasGrid.appendChild(cell);
  }
  el.drawerSuite.textContent = 'Suite ' + suite + ' / session ' + sid.slice(0, 8);
}

function maybeUnlock() {
  if (unlocked || !localConfirmed || !peerConfirmed) return;
  unlocked = true;
  liveLocked = false;
  liveNuked = false;
  peerOnline = Boolean(dc && dc.readyState === 'open');
  transportLabel = 'P2P Direct';
  setPhase('live');
  for (const t of pendingFrames) addBubble({ mine: false, kind: 'text', text: t, ttlSec: 0 });
  pendingFrames = [];
  updateLiveChrome();
  if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
}

// ---- unified chunked file & image transfer ----
async function maybeStripImageExif(file, rawBytes) {
  const mime = (file.type || '').toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp)$/.test(mime)) return { bytes: rawBytes, mime: file.type || 'application/octet-stream' };
  if (rawBytes.length > 12 * 1024 * 1024) return { bytes: rawBytes, mime };
  try {
    const blob = new Blob([rawBytes], { type: mime });
    const imgUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        const to = setTimeout(() => reject(new Error('img_timeout')), 4000);
        im.onload = () => { clearTimeout(to); resolve(im); };
        im.onerror = () => { clearTimeout(to); reject(new Error('img_decode_fail')); };
        im.src = imgUrl;
      });
      if (!img.naturalWidth || !img.naturalHeight) return { bytes: rawBytes, mime };
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { bytes: rawBytes, mime };
      ctx.drawImage(img, 0, 0);
      const outMime = mime === 'image/png' ? 'image/png' : (mime === 'image/webp' ? 'image/webp' : 'image/jpeg');
      const strippedBlob = await new Promise((resolve) => canvas.toBlob(resolve, outMime, 0.92));
      if (!strippedBlob || strippedBlob.size === 0) return { bytes: rawBytes, mime };
      return { bytes: new Uint8Array(await strippedBlob.arrayBuffer()), mime: outMime };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  } catch (_) {
    // Graceful fallback: mobile HEIC or exotic images send original bytes untouched.
    return { bytes: rawBytes, mime: file.type || 'application/octet-stream' };
  }
}

async function sendBinaryChunks(bytes, meta) {
  if (!isLiveReady()) {
    toast('Connect to a peer before sending');
    return;
  }
  const id = randHex(6);
  const msgId = 'm' + randHex(4);
  const total = Math.max(1, Math.ceil(bytes.length / CHUNK_SIZE));
  const frameType = meta.kind === 'voice' ? 2 : 3;
  const ttl = activeTtl;
  let lastMeta = null;
  try {
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * CHUNK_SIZE, Math.min(bytes.length, (i + 1) * CHUNK_SIZE));
      const pct = Math.round(((i + 1) / total) * 100);
      showTransferProgress('Sending ' + meta.name + ' (' + pct + '%)', pct);
      lastMeta = await sendLiveObj({
        t: 'file-chunk',
        kind: meta.kind,
        id,
        msgId,
        name: meta.name,
        mime: meta.mime,
        size: bytes.length,
        dur: meta.dur || 0,
        idx: i,
        total,
        ttl,
        data: b64u(slice)
      }, frameType, ttl);
    }
    showTransferProgress('', 0);
    if (meta.kind === 'voice') {
      addBubble({
        id: msgId,
        mine: true,
        kind: 'voice',
        bytes,
        mime: meta.mime,
        fileName: meta.name,
        durationMs: meta.dur || 1000,
        ttlSec: ttl,
        seq: lastMeta && lastMeta.seq != null ? lastMeta.seq : null,
        crcHex: (lastMeta && lastMeta.crcHex) || ''
      });
    } else {
      addBubble({
        id: msgId,
        mine: true,
        kind: 'file',
        fileName: meta.name,
        mime: meta.mime,
        bytes,
        ttlSec: ttl,
        seq: lastMeta && lastMeta.seq != null ? lastMeta.seq : null,
        crcHex: (lastMeta && lastMeta.crcHex) || ''
      });
    }
  } catch (e) {
    showTransferProgress('', 0);
    toast(e && e.message ? e.message : 'Transfer failed');
  }
}

async function sendFileUnified(file) {
  if (!file) return;
  if (!isLiveReady()) {
    toast('Connect to a peer before attaching files');
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    toast('File too large (max ' + fmtBytes(MAX_FILE_BYTES) + ' in RAM)');
    return;
  }
  showTransferProgress('Preparing ' + file.name + '...', 5);
  try {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const processed = await maybeStripImageExif(file, rawBytes);
    await sendBinaryChunks(processed.bytes, {
      kind: 'file',
      name: file.name || 'file.bin',
      mime: processed.mime || file.type || 'application/octet-stream',
      dur: 0
    });
  } catch (e) {
    showTransferProgress('', 0);
    toast(e && e.message ? e.message : 'Could not read that file');
  }
}

// ---- unified voice note recorder (MediaRecorder + real WebAudio PCM-to-WAV fallback) ----
function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/aac'
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch (_) {}
  }
  return '';
}

function extForAudioMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('aac')) return 'aac';
  return 'webm';
}

function encodeWavPcm16(chunks, inputSampleRate) {
  let totalIn = 0;
  for (const c of chunks) totalIn += c.length;
  const merged = new Float32Array(totalIn);
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.length; }

  // Downsample cleanly to 16 kHz mono for compact cross-browser WAV (iOS Safari + Comet + Chromium).
  const targetRate = inputSampleRate > 16000 ? 16000 : (inputSampleRate || 16000);
  const ratio = (inputSampleRate || targetRate) / targetRate;
  const outLen = Math.max(1, Math.floor(totalIn / ratio));
  const buf = new ArrayBuffer(44 + outLen * 2);
  const dv = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, 36 + outLen * 2, true); ws(8, 'WAVE');
  ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true); dv.setUint32(24, targetRate, true); dv.setUint32(28, targetRate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  ws(36, 'data'); dv.setUint32(40, outLen * 2, true);
  let pos = 44;
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(totalIn - 1, i0 + 1);
    const frac = srcIdx - i0;
    const sample = merged[i0] * (1 - frac) + merged[i1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    dv.setInt16(pos, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    pos += 2;
  }
  return new Uint8Array(buf);
}

function teardownVoiceResources() {
  clearInterval(voiceTimerId);
  voiceTimerId = 0;
  if (voiceProcNode) { try { voiceProcNode.disconnect(); } catch (_) {} voiceProcNode = null; }
  if (voiceSourceNode) { try { voiceSourceNode.disconnect(); } catch (_) {} voiceSourceNode = null; }
  if (voiceAudioCtx) { try { voiceAudioCtx.close(); } catch (_) {} voiceAudioCtx = null; }
  if (voiceStream) {
    try { voiceStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    voiceStream = null;
  }
  voiceRecorder = null;
  voiceRecording = false;
  if (el.v4VoiceBtn) {
    el.v4VoiceBtn.classList.remove('recording');
    el.v4VoiceBtn.setAttribute('aria-pressed', 'false');
  }
  if (el.liveVoiceBar) el.liveVoiceBar.hidden = true;
}

function startWebAudioCapture(stream) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  try {
    voiceAudioCtx = new Ctx();
    voiceSampleRate = voiceAudioCtx.sampleRate || 16000;
    voiceSourceNode = voiceAudioCtx.createMediaStreamSource(stream);
    voiceProcNode = voiceAudioCtx.createScriptProcessor(4096, 1, 1);
    voicePcmChunks = [];
    voiceProcNode.onaudioprocess = (e) => {
      if (!voiceRecording) return;
      const ch = e.inputBuffer.getChannelData(0);
      voicePcmChunks.push(new Float32Array(ch));
    };
    voiceSourceNode.connect(voiceProcNode);
    voiceProcNode.connect(voiceAudioCtx.destination);
    return true;
  } catch (_) {
    return false;
  }
}

async function startVoiceRecording() {
  if (!isLiveReady()) {
    toast('Connect to a peer before recording voice');
    return;
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    toast('Microphone recording is unavailable in this browser');
    return;
  }
  let stream;
  try {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (_) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  } catch (err) {
    const name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      toast('Microphone permission denied. Allow microphone in browser settings.');
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      toast('No microphone found on this device.');
    } else {
      toast('Could not access microphone: ' + (err && err.message ? err.message : 'blocked'));
    }
    return;
  }

  voiceStream = stream;
  voiceRecording = true;
  voiceRecChunks = [];
  voicePcmChunks = [];
  voiceMime = pickSupportedAudioMime();
  voiceStartedAt = Date.now();

  let mrStarted = false;
  if (typeof MediaRecorder !== 'undefined') {
    try {
      const opts = voiceMime ? { mimeType: voiceMime } : undefined;
      const mr = opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
      voiceRecorder = mr;
      if (!voiceMime && mr.mimeType) voiceMime = mr.mimeType;
      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) voiceRecChunks.push(e.data);
      };
      mr.start(250);
      mrStarted = true;
    } catch (_) {
      voiceRecorder = null;
    }
  }

  // Always capture WebAudio PCM backup when MediaRecorder is missing or as safety fallback.
  if (!mrStarted) {
    if (!startWebAudioCapture(stream)) {
      teardownVoiceResources();
      toast('Voice recording is not supported in this browser');
      return;
    }
    voiceMime = 'audio/wav';
  } else {
    startWebAudioCapture(stream);
  }

  if (el.v4VoiceBtn) {
    el.v4VoiceBtn.classList.add('recording');
    el.v4VoiceBtn.setAttribute('aria-pressed', 'true');
  }
  if (el.liveVoiceBar) el.liveVoiceBar.hidden = false;
  if (el.voiceRecTimer) el.voiceRecTimer.textContent = 'Recording 0:00';
  clearInterval(voiceTimerId);
  voiceTimerId = setInterval(() => {
    if (el.voiceRecTimer) el.voiceRecTimer.textContent = 'Recording ' + fmtDur(Date.now() - voiceStartedAt);
  }, 250);
}

function cancelVoiceRecording() {
  if (!voiceRecording) return;
  try { if (voiceRecorder && voiceRecorder.state !== 'inactive') voiceRecorder.stop(); } catch (_) {}
  voiceRecChunks = [];
  voicePcmChunks = [];
  teardownVoiceResources();
  toast('Voice recording cancelled');
}

async function finishVoiceRecording() {
  if (!voiceRecording) return;
  const dur = Math.max(300, Date.now() - voiceStartedAt);
  const mr = voiceRecorder;
  voiceRecording = false;

  let bytes = null;
  let mime = voiceMime || 'audio/wav';

  if (mr && mr.state !== 'inactive') {
    await new Promise((resolve) => {
      const to = setTimeout(resolve, 1500);
      mr.onstop = () => { clearTimeout(to); resolve(); };
      try { mr.requestData(); } catch (_) {}
      try { mr.stop(); } catch (_) { clearTimeout(to); resolve(); }
    });
  }

  // Prefer universal 16 kHz mono WAV from WebAudio PCM capture so iOS Safari, Comet, and Chromium
  // always decode and report exact duration cleanly without cross-browser WebM/MP4 codec mismatches.
  if (voicePcmChunks.length > 0) {
    mime = 'audio/wav';
    bytes = encodeWavPcm16(voicePcmChunks, voiceSampleRate);
  } else if (voiceRecChunks.length > 0) {
    const finalMime = (mr && mr.mimeType) || mime || 'audio/webm';
    const blob = new Blob(voiceRecChunks, { type: finalMime });
    if (blob.size > 0) {
      mime = finalMime;
      bytes = new Uint8Array(await blob.arrayBuffer());
    }
  }

  voiceRecChunks = [];
  voicePcmChunks = [];
  teardownVoiceResources();

  if (!bytes || bytes.length === 0) {
    toast('No audio captured. Speak after tapping the mic.');
    return;
  }

  await sendBinaryChunks(bytes, {
    kind: 'voice',
    name: 'voice-note.' + extForAudioMime(mime),
    mime,
    dur
  });
}

function toggleVoiceRecording() {
  if (voiceRecording) finishVoiceRecording();
  else startVoiceRecording();
}

// ---- direct flow ----
async function createInvite() {
  try {
    v4Transport = null;
    ended = false;
    liveLocked = false;
    liveNuked = false;
    await initKeys();
    pc = newPeer();
    bindChannel(pc.createDataChannel('chat', { ordered: true, negotiated: true, id: 0 }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await iceDone(pc);
    sid = randHex(16);
    const env = { v: 3, sid, ts: Date.now(), sdp: pc.localDescription.sdp, eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite };
    lastOfferCode = packCode(env);
    el.offerOut.value = lastOfferCode;
    el.offerState.textContent = 'Invite ready. Send it, then paste their reply.';
    const wrap = crypto.getRandomValues(new Uint8Array(32));
    const sealed = await sealEnvelope(wrap, env);
    const link = location.href.split('#')[0] + '#' + buildKeyFragment(wrap, sealed);
    lastDirectLink = link;
    el.directLink.value = link;
    el.directLinkRow.hidden = false;
    el.connectBtn.disabled = false;
    setMode('direct');
    setRole('host');
  } catch (e) {
    toast(e && e.message ? e.message : 'Could not create an invite');
  }
}

async function acceptReply() {
  try {
    if (!pc) throw new Error('Create an invite first');
    const env = unpackCode(el.answerIn.value);
    if (env.sid !== sid) throw new Error('That reply is for a different invite');
    await pc.setRemoteDescription({ type: 'answer', sdp: env.sdp });
    env.fpSelf = fpOf(pc.localDescription.sdp);
    env.fpPeer = fpOf(env.sdp);
    await deriveKeys('offer', env);
    if (el.verifyReplyOut) el.verifyReplyOut.value = '';
    if (el.verifyReplyBox) el.verifyReplyBox.hidden = true;
    renderSas();
    setPhase('verify');
  } catch (e) {
    el.hostState.textContent = e && e.message ? e.message : 'Could not connect';
    el.hostState.classList.add('err');
  }
}

async function createReply() {
  try {
    v4Transport = null;
    ended = false;
    liveLocked = false;
    liveNuked = false;
    const env = unpackCode(el.offerIn.value);
    await initKeys(env.suite);
    pc = newPeer();
    bindChannel(pc.createDataChannel('chat', { ordered: true, negotiated: true, id: 0 }));
    await pc.setRemoteDescription({ type: 'offer', sdp: env.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await iceDone(pc);
    env.fpSelf = fpOf(pc.localDescription.sdp);
    env.fpPeer = fpOf(env.sdp);
    await deriveKeys('join', env);
    lastAnswerCode = packCode({ v: 3, sid: env.sid, ts: Date.now(), sdp: pc.localDescription.sdp, eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite });
    el.answerOut.value = lastAnswerCode;
    if (el.verifyReplyOut) el.verifyReplyOut.value = lastAnswerCode;
    if (el.verifyReplyBox) el.verifyReplyBox.hidden = false;
    renderSas();
    setPhase('verify');
    el.joinState.textContent = 'Reply ready. Send it back.';
  } catch (e) {
    el.joinState.textContent = e && e.message ? e.message : 'Could not read that invite';
    el.joinState.classList.add('err');
  }
}

// ---- relay flow (HTTP fallback for standalone single-file HTML) ----
function randRoomCode() {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  let out = '';
  for (const x of b) out += VPS_CHARS[x % VPS_CHARS.length];
  return out;
}

function fmtRoom(clean) {
  return clean.slice(0, 3) + '-' + clean.slice(3);
}

function resolveRelayUrl() {
  const raw = String((el.relayUrl && el.relayUrl.value) || relayUrl || '').trim();
  const chosen = raw || DEFAULT_RELAY_URL;
  if (el.relayUrl && !el.relayUrl.value.trim()) el.relayUrl.value = chosen;
  return chosen;
}

async function relayCreate() {
  try {
    v4Transport = null;
    ended = false;
    liveLocked = false;
    liveNuked = false;
    relayUrl = resolveRelayUrl();
    await initKeys();
    pc = newPeer();
    bindChannel(pc.createDataChannel('chat', { ordered: true, negotiated: true, id: 0 }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await iceDone(pc);
    sid = randHex(16);
    const mat = await roomKeymat(randRoomCode());
    relaySlot = mat.slot;
    relayWrapBytes = mat.wrapBytes;
    relayClean = mat.clean;
    const env = { v: 3, sid, ts: Date.now(), sdp: pc.localDescription.sdp, eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite };
    relayToken = await putOffer(relayUrl, relaySlot, relayWrapBytes, JSON.stringify(env));
    el.relayRoomCode.textContent = fmtRoom(mat.clean);
    const base = location.href.split('#')[0].split('?')[0];
    const link = base + '?signal=' + encodeURIComponent(relayUrl) + '#' + buildSlotFragment(relaySlot, relayWrapBytes);
    el.relayInviteLink.value = link;
    el.relayHostOut.hidden = false;
    el.relayHostState.textContent = 'Link ready. Waiting for peer to open...';
    el.relayHostState.classList.remove('err');
    if (el.relayQrWrap && !el.relayQrWrap.hidden) drawRelayQr(link);
    startPoll();
  } catch (e) {
    el.relayHostState.textContent = e && e.message ? e.message : 'Could not create the room';
    el.relayHostState.classList.add('err');
  }
}

function drawRelayQr(link) {
  try {
    const m = qrEncode(TE.encode(link));
    const pal = getQrPalette();
    el.relayQr.hidden = false;
    qrDraw(el.relayQr, m, pal.fg, pal.bg);
  } catch (_) {
    el.relayQr.hidden = true;
  }
}

function startPoll() {
  stopPoll();
  const deadline = Date.now() + 180000;
  pollTimer = setInterval(async () => {
    if (ended) { stopPoll(); return; }
    if (Date.now() > deadline) {
      el.relayHostState.textContent = 'Room expired with no answer. Create a new room.';
      stopPoll();
      return;
    }
    try {
      const ans = await getAnswer(relayUrl, relaySlot, relayWrapBytes);
      if (!ans) return;
      stopPoll();
      const env = JSON.parse(ans);
      await pc.setRemoteDescription({ type: 'answer', sdp: env.sdp });
      env.fpSelf = fpOf(pc.localDescription.sdp);
      env.fpPeer = fpOf(env.sdp);
      await deriveKeys('offer', env);
      if (el.verifyReplyOut) el.verifyReplyOut.value = '';
      if (el.verifyReplyBox) el.verifyReplyBox.hidden = true;
      renderSas();
      setPhase('verify');
    } catch (_) { /* keep polling */ }
  }, 1200);
}

function stopPoll() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
}

async function relayJoin() {
  try {
    v4Transport = null;
    relayUrl = resolveRelayUrl();
    const mat = await roomKeymat(el.relayRoomIn.value);
    relaySlot = mat.slot;
    relayWrapBytes = mat.wrapBytes;
    relayClean = mat.clean;
    await relayJoinBySlot();
  } catch (e) {
    el.relayJoinState.textContent = e && e.message ? e.message : 'Could not join that room';
    el.relayJoinState.classList.add('err');
  }
}

async function relayJoinBySlot() {
  ended = false;
  liveLocked = false;
  liveNuked = false;
  const offerText = await getOffer(relayUrl, relaySlot, relayWrapBytes);
  const env = JSON.parse(offerText);
  await initKeys(env.suite);
  pc = newPeer();
  bindChannel(pc.createDataChannel('chat', { ordered: true, negotiated: true, id: 0 }));
  await pc.setRemoteDescription({ type: 'offer', sdp: env.sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await iceDone(pc);
  sid = env.sid;
  env.fpSelf = fpOf(pc.localDescription.sdp);
  env.fpPeer = fpOf(env.sdp);
  await deriveKeys('join', env);
  const replyEnv = {
    v: 3, sid: env.sid, ts: Date.now(),
    sdp: pc.localDescription.sdp,
    eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite
  };
  relayToken = await putAnswer(relayUrl, relaySlot, relayWrapBytes, JSON.stringify(replyEnv));
  if (el.verifyReplyOut) el.verifyReplyOut.value = '';
  if (el.verifyReplyBox) el.verifyReplyBox.hidden = true;
  renderSas();
  setPhase('verify');
}

// ---- incoming fragments ----
async function autoJoinFromEnv(env) {
  try {
    v4Transport = null;
    ended = false;
    setMode('direct');
    setRole('join');
    await initKeys(env.suite);
    pc = newPeer();
    bindChannel(pc.createDataChannel('chat', { ordered: true, negotiated: true, id: 0 }));
    await pc.setRemoteDescription({ type: 'offer', sdp: env.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await iceDone(pc);
    env.fpSelf = fpOf(pc.localDescription.sdp);
    env.fpPeer = fpOf(env.sdp);
    await deriveKeys('join', env);
    lastAnswerCode = packCode({ v: 3, sid: env.sid, ts: Date.now(), sdp: pc.localDescription.sdp, eph: b64u(myEph.pub), stat: b64u(myStat.pub), suite });
    el.answerOut.value = lastAnswerCode;
    if (el.verifyReplyOut) el.verifyReplyOut.value = lastAnswerCode;
    if (el.verifyReplyBox) el.verifyReplyBox.hidden = false;
    renderSas();
    setPhase('verify');
    toast('Invite imported. Copy and send your reply back to the host.');
  } catch (e) {
    toast(e && e.message ? e.message : 'Could not open that invite');
  }
}

async function autoJoinRelay(slot, wrapBytes) {
  try {
    setMode('relay');
    setRRole('join');
    const qs = new URLSearchParams(location.search);
    relayUrl = (qs.get('signal') || qs.get('relay') || (el.relayUrl && el.relayUrl.value.trim()) || DEFAULT_RELAY_URL).replace(/\/+$/, '');
    if (el.relayUrl) el.relayUrl.value = relayUrl;
    relaySlot = slot;
    relayWrapBytes = wrapBytes;
    await relayJoinBySlot();
  } catch (e) {
    toast(e && e.message ? e.message : 'Could not join that room');
  }
}

// ---- unified room controls ----
function applyLiveLock(byMe) {
  if (liveLocked || liveNuked) return;
  liveLocked = true;
  unlocked = false;
  if (voiceRecording) cancelVoiceRecording();
  if (byMe) {
    if (v4Transport && v4Transport.lock) {
      v4Transport.lock();
    } else {
      sendMsg({ t: 'lock' }).catch(() => {});
    }
  }
  addSys(byMe ? 'Room locked. Messages, voice, and files are off.' : 'Room locked by the other side.');
  updateLiveChrome();
}

function wipeVolatileMedia() {
  activeBurnTimers.forEach((id) => clearInterval(id));
  activeBurnTimers.clear();
  sessionObjectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
  sessionObjectUrls = [];
  pendingTransfers.clear();
  showTransferProgress('', 0);
  if (voiceRecording) cancelVoiceRecording();
}

function applyLiveBurn(reason, notifyPeer) {
  let notifyPromise = Promise.resolve();
  if (notifyPeer) {
    if (v4Transport && v4Transport.nuke) {
      notifyPromise = Promise.resolve(v4Transport.nuke()).catch(() => {});
    } else {
      const p1 = (dc && dc.readyState === 'open' && ckS) ? sendMsg({ t: 'nuke' }).catch(() => {}) : Promise.resolve();
      const p2 = (relaySlot && relayToken) ? burnRoom(relayUrl, relaySlot, relayToken).catch(() => {}) : Promise.resolve();
      notifyPromise = Promise.all([p1, p2]);
    }
  }
  ended = true;
  liveNuked = true;
  liveLocked = true;
  unlocked = false;
  peerOnline = false;
  peerTyping = false;
  stopPoll();
  wipeVolatileMedia();

  // Clear visible screen immediately (0ms), then zero key material and close sockets once nuke frame flushes.
  if (el.chatLog) el.chatLog.textContent = '';
  msgIndex.clear();
  setPendingReply(null);
  closeQuickBar();
  safetyVerified = false;
  if (el.emojiPickerBar) el.emojiPickerBar.hidden = true;
  if (el.btnEmojiPicker) el.btnEmojiPicker.setAttribute('aria-expanded', 'false');
  if (el.safetyModal) el.safetyModal.hidden = true;
  if (el.chatInput) {
    el.chatInput.value = '';
    el.chatInput.style.height = '';
  }
  if (el.v4ToolsTray) el.v4ToolsTray.hidden = true;
  if (el.v4ToolsToggle) el.v4ToolsToggle.setAttribute('aria-expanded', 'false');
  if (el.v4NukeText) {
    el.v4NukeText.textContent = 'ROOM BURNED (' + reason + '). All keys, messages, and media wiped from RAM.';
  }
  if (phase !== 'live') setPhase('live');
  updateLiveChrome();
  toast('Room burned. Volatile memory wiped.');

  const rkRef = rk, ckSRef = ckS, ckRRef = ckR, wrapRef = relayWrapBytes;
  const dcRef = dc, pcRef = pc;
  const finalizeWipe = () => {
    try {
      if (rkRef) rkRef.fill(0);
      if (ckSRef) ckSRef.fill(0);
      if (ckRRef) ckRRef.fill(0);
      if (wrapRef) wrapRef.fill(0);
    } catch (_) {}
    try { if (dcRef) dcRef.close(); } catch (_) {}
    try { if (pcRef) pcRef.close(); } catch (_) {}
  };
  Promise.race([notifyPromise, new Promise((r) => setTimeout(r, 300))]).then(finalizeWipe);
}

function panicWipe() {
  wipeVolatileMedia();
  try {
    if (rk) rk.fill(0);
    if (ckS) ckS.fill(0);
    if (ckR) ckR.fill(0);
    if (relayWrapBytes) relayWrapBytes.fill(0);
  } catch (_) {}
  ended = true;
  stopPoll();
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  location.reload();
}

function resetSession(note) {
  wipeVolatileMedia();
  try {
    if (rk) rk.fill(0);
    if (ckS) ckS.fill(0);
    if (ckR) ckR.fill(0);
    if (relayWrapBytes) relayWrapBytes.fill(0);
  } catch (_) {}
  try { if (dc) dc.close(); } catch (_) {}
  try { if (pc) pc.close(); } catch (_) {}
  if (v4Transport && v4Transport.reset) {
    try { v4Transport.reset(); } catch (_) {}
  }
  v4Transport = null;
  ended = false;
  liveLocked = false;
  liveNuked = false;
  peerOnline = false;
  peerTyping = false;
  transportLabel = 'Idle';
  role = 'offer';
  pc = null; dc = null; sid = '';
  myEph = null; myStat = null; suite = '';
  rk = null; ckS = null; ckR = null;
  nS = 0; nR = 0; sendDir = 0; recvDir = 1;
  sasText = ''; localConfirmed = false; peerConfirmed = false; sasOkSent = false; unlocked = false;
  pendingFrames = []; relaySlot = ''; relayWrapBytes = null; relayClean = ''; relayToken = '';
  lastOfferCode = ''; lastAnswerCode = ''; lastDirectLink = '';
  v3SendChain = Promise.resolve();
  if (el.sasState) el.sasState.textContent = '';
  if (el.chatLog) el.chatLog.textContent = '';
  msgIndex.clear();
  setPendingReply(null);
  closeQuickBar();
  safetyVerified = false;
  if (el.emojiPickerBar) el.emojiPickerBar.hidden = true;
  if (el.btnEmojiPicker) el.btnEmojiPicker.setAttribute('aria-expanded', 'false');
  if (el.safetyModal) el.safetyModal.hidden = true;
  if (el.relayQrWrap) el.relayQrWrap.hidden = true;
  if (el.btnToggleRelayQr) {
    el.btnToggleRelayQr.setAttribute('aria-expanded', 'false');
    el.btnToggleRelayQr.textContent = 'Show QR';
  }
  if (el.chatInput) {
    el.chatInput.value = '';
    el.chatInput.style.height = '';
    el.chatInput.disabled = true;
  }
  if (el.chatSend) el.chatSend.disabled = true;
  if (el.offerOut) el.offerOut.value = '';
  if (el.answerIn) el.answerIn.value = '';
  if (el.offerIn) el.offerIn.value = '';
  if (el.answerOut) el.answerOut.value = '';
  if (el.verifyReplyOut) el.verifyReplyOut.value = '';
  if (el.verifyReplyBox) el.verifyReplyBox.hidden = true;
  if (el.relayRoomIn) el.relayRoomIn.value = '';
  if (el.relayHostOut) el.relayHostOut.hidden = true;
  if (el.directLinkRow) el.directLinkRow.hidden = true;
  if (el.relayQr) el.relayQr.hidden = true;
  if (el.v4NukeBanner) el.v4NukeBanner.hidden = true;
  if (el.v4ToolsTray) el.v4ToolsTray.hidden = true;
  if (el.btnLock) el.btnLock.disabled = true;
  if (el.btnBurn) el.btnBurn.disabled = true;
  setPhase('forge');
  if (note) toast(note);
}

// ---- QR / Session Info modal ----
function openQrModal() {
  if (!el.v4QrModal) return;
  if (el.v4ToolsTray) el.v4ToolsTray.hidden = true;
  if (el.v4ToolsToggle) el.v4ToolsToggle.setAttribute('aria-expanded', 'false');

  let title = 'Session Fingerprint';
  let desc = 'Direct Code sessions bind 1:1 to this browser tab\'s RAM keys. Compare or copy your 60-digit safety number below.';
  let value = sasText ? groupSas(sasText).join(' ') : '';
  let qrData = value;

  if (v4Transport && v4Transport.getShareInfo) {
    const info = v4Transport.getShareInfo();
    if (info && info.link) {
      title = 'Transfer Room to Device';
      desc = 'Scan this ephemeral QR or copy the 1-tap invite link. Zero bytes written to disk.';
      value = info.link;
      qrData = info.link;
    }
  } else if (lastDirectLink && !sasText) {
    title = 'Direct Invite Link';
    desc = 'Scan or share this sealed invite link. Zero bytes written to disk.';
    value = lastDirectLink;
    qrData = lastDirectLink;
  }

  if (el.v4QrTitle) el.v4QrTitle.textContent = title;
  if (el.v4QrDesc) el.v4QrDesc.textContent = desc;
  if (el.v4TransferLink) el.v4TransferLink.value = value;

  if (el.v4TransferQr && qrData) {
    try {
      const m = qrEncode(TE.encode(qrData));
      const pal = getQrPalette();
      qrDraw(el.v4TransferQr, m, pal.fg, pal.bg);
      el.v4TransferQr.hidden = false;
    } catch (_) {
      el.v4TransferQr.hidden = true;
    }
  } else if (el.v4TransferQr) {
    el.v4TransferQr.hidden = true;
  }
  el.v4QrModal.hidden = false;
}

function openSafetyModal() {
  if (!el.safetyModal || !sasText) return;
  if (el.safetySasGrid) {
    el.safetySasGrid.textContent = '';
    for (const g of groupSas(sasText)) {
      const cell = document.createElement('div');
      cell.className = 'sas-cell';
      cell.textContent = g;
      el.safetySasGrid.appendChild(cell);
    }
  }
  if (el.safetyModalTitle) {
    el.safetyModalTitle.textContent = safetyVerified ? 'Safety Number Verified' : 'Safety Number';
  }
  if (el.safetyConfirmBtn) {
    el.safetyConfirmBtn.textContent = safetyVerified ? 'Verified' : 'Mark Verified';
    el.safetyConfirmBtn.disabled = safetyVerified;
  }
  el.safetyModal.hidden = false;
}

function buildComposerEmojiPicker() {
  if (!el.emojiPickerBar) return;
  el.emojiPickerBar.textContent = '';
  for (const em of COMPOSER_EMOJIS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-pick-item';
    b.textContent = em;
    b.setAttribute('aria-label', 'Insert ' + em);
    b.addEventListener('click', () => {
      if (!el.chatInput || el.chatInput.disabled) return;
      const start = el.chatInput.selectionStart ?? el.chatInput.value.length;
      const end = el.chatInput.selectionEnd ?? start;
      const val = el.chatInput.value;
      el.chatInput.value = val.slice(0, start) + em + val.slice(end);
      const nextPos = start + em.length;
      try { el.chatInput.setSelectionRange(nextPos, nextPos); } catch (_) {}
      autoResizeChatInput();
      el.chatInput.focus();
    });
    el.emojiPickerBar.appendChild(b);
  }
}

// ---- ui wiring ----
function setMode(mode) {
  const m = mode === 'direct' ? 'direct' : (mode === 'join' ? 'join' : 'relay');
  document.querySelectorAll('.mode-tab').forEach((b) => {
    const on = b.dataset.mode === m;
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.mode-pane').forEach((p) => {
    p.dataset.active = p.dataset.pane === m ? 'true' : 'false';
  });
}

function setRole(r) {
  role_ui = r;
  document.querySelectorAll('[data-role]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.role === r ? 'true' : 'false');
  });
  const hp = document.getElementById('hostPane');
  const jp = document.getElementById('joinPane');
  if (hp) hp.hidden = r !== 'host';
  if (jp) jp.hidden = r !== 'join';
}

function setRRole(r) {
  rrole = r;
  setMode(r === 'join' ? 'join' : 'relay');
}

let role_ui = 'host';
let rrole = 'host';

function openDrawer(open) {
  el.drawer.classList.toggle('open', open);
  el.drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
  el.scrim.classList.toggle('show', open);
  el.btnDrawer.setAttribute('aria-expanded', open ? 'true' : 'false');
}

let lastEscAt = 0;

function normalizePrivateRelay(raw) {
  let u = String(raw || '').trim();
  if (!u) return '';
  u = u.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  let parsed;
  try {
    parsed = new URL(u);
  } catch (_) {
    throw new Error('Enter a valid https:// or http:// relay URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Relay URL must use https:// or http://');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

function applyPrivateRelay() {
  try {
    const normalized = normalizePrivateRelay(el.drawerRelayUrl ? el.drawerRelayUrl.value : '');
    if (!normalized) {
      throw new Error('Enter a private relay URL first');
    }
    relayUrl = normalized;
    if (el.relayUrl) el.relayUrl.value = normalized;
    if (el.drawerRelayUrl) el.drawerRelayUrl.value = normalized;
    if (el.drawerRelayState) {
      el.drawerRelayState.textContent = 'Active private relay: ' + normalized + ' (RAM only).';
      el.drawerRelayState.classList.remove('err');
      el.drawerRelayState.classList.add('ok');
    }
    if (phase === 'forge') setMode('relay');
    toast('Private relay configured in memory');
  } catch (e) {
    if (el.drawerRelayState) {
      el.drawerRelayState.textContent = e && e.message ? e.message : 'Invalid relay URL';
      el.drawerRelayState.classList.remove('ok');
      el.drawerRelayState.classList.add('err');
    }
  }
}

function clearPrivateRelay() {
  relayUrl = DEFAULT_RELAY_URL;
  if (el.relayUrl) el.relayUrl.value = DEFAULT_RELAY_URL;
  if (el.drawerRelayUrl) el.drawerRelayUrl.value = '';
  if (el.drawerRelayState) {
    el.drawerRelayState.textContent = 'Reset to default RAM-only relay.';
    el.drawerRelayState.classList.remove('err', 'ok');
  }
  toast('Reset to default relay');
}

function autoResizeChatInput() {
  if (!el.chatInput) return;
  el.chatInput.style.height = 'auto';
  const next = Math.min(120, Math.max(42, el.chatInput.scrollHeight));
  el.chatInput.style.height = next + 'px';
}

function wireNativeShareButtons() {
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  if (!canShare) return;
  const pairs = [
    [el.shareOffer, () => ({ title: 'Ephemeral Chat Invite', text: el.offerOut ? el.offerOut.value : '' }), el.copyOffer, el.offerOut, 'Press Create invite first'],
    [el.shareDirectLink, () => ({ title: 'Ephemeral Chat Room', url: el.directLink ? el.directLink.value : '' }), el.copyDirectLink, el.directLink, 'Press Create invite first'],
    [el.shareReply, () => ({ title: 'Ephemeral Chat Reply', text: el.answerOut ? el.answerOut.value : '' }), el.copyReply, el.answerOut, 'Create a reply first'],
    [el.shareVerifyReply, () => ({ title: 'Ephemeral Chat Reply', text: (el.verifyReplyOut ? el.verifyReplyOut.value : lastAnswerCode) || '' }), el.copyVerifyReply, el.verifyReplyOut, 'No reply code ready'],
    [el.relayShareCode, () => ({ title: 'Ephemeral Chat Room Code', text: el.relayRoomCode ? (el.relayRoomCode.textContent || '').trim() : '' }), el.relayCopyCode, el.relayRoomCode, 'Create a room first'],
    [el.relayShareLink, () => ({ title: 'Ephemeral Chat Room', url: el.relayInviteLink ? el.relayInviteLink.value : '' }), el.relayCopyLink, el.relayInviteLink, 'Create a room first'],
    [el.v4QrShare, () => {
      const v = el.v4TransferLink ? el.v4TransferLink.value : '';
      return /^https?:\/\//i.test(v) ? { title: 'Ephemeral Chat Room', url: v } : { title: 'Ephemeral Chat', text: v };
    }, el.v4QrCopy, el.v4TransferLink, 'Nothing to share yet']
  ];
  for (const [btn, getPayload, copyBtn, srcEl, emptyMsg] of pairs) {
    if (!btn) continue;
    btn.hidden = false;
    btn.addEventListener('click', () => {
      const payload = getPayload();
      const val = payload.url || payload.text || '';
      if (!val) {
        toast(emptyMsg);
        return;
      }
      shareText(payload, () => copyText(val, 'Copied', copyBtn, srcEl, emptyMsg));
    });
  }
}

function wireEvents() {
  document.querySelectorAll('.mode-tab').forEach((b) => {
    b.addEventListener('click', () => setMode(b.dataset.mode));
  });
  document.querySelectorAll('[data-role]').forEach((b) => {
    b.addEventListener('click', () => setRole(b.dataset.role));
  });
  document.querySelectorAll('[data-rrole]').forEach((b) => {
    b.addEventListener('click', () => setRRole(b.dataset.rrole));
  });
  el.createInviteBtn.addEventListener('click', createInvite);
  el.connectBtn.addEventListener('click', acceptReply);
  el.replyBtn.addEventListener('click', createReply);
  el.copyOffer.addEventListener('click', () => copyText(el.offerOut.value, 'Invite copied', el.copyOffer, el.offerOut, 'Press Create invite first'));
  el.copyReply.addEventListener('click', () => copyText(el.answerOut.value, 'Reply copied', el.copyReply, el.answerOut, 'Create a reply first'));
  if (el.copyVerifyReply) {
    el.copyVerifyReply.addEventListener('click', () => copyText(el.verifyReplyOut ? el.verifyReplyOut.value : lastAnswerCode, 'Reply copied', el.copyVerifyReply, el.verifyReplyOut, 'No reply code ready'));
  }
  el.copyDirectLink.addEventListener('click', () => copyText(el.directLink.value, 'Invite link copied', el.copyDirectLink, el.directLink, 'Press Create invite first'));
  if (el.relayCopyCode) {
    el.relayCopyCode.addEventListener('click', () => copyText((el.relayRoomCode.textContent || '').trim(), 'Room code copied', el.relayCopyCode, el.relayRoomCode, 'Create a room first'));
  }
  el.relayCopyLink.addEventListener('click', () => copyText(el.relayInviteLink.value, 'Invite link copied', el.relayCopyLink, el.relayInviteLink, 'Create a room first'));
  if (el.copySas) {
    el.copySas.addEventListener('click', () => copyText(sasText ? groupSas(sasText).join(' ') : '', 'Safety number copied', el.copySas, el.sasGrid, 'No safety number yet'));
  }
  el.relayCreate.addEventListener('click', relayCreate);
  el.relayJoin.addEventListener('click', relayJoin);
  if (el.relayRoomIn) {
    el.relayRoomIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); el.relayJoin.click(); }
    });
  }
  if (el.btnToggleRelayQr && el.relayQrWrap) {
    el.btnToggleRelayQr.addEventListener('click', () => {
      const opening = el.relayQrWrap.hidden;
      el.relayQrWrap.hidden = !opening;
      el.btnToggleRelayQr.setAttribute('aria-expanded', opening ? 'true' : 'false');
      el.btnToggleRelayQr.textContent = opening ? 'Hide QR' : 'Show QR';
      if (opening && el.relayInviteLink && el.relayInviteLink.value) {
        drawRelayQr(el.relayInviteLink.value);
      }
    });
  }
  if (el.btnShowManualCode) el.btnShowManualCode.addEventListener('click', () => setMode('direct'));
  if (el.btnShowManualCodeJoin) el.btnShowManualCodeJoin.addEventListener('click', () => setMode('direct'));
  if (el.btnBackToLink) el.btnBackToLink.addEventListener('click', () => setMode('relay'));

  // Compact Safety Number Modal & Pill
  if (el.v4VerifyPill) el.v4VerifyPill.addEventListener('click', openSafetyModal);
  const closeSafety = () => { if (el.safetyModal) el.safetyModal.hidden = true; };
  if (el.safetyCloseBtn) el.safetyCloseBtn.addEventListener('click', closeSafety);
  if (el.safetyModal) {
    el.safetyModal.addEventListener('click', (e) => { if (e.target === el.safetyModal) closeSafety(); });
  }
  if (el.safetyCopyBtn) {
    el.safetyCopyBtn.addEventListener('click', () => copyText(sasText ? groupSas(sasText).join(' ') : '', 'Safety number copied', el.safetyCopyBtn, el.safetySasGrid, 'No safety number yet'));
  }
  if (el.safetyConfirmBtn) {
    el.safetyConfirmBtn.addEventListener('click', () => {
      safetyVerified = true;
      localConfirmed = true;
      updateSafetyPill();
      if (isLiveReady()) {
        sendLiveObj({ t: 'sas-ok' }, 1, 0).catch(() => {});
      }
      closeSafety();
      toast('Safety number marked verified');
    });
  }

  // Threaded Reply Cancel & Composer Emoji Picker
  if (el.replyCancelBtn) el.replyCancelBtn.addEventListener('click', () => setPendingReply(null));
  buildComposerEmojiPicker();
  if (el.btnEmojiPicker && el.emojiPickerBar) {
    el.btnEmojiPicker.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = el.emojiPickerBar.hidden;
      el.emojiPickerBar.hidden = !opening;
      el.btnEmojiPicker.setAttribute('aria-expanded', opening ? 'true' : 'false');
    });
  }
  document.addEventListener('click', (e) => {
    if (openQuickBarEl && (!e.target || !e.target.closest || !e.target.closest('.msg-wrap'))) {
      closeQuickBar();
    }
    if (el.emojiPickerBar && !el.emojiPickerBar.hidden && e.target && !el.emojiPickerBar.contains(e.target) && e.target !== el.btnEmojiPicker && !el.btnEmojiPicker.contains(e.target)) {
      el.emojiPickerBar.hidden = true;
      if (el.btnEmojiPicker) el.btnEmojiPicker.setAttribute('aria-expanded', 'false');
    }
  });

  // Live chat controls (unified for v3 Direct Code and v4 Relay)
  el.chatSend.addEventListener('click', sendChat);
  el.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
  });
  el.chatInput.addEventListener('input', () => {
    autoResizeChatInput();
    if (!isLiveReady()) return;
    const now = Date.now();
    if (now - lastLocalTypingSent > 700) {
      lastLocalTypingSent = now;
      if (v4Transport && v4Transport.onTyping) v4Transport.onTyping(true);
      else sendMsg({ t: 'typing', on: true }).catch(() => {});
    }
    clearTimeout(localTypingTimer);
    localTypingTimer = setTimeout(() => {
      if (!isLiveReady()) return;
      if (v4Transport && v4Transport.onTyping) v4Transport.onTyping(false);
      else sendMsg({ t: 'typing', on: false }).catch(() => {});
    }, 1500);
  });

  if (el.v4ToolsToggle && el.v4ToolsTray) {
    el.v4ToolsToggle.addEventListener('click', () => {
      const nextOpen = el.v4ToolsTray.hidden;
      el.v4ToolsTray.hidden = !nextOpen;
      el.v4ToolsToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });
  }
  if (el.v4TtlSelect) {
    el.v4TtlSelect.addEventListener('change', () => {
      activeTtl = Number(el.v4TtlSelect.value) || 0;
      updateLiveChrome();
      toast(activeTtl > 0 ? 'Auto-burn timer set to ' + (activeTtl >= 60 ? (activeTtl / 60) + 'm' : activeTtl + 's') : 'Auto-burn timer off');
    });
  }
  if (el.v4FileBtn && el.v4FileInput) {
    el.v4FileBtn.addEventListener('click', () => {
      if (!isLiveReady()) { toast('Connect to a peer first'); return; }
      el.v4FileInput.click();
    });
    el.v4FileInput.addEventListener('change', () => {
      const f = el.v4FileInput.files && el.v4FileInput.files[0];
      el.v4FileInput.value = '';
      if (f) sendFileUnified(f);
    });
  }
  if (el.v4VoiceBtn) el.v4VoiceBtn.addEventListener('click', toggleVoiceRecording);
  if (el.voiceCancelBtn) el.voiceCancelBtn.addEventListener('click', cancelVoiceRecording);
  if (el.voiceSendBtn) el.voiceSendBtn.addEventListener('click', finishVoiceRecording);
  if (el.v4LockBtn) el.v4LockBtn.addEventListener('click', () => applyLiveLock(true));
  if (el.v4LockBtnInline) el.v4LockBtnInline.addEventListener('click', () => applyLiveLock(true));
  if (el.v4NukeBtn) el.v4NukeBtn.addEventListener('click', () => applyLiveBurn('panic', true));
  if (el.v4NewRoomBtn) el.v4NewRoomBtn.addEventListener('click', () => resetSession('Ready for a fresh room'));
  if (el.v4QrBtn) el.v4QrBtn.addEventListener('click', openQrModal);
  if (el.v4QrBtnInline) el.v4QrBtnInline.addEventListener('click', openQrModal);

  const closeQr = () => { if (el.v4QrModal) el.v4QrModal.hidden = true; };
  if (el.v4QrClose) el.v4QrClose.addEventListener('click', closeQr);
  if (el.v4QrModal) {
    el.v4QrModal.addEventListener('click', (e) => { if (e.target === el.v4QrModal) closeQr(); });
  }
  if (el.v4QrCopy) {
    el.v4QrCopy.addEventListener('click', () => {
      const val = el.v4TransferLink ? el.v4TransferLink.value : '';
      copyText(val, 'Copied', el.v4QrCopy, el.v4TransferLink, 'Nothing to copy yet');
    });
  }

  // Drag-and-drop chunked E2EE file upload in BOTH Direct Code and Relay modes
  window.addEventListener('dragover', (e) => {
    if (phase !== 'live' || !isLiveReady()) return;
    e.preventDefault();
    if (el.v4DropOverlay) el.v4DropOverlay.hidden = false;
  });
  window.addEventListener('dragleave', (e) => {
    if (el.v4DropOverlay && (!e.relatedTarget || e.relatedTarget.nodeName === 'HTML')) el.v4DropOverlay.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (phase !== 'live' || !isLiveReady()) return;
    e.preventDefault();
    if (el.v4DropOverlay) el.v4DropOverlay.hidden = true;
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) sendFileUnified(f);
  });

  el.sasMatch.addEventListener('click', () => {
    localConfirmed = true;
    el.sasState.textContent = 'Confirmed on your side. Waiting for the other side.';
    if (dc && dc.readyState === 'open' && !sasOkSent) {
      sasOkSent = true;
      sendMsg({ t: 'sas-ok' }).catch(() => { sasOkSent = false; });
    }
    maybeUnlock();
  });
  el.sasMismatch.addEventListener('click', () => {
    ended = true;
    stopPoll();
    try { if (dc) dc.close(); } catch (_) {}
    try { if (pc) pc.close(); } catch (_) {}
    resetSession('The safety numbers did not match. Session ended before anything was shared.');
  });
  el.btnDrawer.addEventListener('click', () => openDrawer(!el.drawer.classList.contains('open')));
  if (el.btnCloseDrawer) el.btnCloseDrawer.addEventListener('click', () => openDrawer(false));
  el.scrim.addEventListener('click', () => openDrawer(false));
  el.btnLock.addEventListener('click', () => { openDrawer(false); applyLiveLock(true); });
  el.btnBurn.addEventListener('click', () => { openDrawer(false); applyLiveBurn('burn', true); });
  el.btnPanic.addEventListener('click', panicWipe);
  if (el.btnCamo) el.btnCamo.addEventListener('click', () => { openDrawer(false); toggleCamo(); });
  if (el.btnDrawerCamo) el.btnDrawerCamo.addEventListener('click', () => { openDrawer(false); setCamo(true); });
  if (el.btnCamoResume) el.btnCamoResume.addEventListener('click', () => setCamo(false));
  if (el.btnCamoWipe) el.btnCamoWipe.addEventListener('click', panicWipe);
  if (el.btnApplyRelay) el.btnApplyRelay.addEventListener('click', applyPrivateRelay);
  if (el.btnClearRelay) el.btnClearRelay.addEventListener('click', clearPrivateRelay);
  if (el.relayUrl && el.drawerRelayUrl) {
    el.relayUrl.addEventListener('input', () => { el.drawerRelayUrl.value = el.relayUrl.value; });
  }
  if (el.btnCopyBuildSha) {
    el.btnCopyBuildSha.addEventListener('click', () => copyText(APP_BUILD_SHA256, 'Build SHA-256 stamp copied', el.btnCopyBuildSha, el.buildShaStamp));
  }
  el.btnUpdate.addEventListener('click', onCheckUpdate);
  el.btnUpdateGet.addEventListener('click', onDownloadUpdate);
  el.updateCmdCopy.addEventListener('click', () => copyText(el.updateCmd.value, 'Command copied', el.updateCmdCopy, el.updateCmd, 'No command ready'));

  wireNativeShareButtons();

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (el.safetyModal && !el.safetyModal.hidden) {
      el.safetyModal.hidden = true;
      return;
    }
    if (el.v4QrModal && !el.v4QrModal.hidden) {
      el.v4QrModal.hidden = true;
      return;
    }
    const now = Date.now();
    if (now - lastEscAt <= 450) {
      lastEscAt = 0;
      openDrawer(false);
      toggleCamo();
      return;
    }
    lastEscAt = now;
    if (!isCamoActive()) {
      openDrawer(false);
      if (el.themePopover && !el.themePopover.hidden) {
        el.themePopover.hidden = true;
        if (el.btnTheme) el.btnTheme.setAttribute('aria-expanded', 'false');
      }
    }
  });
  window.addEventListener('hashchange', handleHash);
  window.addEventListener('resize', syncVisualViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncVisualViewport, { passive: true });
    window.visualViewport.addEventListener('scroll', syncVisualViewport, { passive: true });
  }
}

async function sendChat() {
  const t = el.chatInput.value.trim();
  if (!t || !isLiveReady()) return;
  try {
    const ttl = activeTtl;
    const msgId = 'm' + randHex(4);
    const replyTo = pendingReply ? { id: pendingReply.id, who: pendingReply.who, text: pendingReply.text } : null;
    const payload = { t: 'msg', id: msgId, text: t, ttl };
    if (replyTo) payload.replyTo = replyTo;
    const sentMeta = await sendLiveObj(payload, 1, ttl);
    addBubble({
      id: msgId,
      mine: true,
      kind: 'text',
      text: t,
      replyTo,
      ttlSec: ttl,
      seq: sentMeta && sentMeta.seq != null ? sentMeta.seq : null,
      crcHex: (sentMeta && sentMeta.crcHex) || ''
    });
    setPendingReply(null);
    el.chatInput.value = '';
    autoResizeChatInput();
    if (el.emojiPickerBar) el.emojiPickerBar.hidden = true;
    if (el.btnEmojiPicker) el.btnEmojiPicker.setAttribute('aria-expanded', 'false');
    if (v4Transport && v4Transport.onTyping) v4Transport.onTyping(false);
    else sendMsg({ t: 'typing', on: false }).catch(() => {});
  } catch (e) {
    toast(e && e.message ? e.message : 'Send failed');
  }
}

// ---- bulletproof synchronous dual-path copy (Comet + Safari + Chromium + Mobile) ----
function flashCopyBtn(btn, label, copied) {
  if (!btn) return;
  if (!btn.dataset.copyOrig) btn.dataset.copyOrig = btn.textContent;
  btn.textContent = label;
  btn.classList.toggle('is-copied', Boolean(copied));
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.textContent = btn.dataset.copyOrig || 'Copy';
    btn.classList.remove('is-copied');
  }, 1900);
}

function selectSourceEl(sourceEl) {
  if (!sourceEl) return false;
  try {
    if (sourceEl.tagName === 'TEXTAREA' || sourceEl.tagName === 'INPUT') {
      try { sourceEl.focus({ preventScroll: true }); } catch (_) { sourceEl.focus(); }
      sourceEl.select();
      try { sourceEl.setSelectionRange(0, String(sourceEl.value || '').length); } catch (_) {}
      return true;
    }
    const range = document.createRange();
    range.selectNodeContents(sourceEl);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }
  } catch (_) {}
  return false;
}

function execCommandCopy(text, sourceEl) {
  let ok = false;
  const prevActive = document.activeElement;
  const sx = window.scrollX;
  const sy = window.scrollY;
  const ta = document.createElement('textarea');
  ta.className = 'sr-copy-buffer';
  ta.setAttribute('aria-hidden', 'true');
  ta.setAttribute('tabindex', '-1');
  ta.value = text;
  ta.readOnly = false;
  document.body.appendChild(ta);
  try {
    try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); }
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (_) {}
    ok = document.execCommand('copy') === true;
    if (!ok) {
      ta.contentEditable = 'true';
      ta.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(ta);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      try { ta.setSelectionRange(0, text.length); } catch (_) {}
      ok = document.execCommand('copy') === true;
      if (sel) sel.removeAllRanges();
    }
  } catch (_) {
    ok = false;
  }
  ta.remove();

  // Secondary synchronous attempt directly on visible form field for strict WebViews.
  if (!ok && sourceEl && (sourceEl.tagName === 'TEXTAREA' || sourceEl.tagName === 'INPUT')) {
    const wasRo = sourceEl.readOnly;
    try {
      sourceEl.readOnly = false;
      try { sourceEl.focus({ preventScroll: true }); } catch (_) { sourceEl.focus(); }
      sourceEl.select();
      try { sourceEl.setSelectionRange(0, String(sourceEl.value || '').length); } catch (_) {}
      ok = document.execCommand('copy') === true;
    } catch (_) {
      ok = false;
    }
    sourceEl.readOnly = wasRo;
  }

  try {
    if (prevActive && prevActive !== document.body && typeof prevActive.focus === 'function') {
      prevActive.focus({ preventScroll: true });
    }
  } catch (_) {}
  if (window.scrollX !== sx || window.scrollY !== sy) {
    window.scrollTo(sx, sy);
  }
  return ok;
}

function copyText(text, okMsg, triggerBtn, sourceEl, emptyMsg) {
  const val = String(text || '');
  if (!val) {
    toast(emptyMsg || 'Nothing to copy yet');
    return;
  }
  let settled = false;
  const finishSuccess = () => {
    if (settled) return;
    settled = true;
    flashCopyBtn(triggerBtn, 'Copied', true);
    toast(okMsg || 'Copied');
  };
  const finishFailure = () => {
    if (settled) return;
    settled = true;
    const selected = selectSourceEl(sourceEl);
    const hasShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    flashCopyBtn(triggerBtn, selected ? 'Selected' : 'Copy failed', false);
    toast(selected
      ? (hasShare ? 'Selected. Tap Copy or use Share.' : 'Selected. Tap Copy on your device.')
      : 'Copy blocked by browser');
  };

  // 1) Synchronous copy INSIDE the click gesture BEFORE any await/Promise microtask.
  const syncOk = execCommandCopy(val, sourceEl);

  // 2) Same tick: also race navigator.clipboard.writeText with a 600ms timeout so hanging prompts never stall.
  if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    let timer = 0;
    const timeoutP = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('clipboard_timeout')), 600);
    });
    try {
      Promise.race([Promise.resolve(navigator.clipboard.writeText(val)), timeoutP])
        .then(() => {
          clearTimeout(timer);
          finishSuccess();
        })
        .catch(() => {
          clearTimeout(timer);
          if (syncOk) finishSuccess();
          else finishFailure();
        });
    } catch (_) {
      clearTimeout(timer);
      if (syncOk) finishSuccess();
      else finishFailure();
    }
  } else if (syncOk) {
    finishSuccess();
  } else {
    finishFailure();
  }
}

function shareText(payload, fallbackFn) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    if (fallbackFn) fallbackFn();
    return;
  }
  navigator.share(payload).catch((err) => {
    if (err && err.name === 'AbortError') return;
    if (fallbackFn) fallbackFn();
  });
}

window.__ephCopyText = copyText;
window.__ephShareText = shareText;
window.__ephDrawQr = function (canvas, text) {
  const m = qrEncode(TE.encode(text));
  const pal = getQrPalette();
  qrDraw(canvas, m, pal.fg, pal.bg);
};

// Unified bridge for v4 WASM + SPAKE2+ WS Relay controller
window.__ephBridge = {
  DEFAULT_RELAY_URL,
  async attachV4Transport(adapter) {
    v4Transport = adapter;
    ended = false;
    liveLocked = false;
    liveNuked = false;
    safetyVerified = false;
    peerOnline = Boolean(adapter.peerOnline);
    transportLabel = adapter.transportLabel || 'E2EE Relay';
    if (adapter.sasHex) {
      try {
        const th = await sha256(TE.encode('eph-v4-sas|' + adapter.sasHex));
        sasText = await sasFrom(th);
      } catch (_) {}
    }
    setPhase('live');
    updateLiveChrome();
    if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
  },
  updateV4Status(patch) {
    if (!v4Transport) return;
    if (patch.peerOnline !== undefined) peerOnline = Boolean(patch.peerOnline);
    if (patch.peerTyping !== undefined) peerTyping = Boolean(patch.peerTyping);
    if (patch.transportLabel !== undefined) transportLabel = String(patch.transportLabel);
    if (patch.locked) liveLocked = true;
    updateLiveChrome();
  },
  receiveV4Obj(obj, meta) {
    handleLiveObj(obj, meta);
  },
  onV4Nuke(reason) {
    applyLiveBurn(reason || 'panic', false);
  },
  onV4Lock() {
    applyLiveLock(false);
  },
  addSys,
  toast,
  waitChannelDrain,
  setMode,
  setRRole,
  getPhase: () => phase,
  isV4Active: () => Boolean(v4Transport),
  getActiveTtl: () => activeTtl
};

// ---- updates (only ever started by a click) ----
let update = null;

function updateCommand() {
  if (/Windows/.test(navigator.userAgent)) {
    return 'irm ' + LAUNCHER_RAW + '03-build/output/icon/install-windows.ps1 | iex';
  }
  return 'd="$HOME/.local/share/ephemeral-chat"; mkdir -p "$d" && curl -fsSL -o "$d/launch-and-update.sh" ' +
    LAUNCHER_RAW + 'scripts/launch-and-update.sh && bash "$d/launch-and-update.sh"';
}

async function onCheckUpdate() {
  el.btnUpdate.disabled = true;
  el.updateResult.hidden = true;
  el.updateState.textContent = 'Checking release manifest...';
  try {
    update = await checkForUpdate(APP_COMMIT);
    const via = update.source === 'origin' ? 'verified manifest' : 'GitHub';
    if (update.upToDate) {
      el.updateState.textContent = 'Up to date (' + APP_COMMIT + ', via ' + via + ').';
    } else {
      el.updateState.textContent = 'Update available (' + update.commit + ', via ' + via + ').';
      el.updateCmd.value = updateCommand();
      el.updateResult.hidden = false;
    }
  } catch (e) {
    el.updateState.textContent = 'Could not check for updates. ' + (e && e.message ? e.message : '');
  }
  el.btnUpdate.disabled = false;
}

// A plain link would only show the source (GitHub serves it as text), so verify and save it here.
async function onDownloadUpdate() {
  try {
    const bytes = await downloadVerified(update);
    const href = URL.createObjectURL(new Blob([bytes], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = 'ephemeral-chat-v3.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    toast('Verified and saved. Open the new file to use it.');
  } catch (e) {
    toast(e && e.message ? e.message : 'Download failed');
  }
}

// ---- boot & fragment routing ----
async function handleHash() {
  if (phase !== 'forge') return;
  const h = location.hash;
  if (!h || h.length < 4) return;
  const kf = parseKeyFragment(h);
  if (kf) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    try {
      const env = await openEnvelope(kf.wrapBytes, kf.sealedB64);
      await autoJoinFromEnv(env);
    } catch (_) {
      toast('Could not open the invite link');
    }
    return;
  }
  const sf = parseSlotFragment(h);
  if (sf) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    await autoJoinRelay(sf.slot, sf.wrapBytes);
  }
}

async function boot() {
  document.documentElement.dataset.build = APP_VERSION + ' ' + APP_COMMIT;
  cacheEls();
  wireEvents();
  if (el.relayUrl && !el.relayUrl.value.trim()) {
    const qs = new URLSearchParams(location.search);
    el.relayUrl.value = (qs.get('signal') || qs.get('relay') || DEFAULT_RELAY_URL).trim();
  }
  if (el.buildShaStamp) el.buildShaStamp.textContent = APP_BUILD_SHA256;
  setPhase('forge');
  syncVisualViewport();
  if (el.btnLock) el.btnLock.disabled = true;
  if (el.btnBurn) el.btnBurn.disabled = true;
  await handleHash();
}

boot();
