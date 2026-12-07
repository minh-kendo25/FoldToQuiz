// Code-drawn app icon, matching the Layers mark in the UI. No downloaded assets.
import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name, data) {
  const type = Buffer.from(name);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([size, type, data, crc]);
}
const paths = [
  [
    [128, 59],
    [202, 99],
    [128, 139],
    [54, 99],
    [128, 59],
  ],
  [
    [54, 128],
    [128, 168],
    [202, 128],
  ],
  [
    [54, 157],
    [128, 197],
    [202, 157],
  ],
];
function distance(x, y, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
function png(size) {
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let red = 0,
        green = 0,
        blue = 0,
        alpha = 0;
      for (let sy = 0; sy < 3; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const xx = ((x + (sx + 0.5) / 3) * 256) / size,
            yy = ((y + (sy + 0.5) / 3) * 256) / size;
          const dx = Math.max(51 - xx, xx - 205, 0),
            dy = Math.max(51 - yy, yy - 205, 0);
          if (dx * dx + dy * dy > 51 * 51) continue;
          const white = paths.some((p) =>
            p.slice(1).some((b, i) => distance(xx, yy, p[i], b) < 4.5),
          );
          red += white ? 255 : 37;
          green += white ? 255 : 131;
          blue += white ? 255 : 117;
          alpha++;
        }
      const at = y * (size * 4 + 1) + 1 + x * 4;
      rows[at] = alpha ? red / alpha : 0;
      rows[at + 1] = alpha ? green / alpha : 0;
      rows[at + 2] = alpha ? blue / alpha : 0;
      rows[at + 3] = (alpha / 9) * 255;
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
await mkdir('public', { recursive: true });
await mkdir('build', { recursive: true });
await writeFile('public/icon.png', png(256));
const sizes = [16, 32, 48, 64, 128, 256],
  images = sizes.map(png);
const directory = Buffer.alloc(6 + 16 * sizes.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
sizes.forEach((size, i) => {
  const at = 6 + i * 16;
  directory[at] = size === 256 ? 0 : size;
  directory[at + 1] = size === 256 ? 0 : size;
  directory.writeUInt16LE(1, at + 4);
  directory.writeUInt16LE(32, at + 6);
  directory.writeUInt32LE(images[i].length, at + 8);
  directory.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
await writeFile('build/icon.ico', Buffer.concat([directory, ...images]));
