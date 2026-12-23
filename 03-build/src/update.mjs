// Opt-in update check. Nothing here runs until the user clicks, and nothing about the session is sent.
import { sha256Hex } from './crypto/core.mjs';

const UPDATE_API = 'https://api.github.com/repos/nexuslinkproductions/ephemeral-chat/commits/main';
const UPDATE_RAW = 'https://raw.githubusercontent.com/nexuslinkproductions/ephemeral-chat/';

async function updateGet(fetchFn, url, headers) {
  const r = await fetchFn(url, {
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: headers || {}, signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  return r;
}

// A committed build cannot contain the SHA of the commit that ships it, so head != app commit proves
// nothing. The release manifest at head says which build is current.
export async function checkForUpdate(currentCommit, fetchFn = fetch) {
  const res = await updateGet(fetchFn, UPDATE_API, { Accept: 'application/vnd.github.sha' });
  const head = (await res.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error('Unexpected answer from GitHub');
  // Pinned to head, so manifest and file always come from the same commit.
  const base = UPDATE_RAW + head + '/03-build/output/';
  const m = await (await updateGet(fetchFn, base + 'latest.json')).json();
  if (!m || !/^[0-9a-f]{64}$/.test(m.sha256) || !/^[0-9a-f]{7}(\+dirty)?$/.test(m.commit)) {
    throw new Error('Release manifest is damaged');
  }
  return {
    upToDate: m.commit === currentCommit,
    commit: m.commit,
    sha256: m.sha256,
    url: base + 'ephemeral-chat-v3.html'
  };
}

export async function downloadVerified(update, fetchFn = fetch) {
  const bytes = new Uint8Array(await (await updateGet(fetchFn, update.url)).arrayBuffer());
  if (await sha256Hex(bytes) !== update.sha256) throw new Error('Hash mismatch. Nothing was saved.');
  return bytes;
}
