// Ephemeral Chat v3 application. Wires WebCrypto E2EE, WebRTC transport,
// SAS verification, relay signaling, invite fragments and the room controls.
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

const VPS_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
// Zero external network: no STUN server, no CDN. Host candidates are gathered
// as mDNS (.local) addresses by the browser, which keeps every byte on the LAN.
const PEER_CFG = { iceCandidatePoolSize: 2 };

// ---- state ----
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
let ended = false;

// ---- dom refs (filled in boot) ----
const el = {};
function cacheEls() {
  const ids = [
    'stageForge', 'stageVerify', 'stageLive', 'sasGrid', 'sasState', 'sasMatch', 'sasMismatch', 'copySas',
    'verifyReplyBox', 'verifyReplyOut', 'copyVerifyReply',
    'chatLog', 'chatInput', 'chatSend', 'offerOut', 'offerState', 'answerIn', 'hostState',
    'connectBtn', 'offerIn', 'joinState', 'replyBtn', 'answerOut', 'copyReply', 'copyOffer',
    'createInviteBtn', 'directLink', 'copyDirectLink', 'directLinkRow',
    'relayUrl', 'relayCreate', 'relayRoomCode', 'relayCopyCode', 'relayInviteLink', 'relayCopyLink',
    'relayHostOut', 'relayHostState', 'relayRoomIn', 'relayJoin', 'relayJoinState', 'relayQr',
    'btnDrawer', 'btnCloseDrawer', 'drawer', 'scrim', 'btnLock', 'btnBurn', 'btnPanic', 'drawerSuite', 'toast',
    'btnCamo', 'btnDrawerCamo', 'btnCamoResume', 'btnCamoWipe', 'themePopover', 'btnTheme',
    'drawerRelayUrl', 'btnApplyRelay', 'btnClearRelay', 'drawerRelayState', 'buildShaStamp', 'btnCopyBuildSha',
    'btnUpdate', 'updateState', 'updateResult', 'btnUpdateGet', 'updateCmd', 'updateCmdCopy'
  ];
  for (const id of ids) el[id] = $(id);
}

