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
const CHUNK_SIZE = 64 * 1024;
const CHUNK_SIZE_MAX = 128 * 1024;
const WS_CHUNK_SIZE = 32 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const DC_MAX_BUFFERED = 2 * 1024 * 1024;
const DC_LOW_THRESHOLD = 512 * 1024;
const ENCRYPT_PIPELINE = 6;
const EPHB_MAGIC = [0x45, 0x50, 0x48, 0x42]; // "EPHB" raw binary chunk header
const EPHB_HDR_LEN = 32; // 20B header + 12B AES-GCM IV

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
const pendingBinaryStreams = new Map();
const orphanBinaryChunks = new Map();
let nextStreamSeq = 1;
let sessionObjectUrls = [];
const activeBurnTimers = new Set();

// ---- v3.6.0 room rules, preview-only vault & shield state ----
const DEFAULT_ROOM_RULES = {
  previewOnly: true,
  screenshotShield: 'alert',
  defaultTtl: 0,
  note: ''
};
const VALID_RULE_TTLS = new Set([0, 3, 10, 30, 60, 300]);
const TEXT_PREVIEW_CAP = 500 * 1024;
let activeRoomRules = { ...DEFAULT_ROOM_RULES };
let roomRole = 'host'; // 'host' | 'peer'
let awaitingRulesAgreement = false;
let peerAgreedRules = false;
let pendingRulesSend = false;
let lastReceivedRoomRules = null;

const fileVault = new Map();
let activePreviewFileId = '';
let activePreviewZoom = 1;
let activePreviewTempUrls = [];
let pendingBannerFileId = '';
const dlRequestQueue = [];

let shieldActive = false;
let shieldEnabled = true;
let blurPeekEnabled = true;
let shieldHoldLocked = false;
const activePeekPointers = new Set();
let shieldEventCount = 0;
let peerAlertCount = 0;
let lastCaptureAlertAt = 0;
let lastLocalShieldAt = 0;
let lastLocalShieldReason = '';
let suppressShieldUntil = 0;
let shieldEvents = [];
let lastShieldWatermarkKey = '';

// ---- viewport lock & jitter-free composer resize state ----
let vvRaf = 0;
let lastVvH = 0;
let lastVvTop = 0;
let lastKbOpen = false;
let lastComposerH = 38;
let composerMirror = null;

// ---- replies, reactions & emoji picker state ----
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '😮', '👀'];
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
    'hostRulesPanel', 'hostRulesBadge', 'rulePreviewOnly', 'ruleScreenshotShield', 'ruleDefaultTtl', 'ruleHostNote',
    'btnDrawer', 'btnCloseDrawer', 'drawer', 'scrim', 'btnLock', 'btnBurn', 'btnPanic', 'drawerSuite', 'toast',
    'btnCamo', 'btnDrawerCamo', 'btnCamoResume', 'btnCamoWipe', 'themePopover', 'btnTheme',
    'drawerRelayUrl', 'btnApplyRelay', 'btnClearRelay', 'drawerRelayState', 'buildShaStamp', 'btnCopyBuildSha',
    'btnUpdate', 'updateState', 'updateResult', 'btnUpdateGet', 'updateCmd', 'updateCmdCopy',
    'v4LiveBar', 'v4PresenceDot', 'v4PresenceText', 'v4TransportTag',
    'v4ShieldPill', 'v4ShieldLabel', 'roomWatermarkLayer', 'vaultWatermarkLayer',
    'dlRequestBanner', 'dlRequestText', 'dlReqAllowBtn', 'dlReqDenyBtn', 'dlReqDismissBtn',
    'v4VerifyPill', 'v4VerifyLabel', 'safetyModal', 'safetyModalTitle', 'safetyModalDesc', 'safetySasGrid', 'safetyCopyBtn', 'safetyConfirmBtn', 'safetyCloseBtn',
    'roomAgreementModal', 'roomAgreementList', 'roomAgreementNote', 'btnAgreeRules', 'btnDeclineRules',
    'shieldModal', 'shieldLocalCount', 'shieldPeerCount', 'shieldVaultCount', 'shieldRulesSummary', 'shieldModalClose', 'shieldModalCloseTop', 'btnToggleRoomShield', 'btnToggleBlurPeek',
    'vaultPreviewModal', 'vaultPreviewName', 'vaultPreviewType', 'vaultPreviewSize', 'vaultZoomGroup', 'vaultZoomOut', 'vaultZoomVal', 'vaultZoomIn', 'vaultPreviewAction', 'vaultPreviewClose', 'vaultPreviewStage', 'vaultPreviewFoot',
    'roomPrivacyCurtain', 'curtainReason', 'btnCurtainReturn',
    'v4ToolsToggle', 'v4TtlPill', 'v4ToolsTray', 'v4TtlSelect',
    'v4QrBtn', 'v4QrBtnInline', 'v4LockBtn', 'v4LockBtnInline', 'v4NukeBtn',
    'v4NukeBanner', 'v4NukeText', 'v4NewRoomBtn',
    'v4FileBtn', 'v4FileInput', 'v4VoiceBtn', 'v4FileProgress',
    'liveTransferBar', 'liveTransferFill', 'liveVoiceBar', 'voiceRecTimer', 'voiceCancelBtn', 'voiceSendBtn',
    'v4TypingIndicator',
    'replyComposeBar', 'replyComposeWho', 'replyComposeText', 'replyCancelBtn',
    'emojiPickerBar', 'btnEmojiPicker',
    'v4DropOverlay', 'v4QrModal', 'v4QrTitle', 'v4QrDesc', 'v4TransferQr', 'v4TransferLink', 'v4QrCopy', 'v4QrShare', 'v4QrClose'
  ];
  for (const id of ids) el[id] = $(id);
}

// ---- rAF-coalesced visualViewport live shell lock (zero keystroke jump) ----
function applyVisualViewportSync() {
  vvRaf = 0;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const vv = window.visualViewport;
  const rawH = vv ? vv.height : window.innerHeight;
  const rawTop = vv ? vv.offsetTop : 0;
  const vh = Math.round(rawH);
  const vtop = Math.max(0, Math.round(rawTop));

  // Ignore < 2px sub-pixel micro-jitter from WebKit toolbar/caret animations.
  if (vh > 100 && Math.abs(vh - lastVvH) >= 2) {
    lastVvH = vh;
    document.documentElement.style.setProperty('--vvh', vh + 'px');
    document.documentElement.style.setProperty('--app-vh', vh + 'px');
  }
  if (Math.abs(vtop - lastVvTop) >= 2 || (lastVvTop === 0 && vtop === 0)) {
    lastVvTop = vtop;
    document.documentElement.style.setProperty('--vv-top', vtop + 'px');
    document.documentElement.style.setProperty('--app-vtop', vtop + 'px');
  }

  const kbOpen = phase === 'live' && Boolean(vv && (window.innerHeight - vv.height > 120));
  if (kbOpen !== lastKbOpen) {
    lastKbOpen = kbOpen;
    document.body.classList.toggle('kb-open', kbOpen);
    if (kbOpen) {
      suppressShieldTemp(1200);
      const log = el.chatLog;
      if (log && log.scrollHeight - log.scrollTop - log.clientHeight < 160) {
        log.scrollTop = log.scrollHeight;
      }
    }
  }
}

function syncVisualViewport() {
  if (typeof window === 'undefined') return;
  if (vvRaf) return;
  vvRaf = window.requestAnimationFrame(applyVisualViewportSync);
}

// ---- stage machine ----
function setPhase(p) {
  phase = p;
  document.documentElement.dataset.phase = p;
  document.body.classList.toggle('phase-live', p === 'live');
  const map = { forge: 'stageForge', verify: 'stageVerify', live: 'stageLive', note: 'stageNote' };
  for (const key of Object.keys(map)) {
    const sec = el[map[key]] || document.getElementById(map[key]);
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
  syncRoomShield();
  updateLiveChrome();
}

function isLiveReady() {
  if (liveLocked || liveNuked || awaitingRulesAgreement) return false;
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
    else if (peerOnline) el.v4PresenceText.textContent = 'Peer online';
    else el.v4PresenceText.textContent = 'Waiting for peer';
  }
  if (el.v4TypingIndicator) {
    const showTyping = Boolean(peerTyping && !liveLocked && !liveNuked && phase === 'live');
    el.v4TypingIndicator.classList.toggle('is-visible', showTyping);
    el.v4TypingIndicator.setAttribute('aria-hidden', showTyping ? 'false' : 'true');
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
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('awaiting-agreement', awaitingRulesAgreement && phase === 'live' && !liveNuked);
  }
  if (el.v4ShieldLabel) {
    if (!shieldEnabled) el.v4ShieldLabel.textContent = 'Shield off';
    else el.v4ShieldLabel.textContent = shieldEventCount > 0 ? ('Protected ' + shieldEventCount) : 'Protected';
  }
  if (el.v4ShieldPill) {
    el.v4ShieldPill.dataset.armed = shieldEnabled ? 'true' : 'false';
    el.v4ShieldPill.classList.toggle('is-alert', shieldEnabled && (shieldEventCount > 0 || peerAlertCount > 0));
  }
  if (el.btnToggleRoomShield) el.btnToggleRoomShield.setAttribute('aria-pressed', shieldEnabled ? 'true' : 'false');
  if (el.btnToggleBlurPeek) el.btnToggleBlurPeek.setAttribute('aria-pressed', blurPeekEnabled ? 'true' : 'false');
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('room-shield-active', shieldActive && shieldEnabled);
    document.body.classList.toggle('shield-blur-peek', shieldActive && blurPeekEnabled);
  }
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
  try { ch.binaryType = 'arraybuffer'; } catch (_) {}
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
    if (unlocked && roomRole === 'host' && pendingRulesSend && ckS) {
      sendHostRulesIfNeeded(false);
    }
    updateLiveChrome();
    if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
  };
  ch.onmessage = (ev) => {
    if (ev.data instanceof ArrayBuffer) {
      receiveBinaryFrame(ev.data);
      return;
    }
    onFrame(ev.data);
  };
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

