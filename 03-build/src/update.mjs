// Opt-in update check. Nothing here runs until the user clicks, and nothing about the session is sent.
import { sha256Hex } from './crypto/core.mjs';

const UPDATE_API = 'https://api.github.com/repos/nexuslinkproductions/ephemeral-chat/commits/main';
const UPDATE_RAW = 'https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/';

async function updateGet(fetchFn, url, headers) {
  const r = await fetchFn(url, {
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: headers || {}, signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) throw new Error('Update server answered ' + r.status);
  return r;
}

function validateManifest(m) {
  return Boolean(
    m &&
    typeof m === 'object' &&
    /^[0-9a-f]{64}$/.test(String(m.sha256 || '')) &&
    /^[0-9a-f]{7}(\+dirty)?$/.test(String(m.commit || ''))
  );
}

function canUseSameOriginManifest() {
  try {
    if (typeof location === 'undefined' || !location || !location.protocol) return false;
    return location.protocol === 'https:' || location.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

async function checkSameOrigin(currentCommit, fetchFn) {
  const manifestUrl = new URL('./latest.json', location.href).href;
  const res = await fetchFn(manifestUrl, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return null;
  const ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
  if (ct && !ct.includes('json')) return null;
  const text = await res.text();
  if (!text || text.trim().startsWith('<')) return null;
  const m = JSON.parse(text);
  if (!validateManifest(m)) return null;
  return {
    upToDate: m.commit === currentCommit,
    commit: m.commit,
    sha256: m.sha256,
    version: m.version || '',
    url: new URL('./ephemeral-chat-v3.html', location.href).href,
    source: 'origin'
  };
}

// A committed build cannot contain the SHA of the commit that ships it, so head != app commit proves
// nothing. The release manifest at head says which build is current.
// When hosted over HTTPS/HTTP (e.g. ephemeral.nexuslink.gg), try same-origin ./latest.json first so
// users never hit GitHub's 60 req/hr IP rate limit, and fall back to GitHub API automatically.
export async function checkForUpdate(currentCommit, fetchFn = fetch) {
  if (canUseSameOriginManifest()) {
    try {
      const local = await checkSameOrigin(currentCommit, fetchFn);
      if (local) return local;
    } catch (_) {
      // Fall through cleanly to GitHub API.
    }
  }
  const res = await updateGet(fetchFn, UPDATE_API, { Accept: 'application/vnd.github.sha' });
  const head = (await res.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error('Unexpected answer from GitHub');
  // Pinned to head, so manifest and file always come from the same commit.
  const base = UPDATE_RAW + head + '/03-build/output/';
  const m = await (await updateGet(fetchFn, base + 'latest.json')).json();
  if (!validateManifest(m)) {
    throw new Error('Release manifest is damaged');
  }
  return {
    upToDate: m.commit === currentCommit,
    commit: m.commit,
    sha256: m.sha256,
    version: m.version || '',
    url: base + 'ephemeral-chat-v3.html',
    source: 'github'
  };
}

export async function downloadVerified(update, fetchFn = fetch) {
  const bytes = new Uint8Array(await (await updateGet(fetchFn, update.url)).arrayBuffer());
  if (await sha256Hex(bytes) !== update.sha256) throw new Error('Hash mismatch. Nothing was saved.');
  return bytes;
}
