import { _electron as electron, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

const [mode, executablePath] = process.argv.slice(2);
if (!process.env.GITHUB_ACTIONS || !executablePath || !['seed', 'verify'].includes(mode)) {
  throw new Error('Run the rename regression only on the isolated installer CI runner.');
}
const env = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
);
delete env.NOTE2QUIZ_DATA_DIR;
delete env.NOTE2QUIZ_TEST_PROFILE;
delete env.ELECTRON_RUN_AS_NODE;
delete env.GH_TOKEN;

const app = await electron.launch({ executablePath, env });
try {
  const page = await app.firstWindow();
  const expectedTitle = mode === 'seed' ? 'Note2Quiz' : 'FoldToQuiz';
  await expect(page).toHaveTitle(expectedTitle);
  const profile = await app.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(profile.toLowerCase(), path.join(env.APPDATA!, 'Note2Quiz').toLowerCase());
  const fakeKey = 'AIza' + 'u'.repeat(35);

  if (mode === 'seed') {
    await page.getByRole('button', { name: 'Thử bộ đề mẫu' }).click();
    await page.getByRole('button', { name: 'Bắt đầu luyện tập' }).click();
    await page.locator('.answer-option').first().click();
    await expect(page.locator('.answer-feedback')).toBeVisible();
    await page.getByRole('button', { name: /Cài đặt AI/ }).click();
    await page.getByRole('textbox', { name: 'API key', exact: true }).fill(fakeKey);
    await page.getByRole('button', { name: 'Thêm 1 key', exact: true }).click();
    await expect(page.getByTestId('saved-key-count')).toHaveText('Đã lưu 1/50 key');
  } else {
    const state = await page.evaluate(() => window.note2quiz.state());
    assert.equal(state.decks[0].title, 'Khởi động cùng Note2Quiz');
    assert.equal(Object.keys(state.decks[0].session?.answers ?? {}).length, 1);
    assert.equal(state.keys.length, 1);
    const stored = JSON.parse(await readFile(path.join(profile, 'library.json'), 'utf8'));
    const validKey = await app.evaluate(
      async ({ safeStorage }, { encrypted, key }) => {
        const decrypted = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64'));
        return decrypted.result === key;
      },
      { encrypted: stored.keys[0].encrypted, key: fakeKey },
    );
    assert.ok(validKey, 'The previous encrypted API key must still decrypt');
    console.log(
      'PASS: Note2Quiz upgrade retains its quiz, saved answer and encrypted key in FoldToQuiz.',
    );
  }
} finally {
  await app.close();
}
