/**
 * A very small QR code maker for short text (the ID number or scan link on a card): versions 1 to 6, error level M,
 * byte mode, mask 0. Up to 106 characters. Returns a square grid of true (dark) / false (light).
 * Written here so the app needs no extra library for it.
 */
const VERSIONS = [
  { v: 1, data: 16, ec: 10, blocks: 1 },
  { v: 2, data: 28, ec: 16, blocks: 1 },
  { v: 3, data: 44, ec: 26, blocks: 1 },
  { v: 4, data: 64, ec: 18, blocks: 2 },
  { v: 5, data: 86, ec: 24, blocks: 2 },
  { v: 6, data: 108, ec: 16, blocks: 4 },
]; // data: all data bytes; ec: error bytes for each block

// GF(256) multiply, polynomial 0x11D
const mul = (x, y) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
};
const rsDivisor = (degree) => {
  const res = new Array(degree).fill(0);
  res[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      res[j] = mul(res[j], root);
      if (j + 1 < degree) res[j] ^= res[j + 1];
    }
    root = mul(root, 2);
  }
  return res;
};
const rsRemainder = (data, divisor) => {
  const res = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ res.shift();
    res.push(0);
    divisor.forEach((c, i) => { res[i] ^= mul(c, factor); });
  }
  return res;
};

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text || ''))];
  const ver = VERSIONS.find((x) => bytes.length <= x.data - 2);
  if (!ver) return null;
  const size = ver.v * 4 + 17;

  // data bits: mode (byte) + length + bytes + terminator, padded to the data size
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  const cap = ver.data * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  // split into equal blocks, add each block's error bytes, then weave the blocks together
  const per = ver.data / ver.blocks;
  const div = rsDivisor(ver.ec);
  const blocks = Array.from({ length: ver.blocks }, (_, b) => data.slice(b * per, (b + 1) * per));
  const ecs = blocks.map((b) => rsRemainder(b, div));
  const all = [];
  for (let k = 0; k < per; k++) blocks.forEach((b) => all.push(b[k]));
  for (let k = 0; k < ver.ec; k++) ecs.forEach((e) => all.push(e[k]));

  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { m[y][x] = !!dark; fn[y][x] = true; } };

  // timing lines
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // the three corner squares (with their light border)
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // the small square (versions 2 and up)
  if (ver.v > 1) {
    const c = size - 7;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // format: error level M, mask 0
  const fmt = 0x5412;
  const bit = (i) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);

  // the data, in the zigzag from the bottom right
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fn[y][x] && i < all.length * 8) {
          m[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }
  // mask 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && (x + y) % 2 === 0) m[y][x] = !m[y][x];
  return m;
}

/** The QR code as one SVG path (each dark square is a 1×1 box); draw it in a viewBox of `size + 2 * quiet`. */
export function qrPath(matrix, quiet = 2) {
  let d = '';
  matrix.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`; }));
  return d;
}
