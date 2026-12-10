import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const icon = await loadImage(fileURLToPath(new URL('../public/icon.png', import.meta.url)));
const width = 500,
  height = 230;
const canvas = createCanvas(width, height),
  ctx = canvas.getContext('2d');
ctx.fillStyle = '#f6f8ff';
ctx.fillRect(0, 0, width, height);
ctx.drawImage(icon, 32, 32, 48, 48);
ctx.fillStyle = '#253249';
ctx.font = 'bold 26px Arial';
ctx.fillText('FoldToQuiz', 96, 65);
ctx.font = 'bold 23px Arial';
ctx.fillText('Đang mở FoldToQuiz…', 32, 124);
ctx.fillStyle = '#5f6d8b';
ctx.font = '16px Arial';
ctx.fillText('Vui lòng chờ, cửa sổ sẽ tự xuất hiện.', 32, 157);
ctx.fillStyle = '#4859d1';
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
