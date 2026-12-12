import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';

const root = path.resolve(import.meta.dirname, '..'),
  profile = path.join(root, 'work', 'ui-smoke-' + randomUUID());
await mkdir(profile, { recursive: true });
const env: Record<string, string> = Object.fromEntries(
  Object.entries({ ...process.env, NOTE2QUIZ_DATA_DIR: profile }).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);
delete env.ELECTRON_RUN_AS_NODE;
let app!: ElectronApplication, page!: Page;
const errors: string[] = [];
async function choose(file: string) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [p],
    })) as typeof dialog.showOpenDialog;
  }, file);
}
try {
  app = await electron.launch({
    ...(process.env.NOTE2QUIZ_EXECUTABLE
      ? { executablePath: process.env.NOTE2QUIZ_EXECUTABLE, args: [] }
      : { args: [root] }),
    env,
    timeout: 30000,
  });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await expect(page.getByRole('heading', { name: 'Bộ đề của tôi', exact: true })).toBeVisible();
  const text = Array.from(
    { length: 101 },
    (_, i) =>
      `Câu ${i + 1}. Câu hỏi ôn tập ${i + 1}?\nA. Lựa chọn thứ nhất\nB. Lựa chọn thứ hai\nC. Lựa chọn thứ ba\nD. Lựa chọn thứ tư\n${[36, 87].includes(i) ? '' : 'Đáp án: A'}\n`,
  ).join('\n');
  const file = path.join(profile, '101-cau.txt');
  await writeFile(file, text);
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await choose(file);
  await page.getByRole('button', { name: 'Chọn tài liệu', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Đã nhận 101 câu hỏi', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.review-question-link')).toHaveCount(101);
  await expect(page.locator('.question-editor')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Nội dung câu 37', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Cần bổ sung\s*2$/ }).click();
  await expect(page.locator('.review-question-link')).toHaveCount(2);
  await page.getByRole('button', { name: /^Câu 88:/ }).click();
  await page.getByRole('radio', { name: 'Đáp án đúng câu 88 B', exact: true }).check();
  await page.getByRole('button', { name: /^Cần bổ sung\s*1$/ }).click();
  await expect(page.getByRole('textbox', { name: 'Nội dung câu 37', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Đáp án đúng câu 37 C', exact: true }).check();
  await expect(page.getByRole('button', { name: /^Cần bổ sung\s*0$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Tất cả/ }).click();
  await page.getByRole('textbox', { name: 'Tìm câu trong bản nhập' }).fill('ôn tập 100?');
  await expect(page.locator('.review-question-link')).toHaveCount(1);
  await page.getByRole('button', { name: /^Câu 100:/ }).click();
  await expect(page.getByRole('textbox', { name: 'Nội dung câu 100', exact: true })).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Lựa chọn B', exact: true })
    .fill('Nội dung đã chỉnh ở câu 100');
  await page.getByRole('button', { name: 'Cài đặt Gemini', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cài đặt Gemini', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Lựa chọn B', exact: true })).toHaveValue(
    'Nội dung đã chỉnh ở câu 100',
  );
  await expect(page.getByRole('button', { name: 'Câu trước', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Câu tiếp', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Tìm câu trong bản nhập' }).fill('');
  await page.getByRole('button', { name: 'Câu trước', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Nội dung câu 99', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Lựa chọn B', exact: true })).toHaveValue(
    'Nội dung đã chỉnh ở câu 100',
  );
  await page
    .getByRole('checkbox', { name: 'Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc' })
    .check();
  await expect(page.getByRole('button', { name: 'Lưu bộ đề', exact: true })).toBeEnabled();
  await page.getByRole('textbox', { name: 'Tên bộ đề', exact: true }).fill('');
  await expect(page.getByRole('button', { name: 'Lưu bộ đề', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /Đặt tên bộ đề trước khi lưu/ }).click();
  await expect(page.getByRole('textbox', { name: 'Tên bộ đề', exact: true })).toBeFocused();
  await page
    .getByRole('textbox', { name: 'Tên bộ đề', exact: true })
    .fill('Bộ đề kiểm tra giao diện');
  // At minimum width the question list and the save action remain usable.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 680));
  await page.locator('.offline-review').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await expect(page.getByRole('button', { name: 'Lưu bộ đề', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await page.screenshot({ path: path.join(profile, 'review-101-minimum.png') });
  await page.getByRole('button', { name: 'Lưu bộ đề', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Bộ đề kiểm tra giao diện', exact: true }),
  ).toBeVisible();
  const stored = (await page.evaluate(() => window.note2quiz.state())).decks[0];
  assert.equal(stored.questions.length, 101);
  assert.equal(stored.questions[36].answerIndex, 2);
  assert.equal(stored.questions[87].answerIndex, 1);
  assert.equal(stored.questions[99].options[1], 'Nội dung đã chỉnh ở câu 100');
  await page.locator('.question-preview').first().locator(':scope > summary').click();
  await page.getByRole('button', { name: 'Sửa câu hỏi', exact: true }).click();
  await page.getByRole('radio', { name: 'Đáp án đúng câu 1 D', exact: true }).check();
  await page.getByRole('button', { name: 'Lưu câu hỏi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  assert.equal(
    (await page.evaluate(() => window.note2quiz.state())).decks[0].questions[0].answerIndex,
    3,
  );
  // A frame that OCR cannot parse can become a complete question using this UI.
  const pdf = await PDFDocument.create(),
    image = createCanvas(960, 360);
  image.getContext('2d').fillRect(0, 0, 960, 360);
  pdf.addPage([500, 400]).drawImage(await pdf.embedPng(image.toBuffer('image/png')), {
    x: 10,
    y: 100,
    width: 480,
    height: 180,
  });
  const imageFile = path.join(profile, 'manual-frame.pdf');
  await writeFile(imageFile, await pdf.save());
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await choose(imageFile);
  await page.getByRole('button', { name: 'Chọn tài liệu', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Chưa nhận được câu hỏi', exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: /Khung cần xem lại/ }).click();
  await page.getByRole('button', { name: 'Thêm thành câu hỏi', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Nội dung câu 1', exact: true })
    .fill('Câu được bổ sung từ khung ảnh?');
  for (const letter of ['A', 'B', 'C', 'D'])
    await page
      .getByRole('textbox', { name: 'Lựa chọn ' + letter, exact: true })
      .fill('Nội dung ' + letter);
  await page.getByRole('radio', { name: 'Đáp án đúng câu 1 B', exact: true }).check();
  await page
    .getByRole('checkbox', { name: 'Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc' })
    .check();
  await page.getByRole('button', { name: 'Lưu bộ đề', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'manual-frame', exact: true })).toBeVisible();
  const manual = (await page.evaluate(() => window.note2quiz.state())).decks[0];
  assert.equal(manual.questions[0].answerIndex, 1);
  assert.ok(manual.questions[0].sourceAssetIds?.length);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: 101-question navigation/search, missing-answer filter, direct answer editing, retained edits, empty-title validation, minimum-size save action, manual question from an unparsed image.',
  );
} catch (e) {
  if (page!)
    await page
      .screenshot({ path: path.join(profile, 'failure.png'), fullPage: true })
      .catch(() => {});
  throw e;
} finally {
  if (app!) await app.close().catch(() => {});
}