function scheduleBurn(div, ttlSec, labelEl, rawBufferRef, urlToRevoke, vaultFileId) {
  if (!ttlSec || ttlSec <= 0) return;
  let rem = ttlSec;
  if (labelEl) labelEl.textContent = rem + 's';
  const id = setInterval(() => {
    rem -= 1;
    if (rem <= 0) {
      clearInterval(id);
      activeBurnTimers.delete(id);
      if (vaultFileId) {
        purgeVaultEntry(vaultFileId);
      } else {
        try { if (rawBufferRef && rawBufferRef.fill) rawBufferRef.fill(0); } catch (_) {}
        if (urlToRevoke) { try { URL.revokeObjectURL(urlToRevoke); } catch (_) {} }
      }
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
function clampQuickBarToViewport(bar) {
  if (!bar || bar.hidden) return;
  bar.style.setProperty('--qb-shift', '0px');
  requestAnimationFrame(() => {
    if (!bar || bar.hidden) return;
    const r = bar.getBoundingClientRect();
    const vw = window.innerWidth || 390;
    const pad = 12;
    let shift = 0;
    if (r.left < pad) shift = pad - r.left;
    else if (r.right > vw - pad) shift = (vw - pad) - r.right;
    if (Math.abs(shift) > 0.5) {
      bar.style.setProperty('--qb-shift', Math.round(shift) + 'px');
    }
  });
}

function closeQuickBar() {
  if (openQuickBarEl) {
    openQuickBarEl.hidden = true;
    openQuickBarEl.style.setProperty('--qb-shift', '0px');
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
  actHint.setAttribute('aria-label', 'Reply or react');
  actHint.innerHTML = '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>';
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
  if (opts.kind === 'voice' || opts.kind === 'file') {
    const entry = registerVaultEntry(msgId, opts);
    renderVaultBubble(div, entry);
    scheduleBurn(div, opts.ttlSec || 0, ttlSpan, opts.bytes, '', entry.fileId);
  } else {
    const body = document.createElement('div');
    body.className = 'v4-msg-body';
    body.textContent = String(opts.text || '');
    div.appendChild(body);
    scheduleBurn(div, opts.ttlSec || 0, ttlSpan, null, '', '');
  }

  const reactRow = document.createElement('div');
  reactRow.className = 'msg-reactions';

  const quickBar = document.createElement('div');
  quickBar.className = 'msg-quick-bar';
  quickBar.hidden = true;

  const replyBtn = document.createElement('button');
  replyBtn.type = 'button';
  replyBtn.className = 'quick-reply-btn';
  replyBtn.setAttribute('aria-label', 'Reply');
  replyBtn.title = 'Reply';
  replyBtn.innerHTML = '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>';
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
  moreBtn.className = 'quick-more-btn';
  moreBtn.innerHTML = '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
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
      clampQuickBarToViewport(quickBar);
    }
  };
  actHint.addEventListener('click', toggleQuick);
  div.addEventListener('click', (e) => {
    // When Hold-to-Peek blur is armed, tapping a bubble never opens the react bar.
    if (blurPeekEnabled && shieldActive && shieldEnabled) return;
    if (e.target && e.target.closest && e.target.closest('a, audio, video, button, canvas, .vault-media-shell, .vault-req-bar, .msg-reply-quote, .msg-act-hint')) return;
    toggleQuick(e);
  });

  // Single-message Hold-to-Peek reveal handlers when Blur Shield is armed
  const startPeek = (e) => {
    if (!blurPeekEnabled || !shieldActive || !shieldEnabled) return;
    if (e && e.target && e.target.closest && e.target.closest('.msg-act-hint, button, a, .react-pill, .msg-reply-quote, .msg-quick-bar, .quick-more-strip')) return;
    if (e && e.touches && e.touches.length > 1) {
      clearAllPeeks();
      return;
    }
    if (e && e.pointerId != null) {
      if (activePeekPointers.size > 0 && !activePeekPointers.has(e.pointerId)) {
        clearAllPeeks();
        return;
      }
      activePeekPointers.add(e.pointerId);
    }
    document.querySelectorAll('.msg-wrap.is-peeking').forEach((n) => {
      if (n !== wrap) n.classList.remove('is-peeking');
    });
    wrap.classList.add('is-peeking');
  };
  const stopPeek = (e) => {
    if (e && e.pointerId != null) activePeekPointers.delete(e.pointerId);
    wrap.classList.remove('is-peeking');
  };
  wrap.addEventListener('pointerdown', startPeek);
  wrap.addEventListener('pointerup', stopPeek);
  wrap.addEventListener('pointercancel', stopPeek);
  wrap.addEventListener('pointerleave', stopPeek);
  wrap.addEventListener('touchend', stopPeek, { passive: true });
  wrap.addEventListener('touchcancel', stopPeek, { passive: true });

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
      }, 3500);
    }
    updateLiveChrome();
  } else if (obj.t === 'file-meta') {
    handleIncomingFileMeta(obj, seq, crcHex);
  } else if (obj.t === 'shield-state') {
    handleIncomingShieldState(obj);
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
  } else if (obj.t === 'room-rules') {
    handleIncomingRoomRules(obj.rules);
  } else if (obj.t === 'rules-agreed') {
    addSys('Peer agreed to room settings and joined.');
    toast('Peer agreed to room settings.');
  } else if (obj.t === 'rules-declined') {
    addSys('Invited peer declined room settings and left.');
    toast('Peer declined room settings and left.');
  } else if (obj.t === 'dl-req') {
    handleIncomingDlReq(obj);
  } else if (obj.t === 'dl-res') {
    handleIncomingDlRes(obj);
  } else if (obj.t === 'dl-used') {
    handleIncomingDlUsed(obj);
  } else if (obj.t === 'capture-alert' || obj.t === 'screenshot_shield_event') {
    handleIncomingCaptureAlert(obj);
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
  enterRoomWithRole(role === 'offer' ? 'host' : 'peer');
  setPhase('live');
  for (const t of pendingFrames) addBubble({ mine: false, kind: 'text', text: t, ttlSec: 0 });
  pendingFrames = [];
  updateLiveChrome();
  if (roomRole === 'host') {
    sendHostRulesIfNeeded(false);
  }
  if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
}

// ---- 10x faster pipelined raw binary EPHB file & image streaming ----
function pickActiveChunkSize() {
  const activePc = (v4Transport && v4Transport.getPc) ? v4Transport.getPc() : pc;
  const maxMsg = activePc && activePc.sctp && activePc.sctp.maxMessageSize ? activePc.sctp.maxMessageSize : 0;
  if (maxMsg >= 262144) return CHUNK_SIZE_MAX;
  return CHUNK_SIZE;
}

function getActiveDataChannel() {
  if (v4Transport && v4Transport.getDc) return v4Transport.getDc();
  return (dc && dc.readyState === 'open') ? dc : null;
}

function packEphbFrame(dir, streamId, chunkIdx, totalChunks, iv, ctBytes) {
  const out = new Uint8Array(EPHB_HDR_LEN + ctBytes.length);
  const dv = new DataView(out.buffer);
  out[0] = EPHB_MAGIC[0]; out[1] = EPHB_MAGIC[1]; out[2] = EPHB_MAGIC[2]; out[3] = EPHB_MAGIC[3];
  out[4] = 1; // version
  out[5] = 0; // flags
  dv.setUint16(6, dir & 0xffff, true);
  dv.setUint32(8, streamId >>> 0, true);
  dv.setUint32(12, chunkIdx >>> 0, true);
  dv.setUint32(16, totalChunks >>> 0, true);
  out.set(iv, 20);
  out.set(ctBytes, EPHB_HDR_LEN);
  return out.buffer;
}

function ephbAad(dir, streamId, chunkIdx, totalChunks) {
  return TE.encode('EPHB|' + dir + '|' + (streamId >>> 0) + '|' + (chunkIdx >>> 0) + '|' + (totalChunks >>> 0));
}

async function handleIncomingFileMeta(obj, seq, crcHex) {
  try {
    const streamId = Number(obj.streamId) >>> 0;
    const total = Math.max(1, Number(obj.total) || 1);
    const size = Math.max(0, Number(obj.size) || 0);
    const chunkSize = Math.max(1024, Number(obj.chunkSize) || CHUNK_SIZE);
    const rawFk = ub64u(obj.fk);
    const fileKey = await crypto.subtle.importKey('raw', rawFk, { name: 'AES-GCM' }, false, ['decrypt']);
    try { rawFk.fill(0); } catch (_) {}
    const entry = {
      streamId,
      msgId: obj.msgId ? String(obj.msgId) : ('m' + randHex(4)),
      kind: obj.kind === 'voice' ? 'voice' : 'file',
      name: String(obj.name || 'file.bin'),
      mime: String(obj.mime || 'application/octet-stream'),
      dur: Number(obj.dur || 0),
      total,
      size,
      chunkSize,
      dir: Number(obj.dir || 0),
      ttl: Number(obj.ttl || 0),
      fileKey,
      buf: new Uint8Array(size),
      seen: new Uint8Array(total),
      got: 0,
      bytesGot: 0,
      startedAt: performance.now(),
      seq,
      crcHex
    };
    pendingBinaryStreams.set(streamId, entry);
    const orphans = orphanBinaryChunks.get(streamId);
    if (orphans && orphans.length) {
      orphanBinaryChunks.delete(streamId);
      for (const b of orphans) await receiveBinaryFrame(b);
    }
  } catch (_) {
    addSys('Failed to initialize incoming binary transfer.');
  }
}

async function receiveBinaryFrame(arrayBuf) {
  if (!(arrayBuf instanceof ArrayBuffer) || arrayBuf.byteLength < EPHB_HDR_LEN + 16) return;
  const u = new Uint8Array(arrayBuf);
  if (u[0] !== EPHB_MAGIC[0] || u[1] !== EPHB_MAGIC[1] || u[2] !== EPHB_MAGIC[2] || u[3] !== EPHB_MAGIC[3]) return;
  if (u[4] !== 1) return;
  const dv = new DataView(arrayBuf);
  const dir = dv.getUint16(6, true);
  const streamId = dv.getUint32(8, true);
  const chunkIdx = dv.getUint32(12, true);
  const total = dv.getUint32(16, true);
  const entry = pendingBinaryStreams.get(streamId);
  if (!entry) {
    let q = orphanBinaryChunks.get(streamId);
    if (!q) { q = []; orphanBinaryChunks.set(streamId, q); }
    if (q.length < 256) q.push(arrayBuf);
    return;
  }
  if (chunkIdx >= entry.total || total !== entry.total || entry.seen[chunkIdx]) return;
  try {
    const iv = u.subarray(20, EPHB_HDR_LEN);
    const ct = u.subarray(EPHB_HDR_LEN);
    const aad = ephbAad(dir, streamId, chunkIdx, total);
    const pt = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad }, entry.fileKey, ct
    ));
    const offset = chunkIdx * entry.chunkSize;
    if (offset + pt.length <= entry.buf.length) {
      entry.buf.set(pt, offset);
    }
    entry.seen[chunkIdx] = 1;
    entry.got += 1;
    entry.bytesGot += pt.length;
    const elapsedSec = Math.max(0.001, (performance.now() - entry.startedAt) / 1000);
    const mbps = (entry.bytesGot / (1024 * 1024)) / elapsedSec;
    const pct = Math.round((entry.got / entry.total) * 100);
    if (entry.got < entry.total) {
      showTransferProgress('Receiving ' + entry.name + ' ' + pct + '% (' + mbps.toFixed(1) + ' MB/s)', pct);
      return;
    }
    showTransferProgress('', 0);
    pendingBinaryStreams.delete(streamId);
    if (entry.kind === 'voice') {
      addBubble({
        id: entry.msgId, mine: false, kind: 'voice', bytes: entry.buf,
        mime: entry.mime, fileName: entry.name, durationMs: entry.dur || 1000,
        ttlSec: entry.ttl, seq: entry.seq, crcHex: entry.crcHex
      });
    } else {
      addBubble({
        id: entry.msgId, mine: false, kind: 'file', bytes: entry.buf,
        fileName: entry.name, mime: entry.mime, ttlSec: entry.ttl,
        seq: entry.seq, crcHex: entry.crcHex
      });
    }
  } catch (_) {
    showTransferProgress('', 0);
    pendingBinaryStreams.delete(streamId);
    addSys('Dropped corrupted encrypted binary chunk.');
  }
}

