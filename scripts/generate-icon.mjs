import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const assetsDir = path.resolve('assets');
fs.mkdirSync(assetsDir, { recursive: true });

// Precompute CRC32 table
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(filePath, width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const png = Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width) return;
  const height = buf.length / (width * 4);
  if (y >= height) return;
  const idx = (y * width + x) * 4;
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function generateAppIcon(size = 512) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const pad = size * 0.08;
  const half = (size - pad * 2) / 2;
  const corner = size * 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = sdRoundedRect(x + 0.5, y + 0.5, cx, cy, half, half, corner);
      if (d > 1.5) continue;
      const alpha = Math.max(0, Math.min(1, 0.5 - d / 1.5));

      const nx = x / size;
      const ny = y / size;

      // Deep slate-indigo gradient background
      const grad = 0.55 * ny + 0.45 * nx;
      let r = 13 + grad * 22;
      let g = 20 + grad * 24;
      let b = 48 + grad * 68;

      // Subtle glowing halo top-right (cyan/indigo)
      const g1 = Math.hypot(nx - 0.72, ny - 0.26);
      if (g1 < 0.55) {
        const w = Math.pow(1 - g1 / 0.55, 2) * 0.48;
        r = r * (1 - w) + 56 * w;
        g = g * (1 - w) + 189 * w;
        b = b * (1 - w) + 248 * w;
      }

      // Subtle violet halo bottom-left
      const g2 = Math.hypot(nx - 0.24, ny - 0.78);
      if (g2 < 0.5) {
        const w = Math.pow(1 - g2 / 0.5, 2) * 0.42;
        r = r * (1 - w) + 129 * w;
        g = g * (1 - w) + 140 * w;
        b = b * (1 - w) + 248 * w;
      }

      // Soft inner border highlight
      if (d > -4.5 && d <= 0.5) {
        const bw = (1 - Math.abs(d + 2) / 2.5) * 0.28;
        r = r * (1 - bw) + 180 * bw;
        g = g * (1 - bw) + 215 * bw;
        b = b * (1 - bw) + 255 * bw;
      }

      blendPixel(buf, size, x, y, r, g, b, alpha);
    }
  }

  // Draw scientific flask / hexagonal workbench node + pulse wave
  const hexR = size * 0.28;
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 3) * i - Math.PI / 2;
    pts.push([cx + Math.cos(ang) * hexR, cy - size * 0.02 + Math.sin(ang) * hexR]);
  }

  // Inner subtle grid card bars inside hex
  const bars = [
    { x1: 0.34, y1: 0.64, x2: 0.34, y2: 0.50, c: [96, 165, 250] },
    { x1: 0.43, y1: 0.64, x2: 0.43, y2: 0.42, c: [56, 189, 248] },
    { x1: 0.52, y1: 0.64, x2: 0.52, y2: 0.46, c: [129, 140, 248] },
    { x1: 0.61, y1: 0.64, x2: 0.61, y2: 0.35, c: [52, 211, 153] },
  ];

  // Pulse line points across workbench
  const wave = [
    [0.24, 0.52],
    [0.34, 0.52],
    [0.40, 0.38],
    [0.48, 0.61],
    [0.57, 0.31],
    [0.64, 0.49],
    [0.76, 0.49],
  ];

  for (let y = Math.floor(size * 0.16); y < Math.ceil(size * 0.84); y++) {
    for (let x = Math.floor(size * 0.16); x < Math.ceil(size * 0.84); x++) {
      // Hex ring
      let minHex = 9999;
      for (let i = 0; i < 6; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 6];
        minHex = Math.min(minHex, sdSegment(x + 0.5, y + 0.5, a[0], a[1], b[0], b[1]));
      }
      const ringW = size * 0.018;
      if (minHex < ringW + 3) {
        const a = Math.max(0, Math.min(1, (ringW + 1.5 - minHex) / 2.2));
        blendPixel(buf, size, x, y, 224, 242, 254, a * 0.88);
      }

      // Vertical telemetry bars
      for (const bar of bars) {
        const bd = sdSegment(x + 0.5, y + 0.5, bar.x1 * size, bar.y1 * size, bar.x2 * size, bar.y2 * size);
        const bw = size * 0.022;
        if (bd < bw + 1.5) {
          const a = Math.max(0, Math.min(1, (bw + 0.8 - bd) / 1.8));
          blendPixel(buf, size, x, y, bar.c[0], bar.c[1], bar.c[2], a * 0.32);
        }
      }

      // Glowing signal wave
      let minW = 9999;
      for (let i = 0; i < wave.length - 1; i++) {
        minW = Math.min(
          minW,
          sdSegment(
            x + 0.5,
            y + 0.5,
            wave[i][0] * size,
            wave[i][1] * size,
            wave[i + 1][0] * size,
            wave[i + 1][1] * size
          )
        );
      }
      const lw = size * 0.014;
      if (minW < lw + 12) {
        const glow = Math.max(0, 1 - minW / (lw + 12)) * 0.38;
        blendPixel(buf, size, x, y, 56, 189, 248, glow);
      }
      if (minW < lw + 1.5) {
        const a = Math.max(0, Math.min(1, (lw + 1 - minW) / 1.8));
        blendPixel(buf, size, x, y, 240, 249, 255, a);
      }

      // 6 vertex nodes
      for (const p of pts) {
        const nd = Math.hypot(x + 0.5 - p[0], y + 0.5 - p[1]);
        const nr = size * 0.032;
        if (nd < nr + 2) {
          const a = Math.max(0, Math.min(1, (nr + 0.8 - nd) / 1.8));
          blendPixel(buf, size, x, y, 56, 189, 248, a * 0.95);
        }
        const ir = size * 0.015;
        if (nd < ir + 1) {
          const a = Math.max(0, Math.min(1, (ir + 0.6 - nd) / 1.2));
          blendPixel(buf, size, x, y, 255, 255, 255, a);
        }
      }
    }
  }

  return buf;
}

