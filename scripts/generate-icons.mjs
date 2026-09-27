import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = resolve(projectRoot, 'public', 'icons');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data = Buffer.alloc(0)) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  typeBuffer.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), data.length + 8);
  return result;
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function renderIcon(size) {
  const scale = 4;
  const highSize = size * scale;
  const high = new Uint8Array(highSize * highSize * 4);
  const hex = Array.from({ length: 6 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 3;
    return [Math.cos(angle) * 0.68, Math.sin(angle) * 0.68];
  });
  const star = [[0, -0.3], [0.075, -0.075], [0.3, 0], [0.075, 0.075], [0, 0.3], [-0.075, 0.075], [-0.3, 0], [-0.075, -0.075]];

  for (let py = 0; py < highSize; py += 1) {
    for (let px = 0; px < highSize; px += 1) {
      const x = ((px + 0.5) / highSize - 0.5) * 2;
      const y = ((py + 0.5) / highSize - 0.5) * 2;
      const glow = Math.max(0, 1 - Math.hypot(x + 0.18, y + 0.2) / 1.25);
      let r = Math.round(7 + glow * 15);
      let g = Math.round(39 + glow * 31);
      let b = Math.round(38 + glow * 27);

      if (Math.hypot(x, y) < 0.49) {
        r = Math.round(r * 0.68 + 42 * 0.32);
        g = Math.round(g * 0.68 + 104 * 0.32);
        b = Math.round(b * 0.68 + 85 * 0.32);
      }

      let borderDistance = Infinity;
      for (let i = 0; i < hex.length; i += 1) {
        const a = hex[i];
        const c = hex[(i + 1) % hex.length];
        borderDistance = Math.min(borderDistance, segmentDistance(x, y, a[0], a[1], c[0], c[1]));
      }
      if (borderDistance < 0.035 || pointInPolygon(x, y, star)) [r, g, b] = [200, 242, 95];

      const offset = (py * highSize + px) * 4;
      high[offset] = r;
      high[offset + 1] = g;
      high[offset + 2] = b;
      high[offset + 3] = 255;
    }
  }

  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sums = [0, 0, 0, 0];
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const highOffset = (((y * scale + sy) * highSize) + x * scale + sx) * 4;
          for (let channel = 0; channel < 4; channel += 1) sums[channel] += high[highOffset + channel];
        }
      }
      const offset = (y * size + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) rgba[offset + channel] = Math.round(sums[channel] / (scale * scale));
    }
  }

  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND')
  ]);
}

await mkdir(outputRoot, { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon-180.png', 180]]) {
  await writeFile(resolve(outputRoot, name), renderIcon(size));
  console.log(`已生成 ${name} (${size}x${size})`);
}
