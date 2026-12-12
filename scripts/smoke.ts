import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';

const root = path.resolve(import.meta.dirname, '..');
const profile = path.join(root, 'work', 'smoke-' + randomUUID());
const screenshots = path.join(root, 'work', 'screenshots');
await mkdir(screenshots, { recursive: true });
await mkdir(profile, { recursive: true });
const env: Record<string, string> = Object.fromEntries(
  Object.entries({ ...process.env, NOTE2QUIZ_TEST_PROFILE: profile }).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);
delete env.ELECTRON_RUN_AS_NODE;
let application!: ElectronApplication;
let page!: Page;
const errors: string[] = [];
async function launch() {
  application = await electron.launch({
    ...(process.env.NOTE2QUIZ_EXECUTABLE
      ? { executablePath: process.env.NOTE2QUIZ_EXECUTABLE, args: [] }
      : { args: [root] }),
    env: { ...env, NOTE2QUIZ_DATA_DIR: profile },
    timeout: 30000,
  });
  page = await application.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await expect(page.getByRole('heading', { name: 'Bộ đề của tôi' })).toBeVisible();
}
async function state() {
  return page.evaluate(() => window.note2quiz.state());
}
function helpHeading() {
  return page.getByRole('heading', { name: 'Hướng dẫn dùng FoldToQuiz' });
}
async function chooseFile(filePath: string) {
  await application.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [p],
    })) as typeof dialog.showOpenDialog;
  }, filePath);
}
try {
  await launch();
  const installed =
    process.env.NOTE2QUIZ_EXECUTABLE &&
    existsSync(
      path.join(path.dirname(process.env.NOTE2QUIZ_EXECUTABLE), 'Uninstall Note2Quiz.exe'),
    );
  const updateMode = await page.evaluate(async () => (await window.note2quiz.updateState()).status);
  expect(updateMode).toBe(installed ? 'idle' : 'manual');
  if (!installed) {
    await page.getByRole('button', { name: 'Cập nhật FoldToQuiz', exact: true }).click();
    await expect(page.getByText(/Phiên bản đang dùng/)).toBeVisible();
    await expect(page.getByText(/Với bản portable/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText(/Phiên bản đang dùng/)).toBeHidden();
  }
  await page.screenshot({ path: path.join(screenshots, '01-library-empty.png'), fullPage: true });
  await page.getByRole('button', { name: 'Xem hướng dẫn' }).click();
  await expect(helpHeading()).toBeFocused();
  const guide = page.getByRole('region', { name: 'Trình diễn thao tác' });
  await expect(guide.getByRole('heading', { name: 'Thêm tài liệu' })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Bước trước' })).toBeDisabled();
  await guide.getByRole('button', { name: 'Phát hướng dẫn' }).click();
  await expect(guide.getByRole('button', { name: 'Tạm dừng' })).toBeVisible();
  await guide.getByRole('button', { name: 'Tạm dừng' }).click();
  await guide.getByRole('button', { name: 'Bước tiếp theo' }).click();
  await expect(guide.getByRole('heading', { name: 'Kiểm tra đáp án' })).toBeVisible();
  await page.getByRole('button', { name: 'Thiết lập Gemini' }).click();
  await expect(guide.getByRole('heading', { name: 'Lấy khóa ở Google AI Studio' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hạn mức miễn phí' })).toBeVisible();
  await guide.getByRole('button', { name: 'Lưu khóa theo dự án' }).click();
  const screenshot = page.locator('.guide-screenshot');
  await expect
    .poll(() => screenshot.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1080);
  await page.screenshot({ path: path.join(screenshots, 'guide-gemini.png') });
  await page.getByRole('button', { name: 'Nhập đề và ôn tập' }).click();
  await page.screenshot({ path: path.join(screenshots, 'guide.png') });
  await page.getByRole('button', { name: 'Tạo đề từ tài liệu' }).click();
  await expect(page.getByRole('heading', { name: 'Tạo bộ đề mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
  await expect(helpHeading()).toBeVisible();
  await page.getByRole('button', { name: 'Thử bộ đề mẫu', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Khởi động cùng FoldToQuiz' })).toBeVisible();
  await page.getByRole('button', { name: 'Bắt đầu luyện tập', exact: true }).click();
  await expect(page.locator('.answer-option')).toHaveCount(4);
  let current = await state();
  let deck = current.decks[0];
  let question = deck.questions.find((q) => q.id === deck.session!.questionIds[0])!;
  await page
    .locator('.answer-option')
    .nth((question.answerIndex + 1) % 4)
    .click();
  await expect(page.locator('.answer-feedback')).toContainText('Chưa đúng');
  await page.screenshot({ path: path.join(screenshots, '02-practice.png'), fullPage: true });
  await application.close();
  await launch();
  await page.getByRole('button', { name: 'Khởi động cùng FoldToQuiz', exact: true }).click();
  await page.getByRole('button', { name: 'Học tiếp', exact: true }).click();
  await expect(page.locator('.answer-feedback')).toContainText('Chưa đúng');
  await page.getByRole('button', { name: 'Kết thúc', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Thêm một bước tiến!' })).toBeVisible();
  await page.getByRole('button', { name: 'Về bộ đề', exact: true }).first().click();
  await page.getByRole('button', { name: /Ôn câu sai/ }).click();
  await expect(page.locator('.answer-option')).toHaveCount(4);
  current = await state();
  deck = current.decks[0];
  assertEqual(deck.session!.questionIds.length, 1, 'wrong review only contains incorrect answers');
  question = deck.questions.find((q) => q.id === deck.session!.questionIds[0])!;
  await page.locator('.answer-option').nth(question.answerIndex).click();
  await expect(page.locator('.answer-feedback')).toContainText('Chính xác');
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).last().click();
  await page.getByRole('button', { name: 'Về bộ đề', exact: true }).first().click();
  await page.getByRole('button', { name: 'Bắt đầu thi thử', exact: true }).click();
  current = await state();
  deck = current.decks[0];
  question = deck.questions.find((q) => q.id === deck.session!.questionIds[0])!;
  await page.locator('.answer-option').nth(question.answerIndex).click();
  await expect(page.locator('.answer-feedback')).toHaveCount(0);
  await expect(page.locator('.answer-option.correct')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nộp bài', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả', exact: true }).click();
  await expect(page.locator('.result-score')).toContainText('1');
  await page.screenshot({ path: path.join(screenshots, '03-results.png'), fullPage: true });
  // Read an image-only PDF and save a quiz without any API key. Missing answers stay blank.
  const scannedCanvas = createCanvas(1400, 900);
  const scannedContext = scannedCanvas.getContext('2d');
  scannedContext.fillStyle = 'white';
  scannedContext.fillRect(0, 0, 1400, 900);
  scannedContext.fillStyle = 'black';
  scannedContext.font = '30px Arial';
  [
    'Question 1. Which gas is produced by photosynthesis?',
    'A. Oxygen',
    'B. Nitrogen',
    'C. Helium',
    'D. Neon',
    'Answer: A',
    'Question 2. Which is an even number?',
    'A. One',
    'B. Two',
    'C. Three',
    'D. Five',
  ].forEach((line, i) => scannedContext.fillText(line, 40, 65 + i * 70));
  const scanPdf = await PDFDocument.create();
  const scanImage = await scanPdf.embedPng(scannedCanvas.toBuffer('image/png'));
  scanPdf.addPage([700, 450]).drawImage(scanImage, { x: 0, y: 0, width: 700, height: 450 });
  const scanPath = path.join(profile, 'scan.pdf');
  await writeFile(scanPath, await scanPdf.save());
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await chooseFile(scanPath);
  await page.getByRole('button', { name: 'Chọn tài liệu', exact: true }).click();
  await expect(page.locator('.drop-zone')).toContainText('scan.pdf', { timeout: 30000 });
  await expect(page.locator('.offline-review')).toContainText('Đã nhận 2 câu hỏi');
  await expect(page.getByRole('button', { name: /^Cần bổ sung\s*1$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu bộ đề', exact: true })).toBeDisabled();
  await page.getByRole('radio', { name: 'Đáp án đúng câu 2 B', exact: true }).check();
  await page
    .getByRole('checkbox', { name: 'Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc' })
    .check();
  await page.getByRole('button', { name: 'Lưu bộ đề', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'scan', exact: true })).toBeVisible();
  assertEqual((await state()).keys.length, 0, 'offline import requires no API keys');
  // Use fake keys and an in-process fake Gemini response; no external API requests.
  await page.getByRole('button', { name: 'Cài đặt Gemini', exact: true }).click();
  const fakeKeys = Array.from(
    { length: 12 },
    (_, i) => 'AQ.' + `synthetic-test-${i}-`.padEnd(50, 'x'),
  );
  await application.evaluate(
    ({ clipboard }, value) => {
      clipboard.readText = async () => value;
    },
    `[${fakeKeys.join(',')}]`,
  );
  await page.getByRole('button', { name: 'Dán danh sách', exact: true }).click();
  await expect(page.getByTestId('key-input-summary')).toContainText('Nhận diện 12 khóa');
  await page.getByRole('button', { name: 'Hướng dẫn lấy khóa' }).click();
  await expect(page.getByRole('button', { name: 'Thiết lập Gemini', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Mở cài đặt Gemini' }).click();
  await expect(page.getByTestId('key-input-summary')).toContainText('Nhận diện 12 khóa');
  await page.getByRole('textbox', { name: /Dự án Google Cloud/ }).fill('smoke-test');
  await page.getByRole('button', { name: 'Thêm 12 khóa', exact: true }).click();
  await expect(page.locator('.key-row')).toHaveCount(12);
  await expect(page.getByTestId('saved-key-count')).toHaveText('Đã lưu 12/50 khóa');
  await page
    .getByRole('textbox', { name: 'Khóa API Gemini', exact: true })
    .fill(`[${fakeKeys[0]},${fakeKeys[1]},${fakeKeys[0]}]`);
  await expect(page.getByTestId('key-input-summary')).toContainText(
    'Nhận diện 2 khóa · 1 khóa trùng',
  );
  await page.getByRole('button', { name: 'Thêm 2 khóa', exact: true }).click();
  await expect(page.locator('.key-row')).toHaveCount(12);
  await page
    .getByRole('textbox', { name: 'Khóa API Gemini', exact: true })
    .fill(`[${fakeKeys[0]},invalid-entry]`);
  await expect(page.getByTestId('key-input-summary')).toContainText('1 mục chưa đúng định dạng');
  await expect(page.getByRole('button', { name: 'Thêm 1 khóa', exact: true })).toBeDisabled();
  const fakeKey = 'AIza' + 'a'.repeat(35);
  await page.getByRole('textbox', { name: 'Khóa API Gemini', exact: true }).fill(fakeKey);
  await page.getByRole('button', { name: 'Thêm 1 khóa', exact: true }).click();
  await expect(page.locator('.key-row')).toHaveCount(13);
  const saved = await readFile(path.join(profile, 'library.json'), 'utf8');
  if ([fakeKey, ...fakeKeys].some((key) => saved.includes(key)))
    throw new Error('Plaintext API key leaked to disk');
  const renderedState = JSON.stringify(await state());
  if ([fakeKey, ...fakeKeys].some((key) => renderedState.includes(key)))
    throw new Error('Plaintext API key leaked to renderer state');
  await application.evaluate(() => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      questions: Array.from({ length: 4 }, (_, i) => ({
                        text: `Câu kiểm tra tích hợp ${i + 1}: Cây xanh tạo ra khí gì?`,
                        options: ['Oxy', 'Nitơ', 'Heli', 'Neon'],
                        answerIndex: 0,
                        explanation: 'Tài liệu nêu cây xanh tạo ra oxy qua quang hợp.',
                        sourceLabel: 'Văn bản',
                        sourceQuote: 'Cây xanh tạo ra oxy qua quang hợp.',
                      })),
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
  });
  await page.screenshot({ path: path.join(screenshots, '04-settings.png'), fullPage: true });
  const file = path.join(profile, 'lesson.txt');
  await writeFile(
    file,
    'Cây xanh tạo ra oxy qua quang hợp. Ánh sáng cung cấp năng lượng cho quá trình này.',
  );
  await chooseFile(file);
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText('Photosynthesis produces oxygen.', { x: 50, y: 700, font });
  const pdfPath = path.join(profile, 'lesson.pdf');
  await writeFile(pdfPath, await pdf.save());
  await chooseFile(pdfPath);
  await page.getByRole('button', { name: /^Chọn tài liệu(?: khác)?$/ }).click();
  await page.getByRole('button', { name: 'Xem kết quả offline', exact: true }).click();
  await expect(page.locator('.drop-zone')).toContainText('lesson.pdf');
  await chooseFile(file);
  await page.getByRole('button', { name: 'Chọn tài liệu khác', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả offline', exact: true }).click();
  await expect(page.locator('.drop-zone')).toContainText('lesson.txt');
  await expect(page.getByRole('heading', { name: 'Chưa nhận được câu hỏi' })).toBeVisible();
  await page.getByRole('button', { name: 'Sửa chữ OCR', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Văn bản', exact: true })
    .fill('Câu 1. Chọn số lớn nhất?\nA. Một B. Hai C. Ba D. Bốn E. Năm\nĐáp án: E');
  await page.getByRole('button', { name: 'Áp dụng và đọc lại', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đã nhận 1 câu hỏi', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
  await expect(helpHeading()).toBeVisible();
  await page.getByRole('button', { name: 'Tạo đề từ tài liệu' }).click();
  await expect(page.getByRole('heading', { name: 'Đã nhận 1 câu hỏi', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Đáp án đúng câu 1 E', exact: true })).toBeChecked();
  await page.locator('.source-box').first().locator('summary').click();
  await expect(page.locator('.answer-evidence')).toContainText('Đã sửa chữ');
  assertEqual(
    await readFile(file, 'utf8'),
    'Cây xanh tạo ra oxy qua quang hợp. Ánh sáng cung cấp năng lượng cho quá trình này.',
    'source edits must leave the original file intact',
  );
  await chooseFile(file);
  await page.getByRole('button', { name: 'Chọn tài liệu khác', exact: true }).click();
  await page.getByRole('button', { name: 'Xem kết quả offline', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chưa nhận được câu hỏi' })).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, 'import-unrecognized.png'),
    fullPage: true,
  });
  await page.locator('#document-text > summary').click();
  await expect(page.locator('#document-text')).toHaveAttribute('open', '');
  await page.getByRole('button', { name: 'Thử nhận dạng bằng AI', exact: true }).click();
  await page.getByRole('button', { name: 'Chỉnh thiết lập', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Cách tạo bộ đề', exact: true })).toHaveValue(
    'ai',
  );
  await expect(page.getByRole('combobox', { name: 'Cách tạo câu hỏi', exact: true })).toHaveValue(
    'extract',
  );
  await page
    .getByRole('combobox', { name: 'Cách tạo câu hỏi', exact: true })
    .selectOption('generate');
  await page.getByRole('spinbutton', { name: 'Số câu hỏi' }).fill('4');
  await page.screenshot({ path: path.join(screenshots, '05-create.png'), fullPage: true });
  await page.getByRole('button', { name: 'Tạo câu hỏi', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận dùng Gemini', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xem bộ đề', exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page.getByRole('button', { name: 'Xem bộ đề', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'lesson', exact: true })).toBeVisible();
  current = await state();
  const generated = current.decks.find((d) => d.title === 'lesson')!;
  assertEqual(generated.questions.length, 4, 'full generation pipeline');
  assertEqual(generated.questions.filter((q) => q.needsReview).length, 0, 'source matching');
  // Export via a mocked native save dialog, then import the actual exported file.
  const exported = path.join(profile, 'shared.n2q.json');
  await application.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath: p,
    })) as typeof dialog.showSaveDialog;
  }, exported);
  await page.getByRole('button', { name: 'Xuất bộ đề', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã xuất bộ đề' })).toBeVisible();
  const shared = JSON.parse(await readFile(exported, 'utf8'));
  assertEqual(Object.keys(shared.deck.results).length, 0, 'export excludes personal results');
  if (JSON.stringify(shared).includes(fakeKey)) throw new Error('Export leaked key');
  await page
    .getByRole('button', { name: /Bộ đề của tôi/ })
    .first()
    .click();
  await chooseFile(exported);
  await page.getByRole('button', { name: 'Nhập bộ đề', exact: true }).click();
  await expect(page.locator('.deck-card')).toHaveCount(4);
  await page.screenshot({ path: path.join(screenshots, '06-library.png'), fullPage: true });
  // Exercise HTTP 429 -> saved paused job -> restart -> resume without redoing completed work.
  await application.evaluate(() => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: { details: [{ retryDelay: '1s' }] } }), { status: 429 });
  });
  await chooseFile(file);
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await page.getByRole('combobox', { name: 'Cách tạo bộ đề', exact: true }).selectOption('ai');
  await page.getByRole('button', { name: 'Chọn tài liệu khác', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo câu hỏi', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận dùng Gemini', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Phiên tạo đề đã tạm dừng' })).toBeVisible({
    timeout: 15000,
  });
  await application.close();
  await launch();
  await page.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Phiên tạo đề đã tạm dừng' })).toBeVisible();
  await application.evaluate(() => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      questions: [
                        {
                          text: 'Câu sau khôi phục?',
                          options: ['Oxy', 'Nitơ', 'Heli', 'Neon'],
                          answerIndex: 0,
                          explanation: 'Theo tài liệu.',
                          sourceLabel: 'Văn bản',
                          sourceQuote: 'Cây xanh tạo ra oxy qua quang hợp.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
  });
  await expect
    .poll(
      async () => {
        const current = await state();
        return current.keys.every((key) => !key.until || key.until <= Date.now());
      },
      { timeout: 5000 },
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Xem bộ đề', exact: true })).toBeVisible({
    timeout: 15000,
  });
  // At the supported minimum window size, the layout must not overflow horizontally.
  await application.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(900, 680),
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  assertEqual(overflow, false, 'minimum-size layout');
  if (errors.length) throw new Error('Renderer errors: ' + errors.join('; '));
  console.log(
    'PASS: desktop navigation, practice, exam, wrong review, persistence, real PDF OCR, offline quiz with missing-answer review, bulk AQ key paste and counts, encrypted keys, generation, export/import, quota pause/resume, minimum-size layout.',
  );
  console.log('Screenshots: ' + screenshots);
} catch (error) {
  if (page! && !page.isClosed())
    await page.screenshot({ path: path.join(screenshots, 'failure.png'), fullPage: true });
  throw error;
} finally {
  if (application!) await application.close().catch(() => {});
}
function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(`${message}: expected ${expected}, received ${actual}`);
}