// ---- stage machine ----
function setPhase(p) {
  phase = p;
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

async function stepRecv() {
  const mk = await hmac(ckR, Uint8Array.of(1));
  const next = await hmac(ckR, Uint8Array.of(2));
  ckR.fill(0);
  ckR = next;
  return { mk, counter: nR++ };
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

function bindChannel(ch) {
  dc = ch;
  ch.onopen = () => {
    addSys('Channel open. Verifying the safety number.');
    if (localConfirmed && !sasOkSent) {
      sasOkSent = true;
      sendMsg({ t: 'sas-ok' }).catch(() => { sasOkSent = false; });
    }
  };
  ch.onmessage = (ev) => onFrame(ev.data);
  ch.onclose = () => { if (!ended) addSys('Connection closed.'); };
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
    maybeUnlock();
  } else if (obj.t === 'msg') {
    if (!unlocked) {
      addSys('Blocked an encrypted message received before both sides verified safety numbers.');
      return;
    }
    addMsg(obj.text, false);
  } else if (obj.t === 'lock') {
    lockRoom(false);
  }
}

async function sendMsg(obj) {
  if (!dc || dc.readyState !== 'open') throw new Error('not connected');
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
}

// ---- rendering ----
function addMsg(text, mine) {
  const div = document.createElement('div');
  div.className = 'msg' + (mine ? ' me' : '');
  div.textContent = String(text);
  el.chatLog.appendChild(div);
  div.scrollIntoView({ block: 'end' });
}

function addSys(text) {
  const div = document.createElement('div');
  div.className = 'msg sys';
  div.textContent = String(text);
  el.chatLog.appendChild(div);
  div.scrollIntoView({ block: 'end' });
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
  setPhase('live');
  for (const t of pendingFrames) addMsg(t, false);
  pendingFrames = [];
  el.chatInput.disabled = false;
  el.chatSend.disabled = false;
  el.chatInput.focus();
}

// ---- direct flow ----
async function createInvite() {
  try {
    ended = false;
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
    // one click link carrying the sealed offer
    const wrap = crypto.getRandomValues(new Uint8Array(32));
    const sealed = await sealEnvelope(wrap, env);
    const link = location.href.split('#')[0] + '#' + buildKeyFragment(wrap, sealed);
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
    ended = false;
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

// ---- relay flow ----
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

async function relayCreate() {
  try {
    ended = false;
    relayUrl = String(el.relayUrl.value || '').trim();
    if (!relayUrl) throw new Error('Enter a signal server URL first');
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
    const link = location.href.split('#')[0] + '#' + buildSlotFragment(relaySlot, relayWrapBytes);
    el.relayInviteLink.value = link;
    el.relayHostOut.hidden = false;
    el.relayHostState.textContent = 'Room live. Waiting for the other person to join.';
    drawRelayQr(link);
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
  const deadline = Date.now() + 120000;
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
    relayUrl = String(el.relayUrl.value || '').trim();
    if (!relayUrl) throw new Error('Enter a signal server URL first');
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
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      throw new Error('Open the invite link from the relay server to join automatically');
    }
    setMode('relay');
    setRRole('join');
    relayUrl = location.origin;
    relaySlot = slot;
    relayWrapBytes = wrapBytes;
    await relayJoinBySlot();
  } catch (e) {
    toast(e && e.message ? e.message : 'Could not join that room');
  }
}

// ---- room controls ----
function lockRoom(byMe) {
  if (!unlocked) return;
  unlocked = false;
  el.chatInput.disabled = true;
  el.chatSend.disabled = true;
  if (byMe) sendMsg({ t: 'lock' }).catch(() => {});
  addSys(byMe ? 'Room locked. Messages are off.' : 'Room locked by the other side.');
}

async function burnRoomNow() {
  ended = true;
  stopPoll();
  try { if (dc) dc.close(); } catch (_) {}
  try { if (pc) pc.close(); } catch (_) {}
  if (relaySlot && relayToken) {
    try { await burnRoom(relayUrl, relaySlot, relayToken); } catch (_) {}
  }
  resetSession('Room burned. Everything is gone.');
}

function panicWipe() {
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
  try {
    if (rk) rk.fill(0);
    if (ckS) ckS.fill(0);
    if (ckR) ckR.fill(0);
    if (relayWrapBytes) relayWrapBytes.fill(0);
  } catch (_) {}
  ended = false;
  role = 'offer';
  pc = null; dc = null; sid = '';
  myEph = null; myStat = null; suite = '';
  rk = null; ckS = null; ckR = null;
  nS = 0; nR = 0; sendDir = 0; recvDir = 1;
  sasText = ''; localConfirmed = false; peerConfirmed = false; sasOkSent = false; unlocked = false;
  pendingFrames = []; relaySlot = ''; relayWrapBytes = null; relayClean = ''; relayToken = '';
  lastOfferCode = ''; lastAnswerCode = '';
  el.sasState.textContent = '';
  el.chatLog.textContent = '';
  el.chatInput.value = '';
  el.chatInput.disabled = true;
  el.chatSend.disabled = true;
  el.offerOut.value = '';
  el.answerIn.value = '';
  el.offerIn.value = '';
  el.answerOut.value = '';
  if (el.verifyReplyOut) el.verifyReplyOut.value = '';
  if (el.verifyReplyBox) el.verifyReplyBox.hidden = true;
  el.relayRoomIn.value = '';
  el.relayHostOut.hidden = true;
  el.directLinkRow.hidden = true;
  el.relayQr.hidden = true;
  el.btnLock.disabled = true;
  el.btnBurn.disabled = true;
  setPhase('forge');
  if (note) addSys(note);
}

// ---- ui wiring ----
function setMode(mode) {
  document.querySelectorAll('.mode-tab').forEach((b) => {
    const on = b.dataset.mode === mode;
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.mode-pane').forEach((p) => {
    p.dataset.active = p.dataset.pane === mode ? 'true' : 'false';
  });
}

function setRole(r) {
  role_ui = r;
  document.querySelectorAll('[data-role]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.role === r ? 'true' : 'false');
  });
  document.getElementById('hostPane').hidden = r !== 'host';
  document.getElementById('joinPane').hidden = r !== 'join';
}

function setRRole(r) {
  rrole = r;
  document.querySelectorAll('[data-rrole]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.rrole === r ? 'true' : 'false');
  });
  document.getElementById('relayHostPane').hidden = r !== 'host';
  document.getElementById('relayJoinPane').hidden = r !== 'join';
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
  relayUrl = '';
  if (el.relayUrl) el.relayUrl.value = '';
  if (el.drawerRelayUrl) el.drawerRelayUrl.value = '';
  if (el.drawerRelayState) {
    el.drawerRelayState.textContent = 'Private relay cleared from memory.';
    el.drawerRelayState.classList.remove('err', 'ok');
  }
  toast('Private relay cleared');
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
  el.chatSend.addEventListener('click', sendChat);
  el.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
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
    setPhase('forge');
  });
  el.btnDrawer.addEventListener('click', () => openDrawer(!el.drawer.classList.contains('open')));
  if (el.btnCloseDrawer) el.btnCloseDrawer.addEventListener('click', () => openDrawer(false));
  el.scrim.addEventListener('click', () => openDrawer(false));
  el.btnLock.addEventListener('click', () => lockRoom(true));
  el.btnBurn.addEventListener('click', burnRoomNow);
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
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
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
}

async function sendChat() {
  const t = el.chatInput.value.trim();
  if (!t || !unlocked) return;
  try {
    await sendMsg({ t: 'msg', text: t });
    addMsg(t, true);
    el.chatInput.value = '';
  } catch (e) {
    toast(e && e.message ? e.message : 'Send failed');
  }
}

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
      sourceEl.setSelectionRange(0, String(sourceEl.value || '').length);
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

function execCommandCopy(text) {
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
  const onSuccess = () => {
    flashCopyBtn(triggerBtn, 'Copied', true);
    toast(okMsg || 'Copied');
  };
  const runFallback = () => {
    if (execCommandCopy(val)) {
      onSuccess();
      return;
    }
    const selected = selectSourceEl(sourceEl);
    flashCopyBtn(triggerBtn, selected ? 'Selected' : 'Copy failed', false);
    toast(selected ? 'Selected. Tap Copy on your device.' : 'Copy blocked by browser');
  };
  if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      navigator.clipboard.writeText(val).then(onSuccess).catch(runFallback);
    } catch (_) {
      runFallback();
    }
  } else {
    runFallback();
  }
}

window.__ephCopyText = copyText;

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
  el.updateState.textContent = 'Asking GitHub.';
  try {
    update = await checkForUpdate(APP_COMMIT);
    if (update.upToDate) {
      el.updateState.textContent = 'Up to date (' + APP_COMMIT + ').';
    } else {
      el.updateState.textContent = 'Update available (' + update.commit + ').';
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
    } catch (e) {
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
  if (el.buildShaStamp) el.buildShaStamp.textContent = APP_BUILD_SHA256;
  setPhase('forge');
  el.btnLock.disabled = false;
  el.btnBurn.disabled = false;
  await handleHash();
}

boot();
