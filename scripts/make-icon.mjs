import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'assets');
const brandDir = path.join(outDir, 'brand');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(brandDir, { recursive: true });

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

function sdSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

const smooth = (edge, soft = 1.2) => {
  const t = Math.max(0, Math.min(1, 0.5 - edge / soft));
  return t * t * (3 - 2 * t);
};

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// ---- Brand geometry (normalized 0..1) -------------------------------------

const INK = [11, 18, 32]; // #0B1220
const TILE_TOP = [18, 30, 48]; // subtle lift, top-left
const CHECK = [238, 242, 234]; // #EEF2EA
const ACCENT = [125, 211, 252]; // #7DD3FC

const CHECK_PTS = {
  p1: [0.295, 0.525],
  p2: [0.445, 0.675],
  p3: [0.705, 0.355],
};
const CHECK_W = 0.095;

const CANDLE = {
  x: CHECK_PTS.p3[0],
  bodyTop: 0.155,
  bodyBottom: 0.33,
  bodyW: 0.085,
  wickW: 0.016,
  wickTop: 0.105,
  wickBottom: 0.375,
};

function checkSdf(px, py, s, width = CHECK_W) {
  const a = sdSegment(px, py, CHECK_PTS.p1[0] * s, CHECK_PTS.p1[1] * s, CHECK_PTS.p2[0] * s, CHECK_PTS.p2[1] * s);
  const b = sdSegment(px, py, CHECK_PTS.p2[0] * s, CHECK_PTS.p2[1] * s, CHECK_PTS.p3[0] * s, CHECK_PTS.p3[1] * s);
  return Math.min(a, b) - (width * s) / 2;
}

function candleSdf(px, py, s, simple = false) {
  const x = CANDLE.x * s;
  const geom = simple
    ? { top: 0.19, bottom: 0.365, width: 0.125, radius: 0.024 }
    : { top: CANDLE.bodyTop, bottom: CANDLE.bodyBottom, width: CANDLE.bodyW, radius: 0.017 };
  const bodyW = geom.width * s;
  const bodyH = (geom.bottom - geom.top) * s;
  const bodyCy = ((geom.top + geom.bottom) / 2) * s;
  let d = sdRoundRect(px, py, x, bodyCy, bodyW, bodyH, s * geom.radius);
  if (!simple) {
    const wickW = CANDLE.wickW * s;
    const topWickTop = CANDLE.wickTop * s;
    const topWickBottom = CANDLE.bodyTop * s;
    const botWickTop = CANDLE.bodyBottom * s;
    const botWickBottom = CANDLE.wickBottom * s;
    d = Math.min(
      d,
      sdRoundRect(px, py, x, (topWickTop + topWickBottom) / 2, wickW, topWickBottom - topWickTop, wickW / 2),
      sdRoundRect(px, py, x, (botWickTop + botWickBottom) / 2, wickW, botWickBottom - botWickTop, wickW / 2),
    );
  }
  return d;
}

function iconPixels(size, { tray = false, template = false } = {}) {
  const buffer = Buffer.alloc(size * size * 4);
  const s = size;
  const margin = tray ? 1 : Math.round(s * 0.023);
  const tileW = s - margin * 2;
  const radius = tray ? tileW / 2 : tileW * 0.22;
  const simple = size < 48;
  const bgCenter = s / 2;

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;
      const bgSd = tray
        ? sdCircle(px, py, bgCenter, bgCenter, tileW / 2)
        : sdRoundRect(px, py, s / 2, s / 2, tileW, tileW, radius);
      const bgA = smooth(bgSd, 1.1);
      if (bgA <= 0) continue;

      if (template) {
        const d = Math.min(checkSdf(px, py, s), candleSdf(px, py, s, simple));
        const a = smooth(d, 1.0);
        if (a <= 0) continue;
        buffer[i] = 0;
        buffer[i + 1] = 0;
        buffer[i + 2] = 0;
        buffer[i + 3] = Math.round(255 * a);
        continue;
      }

      let rgb;
      if (tray) {
        const t = Math.max(0, Math.min(1, (px + py) / (2 * s)));
        rgb = mix(ACCENT, [56, 189, 248], t);
        const glyph = Math.min(checkSdf(px, py, s, CHECK_W * 1.05), candleSdf(px, py, s, true));
        const a = smooth(glyph, 1.0);
        rgb = mix(rgb, INK, a);
      } else {
        const t = Math.max(0, Math.min(1, (px / s) * 0.45 + (py / s) * 0.55));
        rgb = mix(TILE_TOP, INK, t);
        const c = smooth(checkSdf(px, py, s), 1.1);
        rgb = mix(rgb, CHECK, c);
        const a = smooth(candleSdf(px, py, s, simple), 1.05);
        rgb = mix(rgb, ACCENT, a);
      }

      buffer[i] = rgb[0];
      buffer[i + 1] = rgb[1];
      buffer[i + 2] = rgb[2];
      buffer[i + 3] = Math.round(255 * bgA);
    }
  }
  return encodePng(size, size, buffer);
}

// ---- ICO (PNG-compressed entries; Vista+) ---------------------------------

function buildIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  entries.forEach((entry, i) => {
    const b = i * 16;
    dir[b] = entry.size >= 256 ? 0 : entry.size;
    dir[b + 1] = entry.size >= 256 ? 0 : entry.size;
    dir[b + 2] = 0;
    dir[b + 3] = 0;
    dir.writeUInt16LE(1, b + 4);
    dir.writeUInt16LE(32, b + 6);
    dir.writeUInt32LE(entry.png.length, b + 8);
    dir.writeUInt32LE(offset, b + 12);
    offset += entry.png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

// ---- ICNS (PNG entries) ---------------------------------------------------

function buildIcns(entries) {
  const chunks = entries.map(({ type, png }) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 4, 'ascii');
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 4, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

// ---- SVG master -----------------------------------------------------------

const S = 1024;
const n = (v) => +(v * S).toFixed(2);
const p1 = [n(CHECK_PTS.p1[0]), n(CHECK_PTS.p1[1])];
const p2 = [n(CHECK_PTS.p2[0]), n(CHECK_PTS.p2[1])];
const p3 = [n(CHECK_PTS.p3[0]), n(CHECK_PTS.p3[1])];
const candleX = n(CANDLE.x);
const bodyW = n(CANDLE.bodyW);
const bodyTop = n(CANDLE.bodyTop);
const bodyBottom = n(CANDLE.bodyBottom);
const wickW = n(CANDLE.wickW);

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#121E30"/>
      <stop offset="1" stop-color="#0B1220"/>
    </linearGradient>
  </defs>
  <rect x="24" y="24" width="976" height="976" rx="215" fill="url(#tile)"/>
  <path d="M ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} L ${p3[0]} ${p3[1]}" fill="none" stroke="#EEF2EA" stroke-width="${(CHECK_W * S).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="${(candleX - bodyW / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${(bodyBottom - bodyTop).toFixed(1)}" rx="17" fill="#7DD3FC"/>
  <rect x="${(candleX - wickW / 2).toFixed(1)}" y="${n(CANDLE.wickTop)}" width="${wickW}" height="${(bodyTop - n(CANDLE.wickTop)).toFixed(1)}" rx="${(wickW / 2).toFixed(1)}" fill="#7DD3FC"/>
  <rect x="${(candleX - wickW / 2).toFixed(1)}" y="${bodyBottom.toFixed(1)}" width="${wickW}" height="${(n(CANDLE.wickBottom) - bodyBottom).toFixed(1)}" rx="${(wickW / 2).toFixed(1)}" fill="#7DD3FC"/>
</svg>
`;

const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 420" width="1400" height="420">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#121E30"/>
      <stop offset="1" stop-color="#0B1220"/>
    </linearGradient>
  </defs>
  <g transform="translate(40 50)">
    <rect x="0" y="0" width="320" height="320" rx="70" fill="url(#tile)"/>
    <g transform="scale(0.3125)">
      <path d="M ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} L ${p3[0]} ${p3[1]}" fill="none" stroke="#EEF2EA" stroke-width="${(CHECK_W * S).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="${(candleX - bodyW / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${(bodyBottom - bodyTop).toFixed(1)}" rx="17" fill="#7DD3FC"/>
      <rect x="${(candleX - wickW / 2).toFixed(1)}" y="${n(CANDLE.wickTop)}" width="${wickW}" height="${(bodyTop - n(CANDLE.wickTop)).toFixed(1)}" rx="${(wickW / 2).toFixed(1)}" fill="#7DD3FC"/>
      <rect x="${(candleX - wickW / 2).toFixed(1)}" y="${bodyBottom.toFixed(1)}" width="${wickW}" height="${(n(CANDLE.wickBottom) - bodyBottom).toFixed(1)}" rx="${(wickW / 2).toFixed(1)}" fill="#7DD3FC"/>
    </g>
  </g>
  <text x="410" y="190" fill="#EEF2EA" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="92" font-weight="600" letter-spacing="-2">Trade Desk</text>
  <text x="412" y="252" fill="#8F9AA4" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="34" font-weight="500" letter-spacing="0.5">Capture. Check. Review.</text>
</svg>
`;

// ---- Write files ----------------------------------------------------------

fs.writeFileSync(path.join(outDir, 'icon.svg'), iconSvg);
fs.writeFileSync(path.join(brandDir, 'trade-desk-lockup.svg'), lockupSvg);

const full = iconPixels(1024);
fs.writeFileSync(path.join(outDir, 'icon.png'), full);
for (const size of [512, 256, 128, 64, 48, 32, 24, 16]) {
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), iconPixels(size));
}
fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIco(
  [16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: iconPixels(size) })),
));
fs.writeFileSync(path.join(outDir, 'icon.icns'), buildIcns([
  { type: 'icp4', png: iconPixels(16) },
  { type: 'icp5', png: iconPixels(32) },
  { type: 'icp6', png: iconPixels(64) },
  { type: 'ic07', png: iconPixels(128) },
  { type: 'ic08', png: iconPixels(256) },
  { type: 'ic09', png: iconPixels(512) },
  { type: 'ic10', png: iconPixels(1024) },
  { type: 'ic11', png: iconPixels(32) },
  { type: 'ic12', png: iconPixels(64) },
  { type: 'ic13', png: iconPixels(256) },
  { type: 'ic14', png: iconPixels(512) },
]));

fs.writeFileSync(path.join(outDir, 'tray.png'), iconPixels(32, { tray: true }));
fs.writeFileSync(path.join(outDir, 'tray@2x.png'), iconPixels(64, { tray: true }));
fs.writeFileSync(path.join(outDir, 'trayTemplate.png'), iconPixels(32, { template: true }));
fs.writeFileSync(path.join(outDir, 'trayTemplate@2x.png'), iconPixels(64, { template: true }));

console.log('Trade Desk icons written to', outDir);
