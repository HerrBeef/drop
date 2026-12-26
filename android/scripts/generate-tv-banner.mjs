#!/usr/bin/env node
/** Generate a 320x180 TV banner PNG for Android TV leanback launcher. */
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const width = 320;
const height = 180;

// Headwater brand: dark blue gradient
function getPixel(x, y) {
  const ratio = y / height;
  const r = Math.round(26 - ratio * 4);
  const g = Math.round(26 + ratio * 10);
  const b = Math.round(46 + ratio * 16);
  return [r, g, b, 255];
}

// Build raw image data
const rawData = Buffer.alloc((width * 4 + 1) * height);
for (let y = 0; y < height; y++) {
  const rowStart = y * (width * 4 + 1);
  rawData[rowStart] = 0;
  for (let x = 0; x < width; x++) {
    const [r, g, b, a] = getPixel(x, y);
    const p = rowStart + 1 + x * 4;
    rawData[p] = r;
    rawData[p + 1] = g;
    rawData[p + 2] = b;
    rawData[p + 3] = a;
  }
}

const compressed = deflateSync(rawData, { level: 9 });

// CRC32
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(width, 0);
ihdr.writeUInt32BE(height, 4);
ihdr[8] = 8;
ihdr[9] = 6;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", compressed),
  chunk("IEND", Buffer.alloc(0)),
]);

const tvDir = join(root, "tv");
mkdirSync(tvDir, { recursive: true });
const outPath = join(tvDir, "tv_banner.png");
writeFileSync(outPath, png);
console.log(`Banner written: ${outPath} (${png.length} bytes, ${width}x${height})`);