async function maybeStripImageExif(file, rawBytes) {
  const mime = (file.type || '').toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp)$/.test(mime)) return { bytes: rawBytes, mime: file.type || 'application/octet-stream' };
  if (rawBytes.length > 18 * 1024 * 1024) return { bytes: rawBytes, mime };
  try {
    let source = null;
    let natW = 0;
    let natH = 0;
    let cleanup = null;
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(new Blob([rawBytes], { type: mime }));
        source = bmp; natW = bmp.width; natH = bmp.height;
        cleanup = () => { try { bmp.close(); } catch (_) {} };
      } catch (_) {}
    }
    if (!source) {
      const imgUrl = URL.createObjectURL(new Blob([rawBytes], { type: mime }));
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        const to = setTimeout(() => reject(new Error('img_timeout')), 4000);
        im.onload = () => { clearTimeout(to); resolve(im); };
        im.onerror = () => { clearTimeout(to); reject(new Error('img_decode_fail')); };
        im.src = imgUrl;
      });
      source = img; natW = img.naturalWidth; natH = img.naturalHeight;
      cleanup = () => { try { URL.revokeObjectURL(imgUrl); } catch (_) {} };
    }
    try {
      if (!natW || !natH) return { bytes: rawBytes, mime };
      // Smart photo downscaling ONLY for huge >1.5 MB photos so large phone shots fly over P2P.
      const shouldScale = rawBytes.length > 1.5 * 1024 * 1024 && Math.max(natW, natH) > 2048;
      const scale = shouldScale ? (2048 / Math.max(natW, natH)) : 1;
      const outW = Math.max(1, Math.round(natW * scale));
      const outH = Math.max(1, Math.round(natH * scale));
      const outMime = shouldScale ? 'image/webp' : (mime === 'image/png' ? 'image/png' : (mime === 'image/webp' ? 'image/webp' : 'image/jpeg'));
      const quality = shouldScale ? 0.86 : 0.92;
      let strippedBlob = null;
      if (typeof OffscreenCanvas === 'function') {
        const oc = new OffscreenCanvas(outW, outH);
        const octx = oc.getContext('2d');
        if (octx) {
          octx.drawImage(source, 0, 0, outW, outH);
          strippedBlob = await oc.convertToBlob({ type: outMime, quality });
        }
      }
      if (!strippedBlob) {
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return { bytes: rawBytes, mime };
        ctx.drawImage(source, 0, 0, outW, outH);
        strippedBlob = await new Promise((resolve) => canvas.toBlob(resolve, outMime, quality));
      }
      if (!strippedBlob || strippedBlob.size === 0) return { bytes: rawBytes, mime };
      return { bytes: new Uint8Array(await strippedBlob.arrayBuffer()), mime: strippedBlob.type || outMime };
    } finally {
      if (cleanup) cleanup();
    }
  } catch (_) {
    return { bytes: rawBytes, mime: file.type || 'application/octet-stream' };
  }
}

async function sendBinaryChunks(bytes, meta) {
  if (!isLiveReady()) {
    toast('Connect to a peer before sending');
    return;
  }
  const msgId = 'm' + randHex(4);
  const frameType = meta.kind === 'voice' ? 2 : 3;
  const ttl = activeTtl;
  const activeDc = getActiveDataChannel();
  const useRawBinary = Boolean(activeDc && activeDc.readyState === 'open' && typeof crypto.subtle !== 'undefined');
  const startedAt = performance.now();

  // Show progressive local bubble immediately before streaming finishes.
  addBubble({
    id: msgId,
    mine: true,
    kind: meta.kind === 'voice' ? 'voice' : 'file',
    fileName: meta.name,
    mime: meta.mime,
    bytes,
    durationMs: meta.dur || 1000,
    ttlSec: ttl
  });

  try {
    if (useRawBinary) {
      try { activeDc.binaryType = 'arraybuffer'; } catch (_) {}
      const chunkSize = pickActiveChunkSize();
      const total = Math.max(1, Math.ceil(bytes.length / chunkSize));
      const streamId = (nextStreamSeq++ + Math.floor(Math.random() * 100000)) >>> 0;
      const rawFk = crypto.getRandomValues(new Uint8Array(32));
      const fileKey = await crypto.subtle.importKey('raw', rawFk, { name: 'AES-GCM' }, false, ['encrypt']);
      const dir = sendDir & 1;

      await sendLiveObj({
        t: 'file-meta',
        streamId,
        msgId,
        kind: meta.kind,
        name: meta.name,
        mime: meta.mime,
        size: bytes.length,
        total,
        chunkSize,
        dir,
        ttl,
        dur: meta.dur || 0,
        fk: b64u(rawFk)
      }, frameType, ttl);
      try { rawFk.fill(0); } catch (_) {}

      // 6-wide sliding-window AES-GCM encryption pipeline -> raw ArrayBuffer send (zero base64!).
      let nextIdx = 0;
      let sentBytes = 0;
      const encryptOne = async (idx) => {
        const start = idx * chunkSize;
        const slice = bytes.subarray(start, Math.min(bytes.length, start + chunkSize));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const aad = ephbAad(dir, streamId, idx, total);
        const ct = new Uint8Array(await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: aad }, fileKey, slice
        ));
        return { idx, len: slice.length, frame: packEphbFrame(dir, streamId, idx, total, iv, ct) };
      };

      const inflight = [];
      for (; nextIdx < total && inflight.length < ENCRYPT_PIPELINE; nextIdx++) {
        inflight.push(encryptOne(nextIdx));
      }
      while (inflight.length > 0) {
        const ready = await inflight.shift();
        if (nextIdx < total) {
          inflight.push(encryptOne(nextIdx));
          nextIdx += 1;
        }
        await waitChannelDrain(activeDc);
        activeDc.send(ready.frame);
        sentBytes += ready.len;
        const elapsedSec = Math.max(0.001, (performance.now() - startedAt) / 1000);
        const mbps = (sentBytes / (1024 * 1024)) / elapsedSec;
        const pct = Math.round(((ready.idx + 1) / total) * 100);
        showTransferProgress('Sending ' + meta.name + ' ' + pct + '% (' + mbps.toFixed(1) + ' MB/s)', pct);
      }
      showTransferProgress('', 0);
      return;
    }

    // Fallback: WS relay path when P2P DataChannel is unavailable (32 KiB raw fits 64 KiB WS frame).
    const id = randHex(6);
    const total = Math.max(1, Math.ceil(bytes.length / WS_CHUNK_SIZE));
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * WS_CHUNK_SIZE, Math.min(bytes.length, (i + 1) * WS_CHUNK_SIZE));
      const pct = Math.round(((i + 1) / total) * 100);
      const elapsedSec = Math.max(0.001, (performance.now() - startedAt) / 1000);
      const mbps = (Math.min(bytes.length, (i + 1) * WS_CHUNK_SIZE) / (1024 * 1024)) / elapsedSec;
      showTransferProgress('Sending ' + meta.name + ' ' + pct + '% (' + mbps.toFixed(1) + ' MB/s)', pct);
      await sendLiveObj({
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

// ---- v3.6.0 room rules, peer agreement, preview-only vault & shield ----
function getShortSid() {
  if (sasText) return sasText.replace(/\s+/g, '').slice(0, 6).toUpperCase();
  if (sid) return sid.slice(0, 6).toUpperCase();
  return 'LIVE';
}

function sanitizeRoomRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ttlNum = Number(r.defaultTtl);
  return {
    previewOnly: r.previewOnly !== undefined ? Boolean(r.previewOnly) : true,
    screenshotShield: r.screenshotShield === 'silent' ? 'silent' : 'alert',
    defaultTtl: VALID_RULE_TTLS.has(ttlNum) ? ttlNum : 0,
    note: String(r.note || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  };
}

function readHostRoomRules() {
  return sanitizeRoomRules({
    previewOnly: el.rulePreviewOnly ? el.rulePreviewOnly.checked : true,
    screenshotShield: el.ruleScreenshotShield ? el.ruleScreenshotShield.value : 'alert',
    defaultTtl: el.ruleDefaultTtl ? Number(el.ruleDefaultTtl.value) : 0,
    note: el.ruleHostNote ? el.ruleHostNote.value : ''
  });
}

function fmtTtlShort(sec) {
  const s = Number(sec) || 0;
  if (s <= 0) return 'Off';
  return s >= 60 ? (s / 60) + 'm' : s + 's';
}

function updateHostRulesBadge() {
  if (!el.hostRulesBadge) return;
  const r = readHostRoomRules();
  const parts = [
    r.previewOnly ? 'Preview-only' : 'Direct save',
    r.screenshotShield === 'alert' ? 'Alert' : 'Silent'
  ];
  if (r.defaultTtl > 0) parts.push(fmtTtlShort(r.defaultTtl));
  el.hostRulesBadge.textContent = parts.join(' \u00b7 ');
}

function syncHostRulesVisibility() {
  if (!el.hostRulesPanel) return;
  const activeTab = document.querySelector('.mode-tab[aria-selected="true"]');
  const m = activeTab ? activeTab.dataset.mode : 'relay';
  const show = m === 'relay' || (m === 'direct' && role_ui === 'host');
  el.hostRulesPanel.hidden = !show;
}

function syncTtlSelectToValue(ttl) {
  activeTtl = VALID_RULE_TTLS.has(Number(ttl)) ? Number(ttl) : 0;
  if (el.v4TtlSelect) el.v4TtlSelect.value = String(activeTtl);
}

function enterRoomWithRole(nextRole) {
  roomRole = nextRole === 'peer' ? 'peer' : 'host';
  if (roomRole === 'host') {
    activeRoomRules = readHostRoomRules();
    syncTtlSelectToValue(activeRoomRules.defaultTtl);
    awaitingRulesAgreement = false;
    peerAgreedRules = true;
    pendingRulesSend = true;
  } else {
    activeRoomRules = lastReceivedRoomRules ? { ...lastReceivedRoomRules } : { ...DEFAULT_ROOM_RULES };
    syncTtlSelectToValue(activeRoomRules.defaultTtl);
    peerAgreedRules = false;
    awaitingRulesAgreement = true;
    pendingRulesSend = false;
    openRoomAgreementModal(activeRoomRules);
  }
}

function sendHostRulesIfNeeded(force) {
  if (roomRole !== 'host') return;
  if (!force && !pendingRulesSend) return;
  if (liveLocked || liveNuked) return;
  const canSend = v4Transport ? Boolean(peerOnline) : Boolean(dc && dc.readyState === 'open' && ckS);
  if (!canSend) {
    pendingRulesSend = true;
    return;
  }
  pendingRulesSend = false;
  sendLiveObj({ t: 'room-rules', rules: { ...activeRoomRules } }, 1, 0).catch(() => {
    pendingRulesSend = true;
  });
}

function renderRulesItemsInto(listEl, rules) {
  if (!listEl) return;
  listEl.textContent = '';
  const items = [
    {
      text: rules.previewOnly
        ? 'Files & media are preview-only (downloads need sender approval)'
        : 'Direct file saving allowed',
      muted: !rules.previewOnly
    },
    {
      text: rules.screenshotShield === 'alert'
        ? 'Room screenshot shield & capture alerts active'
        : 'Room screenshot shield active (silent mode)',
      muted: false
    },
    {
      text: 'Default auto-burn: ' + fmtTtlShort(rules.defaultTtl),
      muted: rules.defaultTtl === 0
    }
  ];
  for (const item of items) {
    const li = document.createElement('li');
    if (item.muted) li.className = 'is-muted';
    li.textContent = item.text;
    listEl.appendChild(li);
  }
}

function openRoomAgreementModal(rules) {
  if (!el.roomAgreementModal) return;
  renderRulesItemsInto(el.roomAgreementList, rules);
  if (el.roomAgreementNote) {
    if (rules.note) {
      el.roomAgreementNote.textContent = '"' + rules.note + '"';
      el.roomAgreementNote.hidden = false;
    } else {
      el.roomAgreementNote.textContent = '';
      el.roomAgreementNote.hidden = true;
    }
  }
  el.roomAgreementModal.hidden = false;
}

function handleIncomingRoomRules(rawRules) {
  const next = sanitizeRoomRules(rawRules);
  lastReceivedRoomRules = { ...next };
  activeRoomRules = next;
  syncTtlSelectToValue(next.defaultTtl);
  if (roomRole === 'peer' && !peerAgreedRules) {
    awaitingRulesAgreement = true;
    openRoomAgreementModal(activeRoomRules);
    updateLiveChrome();
  } else {
    updateLiveChrome();
    addSys('Host updated room settings.');
  }
}

function agreeRoomRules() {
  awaitingRulesAgreement = false;
  peerAgreedRules = true;
  syncTtlSelectToValue(activeRoomRules.defaultTtl);
  if (el.roomAgreementModal) el.roomAgreementModal.hidden = true;
  updateLiveChrome();
  sendLiveObj({ t: 'rules-agreed' }, 1, 0).catch(() => {});
  if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
}

async function declineRoomRules() {
  const sendP = sendLiveObj({ t: 'rules-declined' }, 1, 0).catch(() => {});
  if (el.roomAgreementModal) el.roomAgreementModal.hidden = true;
  awaitingRulesAgreement = false;
  await Promise.race([sendP, new Promise((r) => setTimeout(r, 250))]);
  resetSession('You declined the room settings and left.');
}

// ---- v3.6.0 Preview-Only RAM File Vault ----
function classifyVaultType(mime, name) {
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  if (/^image\/(png|jpeg|jpg|webp|gif|avif|bmp)$/i.test(m)) return 'image';
  if (/^video\/(mp4|webm|ogg|quicktime)$/i.test(m)) return 'video';
  if (/^audio\//i.test(m)) return 'audio';
  if (m === 'application/pdf' || /\.pdf$/.test(n)) return 'pdf';
  if (
    m === 'image/svg+xml' ||
    /^(text\/|application\/(json|xml|javascript|x-javascript|x-yaml|yaml|csv|markdown))/i.test(m) ||
    /\.(md|markdown|csv|txt|log|json|xml|ya?ml|js|mjs|ts|py|rs|css|html?|svg|ini|toml|conf|sh)$/.test(n)
  ) {
    return 'text';
  }
  return 'binary';
}

function registerVaultEntry(fileId, opts) {
  const mime = opts.mime || (opts.kind === 'voice' ? 'audio/wav' : 'application/octet-stream');
  const name = opts.fileName || (opts.kind === 'voice' ? ('voice-note.' + extForAudioMime(mime)) : 'file.bin');
  const previewType = opts.kind === 'voice' ? 'audio' : classifyVaultType(mime, name);
  const entry = {
    fileId,
    mine: Boolean(opts.mine),
    name,
    mime,
    kind: opts.kind === 'voice' ? 'voice' : 'file',
    previewType,
    bytes: opts.bytes,
    durationMs: Number(opts.durationMs || 0),
    downloadState: 'locked', // locked | requested | approved | denied | consumed
    previewUrls: new Set(),
    burned: false,
    uiRefs: {}
  };
  fileVault.set(fileId, entry);
  return entry;
}

function createVaultBlobUrl(entry, forModal) {
  const url = URL.createObjectURL(new Blob([entry.bytes], { type: entry.mime }));
  entry.previewUrls.add(url);
  if (forModal) activePreviewTempUrls.push(url);
  else trackObjectUrl(url);
  return url;
}

function drawWatermarkOnCanvas(ctx, width, height) {
  const wm = 'EPHEMERAL \u00b7 PREVIEW \u00b7 ' + getShortSid();
  const fontSize = Math.max(10, Math.min(18, Math.round(Math.min(width, height) / 18)));
  ctx.save();
  ctx.font = '600 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-28 * Math.PI / 180);
  const stepX = Math.max(160, wm.length * fontSize * 0.78);
  const stepY = Math.max(70, fontSize * 4.2);
  const span = Math.max(width, height) * 1.4;
  for (let y = -span; y <= span; y += stepY) {
    for (let x = -span; x <= span; x += stepX) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillText(wm, x + 1, y + 1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillText(wm, x, y);
    }
  }
  ctx.restore();
}

async function renderWatermarkedCanvas(canvas, bytes, mime, maxDim, applyWatermark) {
  const tmpUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      const to = setTimeout(() => reject(new Error('img_timeout')), 5000);
      im.onload = () => { clearTimeout(to); resolve(im); };
      im.onerror = () => { clearTimeout(to); reject(new Error('img_decode')); };
      im.src = tmpUrl;
    });
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    if (applyWatermark) drawWatermarkOnCanvas(ctx, w, h);
  } catch (_) {
    // Silent fallback if browser cannot decode format
  } finally {
    try { URL.revokeObjectURL(tmpUrl); } catch (_) {}
  }
}

