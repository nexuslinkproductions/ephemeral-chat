// Compact QR encoder, byte mode, ECC level L, versions 1..25.
// Ported from the proven v2 generator, exposed as a module.
const BLOCKS = [
  [[1, 26, 19]],
  [[1, 44, 34]],
  [[1, 70, 55]],
  [[1, 100, 80]],
  [[1, 134, 108]],
  [[2, 86, 68]],
  [[2, 98, 78]],
  [[2, 121, 97]],
  [[2, 146, 116]],
  [[2, 86, 68], [2, 87, 69]],
  [[4, 101, 81]],
  [[2, 116, 92], [2, 117, 93]],
  [[4, 133, 107]],
  [[3, 145, 115], [1, 146, 116]],
  [[5, 109, 87], [1, 110, 88]],
  [[5, 122, 98], [1, 123, 99]],
  [[1, 135, 107], [5, 136, 108]],
  [[5, 150, 120], [1, 151, 121]],
  [[3, 141, 113], [4, 142, 114]],
  [[3, 135, 107], [5, 136, 108]],
  [[4, 144, 116], [4, 145, 117]],
  [[2, 139, 111], [7, 140, 112]],
  [[4, 151, 121], [5, 152, 122]],
  [[6, 147, 117], [4, 148, 118]],
  [[8, 132, 106], [4, 133, 107]]
];
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function mul(a, b) {
  if (!a || !b) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGen(n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; g.length > j; j++) {
      next[j] ^= mul(g[j], EXP[i]);
      next[j + 1] ^= g[j];
    }
    g = next;
  }
  g.pop();
  return g.reverse();
}

function rsEncode(data, n) {
  const g = rsGen(n);
  const rem = new Uint8Array(n);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.copyWithin(0, 1);
    rem[n - 1] = 0;
    for (let i = 0; i < g.length; i++) rem[i] ^= mul(g[i], factor);
  }
  return rem;
}

function alignPositions(ver) {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.floor((ver * 4 + numAlign * 2) / (numAlign * 2 - 2)) * 2;
  const out = [6];
  for (let i = numAlign - 1, pos = ver * 4 + 10; i >= 1; i--, pos -= step) out[i] = pos;
  return out;
}

function maskBit(mask, row, col) {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return (row * col) % 2 + (row * col) % 3 === 0;
    case 6: return ((row * col) % 2 + (row * col) % 3) % 2 === 0;
    default: return ((row + col) % 2 + (row * col) % 3) % 2 === 0;
  }
}

function penalty(mat, size) {
  let score = 0;
  for (let y = 0; size > y; y++) {
    let run = 1;
    for (let x = 1; size > x; x++) {
      if (mat[y][x] === mat[y][x - 1]) run++;
      else { if (run >= 5) score += run + (run > 5 ? run - 2 : 0); run = 1; }
    }
    if (run >= 5) score += run + (run > 5 ? run - 2 : 0);
  }
  for (let x = 0; size > x; x++) {
    let run = 1;
    for (let y = 1; size > y; y++) {
      if (mat[y][x] === mat[y - 1][x]) run++;
      else { if (run >= 5) score += run + (run > 5 ? run - 2 : 0); run = 1; }
    }
    if (run >= 5) score += run + (run > 5 ? run - 2 : 0);
  }
  let dark = 0;
  for (let y = 0; size > y; y++) for (let x = 0; size > x; x++) if (mat[y][x]) dark++;
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  for (let y = 0; size - 1 > y; y++) {
    for (let x = 0; size - 1 > x; x++) {
      const v = mat[y][x];
      if (mat[y][x] === mat[y][x + 1] && mat[y][x] === mat[y + 1][x] && mat[y][x] === mat[y + 1][x + 1]) score += 3;
    }
  }
  return score;
}

