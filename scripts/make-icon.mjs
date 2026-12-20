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
const TILE_TOP = [18, 30, 48]; // #121E30
const CREAM = [238, 242, 234]; // #EEF2EA
const ACCENT = [125, 211, 252]; // #7DD3FC — up candles
const ROSE = [253, 164, 175]; // #FDA4AF — down candles

const MONITOR = {
  screen: { cx: 0.5, cy: 0.43, w: 0.7, h: 0.5, r: 0.078 },
  stroke: 0.058,
  neck: { cx: 0.5, cy: 0.7, w: 0.105, h: 0.12, r: 0.03 },
  base: { cx: 0.5, cy: 0.79, w: 0.31, h: 0.062, r: 0.031 },
};

const CANDLES = [
  { x: 0.31, top: 0.455, bottom: 0.56, wickTop: 0.415, wickBottom: 0.594, up: true },
  { x: 0.4367, top: 0.385, bottom: 0.5, wickTop: 0.345, wickBottom: 0.54, up: false },
  { x: 0.5633, top: 0.345, bottom: 0.455, wickTop: 0.305, wickBottom: 0.49, up: true },
  { x: 0.69, top: 0.288, bottom: 0.398, wickTop: 0.252, wickBottom: 0.438, up: false },
].map((c) => ({ ...c, w: 0.07, wickW: 0.017, r: 0.019, color: c.up ? ACCENT : ROSE }));

// Fewer, chunkier candles once the icon gets small (≤ 32 px).
const SMALL_CANDLES = [
  { x: 0.315, top: 0.445, bottom: 0.565, wickTop: 0.405, wickBottom: 0.595, up: true },
  { x: 0.5, top: 0.365, bottom: 0.495, wickTop: 0.325, wickBottom: 0.535, up: false },
  { x: 0.685, top: 0.3, bottom: 0.42, wickTop: 0.262, wickBottom: 0.458, up: true },
].map((c) => ({ ...c, w: 0.095, wickW: 0.03, r: 0.03, color: c.up ? ACCENT : ROSE }));

function monitorSdf(px, py, s) {
  const m = MONITOR;
  const ring =
    Math.abs(sdRoundRect(px, py, m.screen.cx * s, m.screen.cy * s, m.screen.w * s, m.screen.h * s, m.screen.r * s)) -
    (m.stroke * s) / 2;
  const neck = sdRoundRect(px, py, m.neck.cx * s, m.neck.cy * s, m.neck.w * s, m.neck.h * s, m.neck.r * s);
  const base = sdRoundRect(px, py, m.base.cx * s, m.base.cy * s, m.base.w * s, m.base.h * s, m.base.r * s);
  return Math.min(ring, neck, base);
}

function candleSdf(px, py, s, c) {
  const cx = c.x * s;
  const bw = c.w * s;
  const bh = (c.bottom - c.top) * s;
  const bcy = ((c.top + c.bottom) / 2) * s;
  const body = sdRoundRect(px, py, cx, bcy, bw, bh, c.r * s);
  const wickW = c.wickW * s;
  const topWick = sdSegment(px, py, cx, c.wickTop * s, cx, c.top * s) - wickW / 2;
  const botWick = sdSegment(px, py, cx, c.bottom * s, cx, c.wickBottom * s) - wickW / 2;
  return Math.min(body, topWick, botWick);
}

