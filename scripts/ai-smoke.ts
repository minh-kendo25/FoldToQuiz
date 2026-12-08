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
pdf
  .addPage([500, 400])
  .drawImage(await pdf.embedPng(c.toBuffer('image/png')), {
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
  await expect(p.getByRole('heading', { name: 'Cài đặt AI', exact: true })).toBeVisible();
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 0);
  await p.getByRole('textbox', { name: 'API key', exact: true }).fill('AIza' + 's'.repeat(35));
  await p.getByRole('button', { name: 'Thêm 1 key', exact: true }).click();
  await expect(p.getByTestId('saved-key-count')).toHaveText('Đã lưu 1/50 key');
  await p.getByRole('button', { name: 'Tạo bộ đề mới', exact: true }).click();
  await expect(p.getByRole('combobox', { name: 'Cách tạo câu hỏi', exact: true })).toHaveValue(
    'extract',
  );
  await expect(p.locator('.privacy-line')).toContainText('Dự kiến 1 lượt');
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 0);
  await p.getByRole('button', { name: 'Tạo câu hỏi', exact: true }).click();
  await expect(p.getByRole('button', { name: 'Xem bộ đề', exact: true })).toBeVisible({
    timeout: 30000,
  });
  const s = await p.evaluate(() => window.note2quiz.state());
  assert.equal(await app.evaluate(() => (globalThis as any).__aiCalls), 1);
  assert.equal(s.decks[0].questions.length, 1);
  assert.equal(s.decks[0].questions[0].needsReview, true);
  assert.equal(s.decks[0].questions[0].sourceAssetIds?.length, 1);
  assert.equal(Object.keys(s.decks[0].assets ?? {}).length, 1);
  console.log(
    'PASS: failed offline import routes to key setup, zero requests before explicit Generate, one batched image request, image evidence retained and marked for review. No real Google request.',
  );
} finally {
  await app.close();
}