function generateTrayTemplate(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const wave = [
    [0.10, 0.56],
    [0.28, 0.56],
    [0.40, 0.24],
    [0.54, 0.76],
    [0.68, 0.34],
    [0.76, 0.56],
    [0.90, 0.56],
  ];
  const stroke = Math.max(1.2, size * 0.09);
  const rad = size * 0.42;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Subtle rounded frame
      const fd = Math.abs(sdRoundedRect(x + 0.5, y + 0.5, cx, cy, rad, rad, size * 0.22));
      if (fd < stroke * 0.65) {
        const a = Math.max(0, Math.min(1, 1 - fd / (stroke * 0.65)));
        blendPixel(buf, size, x, y, 0, 0, 0, a * 0.55);
      }

      // Pulse wave (template image uses black + alpha; macOS tints automatically)
      let minD = 9999;
      for (let i = 0; i < wave.length - 1; i++) {
        minD = Math.min(
          minD,
          sdSegment(
            x + 0.5,
            y + 0.5,
            wave[i][0] * size,
            wave[i][1] * size,
            wave[i + 1][0] * size,
            wave[i + 1][1] * size
          )
        );
      }
      if (minD < stroke + 0.7) {
        const a = Math.max(0, Math.min(1, (stroke + 0.4 - minD) / 0.9));
        blendPixel(buf, size, x, y, 0, 0, 0, a);
      }
    }
  }
  return buf;
}

writePng(path.join(assetsDir, 'icon.png'), 512, 512, generateAppIcon(512));
writePng(path.join(assetsDir, 'trayTemplate.png'), 18, 18, generateTrayTemplate(18));
writePng(path.join(assetsDir, 'trayTemplate@2x.png'), 36, 36, generateTrayTemplate(36));

console.log('Generated assets/icon.png, assets/trayTemplate.png, assets/trayTemplate@2x.png');
