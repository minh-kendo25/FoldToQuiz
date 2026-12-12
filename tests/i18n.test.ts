import { test } from 'node:test';
import assert from 'node:assert/strict';
import english from '../shared/en.json' with { type: 'json' };
import { setLanguage, t, quantity } from '../shared/i18n.js';
import { settingsSchema } from '../shared/model.js';

test('all translations preserve interpolation arguments and both languages preserve literal input', () => {
  const slots = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();
  for (const [source, translated] of Object.entries(english)) {
    assert(translated.trim());
    assert.deepEqual(slots(source), slots(translated), source);
  }
  assert.equal(settingsSchema.parse({ model: 'gemini-test' }).language, undefined);
  assert.equal(settingsSchema.safeParse({ language: 'unsupported' }).success, false);
  try {
    setLanguage('en');
    assert.equal(t('Xóa {0}', 'Luyện tập {0} $&'), 'Delete Luyện tập {0} $&');
    assert.equal(quantity('Thêm {0} khóa', 1), 'Add 1 key');
    assert.equal(quantity('Thêm {0} khóa', 2), 'Add 2 keys');
  } finally {
    setLanguage('vi');
  }
  assert.equal(t('Xóa {0}', 'Luyện tập {0} $&'), 'Xóa Luyện tập {0} $&');
});
