// Generates the PWA icons as real PNGs (no image deps): an indigo tile with a
// white "desk + seat" mark. Run: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const INDIGO = [67, 56, 202];
const WHITE = [255, 255, 255];

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Draw with 3x3 supersampling so edges look smooth. */
function png(size, draw) {
  const samples = 3;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 3 + 1);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) / size;
          const py = (y + (sy + 0.5) / samples) / size;
          const c = draw(px, py) || INDIGO;
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = samples * samples;
      const o = rowStart + 1 + x * 3;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const inRoundRect = (px, py, x, y, w, h, r) => {
  const dx = Math.max(x - px, 0, px - (x + w));
  const dy = Math.max(y - py, 0, py - (y + h));
  return Math.hypot(dx, dy) <= r;
};

/** scale lets the maskable variant keep art inside the 80% safe zone */
function mark(scale) {
  return (px, py) => {
    const cx = 0.5;
    const cy = 0.5;
    const X = (v) => cx + (v - 0.5) * scale;
    const Y = (v) => cy + (v - 0.5) * scale;

    // desk top
    const deskW = 0.42 * scale;
    const deskH = 0.075 * scale;
    if (
      inRoundRect(px, py, cx - deskW / 2, Y(0.62), deskW, deskH, 0.03 * scale)
    ) {
      return WHITE;
    }
    // desk legs
    const legW = 0.035 * scale;
    if (inRoundRect(px, py, X(0.30), Y(0.62), legW, 0.16 * scale, 0.012 * scale)) return WHITE;
    if (inRoundRect(px, py, X(0.665), Y(0.62), legW, 0.16 * scale, 0.012 * scale)) return WHITE;

    // seat back
    if (inRoundRect(px, py, X(0.40), Y(0.40), 0.20 * scale, 0.16 * scale, 0.05 * scale)) return WHITE;

    // head
    const hr = 0.075 * scale;
    if (Math.hypot(px - cx, py - Y(0.225)) <= hr) return WHITE;

    return INDIGO;
  };
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, mark(1)));
writeFileSync('public/icons/icon-512.png', png(512, mark(1)));
writeFileSync('public/icons/maskable-512.png', png(512, mark(0.72)));
writeFileSync('public/icons/apple-touch-icon.png', png(180, mark(1)));
console.log('icons written to public/icons/');
