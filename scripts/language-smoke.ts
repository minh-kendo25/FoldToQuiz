import { _electron as electron, expect } from '@playwright/test';
import path from 'node:path';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';

const root = path.resolve(import.meta.dirname, '..');
const work = path.join(root, 'work');
await mkdir(work, { recursive: true });
const profile = await mkdtemp(path.join(work, 'language-'));
const env = Object.fromEntries(
  Object.entries({
    ...process.env,
    NOTE2QUIZ_DATA_DIR: profile,
    NOTE2QUIZ_TEST_PROFILE: profile,
  }).filter((e): e is [string, string] => typeof e[1] === 'string'),
);
delete env.ELECTRON_RUN_AS_NODE;

async function launch() {
  return electron.launch({
    ...(process.env.NOTE2QUIZ_EXECUTABLE
      ? { executablePath: process.env.NOTE2QUIZ_EXECUTABLE, args: [] }
      : { args: [root] }),
    env,
  });
}

let app = await launch();
try {
  let page = await app.firstWindow();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const sendUpdate = (startup: boolean) =>
    app.evaluate(({ BrowserWindow }, startup) => {
      BrowserWindow.getAllWindows()[0].webContents.send('update:changed', {
        status: 'available',
        version: '9.9.9',
        size: 120000000,
        startup,
      });
    }, startup);
  await expect(button('Tiếng Việt')).toHaveAttribute('aria-pressed', 'true');
  await sendUpdate(true);
  const prompt = page.getByRole('dialog', { name: 'Cập nhật FoldToQuiz' });
  await expect(prompt).toContainText('Có bản mới 9.9.9');
  await button('Để sau').click();
  await sendUpdate(true);
  await expect(prompt).toBeHidden();
  await button('Cập nhật FoldToQuiz').click();
  await expect(button('Tải bản cập nhật')).toBeVisible();
  await page.keyboard.press('Escape');
  await button('English').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'My quizzes' })).toBeVisible();
  await button('Help').click();
  await expect(page.getByRole('heading', { name: 'Using FoldToQuiz' })).toBeVisible();
  await button('Set up Gemini').click();
  const image = page.locator('.guide-screenshot');
  await expect(image).toHaveAttribute('src', /guide\/en\/studio\.webp$/);
  await expect.poll(() => image.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(1080);
  await button('Open Gemini settings').click();
  await expect(page.getByRole('textbox', { name: 'Gemini API key', exact: true })).toBeVisible();
  await button('Save model').click();
  await expect(page.getByText('Model saved.')).toBeVisible();
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await expect(button('English')).toHaveAttribute('aria-pressed', 'true');
  await sendUpdate(false);
  await expect(button('Update FoldToQuiz')).toContainText('Update available');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button('Try a sample quiz').click();
  await expect(
    page.getByRole('heading', { name: 'Getting started with FoldToQuiz' }),
  ).toBeVisible();
  await button('Start practice').click();
  const answers = page.locator('.answer-option');
  await expect(answers).toHaveCount(4);
  await sendUpdate(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const original = await answers.allTextContents();
  await button('Tiếng Việt').click();
  await expect(button('Câu tiếp')).toBeVisible();
  expect(await answers.allTextContents()).toEqual(original);
  await button('English').click();
  await expect(button('Next')).toBeVisible();
  await answers.first().click();
  await expect(page.locator('.answer-feedback')).toContainText(/Correct!|Incorrect/);
  await button('Create a quiz').click();
  const file = path.join(profile, 'My notes.txt');
  await writeFile(file, 'Câu 1. Luyện tập\nA. Cài đặt Gemini\nB. Tạo bộ đề\nĐáp án: A');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [filePath],
    })) as typeof dialog.showOpenDialog;
  }, file);
  await button('Choose file').click();
  await expect(page.getByRole('heading', { name: 'Questions found: 1' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Correct answer for question 1 A' })).toBeChecked();
  await expect(page.locator('textarea').filter({ visible: true }).first()).toHaveValue(/Luyện tập/);
  await page.setViewportSize({ width: 920, height: 650 });
  await expect(button('Tiếng Việt')).toBeVisible();
  await button('Tiếng Việt').click();
  await expect(page.getByRole('heading', { name: 'Đã nhận 1 câu hỏi' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Đáp án đúng câu 1 A' })).toBeChecked();
  console.log(
    'PASS: language persistence, English guide, sample, in-session switching, original document text and answers.',
  );
} finally {
  await app.close();
}
