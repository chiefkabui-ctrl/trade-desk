import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const sdRoundRect = (x, y, cx, cy, w, h, r) => {
  const qx = Math.abs(x - cx) - w / 2 + r;
  const qy = Math.abs(y - cy) - h / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};

const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;

const smooth = (edge, soft = 1.2) => {
  const t = Math.max(0, Math.min(1, 0.5 - edge / soft));
  return t * t * (3 - 2 * t);
};

// Three ascending candlesticks (dark glyph on a sky-blue rounded tile).
const WICKS = [
  { x: 0.32, top: 0.3, bottom: 0.74 },
  { x: 0.5, top: 0.22, bottom: 0.68 },
  { x: 0.68, top: 0.18, bottom: 0.64 },
];
const BODIES = [
  { x: 0.32, y: 0.55, w: 0.135, h: 0.2 },
  { x: 0.5, y: 0.47, w: 0.135, h: 0.22 },
  { x: 0.68, y: 0.38, w: 0.135, h: 0.24 },
];

function glyphSdf(px, py, s) {
  let d = Infinity;
  for (const c of WICKS) {
    const cx = c.x * s;
    const cy = ((c.top + c.bottom) / 2) * s;
    const h = (c.bottom - c.top) * s;
    d = Math.min(d, sdRoundRect(px, py, cx, cy, s * 0.04, h, s * 0.02));
  }
  for (const b of BODIES) {
    d = Math.min(d, sdRoundRect(px, py, b.x * s, b.y * s, b.w * s, b.h * s, s * 0.032));
  }
  return d;
}

function draw(size, { circle = false, margin = 0 } = {}) {
  const buffer = Buffer.alloc(size * size * 4);
  const s = size;
  const cx = s / 2;
  const cy = s / 2;
  const half = (s - margin * 2) / 2;
  const radius = circle ? half : s * 0.22;

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;
      const bgSd = circle
        ? sdCircle(px, py, cx, cy, half)
        : sdRoundRect(px, py, cx, cy, s - margin * 2, s - margin * 2, radius);
      const bgA = smooth(bgSd, 1.1);
      if (bgA <= 0) continue;
      const t = Math.max(0, Math.min(1, (px / s) * 0.5 + (py / s) * 0.5));
      let r = Math.round(125 + (14 - 125) * t);
      let g = Math.round(211 + (165 - 211) * t);
      let b = Math.round(252 + (233 - 252) * t);
      const glyph = glyphSdf(px, py, s) < 0;
      if (glyph) {
        r = 6;
        g = 18;
        b = 26;
      }
      buffer[i] = r;
      buffer[i + 1] = g;
      buffer[i + 2] = b;
      buffer[i + 3] = Math.round(255 * bgA);
    }
  }
  return encodePng(size, size, buffer);
}

function drawTemplate(size) {
  const buffer = Buffer.alloc(size * size * 4);
  const s = size;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;
      const alpha = smooth(glyphSdf(px, py, s), 1);
      if (alpha <= 0) continue;
      buffer[i] = 0;
      buffer[i + 1] = 0;
      buffer[i + 2] = 0;
      buffer[i + 3] = Math.round(255 * alpha);
    }
  }
  return encodePng(size, size, buffer);
}

fs.writeFileSync(path.join(outDir, 'icon.png'), draw(1024, { margin: 24 }));
fs.writeFileSync(path.join(outDir, 'icon-64.png'), draw(64, { margin: 2 }));
fs.writeFileSync(path.join(outDir, 'tray.png'), draw(32, { circle: true, margin: 1 }));
fs.writeFileSync(path.join(outDir, 'trayTemplate.png'), drawTemplate(32));
console.log('icons written to', outDir);
