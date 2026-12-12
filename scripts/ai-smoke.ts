import { _electron as electron, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
const root = path.resolve(import.meta.dirname, '..'),
  profile = path.join(root, 'work', 'ai-smoke-' + randomUUID());
await mkdir(profile, { recursive: true });
const c = createCanvas(800, 500);
c.getContext('2d').fillRect(0, 0, 800, 500);
const pdf = await PDFDocument.create();
pdf.addPage([500, 400]).drawImage(await pdf.embedPng(c.toBuffer('image/png')), {
  x: 10,
  y: 80,
  width: 480,
  height: 300,
});
const file = path.join(profile, 'vision-fallback.pdf');
await writeFile(file, await pdf.save());
const env: Record<string, string> = Object.fromEntries(
  Object.entries({ ...process.env, NOTE2QUIZ_DATA_DIR: profile }).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  ...(process.env.NOTE2QUIZ_EXECUTABLE
    ? { executablePath: process.env.NOTE2QUIZ_EXECUTABLE, args: [] }
    : { args: [root] }),
  env,
  timeout: 30000,
});
try {
  const p = await app.firstWindow();
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [f],
    })) as typeof dialog.showOpenDialog;
    (globalThis as any).__aiCalls = 0;
    const responseGate = new Promise<void>((resolve) => {
      (globalThis as any).__releaseAiResponse = resolve;
    });
    globalThis.fetch = async (_url, init) => {
      (globalThis as any).__aiCalls++;
      const body = JSON.parse(String(init?.body));
      if (
        !body.contents[0].parts.some((part: any) => part.inlineData?.mimeType.startsWith('image/'))
      )
        throw Error('Missing image transport');
      const sources = JSON.parse(
        body.contents[0].parts.find((part: any) => part.text?.startsWith('{"sources"')).text,
      ).sources;
      await responseGate;
      return new Response(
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
                          text: 'Mock vision question, not a claim of image understanding.',
                          options: ['Option one', 'Option two'],
                          answerIndex: 1,
                          sourceLabel: sources[0].label,
                          sourceQuote: '',
                          explanation: 'Synthetic test response.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      );
    };
  }, file);
  await p.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await p.getByRole('button', { name: 'Chọn tài liệu', exact: true }).click();
  await expect(p.getByRole('heading', { name: 'Chưa nhận được câu hỏi', exact: true })).toBeVisible(
    { timeout: 30000 },
  );
  await p.getByRole('button', { name: 'Thử nhận dạng bằng AI', exact: true }).click();
  await expect(p.getByRole('heading', { name: 'Cài đặt Gemini', exact: true })).toBeVisible();
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 0);
  await p
    .getByRole('textbox', { name: 'Khóa API Gemini', exact: true })
    .fill('AIza' + 's'.repeat(35));
  await p.getByRole('button', { name: 'Thêm 1 khóa', exact: true }).click();
  await expect(p.getByTestId('saved-key-count')).toHaveText('Đã lưu 1/50 khóa');
  await p.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await expect(p.getByRole('combobox', { name: 'Cách tạo câu hỏi', exact: true })).toHaveValue(
    'extract',
  );
  await expect(p.locator('.create-page .privacy-line')).toContainText('Dự kiến 1 lượt');
  await p.getByRole('combobox', { name: 'Cách tạo bộ đề', exact: true }).selectOption('offline');
  await p.getByRole('button', { name: 'Chọn tài liệu khác', exact: true }).click();
  const confirm = p.getByRole('dialog', { name: 'Dùng Gemini để tạo bộ đề?' });
  await expect(confirm).toBeVisible({ timeout: 30000 });
  await expect(confirm).toContainText('vision-fallback.pdf');
  await expect(confirm).toContainText('Dự kiến 1 lượt gọi');
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 0);
  await confirm.getByRole('button', { name: 'Xem kết quả offline' }).click();
  await expect(confirm).toBeHidden();
  await expect(p.getByRole('heading', { name: 'Chưa nhận được câu hỏi' })).toBeVisible();
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 0);
  await p.getByRole('button', { name: 'Thử nhận dạng bằng AI' }).click();
  await confirm.getByRole('button', { name: 'Xác nhận dùng Gemini' }).click();
  await expect(p.getByRole('heading', { name: 'Gemini đang tạo câu hỏi' })).toBeVisible();
  await expect(p.getByTestId('ai-activity')).toBeVisible();
  await expect(p.getByRole('progressbar', { name: 'Tiến độ tạo đề' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  await p.screenshot({ path: path.join(profile, 'gemini-working.png') });
  await app.evaluate(() => (globalThis as any).__releaseAiResponse());
  await expect(p.getByRole('button', { name: 'Xem bộ đề', exact: true })).toBeVisible({
    timeout: 30000,
  });
  const s = await p.evaluate(() => window.note2quiz.state());
  await expect(p.getByTestId('ai-activity')).toHaveCount(0);
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 1);
  assert.equal(s.decks[0].questions.length, 1);
  assert.equal(s.decks[0].questions[0].needsReview, true);
  assert.equal(s.decks[0].questions[0].sourceAssetIds?.length, 1);
  assert.equal(Object.keys(s.decks[0].assets ?? {}).length, 1);
  console.log(
    'PASS: key setup, automatic fallback dialog with configured key, cancel sends zero requests, one image request after confirmation, active animation and preserved image evidence. No real Google request.',
  );
} finally {
  await app.close();
}
