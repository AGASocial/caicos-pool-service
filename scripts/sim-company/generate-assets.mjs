#!/usr/bin/env node
/**
 * Write three tiny invented solid-color JPEGs for Simulator `simctl addmedia`.
 * No real photos, no EXIF, no people.
 *
 *   node scripts/sim-company/generate-assets.mjs
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { deflateSync } from 'zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'assets');

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
  }
  return ~c >>> 0;
}

function pngSolid(width, height, rgb) {
  const [r, g, b] = rgb;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const compressed = deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdrData),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(outDir, { recursive: true });

const colors = [
  { name: 'pool-teal', rgb: [32, 178, 170] },
  { name: 'pool-blue', rgb: [30, 144, 255] },
  { name: 'pool-cyan', rgb: [0, 206, 209] },
];

let n = 0;
for (const c of colors) {
  const pngPath = path.join(outDir, `${c.name}.png`);
  const jpgPath = path.join(outDir, `${c.name}.jpg`);
  fs.writeFileSync(pngPath, pngSolid(128, 128, c.rgb));
  const r = spawnSync('sips', ['-s', 'format', 'jpeg', pngPath, '--out', jpgPath], {
    encoding: 'utf8',
  });
  if (r.status === 0 && fs.existsSync(jpgPath)) {
    fs.unlinkSync(pngPath);
  } else {
    fs.renameSync(pngPath, jpgPath);
    console.warn(`sips unavailable; wrote PNG bytes as ${c.name}.jpg`);
  }
  n++;
}

console.log(`Wrote ${n} test image(s) to ${outDir}`);