function iconPixels(size, { tray = false, template = false } = {}) {
  const buffer = Buffer.alloc(size * size * 4);
  const s = size;
  const margin = tray ? 1 : Math.round(s * 0.023);
  const tileW = s - margin * 2;
  const radius = tray ? tileW / 2 : tileW * 0.22;
  const simple = size < 48 || tray;
  const candles = simple ? SMALL_CANDLES : CANDLES;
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
        let d = monitorSdf(px, py, s);
        for (const c of candles) d = Math.min(d, candleSdf(px, py, s, c));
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
        let glyph = monitorSdf(px, py, s);
        for (const c of candles) glyph = Math.min(glyph, candleSdf(px, py, s, c));
        rgb = mix(rgb, INK, smooth(glyph, 1.0));
      } else {
        const t = Math.max(0, Math.min(1, (px / s) * 0.45 + (py / s) * 0.55));
        rgb = mix(TILE_TOP, INK, t);
        rgb = mix(rgb, CREAM, smooth(monitorSdf(px, py, s), 1.1));
        for (const c of candles) {
          rgb = mix(rgb, c.color, smooth(candleSdf(px, py, s, c), 1.0));
        }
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

// ---- SVG masters ----------------------------------------------------------

const S = 1024;
const f = (v) => +(v * S).toFixed(1);
const f1 = (v) => +(v * S).toFixed(2);

function monitorSvg(scale, cream = '#EEF2EA') {
  const m = MONITOR;
  const sc = scale / S; // scale is always S here; kept for lockup reuse
  const sw = f1(m.stroke * sc);
  const screen = `<rect x="${f1((m.screen.cx - m.screen.w / 2) * sc)}" y="${f1((m.screen.cy - m.screen.h / 2) * sc)}" width="${f1(m.screen.w * sc)}" height="${f1(m.screen.h * sc)}" rx="${f1(m.screen.r * sc)}" fill="none" stroke="${cream}" stroke-width="${sw}"/>`;
  const rect = (b) =>
    `<rect x="${f1((b.cx - b.w / 2) * sc)}" y="${f1((b.cy - b.h / 2) * sc)}" width="${f1(b.w * sc)}" height="${f1(b.h * sc)}" rx="${f1(b.r * sc)}" fill="${cream}"/>`;
  return `${screen}${rect(m.neck)}${rect(m.base)}`;
}

const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

function candleSvg(c, scale, upFill, downFill) {
  const sc = scale / S;
  const fill = c.up ? upFill : downFill;
  const body = `<rect x="${f1((c.x - c.w / 2) * sc)}" y="${f1(c.top * sc)}" width="${f1(c.w * sc)}" height="${f1((c.bottom - c.top) * sc)}" rx="${f1(c.r * sc)}" fill="${fill}"/>`;
  const wick = (y1, y2) =>
    y2 > y1
      ? `<rect x="${f1((c.x - c.wickW / 2) * sc)}" y="${f1(y1 * sc)}" width="${f1(c.wickW * sc)}" height="${f1((y2 - y1) * sc)}" rx="${f1((c.wickW / 2) * sc)}" fill="${fill}"/>`
      : '';
  return `${wick(c.wickTop, c.top)}${wick(c.bottom, c.wickBottom)}${body}`;
}

function glyphSvg(cream = '#EEF2EA', upFill = hex(ACCENT), downFill = hex(ROSE)) {
  return `${monitorSvg(S, cream)}${CANDLES.map((c) => candleSvg(c, S, upFill, downFill)).join('')}`;
}

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#121E30"/>
      <stop offset="1" stop-color="#0B1220"/>
    </linearGradient>
  </defs>
  <rect x="24" y="24" width="976" height="976" rx="215" fill="url(#tile)"/>
  ${glyphSvg()}
</svg>
`;

const lightIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <rect x="24" y="24" width="976" height="976" rx="215" fill="#F5EFE6"/>
  ${glyphSvg('#0B1220', '#0EA5E9', '#E11D48')}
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
    <g transform="scale(0.3125)">${glyphSvg()}</g>
  </g>
  <text x="410" y="190" fill="#EEF2EA" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="92" font-weight="600" letter-spacing="-2">Trade Desk</text>
  <text x="412" y="252" fill="#8F9AA4" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="34" font-weight="500" letter-spacing="0.5">Capture. Check. Review.</text>
</svg>
`;

// ---- Write files ----------------------------------------------------------

fs.writeFileSync(path.join(outDir, 'icon.svg'), iconSvg);
fs.writeFileSync(path.join(brandDir, 'icon-light.svg'), lightIconSvg);
fs.writeFileSync(path.join(brandDir, 'trade-desk-lockup.svg'), lockupSvg);

fs.writeFileSync(path.join(outDir, 'icon.png'), iconPixels(1024));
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