function blockMediaCaptureEvents(node) {
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); });
  node.addEventListener('dragstart', (e) => { e.preventDefault(); });
}

function triggerEphemeralDownload(entry) {
  if (!entry || entry.burned || !entry.bytes) return;
  const blobUrl = URL.createObjectURL(new Blob([entry.bytes], { type: entry.mime }));
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = entry.name || 'file.bin';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (_) {} }, 1500);
  if (activeRoomRules.previewOnly && !entry.mine) {
    entry.downloadState = 'consumed';
    syncVaultUi(entry);
    sendLiveObj({ t: 'dl-used', fileId: entry.fileId, name: entry.name }, 1, 0).catch(() => {});
    toast('One-time download complete.');
  }
}

function buildTypePillLabel(entry) {
  if (entry.kind === 'voice') return 'VOICE';
  if (entry.previewType === 'image') return 'IMAGE';
  if (entry.previewType === 'video') return 'VIDEO';
  if (entry.previewType === 'audio') return 'AUDIO';
  if (entry.previewType === 'pdf') return 'PDF';
  if (entry.previewType === 'text') return 'DOC';
  const ext = (entry.name.split('.').pop() || '').toUpperCase().slice(0, 6);
  return ext && ext !== entry.name.toUpperCase() ? ext : 'FILE';
}

function canOpenVaultPreview(entry) {
  return entry.previewType === 'image' ||
    entry.previewType === 'video' ||
    entry.previewType === 'audio' ||
    entry.previewType === 'text' ||
    entry.previewType === 'pdf';
}

function renderVaultBubble(div, entry) {
  const previewOnly = activeRoomRules.previewOnly;
  const card = document.createElement('div');
  card.className = entry.kind === 'voice' ? 'v4-voice-card' : 'v4-file-card';

  if (entry.previewType === 'image') {
    const shell = document.createElement('div');
    shell.className = 'vault-media-shell';
    const canvas = document.createElement('canvas');
    canvas.className = 'vault-img-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', entry.name || 'Encrypted image preview');
    blockMediaCaptureEvents(canvas);
    canvas.addEventListener('click', (e) => {
      e.stopPropagation();
      openVaultPreview(entry.fileId);
    });
    shell.appendChild(canvas);
    card.appendChild(shell);
    renderWatermarkedCanvas(canvas, entry.bytes, entry.mime, 480, previewOnly);
  } else if (entry.previewType === 'video') {
    const shell = document.createElement('div');
    shell.className = 'vault-media-shell';
    const video = document.createElement('video');
    video.className = 'vault-inline-video';
    video.controls = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('preload', 'metadata');
    if (previewOnly) {
      video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
      video.setAttribute('disablePictureInPicture', '');
    }
    video.src = createVaultBlobUrl(entry, false);
    blockMediaCaptureEvents(video);
    video.addEventListener('click', (e) => e.stopPropagation());
    shell.appendChild(video);
    if (previewOnly) {
      const wm = document.createElement('div');
      wm.className = 'vault-video-wm';
      const span = document.createElement('span');
      span.textContent = 'EPHEMERAL \u00b7 PREVIEW \u00b7 ' + getShortSid();
      wm.appendChild(span);
      shell.appendChild(wm);
    }
    card.appendChild(shell);
  } else if (entry.previewType === 'audio') {
    const head = document.createElement('div');
    head.className = 'v4-voice-head';
    const lbl = document.createElement('span');
    lbl.textContent = entry.kind === 'voice'
      ? ('Voice note (' + fmtDur(entry.durationMs || 1000) + ')')
      : entry.name;
    head.appendChild(lbl);
    card.appendChild(head);

    const audio = document.createElement('audio');
    audio.controls = true;
    audio.setAttribute('playsinline', '');
    audio.preload = 'metadata';
    if (previewOnly) {
      audio.setAttribute('controlsList', 'nodownload noplaybackrate');
    }
    audio.src = createVaultBlobUrl(entry, false);
    blockMediaCaptureEvents(audio);
    audio.addEventListener('click', (e) => e.stopPropagation());
    card.appendChild(audio);
  } else {
    const docCard = document.createElement('div');
    docCard.className = 'vault-doc-card';
    const pill = document.createElement('span');
    pill.className = 'vault-doc-pill';
    pill.textContent = buildTypePillLabel(entry);
    const meta = document.createElement('div');
    meta.className = 'vault-doc-meta';
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const sub = document.createElement('span');
    const modeLabel = previewOnly ? 'Preview Only' : 'Direct Save';
    const kindLabel = entry.previewType === 'pdf'
      ? 'PDF Document'
      : (entry.previewType === 'text' ? 'Document' : 'Protected');
    sub.textContent = kindLabel + ' \u00b7 ' + modeLabel + ' \u00b7 ' + fmtBytes(entry.bytes.length);
    meta.appendChild(title);
    meta.appendChild(sub);
    docCard.appendChild(pill);
    docCard.appendChild(meta);
    card.appendChild(docCard);
  }

  // Info row for image / video
  if (entry.previewType === 'image' || entry.previewType === 'video') {
    const infoRow = document.createElement('div');
    infoRow.className = 'v4-file-row';
    const info = document.createElement('span');
    info.className = 'v4-file-info';
    info.textContent = entry.name + ' (' + fmtBytes(entry.bytes.length) + ')';
    infoRow.appendChild(info);
    if (previewOnly && !entry.mine) {
      const badge = document.createElement('span');
      badge.className = 'vault-badge';
      badge.textContent = 'Preview Only';
      infoRow.appendChild(badge);
    }
    card.appendChild(infoRow);
  }

  // Action row (Preview + Permission/Download button)
  const actRow = document.createElement('div');
  actRow.className = 'vault-actions-row';

  if (canOpenVaultPreview(entry)) {
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'vault-act-btn';
    previewBtn.textContent = 'Preview';
    previewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openVaultPreview(entry.fileId);
    });
    actRow.appendChild(previewBtn);
  }

  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.className = 'vault-act-btn';
  entry.uiRefs.dlBtn = dlBtn;
  dlBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onVaultActionClick(entry);
  });
  actRow.appendChild(dlBtn);

  const statusBadge = document.createElement('span');
  statusBadge.className = 'vault-badge';
  statusBadge.hidden = true;
  entry.uiRefs.statusBadge = statusBadge;
  actRow.appendChild(statusBadge);

  card.appendChild(actRow);

  // Sender inline permission request bar
  if (entry.mine) {
    const reqBar = document.createElement('div');
    reqBar.className = 'vault-req-bar';
    reqBar.hidden = true;
    const reqLabel = document.createElement('strong');
    reqLabel.textContent = 'Peer requests 1x download for ' + entry.name;
    const btnGrp = document.createElement('div');
    btnGrp.className = 'vault-actions-row';
    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.className = 'vault-act-btn is-approved';
    allowBtn.textContent = 'Allow Once';
    allowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendDownloadDecision(entry.fileId, 'allow');
    });
    const denyBtn = document.createElement('button');
    denyBtn.type = 'button';
    denyBtn.className = 'vault-act-btn is-danger';
    denyBtn.textContent = 'Deny';
    denyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendDownloadDecision(entry.fileId, 'deny');
    });
    btnGrp.appendChild(allowBtn);
    btnGrp.appendChild(denyBtn);
    reqBar.appendChild(reqLabel);
    reqBar.appendChild(btnGrp);
    entry.uiRefs.reqBar = reqBar;
    card.appendChild(reqBar);
  }

  div.appendChild(card);
  syncVaultUi(entry);
}

