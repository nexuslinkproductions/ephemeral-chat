// Short authentication string: the 60 digit safety number both peers compare.
import { TE, concat, sha256 } from './core.mjs';

// Derive a 60 digit number (12 groups of 5) from the handshake transcript.
// Both sides compute the same value from the same ordered transcript bytes.
export async function sasFrom(transcriptBytes) {
  const block = await sha256(concat(TE.encode('eph-v3-sas'), transcriptBytes));
  const stream = concat(block, await sha256(block));
  let out = '';
  for (let i = 0; i < 12; i++) {
    const off = i * 4;
    const n = ((stream[off] << 24) | (stream[off + 1] << 16) | (stream[off + 2] << 8) | stream[off + 3]) >>> 0;
    out += String(n % 100000).padStart(5, '0');
  }
  return out;
}

// Group a raw digit string into readable blocks of 5 for display.
export function groupSas(digits) {
  const groups = [];
  for (let i = 0; i < digits.length; i += 5) groups.push(digits.slice(i, i + 5));
  return groups;
}
