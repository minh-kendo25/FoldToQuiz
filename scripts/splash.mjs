import { createCanvas } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';
const width = 500,
  height = 230;
const canvas = createCanvas(width, height),
  ctx = canvas.getContext('2d');
ctx.fillStyle = '#f6faf8';
ctx.fillRect(0, 0, width, height);
ctx.fillStyle = '#258375';
ctx.beginPath();
ctx.roundRect(32, 32, 48, 48, 12);
ctx.fill();
ctx.strokeStyle = 'white';
ctx.lineWidth = 2;
ctx.lineJoin = 'round';
for (const points of [
  [
    [56, 43],
    [71, 51],
    [56, 59],
    [41, 51],
    [56, 43],
  ],
  [
    [41, 58],
    [56, 66],
    [71, 58],
  ],
  [
    [41, 65],
    [56, 73],
    [71, 65],
  ],
]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}
ctx.fillStyle = '#253249';
ctx.font = 'bold 26px Arial';
ctx.fillText('Note2Quiz', 96, 65);
ctx.font = 'bold 23px Arial';
ctx.fillText('Đang mở Note2Quiz…', 32, 124);
ctx.fillStyle = '#657d70';
ctx.font = '16px Arial';
ctx.fillText('Vui lòng chờ, cửa sổ sẽ tự xuất hiện.', 32, 157);
ctx.fillStyle = '#258375';
ctx.fillRect(32, 191, 436, 2);
const data = ctx.getImageData(0, 0, width, height).data;
const stride = Math.ceil((width * 3) / 4) * 4,
  pixels = Buffer.alloc(stride * height);
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const source = (y * width + x) * 4,
      at = (height - 1 - y) * stride + x * 3;
    pixels[at] = data[source + 2];
    pixels[at + 1] = data[source + 1];
    pixels[at + 2] = data[source];
  }
const header = Buffer.alloc(54);
header.write('BM');
header.writeUInt32LE(54 + pixels.length, 2);
header.writeUInt32LE(54, 10);
header.writeUInt32LE(40, 14);
header.writeInt32LE(width, 18);
header.writeInt32LE(height, 22);
header.writeUInt16LE(1, 26);
header.writeUInt16LE(24, 28);
header.writeUInt32LE(pixels.length, 34);
await mkdir('build', { recursive: true });
await writeFile('build/portable-splash.bmp', Buffer.concat([header, pixels]));