function onVaultActionClick(entry) {
  if (!entry || entry.burned) return;
  if (!activeRoomRules.previewOnly) {
    triggerEphemeralDownload(entry);
    return;
  }
  if (entry.mine) {
    if (entry.downloadState === 'approved') {
      sendDownloadDecision(entry.fileId, 'revoke');
    } else if (entry.downloadState !== 'consumed') {
      sendDownloadDecision(entry.fileId, 'allow');
    }
    return;
  }
  // Receiver in preview-only mode
  if (entry.downloadState === 'approved') {
    triggerEphemeralDownload(entry);
  } else if (entry.downloadState === 'locked' || entry.downloadState === 'denied') {
    entry.downloadState = 'requested';
    syncVaultUi(entry);
    sendLiveObj({ t: 'dl-req', fileId: entry.fileId, name: entry.name }, 1, 0).catch(() => {
      entry.downloadState = 'locked';
      syncVaultUi(entry);
      toast('Could not send download request.');
    });
    toast('Download request sent to sender.');
  }
}

function syncVaultUi(entry) {
  if (!entry || entry.burned) return;
  const { dlBtn, statusBadge, reqBar } = entry.uiRefs || {};
  const previewOnly = activeRoomRules.previewOnly;

  if (dlBtn) {
    dlBtn.classList.remove('is-approved', 'is-danger');
    dlBtn.disabled = false;
    dlBtn.hidden = false;

    if (!previewOnly) {
      dlBtn.textContent = 'Download';
    } else if (entry.mine) {
      if (entry.downloadState === 'approved') {
        dlBtn.textContent = 'Revoke';
        dlBtn.classList.add('is-danger');
      } else if (entry.downloadState === 'consumed') {
        dlBtn.hidden = true;
      } else if (entry.downloadState === 'requested') {
        dlBtn.hidden = true;
      } else {
        dlBtn.textContent = 'Allow 1x Download';
      }
    } else {
      if (entry.downloadState === 'locked') {
        dlBtn.textContent = 'Request Download';
      } else if (entry.downloadState === 'requested') {
        dlBtn.textContent = 'Requested...';
        dlBtn.disabled = true;
      } else if (entry.downloadState === 'approved') {
        dlBtn.textContent = 'Download (1x Approved)';
        dlBtn.classList.add('is-approved');
      } else if (entry.downloadState === 'denied') {
        dlBtn.textContent = 'Request Again';
      } else if (entry.downloadState === 'consumed') {
        dlBtn.textContent = 'Downloaded (1x used)';
        dlBtn.disabled = true;
      }
    }
  }

  if (statusBadge) {
    statusBadge.className = 'vault-badge';
    if (previewOnly && entry.mine) {
      if (entry.downloadState === 'approved') {
        statusBadge.textContent = '1x Download Granted';
        statusBadge.classList.add('is-approved');
        statusBadge.hidden = false;
      } else if (entry.downloadState === 'denied') {
        statusBadge.textContent = 'Download Denied';
        statusBadge.classList.add('is-denied');
        statusBadge.hidden = false;
      } else if (entry.downloadState === 'consumed') {
        statusBadge.textContent = 'Peer downloaded (1x used)';
        statusBadge.classList.add('is-approved');
        statusBadge.hidden = false;
      } else {
        statusBadge.hidden = true;
      }
    } else if (previewOnly && !entry.mine) {
      if (entry.downloadState === 'denied') {
        statusBadge.textContent = 'Download declined';
        statusBadge.classList.add('is-denied');
        statusBadge.hidden = false;
      } else {
        statusBadge.hidden = true;
      }
    } else {
      statusBadge.hidden = true;
    }
  }

  if (reqBar) {
    reqBar.hidden = !(previewOnly && entry.mine && entry.downloadState === 'requested');
  }

  if (activePreviewFileId === entry.fileId) {
    syncPreviewModalAction(entry);
  }
}

function syncPreviewModalAction(entry) {
  if (!el.vaultPreviewAction) return;
  if (!entry || entry.burned) {
    el.vaultPreviewAction.hidden = true;
    return;
  }
  el.vaultPreviewAction.hidden = false;
  el.vaultPreviewAction.classList.remove('is-approved', 'is-danger');
  el.vaultPreviewAction.disabled = false;
  if (!activeRoomRules.previewOnly) {
    el.vaultPreviewAction.textContent = 'Download';
  } else if (entry.mine) {
    if (entry.downloadState === 'approved') {
      el.vaultPreviewAction.textContent = 'Revoke 1x';
      el.vaultPreviewAction.classList.add('is-danger');
    } else if (entry.downloadState === 'consumed') {
      el.vaultPreviewAction.textContent = '1x Used';
      el.vaultPreviewAction.disabled = true;
    } else {
      el.vaultPreviewAction.textContent = 'Allow 1x Download';
    }
  } else {
    if (entry.downloadState === 'locked' || entry.downloadState === 'denied') {
      el.vaultPreviewAction.textContent = 'Request Download';
    } else if (entry.downloadState === 'requested') {
      el.vaultPreviewAction.textContent = 'Requested...';
      el.vaultPreviewAction.disabled = true;
    } else if (entry.downloadState === 'approved') {
      el.vaultPreviewAction.textContent = 'Download (1x Approved)';
      el.vaultPreviewAction.classList.add('is-approved');
    } else if (entry.downloadState === 'consumed') {
      el.vaultPreviewAction.textContent = 'Downloaded (1x used)';
      el.vaultPreviewAction.disabled = true;
    }
  }
}

function showNextDlBanner() {
  if (!el.dlRequestBanner || !el.dlRequestText) return;
  while (dlRequestQueue.length > 0) {
    const fid = dlRequestQueue[0];
    const entry = fileVault.get(fid);
    if (entry && !entry.burned && entry.mine && entry.downloadState === 'requested') {
      pendingBannerFileId = fid;
      el.dlRequestText.textContent = 'Peer requests 1x download for ' + entry.name;
      el.dlRequestBanner.hidden = false;
      return;
    }
    dlRequestQueue.shift();
  }
  pendingBannerFileId = '';
  el.dlRequestBanner.hidden = true;
}

function dismissDlBanner(fileId) {
  for (let i = dlRequestQueue.length - 1; i >= 0; i--) {
    if (!fileId || dlRequestQueue[i] === fileId) dlRequestQueue.splice(i, 1);
  }
  if (!fileId || pendingBannerFileId === fileId) showNextDlBanner();
}

function handleIncomingDlReq(obj) {
  const fileId = String(obj.fileId || '');
  const entry = fileVault.get(fileId);
  if (!entry || entry.burned || !entry.mine) {
    addSys('Peer requested download for an unavailable file.');
    return;
  }
  entry.downloadState = 'requested';
  syncVaultUi(entry);
  if (!dlRequestQueue.includes(fileId)) dlRequestQueue.push(fileId);
  showNextDlBanner();
  addSys('Peer requested 1x download for ' + entry.name + '.');
  toast('Download request for ' + entry.name);
}

function sendDownloadDecision(fileId, decision) {
  const entry = fileVault.get(fileId);
  if (!entry || entry.burned || !entry.mine) return;
  if (decision === 'allow') {
    entry.downloadState = 'approved';
    sendLiveObj({ t: 'dl-res', fileId, decision: 'allow', mode: 'once' }, 1, 0).catch(() => {});
    addSys('Granted 1x download for ' + entry.name + '.');
  } else if (decision === 'deny') {
    entry.downloadState = 'denied';
    sendLiveObj({ t: 'dl-res', fileId, decision: 'deny' }, 1, 0).catch(() => {});
    addSys('Denied download request for ' + entry.name + '.');
  } else if (decision === 'revoke') {
    entry.downloadState = 'denied';
    sendLiveObj({ t: 'dl-res', fileId, decision: 'revoke' }, 1, 0).catch(() => {});
    addSys('Revoked download permission for ' + entry.name + '.');
  }
  dismissDlBanner(fileId);
  syncVaultUi(entry);
}

function handleIncomingDlRes(obj) {
  const fileId = String(obj.fileId || '');
  const decision = String(obj.decision || '');
  const entry = fileVault.get(fileId);
  if (!entry || entry.burned || entry.mine) return;
  if (decision === 'allow') {
    entry.downloadState = 'approved';
    toast('Sender approved 1x download for ' + entry.name + '.');
  } else if (decision === 'deny') {
    entry.downloadState = 'denied';
    toast('Download declined for ' + entry.name + '.');
  } else if (decision === 'revoke') {
    entry.downloadState = 'denied';
    toast('Download permission revoked for ' + entry.name + '.');
  }
  syncVaultUi(entry);
}

