// Draws the app icons (a simple checklist in teal on white).
// Plain Node, no packages: node tools/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const TEAL = [0x00, 0x6d, 0x77];
const WHITE = [0xff, 0xff, 0xff];

// Shapes on a 512 x 512 grid.
const board = { x0: 112, y0: 96, x1: 400, y1: 448, r: 44, w: 30 };
const clip = { x0: 196, y0: 60, x1: 316, y1: 132, r: 22 };
const rows = [196, 284, 372];
const checks = rows.map((y) => [[156, y], [180, y + 24], [222, y - 22]]);
const bars = rows.map((y) => [[262, y], [352, y]]);
const LW = 13; // half line width

function inRound(px, py, b) {
  const cx = Math.min(Math.max(px, b.x0 + b.r), b.x1 - b.r);
  const cy = Math.min(Math.max(py, b.y0 + b.r), b.y1 - b.r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= b.r * b.r && px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1;
}
function nearSeg(px, py, [ax, ay], [bx, by], r) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 <= r * r;
}
function teal(px, py) {
  const inner = { x0: board.x0 + board.w, y0: board.y0 + board.w, x1: board.x1 - board.w, y1: board.y1 - board.w, r: board.r - board.w / 2 };
  if (inRound(px, py, board) && !inRound(px, py, inner)) return true;
  if (inRound(px, py, clip)) return true;
  for (const c of checks) if (nearSeg(px, py, c[0], c[1], LW) || nearSeg(px, py, c[1], c[2], LW)) return true;
  for (const b of bars) if (nearSeg(px, py, b[0], b[1], LW)) return true;
  return false;
}

function render(size, scale) {
  const ss = 4;
  const px = Buffer.alloc(size * size * 3);
  const k = 512 / size;
  const off = (512 - 512 * scale) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const gx = ((x + (sx + 0.5) / ss) * k - off) / scale;
          const gy = ((y + (sy + 0.5) / ss) * k - off) / scale;
          if (teal(gx, gy)) hit++;
        }
      }
      const a = hit / (ss * ss);
      for (let c = 0; c < 3; c++) px[(y * size + x) * 3 + c] = Math.round(WHITE[c] * (1 - a) + TEAL[c] * a);
    }
  }
  return png(size, px);
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, rgb) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function svg() {
  const t = '#006D77';
  const pl = (pts) => pts.map((p) => p.join(',')).join(' ');
  const iw = board.w;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="PNLE Question Bank">
<rect width="512" height="512" rx="96" fill="#fff"/>
<rect x="${board.x0 + iw / 2}" y="${board.y0 + iw / 2}" width="${board.x1 - board.x0 - iw}" height="${board.y1 - board.y0 - iw}" rx="${board.r - iw / 2}" fill="none" stroke="${t}" stroke-width="${iw}"/>
<rect x="${clip.x0}" y="${clip.y0}" width="${clip.x1 - clip.x0}" height="${clip.y1 - clip.y0}" rx="${clip.r}" fill="${t}"/>
<g fill="none" stroke="${t}" stroke-width="${LW * 2}" stroke-linecap="round" stroke-linejoin="round">
${checks.map((c) => `<polyline points="${pl(c)}"/>`).join('\n')}
${bars.map((b) => `<line x1="${b[0][0]}" y1="${b[0][1]}" x2="${b[1][0]}" y2="${b[1][1]}"/>`).join('\n')}
</g>
</svg>
`;
}

const out = new URL('../icons/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), render(192, 1));
writeFileSync(new URL('icon-512.png', out), render(512, 1));
writeFileSync(new URL('icon-maskable-512.png', out), render(512, 0.72));
writeFileSync(new URL('icon.svg', out), svg());
console.log('Icons written to icons/');
