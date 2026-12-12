import { _electron as electron, type Locator } from '@playwright/test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const work = path.join(root, 'work');
await mkdir(work, { recursive: true });
const profile = await mkdtemp(path.join(work, 'guide-capture-'));
const output = path.join(root, 'public', 'guide');
await mkdir(output, { recursive: true });
const width = 1080;
const height = 660;
const env = Object.fromEntries(
  Object.entries({ ...process.env, NOTE2QUIZ_DATA_DIR: profile }).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ args: [root], env });
try {
  const page = await app.firstWindow();
  await page.setViewportSize({ width, height });
  const shots: Record<string, number[]> = {};
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  async function capture(name: string, target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const screenshot = await page.screenshot({
      scale: 'css',
      animations: 'disabled',
      style: '.sidebar .version { visibility: hidden } .key-input { -webkit-text-security: disc }',
    });
    const box = await target.boundingBox();
    if (!box || box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height)
      throw new Error(`Guide target outside the frame for ${name}`);
    const canvas = createCanvas(width, height);
    canvas.getContext('2d').drawImage(await loadImage(screenshot), 0, 0);
    await writeFile(path.join(output, name + '.webp'), await canvas.encode('webp', 92));
    shots[name] = [
      ((box.x + box.width / 2) / width) * 100,
      ((box.y + box.height / 2) / height) * 100,
      ((box.width + 6) / width) * 100,
      ((box.height + 6) / height) * 100,
    ].map((value) => Number(value.toFixed(2)));
  }

  const document = path.join(profile, 'Ôn tập địa lý.txt');
  await writeFile(
    document,
    'Câu 1. Châu lục nào có diện tích lớn nhất?\nA. Châu Âu\nB. Châu Á\nC. Châu Phi\nD. Châu Đại Dương\n\n' +
      'Câu 2. Việt Nam nằm ở khu vực nào?\nA. Đông Nam Á\nB. Trung Á\nC. Đông Âu\nD. Nam Á\nĐáp án: A',
  );
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [filePath],
    })) as typeof dialog.showOpenDialog;
  }, document);

  await button('Tạo bộ đề mới').click();
  const choose = button('Chọn tài liệu');
  await capture('choose', choose);
  await choose.click();
  const answer = page.getByRole('radio', { name: 'Đáp án đúng câu 1 B', exact: true });
  await capture('review', answer);
  await answer.check();
  await page
    .getByRole('checkbox', { name: 'Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc' })
    .check();
  const save = button('Lưu bộ đề');
  await capture('save', save);
  await save.click();
  await button('Bắt đầu luyện tập').click();
  await capture('practice', page.locator('.answer-option').first());

  await button('Cài đặt Gemini').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture('studio', button('Mở Google AI Studio'));
  await capture('paste', button('Dán danh sách'));
  const examples = ['AQ.' + 'demo-a'.repeat(5), 'AQ.' + 'demo-b'.repeat(5)];
  await page
    .getByRole('textbox', { name: 'Khóa API Gemini', exact: true })
    .fill(examples.join('\n'));
  await page.getByRole('textbox', { name: /Dự án Google Cloud/ }).fill('du-an-hoc-tap');
  await capture('keys', button('Thêm 2 khóa'));
  await writeFile(
    path.join(root, 'src', 'guide-shots.json'),
    JSON.stringify(shots, null, 2) + '\n',
  );
} finally {
  await app.close();
}