function handleIncomingDlUsed(obj) {
  const fileId = String(obj.fileId || '');
  const entry = fileVault.get(fileId);
  const name = entry ? entry.name : String(obj.name || 'file');
  if (entry && entry.mine) {
    entry.downloadState = 'consumed';
    syncVaultUi(entry);
  }
  addSys('Peer used 1x download permission for ' + name + '.');
}

function clearPreviewTempUrls(entry) {
  for (const u of activePreviewTempUrls) {
    try { URL.revokeObjectURL(u); } catch (_) {}
    if (entry && entry.previewUrls) entry.previewUrls.delete(u);
  }
  activePreviewTempUrls = [];
}

function applyPreviewCanvasZoom() {
  if (!el.vaultPreviewStage) return;
  const c = el.vaultPreviewStage.querySelector('.vault-stage-canvas');
  if (c && c.dataset.baseW) {
    c.style.width = Math.round(Number(c.dataset.baseW) * activePreviewZoom) + 'px';
    c.style.height = 'auto';
  }
  if (el.vaultZoomVal) el.vaultZoomVal.textContent = Math.round(activePreviewZoom * 100) + '%';
}

function openVaultPreview(fileId) {
  const entry = fileVault.get(fileId);
  if (!entry || entry.burned || !el.vaultPreviewModal || !el.vaultPreviewStage) return;
  closeVaultPreview();
  activePreviewFileId = fileId;
  activePreviewZoom = 1;
  refreshWatermarkLayers();

  if (el.vaultPreviewName) el.vaultPreviewName.textContent = entry.name;
  if (el.vaultPreviewType) el.vaultPreviewType.textContent = buildTypePillLabel(entry);
  if (el.vaultPreviewSize) el.vaultPreviewSize.textContent = fmtBytes(entry.bytes.length);
  if (el.vaultZoomGroup) el.vaultZoomGroup.hidden = entry.previewType !== 'image';
  if (el.vaultPreviewFoot) { el.vaultPreviewFoot.hidden = true; el.vaultPreviewFoot.textContent = ''; }
  el.vaultPreviewStage.textContent = '';

  const previewOnly = activeRoomRules.previewOnly;

  if (entry.previewType === 'image') {
    const canvas = document.createElement('canvas');
    canvas.className = 'vault-stage-canvas';
    blockMediaCaptureEvents(canvas);
    el.vaultPreviewStage.appendChild(canvas);
    renderWatermarkedCanvas(canvas, entry.bytes, entry.mime, 1600, previewOnly).then(() => {
      const fitW = Math.min(canvas.width, Math.max(240, window.innerWidth - 48));
      canvas.dataset.baseW = String(fitW);
      applyPreviewCanvasZoom();
    });
  } else if (entry.previewType === 'video') {
    const wrap = document.createElement('div');
    wrap.className = 'vault-media-shell';
    wrap.style.maxWidth = '100%';
    wrap.style.maxHeight = '100%';
    const video = document.createElement('video');
    video.className = 'vault-stage-video';
    video.controls = true;
    video.setAttribute('playsinline', '');
    if (previewOnly) {
      video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
      video.setAttribute('disablePictureInPicture', '');
    }
    video.src = createVaultBlobUrl(entry, true);
    blockMediaCaptureEvents(video);
    wrap.appendChild(video);
    if (previewOnly) {
      const wm = document.createElement('div');
      wm.className = 'vault-video-wm';
      const span = document.createElement('span');
      span.textContent = 'EPHEMERAL \u00b7 PREVIEW \u00b7 ' + getShortSid();
      wm.appendChild(span);
      wrap.appendChild(wm);
    }
    el.vaultPreviewStage.appendChild(wrap);
  } else if (entry.previewType === 'audio') {
    const box = document.createElement('div');
    box.className = 'vault-stage-audio-box';
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.setAttribute('playsinline', '');
    if (previewOnly) audio.setAttribute('controlsList', 'nodownload noplaybackrate');
    audio.src = createVaultBlobUrl(entry, true);
    blockMediaCaptureEvents(audio);
    box.appendChild(title);
    box.appendChild(audio);
    el.vaultPreviewStage.appendChild(box);
  } else if (entry.previewType === 'text') {
    const truncated = entry.bytes.length > TEXT_PREVIEW_CAP;
    const slice = truncated ? entry.bytes.subarray(0, TEXT_PREVIEW_CAP) : entry.bytes;
    const pre = document.createElement('pre');
    pre.className = 'vault-text-pane';
    pre.textContent = TD.decode(slice);
    blockMediaCaptureEvents(pre);
    el.vaultPreviewStage.appendChild(pre);
    if (truncated && el.vaultPreviewFoot) {
      el.vaultPreviewFoot.textContent = 'Showing first 500 KB of ' + fmtBytes(entry.bytes.length) + ' (read-only plain text preview).';
      el.vaultPreviewFoot.hidden = false;
    }
  } else if (entry.previewType === 'pdf') {
    const wrap = document.createElement('div');
    wrap.className = 'vault-pdf-wrap';
    const iframe = document.createElement('iframe');
    iframe.className = 'vault-pdf-frame';
    iframe.title = entry.name;
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.src = createVaultBlobUrl(entry, true) + '#toolbar=0&navpanes=0';
    wrap.appendChild(iframe);
    if (previewOnly) {
      const wm = document.createElement('div');
      wm.className = 'vault-video-wm';
      const span = document.createElement('span');
      span.textContent = 'EPHEMERAL \u00b7 PREVIEW \u00b7 ' + getShortSid();
      wm.appendChild(span);
      wrap.appendChild(wm);
    }
    el.vaultPreviewStage.appendChild(wrap);
    if (el.vaultPreviewFoot) {
      el.vaultPreviewFoot.textContent = 'Mobile browsers with limited inline PDF support can request a 1x download from the sender.';
      el.vaultPreviewFoot.hidden = false;
    }
  }

  syncPreviewModalAction(entry);
  el.vaultPreviewModal.hidden = false;
}

function closeVaultPreview() {
  if (!el.vaultPreviewModal) return;
  const entry = activePreviewFileId ? fileVault.get(activePreviewFileId) : null;
  if (el.vaultPreviewStage) {
    el.vaultPreviewStage.querySelectorAll('video, audio').forEach((m) => {
      try { m.pause(); m.removeAttribute('src'); m.load(); } catch (_) {}
    });
    el.vaultPreviewStage.textContent = '';
  }
  clearPreviewTempUrls(entry);
  activePreviewFileId = '';
  el.vaultPreviewModal.hidden = true;
}

function purgeVaultEntry(fileId) {
  const entry = fileVault.get(fileId);
  if (!entry || entry.burned) return;
  entry.burned = true;
  if (activePreviewFileId === fileId) closeVaultPreview();
  try { if (entry.bytes && entry.bytes.fill) entry.bytes.fill(0); } catch (_) {}
  for (const u of entry.previewUrls) {
    try { URL.revokeObjectURL(u); } catch (_) {}
  }
  entry.previewUrls.clear();
  fileVault.delete(fileId);
  dismissDlBanner(fileId);
}

// ---- v3.6.0 Room-Scoped Screenshot Protection Shield ----
function buildWatermarkDataUri(label) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="140">' +
    '<text x="130" y="70" transform="rotate(-24 130 70)" text-anchor="middle" ' +
    'font-family="monospace" font-size="11" font-weight="700" fill="#9fb0c2" letter-spacing="1.2">' +
    label + '</text></svg>';
  return 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
}

function refreshWatermarkLayers() {
  const d = new Date();
  const hhmm = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  const label = 'EPHEMERAL \u00b7 ' + getShortSid() + ' \u00b7 ' + hhmm + 'Z';
  if (label === lastShieldWatermarkKey) return;
  lastShieldWatermarkKey = label;
  const bg = buildWatermarkDataUri(label);
  if (el.roomWatermarkLayer) el.roomWatermarkLayer.style.backgroundImage = bg;
  if (el.vaultWatermarkLayer) el.vaultWatermarkLayer.style.backgroundImage = bg;
}

function clearAllPeeks() {
  activePeekPointers.clear();
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.msg-wrap.is-peeking').forEach((n) => n.classList.remove('is-peeking'));
}

function onPeekTouchStartGuard(e) {
  if (e && e.touches && e.touches.length > 1) clearAllPeeks();
}

function pauseActiveRoomMedia() {
  document.querySelectorAll('#stageLive video, #stageLive audio, #vaultPreviewModal video, #vaultPreviewModal audio').forEach((m) => {
    try { m.pause(); } catch (_) {}
  });
}

function showPrivacyCurtain(reason, holdLock) {
  if (!shieldActive || !shieldEnabled || !el.roomPrivacyCurtain) return;
  pauseActiveRoomMedia();
  if (holdLock) shieldHoldLocked = true;
  if (el.curtainReason) el.curtainReason.textContent = reason || 'Focus left the encrypted room.';
  if (el.btnCurtainReturn) el.btnCurtainReturn.hidden = !shieldHoldLocked;
  el.roomPrivacyCurtain.hidden = false;
}

function hidePrivacyCurtain(force) {
  if (!el.roomPrivacyCurtain) return;
  if (shieldHoldLocked && !force) return;
  if (force) shieldHoldLocked = false;
  el.roomPrivacyCurtain.hidden = true;
  if (el.btnCurtainReturn) el.btnCurtainReturn.hidden = true;
}

function recordShieldEvent(reason) {
  shieldEventCount += 1;
  shieldEvents.push({ ts: Date.now(), reason });
  if (shieldEvents.length > 20) shieldEvents.shift();
  updateLiveChrome();
}

function isTouchMobile() {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch (_) {}
  return /iPhone|iPad|iPod|Android|Mobile/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
}

function suppressShieldTemp(ms) {
  const until = Date.now() + Math.max(0, Number(ms) || 1200);
  if (until > suppressShieldUntil) suppressShieldUntil = until;
}

function isShieldSuppressed() {
  return Date.now() < suppressShieldUntil;
}

function sendShieldStateSync() {
  if (!isLiveReady()) return;
  sendLiveObj({
    t: 'shield-state',
    enabled: Boolean(shieldEnabled),
    mode: activeRoomRules.screenshotShield === 'silent' ? 'silent' : 'alert',
    blurPeek: Boolean(blurPeekEnabled)
  }, 1, 0).catch(() => {});
}

function handleIncomingShieldState(obj) {
  if (typeof obj.enabled === 'boolean') shieldEnabled = obj.enabled;
  if (obj.mode === 'silent' || obj.mode === 'alert') activeRoomRules.screenshotShield = obj.mode;
  if (typeof obj.blurPeek === 'boolean') blurPeekEnabled = obj.blurPeek;
  else if (typeof obj.enabled === 'boolean') blurPeekEnabled = obj.enabled;
  if (!shieldEnabled || !blurPeekEnabled) clearAllPeeks();
  refreshWatermarkLayers();
  updateLiveChrome();
  addSys('Room shield ' + (shieldEnabled ? 'armed' : 'disarmed') + (blurPeekEnabled ? ' (Hold to Peek blur ON)' : '') + '.');
}

