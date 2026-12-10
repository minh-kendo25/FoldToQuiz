// Reproducible, code-drawn NSIS artwork. No downloaded or generated artwork.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const icon = await loadImage(path.join(root, 'public/icon.png'));
function bitmap(canvas) {
  const { width: w, height: h } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const stride = (w * 3 + 3) & ~3;
  const result = Buffer.alloc(54 + stride * h);
  result.write('BM');
  result.writeUInt32LE(result.length, 2);
  result.writeUInt32LE(54, 10);
  result.writeUInt32LE(40, 14);
  result.writeInt32LE(w, 18);
  result.writeInt32LE(h, 22);
  result.writeUInt16LE(1, 26);
  result.writeUInt16LE(24, 28);
  result.writeUInt32LE(stride * h, 34);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const src = (y * w + x) * 4,
        dst = 54 + (h - 1 - y) * stride + x * 3;
      result[dst] = pixels[src + 2];
      result[dst + 1] = pixels[src + 1];
      result[dst + 2] = pixels[src];
    }
  return result;
}
const sidebar = createCanvas(164, 314),
  c = sidebar.getContext('2d');
c.fillStyle = '#253378';
c.fillRect(0, 0, 164, 314);
c.fillStyle = '#324499';
c.beginPath();
c.arc(151, 29, 108, 0, Math.PI * 2);
c.fill();
c.fillStyle = '#202d6a';
c.beginPath();
c.arc(9, 291, 89, 0, Math.PI * 2);
c.fill();
c.drawImage(icon, 24, 38, 68, 68);
c.fillStyle = '#ffffff';
c.font = 'bold 21px "Segoe UI"';
c.fillText('FoldToQuiz', 18, 146);
c.font = '12px "Segoe UI"';
c.fillStyle = '#e3eaff';
c.fillText('Tài liệu của bạn.', 19, 173);
c.fillText('Cách ôn tập mới.', 19, 190);
c.fillStyle = '#a4ecd4';
c.fillRect(19, 246, 31, 2);
c.font = '11px "Segoe UI"';
c.fillText('Miễn phí · Mã nguồn mở', 19, 271);
await writeFile(path.join(root, 'build/installerSidebar.bmp'), bitmap(sidebar));
const header = createCanvas(150, 57),
  h = header.getContext('2d');
h.fillStyle = '#ffffff';
h.fillRect(0, 0, 150, 57);
h.drawImage(icon, 97, 7, 43, 43);
await writeFile(path.join(root, 'build/installerHeader.bmp'), bitmap(header));
const mit = await readFile(path.join(root, 'LICENSE'), 'utf8');
function rtf(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i),
      char = text[i];
    if (char === '\r') continue;
    if (char === '\n') out += '\\par\n';
    else if ('\\{}'.includes(char)) out += '\\' + char;
    else if (n > 127) out += `\\u${n > 32767 ? n - 65536 : n}?`;
    else out += char;
  }
  return out;
}
const sections = [
  [
    'FoldToQuiz — Giấy phép và dữ liệu của bạn',
    'Ứng dụng miễn phí, mã nguồn mở theo giấy phép MIT. Nhà phát triển: minh-kendo25 và cộng đồng FoldToQuiz.\nMã nguồn: https://github.com/minh-kendo25/FoldToQuiz',
  ],
  [
    'Dùng offline, không cần API key',
    'Cài đặt, đọc đề có sẵn và OCR chạy trên máy. Bạn không cần thêm API key để cài đặt hoặc sử dụng các chức năng offline. Bộ đề, tiến độ và cài đặt được lưu trên máy.',
  ],
  [
    'Khi bạn chọn Gemini',
    'Chỉ khi bạn chủ động bấm tạo câu hỏi bằng AI, phần văn bản và ảnh nguồn cần xử lý mới được gửi đến Google bằng API key của bạn. Việc thêm key không tự gửi tài liệu. Quota và chi phí phụ thuộc tài khoản, project và model Google bạn chọn.',
  ],
  [
    'Cài đặt và gỡ ứng dụng',
    'Bạn có thể chọn thư mục, phạm vi cài đặt và shortcut ở các bước tiếp theo. Mặc định cài cho tài khoản hiện tại. Chọn mọi người dùng có thể cần quyền quản trị. Gỡ cài đặt thông thường giữ lại bộ đề và cài đặt để bạn có thể cài lại.',
  ],
  ['Giấy phép MIT — nguyên văn', mit.trim()],
];
const document =
  '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Segoe UI;}}\\viewkind4\\uc1\\f0\\fs18\n' +
  sections
    .map(
      ([title, body]) =>
        '\\b\\fs21 ' + rtf(title) + '\\b0\\fs18\\par\\sa100\n' + rtf(body) + '\\par\\par\n',
    )
    .join('') +
  '}';
await writeFile(path.join(root, 'build/license.rtf'), document, 'ascii');
console.log('Created FoldToQuiz installer artwork and MIT/data notice.');