// Encode a Uint8Array payload into a boolean matrix.
export function qrEncode(data) {
  if (dataTooBig(data)) throw new Error('payload too large for the QR ceiling');
  let ver = 0;
  for (let v = 1; ver === 0 && 25 >= v; v++) {
    let cap = 0;
    for (const grp of BLOCKS[v - 1]) cap += grp[0] * grp[2];
    const countBits = v < 10 ? 8 : 16;
    if (cap * 8 >= 4 + countBits + data.length * 8) ver = v;
  }
  if (!ver) throw new Error('payload too large');
  const groups = BLOCKS[ver - 1];
  let dataCw = 0;
  for (const grp of groups) dataCw += grp[0] * grp[2];
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4);
  push(data.length, ver < 10 ? 8 : 16);
  for (const b of data) push(b, 8);
  const capBits = dataCw * 8;
  push(0, Math.max(0, Math.min(4, capBits - bits.length)));
  while (bits.length % 8) bits.push(0);
  while (bits.length < capBits) { push(0xec, 8); if (bits.length < capBits) push(0x11, 8); }
  const dataBytes = [];
  for (let i = 0; bits.length > i; i += 8) {
    let b = 0;
    for (let j = 0; 8 > j; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const blocks = [];
  let off = 0;
  for (const grp of groups) {
    for (let i = 0; grp[0] > i; i++) {
      const d = dataBytes.slice(off, off + grp[2]);
      off += grp[2];
      blocks.push({ d: d, e: rsEncode(d, grp[1] - grp[2]) });
    }
  }
  const seq = [];
  let maxD = 0;
  for (const b of blocks) maxD = Math.max(maxD, b.d.length);
  for (let i = 0; maxD > i; i++) for (const b of blocks) if (i < b.d.length) seq.push(b.d[i]);
  let maxE = 0;
  for (const b of blocks) maxE = Math.max(maxE, b.e.length);
  for (let i = 0; maxE > i; i++) for (const b of blocks) if (i < b.e.length) seq.push(b.e[i]);
  const size = ver * 4 + 17;
  const m = [];
  const fn = [];
  for (let y = 0; size > y; y++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
  const setFn = (x, y, v) => {
    if (y >= 0 && size > y && x >= 0 && size > x) { m[y][x] = v; fn[y][x] = true; }
  };
  const finderAt = (ox, oy) => {
    for (let y = 0; 7 > y; y++) {
      for (let x = 0; 7 > x; x++) {
        const edge = x === 0 || x === 6 || y === 0 || y === 6;
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        setFn(ox + x, oy + y, edge || core);
      }
    }
    for (let i = -1; 7 >= i; i++) {
      setFn(ox + i, oy - 1, false);
      setFn(ox + i, oy + 7, false);
      setFn(ox - 1, oy + i, false);
      setFn(ox + 7, oy + i, false);
    }
  };
  finderAt(0, 0);
  finderAt(size - 7, 0);
  finderAt(0, size - 7);
  for (let i = 8; size - 8 > i; i++) {
    setFn(i, 6, i % 2 === 0);
    setFn(6, i, i % 2 === 0);
  }
  const ap = alignPositions(ver);
  for (const cy of ap) {
    for (const cx of ap) {
      if ((cx <= 8 && cy <= 8) || (cx <= 8 && cy >= size - 9) || (cx >= size - 9 && cy <= 8)) continue;
      for (let dy = -2; 2 >= dy; dy++) {
        for (let dx = -2; 2 >= dx; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(cx + dx, cy + dy, d !== 1);
        }
      }
    }
  }
  setFn(8, size - 8, true);
  for (let i = 0; 9 > i; i++) {
    if (i !== 6) { setFn(i, 8, false); setFn(8, i, false); }
  }
  for (let i = 0; 8 > i; i++) { setFn(size - 1 - i, 8, false); setFn(8, size - 1 - i, false); }
  setFn(8, 7, false);
  if (ver >= 7) {
    for (let i = 0; 18 > i; i++) {
      setFn(Math.floor(i / 3), size - 11 + (i % 3), false);
      setFn(size - 11 + (i % 3), Math.floor(i / 3), false);
    }
  }
  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; 8 > mask; mask++) {
    const mat = m.map((r) => r.slice());
    let inc = -1;
    let row = size - 1;
    let bitIndex = 7;
    let byteIndex = 0;
    for (let col = size - 1; col >= 1; col -= 2) {
      const c0 = col <= 6 ? col - 1 : col;
      for (;;) {
        for (const c of [c0, c0 - 1]) {
          if (fn[row][c]) continue;
          let dark = false;
          if (byteIndex < seq.length) dark = ((seq[byteIndex] >> bitIndex) & 1) === 1;
          if (maskBit(mask, row, c)) dark = !dark;
          mat[row][c] = dark;
          bitIndex--;
          if (bitIndex === -1) { byteIndex++; bitIndex = 7; }
        }
        row += inc;
        if (row < 0 || size <= row) { row -= inc; inc = -inc; break; }
      }
    }
    const fdata = (1 << 3) | mask;
    const dig = (v) => { let d = 0; while (v) { d++; v >>>= 1; } return d; };
    let rem = fdata << 10;
    while (dig(rem) - dig(0x537) >= 0) rem ^= 0x537 << (dig(rem) - dig(0x537));
    const fbits = ((fdata << 10) | rem) ^ 0x5412;
    for (let i = 0; 6 > i; i++) mat[i][8] = ((fbits >>> i) & 1) === 1;
    mat[7][8] = ((fbits >>> 6) & 1) === 1;
    mat[8][8] = ((fbits >>> 7) & 1) === 1;
    mat[8][7] = ((fbits >>> 8) & 1) === 1;
    for (let i = 9; 15 > i; i++) mat[8][14 - i] = ((fbits >>> i) & 1) === 1;
    for (let i = 0; 8 > i; i++) mat[8][size - 1 - i] = ((fbits >>> i) & 1) === 1;
    for (let i = 8; 15 > i; i++) mat[size - 15 + i][8] = ((fbits >>> i) & 1) === 1;
    mat[size - 8][8] = true;
    if (ver >= 7) {
      let vrem = ver << 12;
      while (dig(vrem) - dig(0x1f25) >= 0) vrem ^= 0x1f25 << (dig(vrem) - dig(0x1f25));
      const vbits = (ver << 12) | vrem;
      for (let i = 0; 18 > i; i++) {
        const v = ((vbits >>> i) & 1) === 1;
        mat[size - 11 + (i % 3)][Math.floor(i / 3)] = v;
        mat[Math.floor(i / 3)][size - 11 + (i % 3)] = v;
      }
    }
    const score = penalty(mat, size);
    if (score < bestScore) { bestScore = score; best = mat; }
  }
  return best;
}

function dataTooBig(data) {
  return data.length > 1273;
}

// Draw a boolean matrix onto a canvas with a quiet zone.
export function qrDraw(canvas, matrix, fg, bg) {
  const n = matrix.length;
  const quiet = 4;
  const scale = Math.max(2, Math.floor(320 / (n + quiet * 2)));
  const size = (n + quiet * 2) * scale;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg || '#0a0c0d';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = fg || '#7df0c0';
  for (let y = 0; n > y; y++) {
    for (let x = 0; n > x; x++) {
      if (matrix[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
}