function toggleRoomShieldLive() {
  shieldEnabled = !shieldEnabled;
  if (shieldEnabled) {
    blurPeekEnabled = true;
  } else {
    blurPeekEnabled = false;
    clearAllPeeks();
  }
  refreshWatermarkLayers();
  updateLiveChrome();
  sendShieldStateSync();
  addSys('Room shield ' + (shieldEnabled ? 'armed (Hold to Peek blur ON)' : 'disarmed') + ' on both devices.');
}

function toggleBlurPeekLive() {
  blurPeekEnabled = !blurPeekEnabled;
  if (!blurPeekEnabled) clearAllPeeks();
  updateLiveChrome();
  sendShieldStateSync();
  addSys('Hold to Peek blur shield ' + (blurPeekEnabled ? 'enabled' : 'disabled') + '.');
}

function engageCaptureDefense(reason, eventType) {
  if (!shieldActive || !shieldEnabled) return;
  clearAllPeeks();
  const now = Date.now();
  const isDupKeyup = eventType === 'keyup' && reason === lastLocalShieldReason && (now - lastLocalShieldAt < 600);
  showPrivacyCurtain('Protected: ' + reason, true);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText('').catch(() => {});
    }
  } catch (_) {}
  if (!isDupKeyup) {
    lastLocalShieldAt = now;
    lastLocalShieldReason = reason;
    recordShieldEvent(reason);
    addSys('Screenshot shield triggered (' + reason + ').');
    toast('Capture or save shortcut blocked.');
  }
  if (activeRoomRules.screenshotShield === 'alert' && (now - lastCaptureAlertAt > 2500)) {
    lastCaptureAlertAt = now;
    if (isLiveReady()) {
      sendLiveObj({
        t: 'capture-alert',
        event: 'screenshot_shield_event',
        reason,
        ts: now
      }, 1, 0).catch(() => {});
    }
  }
}

function handleIncomingCaptureAlert(obj) {
  const reason = String((obj && obj.reason) || 'capture shortcut').slice(0, 64);
  peerAlertCount += 1;
  updateLiveChrome();
  addSys('Security alert: Peer triggered a screenshot or save shortcut (' + reason + ').');
  toast('Security alert: Peer triggered ' + reason + '.');
}

function detectCaptureShortcut(e) {
  if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
    if (e.ctrlKey) return 'Control+PrintScreen';
    if (e.altKey) return 'Alt+PrintScreen';
    return 'PrintScreen';
  }
  const k = String(e.key || '').toLowerCase();
  if (e.metaKey && e.shiftKey && ['3', '4', '5', '6'].includes(k)) return 'Meta+Shift+' + k;
  if (e.metaKey && e.shiftKey && k === 's') return 'Meta+Shift+S';
  if (e.ctrlKey && e.shiftKey && k === 's') return 'Ctrl+Shift+S';
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && k === 'p') return 'Print';
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && k === 's') return 'Save';
  return '';
}

function onShieldVisibility() {
  if (!shieldActive || !shieldEnabled) return;
  if (document.hidden) {
    clearAllPeeks();
    if (isShieldSuppressed()) return;
    showPrivacyCurtain('Tab hidden or switched away.', false);
    const now = Date.now();
    if (activeRoomRules.screenshotShield === 'alert' && (now - lastCaptureAlertAt > 4000)) {
      lastCaptureAlertAt = now;
      if (isLiveReady()) {
        sendLiveObj({
          t: 'capture-alert',
          event: 'screenshot_shield_event',
          reason: 'app switch',
          ts: now
        }, 1, 0).catch(() => {});
      }
    }
  } else {
    hidePrivacyCurtain(false);
  }
}

function onShieldBlur() {
  if (!shieldActive || !shieldEnabled) return;
  clearAllPeeks();
  // Never falsely blank the screen on mobile keyboards, autocomplete bars, or share sheets.
  if (isShieldSuppressed() || isTouchMobile()) return;
  const active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName || '')) return;
  if (active && active.tagName === 'IFRAME' && el.vaultPreviewModal && !el.vaultPreviewModal.hidden) return;
  showPrivacyCurtain('Window lost focus.', false);
}

function onShieldFocus() {
  if (!shieldActive) return;
  if (!document.hidden) hidePrivacyCurtain(false);
}

function onShieldPageHide() {
  if (!shieldActive || !shieldEnabled) return;
  clearAllPeeks();
  showPrivacyCurtain('Page hidden.', false);
}

function onShieldBeforePrint() {
  if (!shieldActive || !shieldEnabled) return;
  clearAllPeeks();
  engageCaptureDefense('Print', 'beforeprint');
}

function onShieldKeyEvent(e) {
  if (!shieldActive || !shieldEnabled) return;
  clearAllPeeks();
  const reason = detectCaptureShortcut(e);
  if (!reason) return;
  e.preventDefault();
  e.stopPropagation();
  engageCaptureDefense(reason, e.type);
}

function isProtectedSurfaceTarget(target) {
  if (!target || !target.closest) return false;
  if (target.closest('#chatInput')) return false;
  return Boolean(target.closest('#stageLive') || target.closest('#vaultPreviewModal'));
}

function onShieldContextMenu(e) {
  if (!shieldActive) return;
  if (isProtectedSurfaceTarget(e.target)) e.preventDefault();
}

function onShieldDragStart(e) {
  if (!shieldActive) return;
  if (isProtectedSurfaceTarget(e.target)) e.preventDefault();
}

function syncRoomShield() {
  if (typeof document === 'undefined' || !document.body) return;
  const shouldBeActive = phase === 'live' && !liveNuked;
  if (shouldBeActive) {
    lastShieldWatermarkKey = '';
    refreshWatermarkLayers();
  }
  if (shouldBeActive === shieldActive) return;
  shieldActive = shouldBeActive;
  document.body.classList.toggle('room-shield-active', shieldActive && shieldEnabled);
  document.body.classList.toggle('shield-blur-peek', shieldActive && blurPeekEnabled);
  if (shieldActive) {
    document.addEventListener('visibilitychange', onShieldVisibility);
    window.addEventListener('blur', onShieldBlur);
    window.addEventListener('focus', onShieldFocus);
    window.addEventListener('pagehide', onShieldPageHide);
    window.addEventListener('beforeprint', onShieldBeforePrint);
    document.addEventListener('keydown', onShieldKeyEvent, true);
    document.addEventListener('keyup', onShieldKeyEvent, true);
    document.addEventListener('contextmenu', onShieldContextMenu, true);
    document.addEventListener('dragstart', onShieldDragStart, true);
    window.addEventListener('pointerup', clearAllPeeks, true);
    window.addEventListener('pointercancel', clearAllPeeks, true);
    window.addEventListener('touchcancel', clearAllPeeks, true);
    document.addEventListener('touchstart', onPeekTouchStartGuard, true);
  } else {
    clearAllPeeks();
    document.removeEventListener('visibilitychange', onShieldVisibility);
    window.removeEventListener('blur', onShieldBlur);
    window.removeEventListener('focus', onShieldFocus);
    window.removeEventListener('pagehide', onShieldPageHide);
    window.removeEventListener('beforeprint', onShieldBeforePrint);
    document.removeEventListener('keydown', onShieldKeyEvent, true);
    document.removeEventListener('keyup', onShieldKeyEvent, true);
    document.removeEventListener('contextmenu', onShieldContextMenu, true);
    document.removeEventListener('dragstart', onShieldDragStart, true);
    window.removeEventListener('pointerup', clearAllPeeks, true);
    window.removeEventListener('pointercancel', clearAllPeeks, true);
    window.removeEventListener('touchcancel', clearAllPeeks, true);
    document.removeEventListener('touchstart', onPeekTouchStartGuard, true);
    hidePrivacyCurtain(true);
    if (el.shieldModal) el.shieldModal.hidden = true;
    closeVaultPreview();
  }
}

function openShieldModal() {
  if (!el.shieldModal) return;
  if (el.shieldLocalCount) el.shieldLocalCount.textContent = String(shieldEventCount);
  if (el.shieldPeerCount) el.shieldPeerCount.textContent = String(peerAlertCount);
  if (el.shieldVaultCount) el.shieldVaultCount.textContent = String(fileVault.size);
  if (el.shieldRulesSummary) {
    const lines = [
      'Vault: ' + (activeRoomRules.previewOnly ? 'Preview-only (1x request)' : 'Direct download allowed'),
      'Shield: ' + (activeRoomRules.screenshotShield === 'alert' ? 'Curtain + peer alert' : 'Curtain (silent)'),
      'Auto-burn: ' + fmtTtlShort(activeRoomRules.defaultTtl)
    ];
    if (activeRoomRules.note) lines.push('Note: ' + activeRoomRules.note);
    el.shieldRulesSummary.textContent = lines.join('\n');
    el.shieldRulesSummary.style.whiteSpace = 'pre-wrap';
  }
  el.shieldModal.hidden = false;
}

