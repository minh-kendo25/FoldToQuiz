import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const profile = path.join(root, 'work', 'image-smoke-' + randomUUID());
await mkdir(profile, { recursive: true });
let app!: ElectronApplication, page!: Page;
const errors: string[] = [];
async function launch(data = profile) {
  const env: Record<string, string> = Object.fromEntries(
    Object.entries({ ...process.env, NOTE2QUIZ_DATA_DIR: data }).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    ...(process.env.NOTE2QUIZ_EXECUTABLE
      ? { executablePath: process.env.NOTE2QUIZ_EXECUTABLE, args: [] }
      : { args: [root] }),
    env,
    timeout: 30000,
  });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await expect(page.getByRole('heading', { name: 'Bộ đề của tôi' })).toBeVisible();
}
async function choose(file: string) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [p],
    })) as typeof dialog.showOpenDialog;
  }, file);
}
async function state() {
  return page.evaluate(() => window.note2quiz.state());
}
async function start(name: RegExp) {
  await page.getByRole('button', { name }).click();
  const fresh = page.getByRole('button', { name: 'Bắt đầu bài mới', exact: true });
  if (await fresh.isVisible()) await fresh.click();
}
try {
  const c = createCanvas(960, 540),
    ctx = c.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 960, 540);
  ctx.fillStyle = 'black';
  ctx.font = '28px Arial';
  [
    'Which values are even? (select two answers)',
    'A. Two',
    'B. Three',
    'C. Four',
    'D. Five',
  ].forEach((line, i) => ctx.fillText(line, 40, 65 + i * 75));
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Helvetica),
    p = pdf.addPage([500, 600]);
  const banner = createCanvas(960, 100);
  banner.getContext('2d').fillRect(0, 0, 960, 100);
  p.drawImage(await pdf.embedPng(banner.toBuffer('image/png')), {
    x: 10,
    y: 530,
    width: 480,
    height: 50,
  });
  p.drawImage(await pdf.embedPng(c.toBuffer('image/png')), {
    x: 10,
    y: 200,
    width: 480,
    height: 270,
  });
  p.drawText('AC', { x: 20, y: 180, font, size: 15 });
  p.drawText('Two and four are even.', { x: 20, y: 160, font, size: 13 });
  const input = path.join(profile, 'image-multi.pdf');
  await writeFile(input, await pdf.save());
  await launch();
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await choose(input);
  await page.getByRole('button', { name: 'Chọn tài liệu', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đã nhận 1 câu hỏi', exact: true })).toBeVisible({
    timeout: 30000,
  });
  await expect(
    page.getByRole('checkbox', { name: 'Đáp án đúng câu 1 A', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Đáp án đúng câu 1 C', exact: true }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Thử nhận dạng bằng AI', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cài đặt Gemini', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await page.getByRole('combobox', { name: 'Cách tạo bộ đề', exact: true }).selectOption('offline');
  await expect(
    page.getByRole('checkbox', { name: 'Đáp án đúng câu 1 C', exact: true }),
  ).toBeChecked();
  const image = page.locator('.review-original img').first();
  await expect(image).toBeVisible();
  assert.ok(await image.evaluate((img: HTMLImageElement) => img.naturalWidth > 0));
  await page
    .locator('.review-original')
    .getByRole('button', { name: 'Phóng to ảnh' })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Đóng ảnh', exact: true }).click();
  await page
    .getByRole('checkbox', { name: 'Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc' })
    .check();
  await expect(page.getByRole('button', { name: 'Lưu bộ đề' })).toBeDisabled();
  await page.getByRole('button', { name: /Khung cần xem lại/ }).click();
  await page
    .getByRole('checkbox', { name: 'Tôi đã xem các khung chưa nhận và xác nhận bỏ qua chúng' })
    .check();
  await page.getByRole('button', { name: /^Tất cả/ }).click();
  await page.screenshot({ path: path.join(profile, 'review.png'), fullPage: true });
  await page.getByRole('button', { name: 'Lưu bộ đề' }).click();
  await expect(page.getByRole('heading', { name: 'image-multi', exact: true })).toBeVisible();
  assert.equal((await state()).keys.length, 0);
  await start(/^Bắt đầu luyện tập$/);
  await page.locator('.answer-option').nth(0).click();
  // The renderer reflects the draft after the save IPC has finished writing it.
  await expect(page.locator('.answer-option').nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.answer-feedback')).toHaveCount(0);
  assert.deepEqual(Object.values((await state()).decks[0].session!.drafts!), [[0]]);
  assert.deepEqual((await state()).decks[0].results, {});
  await app.close();
  await launch();
  await page.getByRole('button', { name: 'image-multi', exact: true }).click();
  await page.getByRole('button', { name: 'Học tiếp', exact: true }).click();
  await expect(page.locator('.answer-option').nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.answer-feedback')).toHaveCount(0);
  await page.locator('.answer-option').nth(2).click();
  await page.getByRole('button', { name: 'Kiểm tra đáp án', exact: true }).click();
  await expect(page.locator('.answer-feedback')).toContainText('Chính xác');
  await expect(page.locator('.answer-option.correct')).toHaveCount(2);
  await page.screenshot({ path: path.join(profile, 'practice-multi.png'), fullPage: true });
  await page.getByRole('button', { name: 'Kết thúc', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).last().click();
  await page.getByRole('button', { name: 'Về bộ đề', exact: true }).first().click();
  await start(/^Bắt đầu thi thử$/);
  await page.locator('.answer-option').nth(0).click();
  await page.getByRole('button', { name: 'Ghi nhận đáp án', exact: true }).click();
  await expect(page.locator('.answer-feedback')).toHaveCount(0);
  // A later draft must override the previously confirmed exam selection.
  await page.locator('.answer-option').nth(1).click();
  await page.getByRole('button', { name: 'Nộp bài', exact: true }).first().click();
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).click();
  await expect(page.locator('.result-score')).toContainText('0');
  const afterExam = (await state()).decks[0];
  assert.deepEqual(Object.values(afterExam.session!.answers), [[0, 1]]);
  assert.equal(Object.values(afterExam.results)[0].correct, false);
  await page.getByRole('button', { name: 'Về bộ đề', exact: true }).first().click();
  await start(/Ôn câu sai/);
  await page.locator('.answer-option').nth(0).click();
  await page.locator('.answer-option').nth(2).click();
  await page.getByRole('button', { name: 'Kiểm tra đáp án', exact: true }).click();
  await expect(page.locator('.answer-feedback')).toContainText('Chính xác');
  await page.getByRole('button', { name: 'Lưu và về bộ đề', exact: true }).click();
  const exported = path.join(profile, 'shared.n2q.json'),
    id = afterExam.id;
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath: p,
    })) as typeof dialog.showSaveDialog;
  }, exported);
  assert.equal(await page.evaluate((id) => window.note2quiz.exportDeck(id), id), true);
  const bundle = JSON.parse(await readFile(exported, 'utf8'));
  assert.equal(bundle.version, 2);
  assert.equal(Object.keys(bundle.deck.assets).length, 2);
  assert.equal(Object.keys(bundle.media).length, 2);
  assert.deepEqual(bundle.deck.results, {});
  assert.equal(bundle.deck.session, null);
  assert.equal(await page.evaluate(() => window.note2quiz.asset('0'.repeat(64))), null);
  await app.close();
  const recipient = path.join(profile, 'recipient');
  await mkdir(recipient);
  await launch(recipient);
  await choose(exported);
  await page.getByRole('button', { name: 'Nhập bộ đề', exact: true }).click();
  await expect(page.locator('.deck-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'image-multi', exact: true }).click();
  await start(/^Bắt đầu luyện tập$/);
  await page.getByRole('button', { name: 'Xem ảnh câu hỏi gốc', exact: true }).click();
  await expect(page.locator('.question-image img')).toBeVisible();
  assert.ok(
    await page
      .locator('.question-image img')
      .evaluate((img: HTMLImageElement) => img.naturalWidth > 0),
  );
  await page.setViewportSize({ width: 1024, height: 720 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
    false,
  );
  assert.deepEqual(errors, []);
  console.log(
    'PASS: image review and zoom, unresolved-frame confirmation, multi-answer drafts survive restart, exact practice/exam/wrong grading, isolated image export/import, no keys, minimum-width layout.',
  );
  console.log('Screenshots: ' + profile);
} catch (e) {
  if (page!)
    await page
      .screenshot({ path: path.join(profile, 'failure.png'), fullPage: true })
      .catch(() => {});
  throw e;
} finally {
  if (app!) await app.close().catch(() => {});
}
