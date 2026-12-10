// Original FoldToQuiz mark: a folded answer sheet with a mint check badge.
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function renderIcon(size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.scale(size / 256, size / 256);

  const tile = new Path2D();
  tile.roundRect(4, 4, 248, 248, 59);
  const indigo = ctx.createLinearGradient(26, 12, 215, 246);
  indigo.addColorStop(0, '#6471f5');
  indigo.addColorStop(0.48, '#3d4cc7');
  indigo.addColorStop(1, '#202b77');
  ctx.fillStyle = indigo;
  ctx.fill(tile);

  ctx.save();
  ctx.clip(tile);
  const halo = ctx.createRadialGradient(50, 14, 0, 50, 14, 180);
  halo.addColorStop(0, '#a0b8ff82');
  halo.addColorStop(1, '#a0b8ff00');
  ctx.fillStyle = halo;
  ctx.fillRect(4, 4, 248, 248);
  ctx.restore();

  const rim = new Path2D();
  rim.roundRect(6, 6, 244, 244, 57);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d1daff50';
  ctx.stroke(rim);

  const sheet = new Path2D(
    'M 73 42 H 140 L 179 81 V 182 Q 179 200 161 200 H 73 Q 55 200 55 182 V 60 Q 55 42 73 42 Z',
  );
  ctx.save();
  ctx.translate(0, 7);
  ctx.fillStyle = '#18205962';
  ctx.fill(sheet);
  ctx.restore();

  const paper = ctx.createLinearGradient(75, 43, 156, 208);
  paper.addColorStop(0, '#ffffff');
  paper.addColorStop(1, '#dce4ff');
  ctx.fillStyle = paper;
  ctx.fill(sheet);
  ctx.fillStyle = '#acb9fb';
  ctx.fill(new Path2D('M 140 42 L 179 81 H 152 Q 140 81 140 69 Z'));

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#5664c7';
  ctx.lineWidth = 12;
  ctx.stroke(new Path2D('M 84 107 H 145 M 84 137 H 124 M 84 167 H 111'));

  // The dark outline separates the mark from both the page and the tile at 16px.
  ctx.beginPath();
  ctx.arc(180, 174, 47, 0, Math.PI * 2);
  ctx.fillStyle = '#243481';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(180, 174, 39, 0, Math.PI * 2);
  const mint = ctx.createLinearGradient(152, 139, 201, 212);
  mint.addColorStop(0, '#b5ffe3');
  mint.addColorStop(1, '#64e2bd');
  ctx.fillStyle = mint;
  ctx.fill();
  ctx.strokeStyle = '#133e49';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 13;
  ctx.stroke(new Path2D('M 162 174 L 175 187 L 199 160'));
  return canvas.toBuffer('image/png');
}

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = sizes.map(renderIcon);
const directory = Buffer.alloc(6 + 16 * sizes.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
for (const [i, size] of sizes.entries()) {
  const entry = 6 + i * 16;
  directory[entry] = size === 256 ? 0 : size;
  directory[entry + 1] = directory[entry];
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(images[i].length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += images[i].length;
}

await mkdir(path.join(root, 'public'), { recursive: true });
await mkdir(path.join(root, 'build'), { recursive: true });
await writeFile(path.join(root, 'public/icon.png'), images.at(-1));
await writeFile(path.join(root, 'build/icon.ico'), Buffer.concat([directory, ...images]));