// ---- direct flow ----
async function createInvite() {
  try {
    v4Transport = null;
    role = 'offer';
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
    role = 'join';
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
    role = 'offer';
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
    role = 'join';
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
  role = 'join';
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
    role = 'join';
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
  closeVaultPreview();
  for (const id of Array.from(fileVault.keys())) {
    purgeVaultEntry(id);
  }
  fileVault.clear();
  dlRequestQueue.length = 0;
  pendingBannerFileId = '';
  if (el.dlRequestBanner) el.dlRequestBanner.hidden = true;
  activeBurnTimers.forEach((id) => clearInterval(id));
  activeBurnTimers.clear();
  sessionObjectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
  sessionObjectUrls = [];
  pendingTransfers.clear();
  pendingBinaryStreams.clear();
  orphanBinaryChunks.clear();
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
  if (el.roomAgreementModal) el.roomAgreementModal.hidden = true;
  if (el.shieldModal) el.shieldModal.hidden = true;
  awaitingRulesAgreement = false;
  lastReceivedRoomRules = null;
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
  syncRoomShield();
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
  activeRoomRules = { ...DEFAULT_ROOM_RULES };
  roomRole = 'host';
  awaitingRulesAgreement = false;
  peerAgreedRules = false;
  pendingRulesSend = false;
  lastReceivedRoomRules = null;
  shieldEnabled = true;
  blurPeekEnabled = true;
  clearAllPeeks();
  shieldHoldLocked = false;
  shieldEventCount = 0;
  peerAlertCount = 0;
  lastCaptureAlertAt = 0;
  lastLocalShieldAt = 0;
  lastLocalShieldReason = '';
  shieldEvents = [];
  syncTtlSelectToValue(0);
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
  if (el.roomAgreementModal) el.roomAgreementModal.hidden = true;
  if (el.shieldModal) el.shieldModal.hidden = true;
  if (el.relayQrWrap) el.relayQrWrap.hidden = true;
  if (el.btnToggleRelayQr) {
    el.btnToggleRelayQr.setAttribute('aria-expanded', 'false');
    const lbl = el.btnToggleRelayQr.querySelector('.btn-lbl');
    if (lbl) lbl.textContent = 'Show QR';
    else el.btnToggleRelayQr.textContent = 'Show QR';
  }
  if (el.chatInput) {
    el.chatInput.value = '';
    el.chatInput.style.height = '38px';
    el.chatInput.style.overflowY = 'hidden';
    lastComposerH = 38;
    document.documentElement.style.setProperty('--composer-h', '88px');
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
  syncHostRulesVisibility();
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
  const m = mode === 'direct' ? 'direct' : (mode === 'join' ? 'join' : (mode === 'note' ? 'note' : 'relay'));
  document.querySelectorAll('.mode-tab').forEach((b) => {
    const on = b.dataset.mode === m;
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.mode-pane').forEach((p) => {
    p.dataset.active = p.dataset.pane === m ? 'true' : 'false';
  });
  syncHostRulesVisibility();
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
  syncHostRulesVisibility();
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

function measureComposerHeight(ta) {
  if (!ta) return 38;
  if (!composerMirror) {
    composerMirror = document.createElement('div');
    composerMirror.setAttribute('aria-hidden', 'true');
    composerMirror.style.cssText =
      'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none;' +
      'white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;box-sizing:border-box;';
    document.body.appendChild(composerMirror);
  }
  const cs = window.getComputedStyle(ta);
  composerMirror.style.width = ta.clientWidth + 'px';
  composerMirror.style.fontFamily = cs.fontFamily;
  composerMirror.style.fontSize = cs.fontSize;
  composerMirror.style.fontWeight = cs.fontWeight;
  composerMirror.style.lineHeight = cs.lineHeight;
  composerMirror.style.letterSpacing = cs.letterSpacing;
  composerMirror.style.paddingTop = cs.paddingTop;
  composerMirror.style.paddingBottom = cs.paddingBottom;
  composerMirror.style.paddingLeft = cs.paddingLeft;
  composerMirror.style.paddingRight = cs.paddingRight;
  composerMirror.style.borderTopWidth = cs.borderTopWidth;
  composerMirror.style.borderBottomWidth = cs.borderBottomWidth;
  composerMirror.textContent = ta.value + (ta.value.endsWith('\n') ? '\u200b' : '');
  return composerMirror.scrollHeight;
}

function autoResizeChatInput() {
  const ta = el.chatInput;
  if (!ta) return;
  const val = ta.value || '';
  if (!val) {
    if (lastComposerH !== 38) {
      lastComposerH = 38;
      ta.style.height = '38px';
      ta.style.overflowY = 'hidden';
      document.documentElement.style.setProperty('--composer-h', '88px');
    }
    return;
  }
  // Never collapse the live textarea to 'auto' on keystrokes (zero iOS WebKit jump-and-snap).
  const measured = measureComposerHeight(ta);
  const next = Math.min(104, Math.max(38, Math.ceil(measured)));
  const wantsScroll = measured > 104 ? 'auto' : 'hidden';
  if (ta.style.overflowY !== wantsScroll) ta.style.overflowY = wantsScroll;
  if (Math.abs(next - lastComposerH) >= 2) {
    lastComposerH = next;
    ta.style.height = next + 'px';
    document.documentElement.style.setProperty('--composer-h', (next + 50) + 'px');
  }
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
      const lbl = el.btnToggleRelayQr.querySelector('.btn-lbl');
      if (lbl) lbl.textContent = opening ? 'Hide QR' : 'Show QR';
      else el.btnToggleRelayQr.textContent = opening ? 'Hide QR' : 'Show QR';
      if (opening && el.relayInviteLink && el.relayInviteLink.value) {
        drawRelayQr(el.relayInviteLink.value);
      }
    });
  }
  if (el.btnShowManualCode) el.btnShowManualCode.addEventListener('click', () => setMode('direct'));
  if (el.btnShowManualCodeJoin) el.btnShowManualCodeJoin.addEventListener('click', () => setMode('direct'));
  if (el.btnBackToLink) el.btnBackToLink.addEventListener('click', () => setMode('relay'));

  // Host Room Rules panel live badge
  for (const rEl of [el.rulePreviewOnly, el.ruleScreenshotShield, el.ruleDefaultTtl, el.ruleHostNote]) {
    if (rEl) {
      rEl.addEventListener('change', updateHostRulesBadge);
      rEl.addEventListener('input', updateHostRulesBadge);
    }
  }

  // Peer Room Privacy Agreement modal
  if (el.btnAgreeRules) el.btnAgreeRules.addEventListener('click', agreeRoomRules);
  if (el.btnDeclineRules) el.btnDeclineRules.addEventListener('click', declineRoomRules);

  // Room Screenshot Shield pill & modal + Privacy Curtain return button
  if (el.v4ShieldPill) el.v4ShieldPill.addEventListener('click', openShieldModal);
  if (el.btnToggleRoomShield) el.btnToggleRoomShield.addEventListener('click', toggleRoomShieldLive);
  if (el.btnToggleBlurPeek) el.btnToggleBlurPeek.addEventListener('click', toggleBlurPeekLive);
  if (el.shieldModalClose) el.shieldModalClose.addEventListener('click', () => { if (el.shieldModal) el.shieldModal.hidden = true; });
  if (el.shieldModalCloseTop) el.shieldModalCloseTop.addEventListener('click', () => { if (el.shieldModal) el.shieldModal.hidden = true; });
  if (el.shieldModal) {
    el.shieldModal.addEventListener('click', (e) => { if (e.target === el.shieldModal) el.shieldModal.hidden = true; });
  }
  if (el.btnCurtainReturn) el.btnCurtainReturn.addEventListener('click', () => hidePrivacyCurtain(true));

  // Download Request top banner actions
  if (el.dlReqAllowBtn) {
    el.dlReqAllowBtn.addEventListener('click', () => {
      if (pendingBannerFileId) sendDownloadDecision(pendingBannerFileId, 'allow');
    });
  }
  if (el.dlReqDenyBtn) {
    el.dlReqDenyBtn.addEventListener('click', () => {
      if (pendingBannerFileId) sendDownloadDecision(pendingBannerFileId, 'deny');
    });
  }
  if (el.dlReqDismissBtn) {
    el.dlReqDismissBtn.addEventListener('click', () => dismissDlBanner(pendingBannerFileId));
  }

  // Protected File Vault Preview Modal controls
  if (el.vaultPreviewClose) el.vaultPreviewClose.addEventListener('click', closeVaultPreview);
  if (el.vaultZoomIn) {
    el.vaultZoomIn.addEventListener('click', () => {
      activePreviewZoom = Math.min(3, Math.round((activePreviewZoom + 0.25) * 100) / 100);
      applyPreviewCanvasZoom();
    });
  }
  if (el.vaultZoomOut) {
    el.vaultZoomOut.addEventListener('click', () => {
      activePreviewZoom = Math.max(0.5, Math.round((activePreviewZoom - 0.25) * 100) / 100);
      applyPreviewCanvasZoom();
    });
  }
  if (el.vaultPreviewAction) {
    el.vaultPreviewAction.addEventListener('click', () => {
      if (!activePreviewFileId) return;
      const entry = fileVault.get(activePreviewFileId);
      if (entry) onVaultActionClick(entry);
    });
  }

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
  if (el.chatInput) {
    el.chatInput.addEventListener('pointerdown', () => suppressShieldTemp(1500));
    el.chatInput.addEventListener('focus', () => suppressShieldTemp(1500));
  }
  if (el.v4TtlSelect) {
    el.v4TtlSelect.addEventListener('focus', () => suppressShieldTemp(3000));
    el.v4TtlSelect.addEventListener('pointerdown', () => suppressShieldTemp(3000));
    el.v4TtlSelect.addEventListener('change', () => {
      suppressShieldTemp(800);
      activeTtl = Number(el.v4TtlSelect.value) || 0;
      updateLiveChrome();
      toast(activeTtl > 0 ? 'Auto-burn timer set to ' + (activeTtl >= 60 ? (activeTtl / 60) + 'm' : activeTtl + 's') : 'Auto-burn timer off');
    });
  }
  if (el.v4FileBtn && el.v4FileInput) {
    el.v4FileBtn.addEventListener('click', () => {
      if (!isLiveReady()) { toast('Connect to a peer first'); return; }
      suppressShieldTemp(10000);
      el.v4FileInput.click();
    });
    el.v4FileInput.addEventListener('change', () => {
      suppressShieldTemp(1500);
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
    if (el.vaultPreviewModal && !el.vaultPreviewModal.hidden) {
      closeVaultPreview();
      return;
    }
    if (el.shieldModal && !el.shieldModal.hidden) {
      el.shieldModal.hidden = true;
      return;
    }
    if (el.safetyModal && !el.safetyModal.hidden) {
      el.safetyModal.hidden = true;
      return;
    }
    if (el.v4QrModal && !el.v4QrModal.hidden) {
      el.v4QrModal.hidden = true;
      return;
    }
    if (el.roomAgreementModal && !el.roomAgreementModal.hidden) {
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
  const target = btn.querySelector('.btn-lbl') || btn;
  if (!btn.dataset.copyOrig) btn.dataset.copyOrig = target.textContent;
  target.textContent = label;
  btn.classList.toggle('is-copied', Boolean(copied));
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    target.textContent = btn.dataset.copyOrig || 'Copy';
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
  suppressShieldTemp(8000);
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
    const r = String(adapter.role || '').toLowerCase();
    const isPeer = r === 'peer' || r === 'b' || r === 'join';
    enterRoomWithRole(isPeer ? 'peer' : 'host');
    setPhase('live');
    updateLiveChrome();
    if (!isPeer) {
      sendHostRulesIfNeeded(false);
    }
    if (el.chatInput && !el.chatInput.disabled) el.chatInput.focus();
  },
  updateV4Status(patch) {
    if (!v4Transport) return;
    const wasOnline = peerOnline;
    if (patch.peerOnline !== undefined) peerOnline = Boolean(patch.peerOnline);
    if (patch.peerTyping !== undefined) peerTyping = Boolean(patch.peerTyping);
    if (patch.transportLabel !== undefined) transportLabel = String(patch.transportLabel);
    if (patch.locked) liveLocked = true;
    if (!wasOnline && peerOnline && roomRole === 'host' && pendingRulesSend) {
      sendHostRulesIfNeeded(false);
    }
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
  suppressShieldTemp,
  receiveBinaryFrame,
  toggleRoomShield: toggleRoomShieldLive,
  toggleBlurPeek: toggleBlurPeekLive,
  setPhase,
  setMode,
  setRRole,
  getPhase: () => phase,
  isV4Active: () => Boolean(v4Transport),
  getActiveTtl: () => activeTtl,
  getRoomRules: () => ({ ...activeRoomRules }),
  isShieldActive: () => shieldActive,
  getVaultCount: () => fileVault.size,
  isAwaitingAgreement: () => awaitingRulesAgreement,
  getShieldTelemetry: () => ({
    active: shieldActive,
    holdLocked: shieldHoldLocked,
    eventCount: shieldEventCount,
    peerAlerts: peerAlertCount
  })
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
  updateHostRulesBadge();
  syncHostRulesVisibility();
  setPhase('forge');
  syncVisualViewport();
  if (el.btnLock) el.btnLock.disabled = true;
  if (el.btnBurn) el.btnBurn.disabled = true;
  await handleHash();
}

boot();
