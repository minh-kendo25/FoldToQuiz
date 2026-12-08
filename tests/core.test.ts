import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { parseDocument } from '../electron/parsers';
import { allocateChunks, splitSources, validateGenerated, demoDeck } from '../electron/quiz';
import { Gemini, quotaFailure } from '../electron/gemini';
import { Store, type StoredKey } from '../electron/store';
import { deckSchema } from '../shared/model';

test('splitting preserves every character and bounds request size', () => {
  const text = 'Một đoạn văn bản để ôn tập.\n'.repeat(2000);
  const chunks = splitSources([{ label: 'Trang 1', text }], 1000);
  assert.equal(
    chunks
      .flat()
      .map((s) => s.text)
      .join(''),
    text,
  );
  assert.ok(chunks.every((c) => c.reduce((n, s) => n + s.text.length, 0) <= 1000));
  const plan = allocateChunks(chunks, 17);
  assert.equal(
    plan.counts.reduce((a, b) => a + b, 0),
    17,
  );
  assert.equal(plan.chunks.length, 2);
  const large = allocateChunks([[{ label: 'Trang 1', text: 'Nội dung' }]], 100);
  assert.equal(
    large.counts.reduce((a, b) => a + b, 0),
    100,
  );
  assert.ok(large.counts.every((n) => n <= 20));
});
test('source evidence is checked against the actual supplied passage', () => {
  const base = {
    text: 'Câu hỏi?',
    options: ['A', 'B', 'C', 'D'],
    answerIndex: 2,
    explanation: 'Giải thích',
    sourceLabel: 'Trang 1',
    sourceQuote: 'Lục lạp thực hiện quang hợp.',
  };
  const units = [{ label: 'Trang 1', text: 'Trong tế bào thực vật, lục lạp thực hiện quang hợp.' }];
  const questions = validateGenerated(
    {
      questions: [
        base,
        { ...base },
        { ...base, text: 'Câu khác?', sourceQuote: 'Đây là đoạn do AI bịa ra.' },
      ],
    },
    units,
    10,
  );
  assert.equal(questions.length, 2);
  assert.equal(questions[0].needsReview, false);
  assert.equal(questions[1].needsReview, true);
  assert.equal(questions[1].sourceQuote, '');
  assert.throws(() => validateGenerated({ questions: [{ ...base, answerIndex: 4 }] }, units, 5));
});
test('quota detection distinguishes daily and transient retry information', () => {
  assert.deepEqual(quotaFailure({ error: { details: [{ retryDelay: '12s' }] } }), {
    daily: false,
    seconds: 12,
  });
  assert.equal(
    quotaFailure({
      error: { details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
    }).daily,
    true,
  );
});
test('429 cools down an entire named project and uses the next available configuration', async () => {
  const original = globalThis.fetch;
  const keys: StoredKey[] = [
    { id: '1', label: 'One', project: 'shared', status: 'ready', encrypted: 'first' },
    { id: '2', label: 'Two', project: 'shared', status: 'ready', encrypted: 'second' },
    { id: '3', label: 'Three', project: 'other', status: 'ready', encrypted: 'third' },
  ];
  const used: string[] = [];
  globalThis.fetch = async (_url, init) => {
    const key = (init?.headers as Record<string, string>)['x-goog-api-key'];
    used.push(key);
    return key === 'first'
      ? new Response(JSON.stringify({ error: { details: [{ retryDelay: '60s' }] } }), {
          status: 429,
        })
      : new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const client = new Gemini(
      () => keys,
      (k) => k,
      async () => {},
    );
    assert.deepEqual(
      await client.request('test-model', {}, new AbortController().signal, () => {}),
      { ok: true },
    );
    assert.deepEqual(used, ['first', 'third']);
    assert.equal(keys[1].status, 'cooldown');
    assert.ok(keys[1].until! > Date.now());
  } finally {
    globalThis.fetch = original;
  }
});
test('all exhausted keys stop without endlessly sending requests', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  const keys: StoredKey[] = [
    { id: '1', label: 'One', project: '', status: 'ready', encrypted: 'hidden' },
  ];
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify({ error: { details: [{ quotaId: 'RequestsPerDay' }] } }), {
      status: 429,
    });
  };
  try {
    const client = new Gemini(
      () => keys,
      (k) => k,
      async () => {},
    );
    await assert.rejects(
      () => client.request('model', {}, new AbortController().signal, () => {}),
      /Chưa có cấu hình/,
    );
    assert.equal(calls, 1);
    assert.equal(keys[0].status, 'cooldown');
  } finally {
    globalThis.fetch = original;
  }
});
test('invalid keys are excluded; model-not-found does not invalidate credentials', async () => {
  const original = globalThis.fetch;
  const key: StoredKey = {
    id: '1',
    label: 'One',
    project: '',
    status: 'ready',
    encrypted: 'hidden',
  };
  try {
    globalThis.fetch = async () => new Response('{}', { status: 404 });
    const client = new Gemini(
      () => [key],
      (k) => k,
      async () => {},
    );
    await assert.rejects(
      () => client.request('missing', {}, new AbortController().signal, () => {}),
      /Không tìm thấy model/,
    );
    assert.equal(key.status, 'ready');
    globalThis.fetch = async () => new Response('{}', { status: 403 });
    await assert.rejects(() => client.request('model', {}, new AbortController().signal, () => {}));
    assert.equal(key.status, 'invalid');
  } finally {
    globalThis.fetch = original;
  }
});
test('reads TXT, DOCX, ordered PPTX slides and a text PDF from real files', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'note2quiz-parse-'));
  try {
    await writeFile(path.join(dir, 'lesson.txt'), '\uFEFFBài học tiếng Việt.');
    assert.equal(
      (await parseDocument(path.join(dir, 'lesson.txt'))).units[0].text,
      'Bài học tiếng Việt.',
    );
    const docx = new AdmZip();
    docx.addFile(
      '[Content_Types].xml',
      Buffer.from(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
    );
    docx.addFile(
      '_rels/.rels',
      Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
    );
    docx.addFile(
      'word/document.xml',
      Buffer.from(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Quang hợp tạo ra oxy.</w:t></w:r></w:p></w:body></w:document>',
      ),
    );
    await writeFile(path.join(dir, 'lesson.docx'), docx.toBuffer());
    assert.match((await parseDocument(path.join(dir, 'lesson.docx'))).units[0].text, /Quang hợp/);
    const pptx = new AdmZip();
    pptx.addFile(
      'ppt/presentation.xml',
      Buffer.from(
        '<p:presentation><p:sldIdLst><p:sldId r:id="rId2"/><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>',
      ),
    );
    pptx.addFile(
      'ppt/_rels/presentation.xml.rels',
      Buffer.from(
        '<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="slides/slide2.xml"/></Relationships>',
      ),
    );
    for (let i = 1; i <= 2; i++)
      pptx.addFile(
        `ppt/slides/slide${i}.xml`,
        Buffer.from(`<p:sld><a:p><a:r><a:t>Nội dung ${i}</a:t></a:r></a:p></p:sld>`),
      );
    await writeFile(path.join(dir, 'lesson.pptx'), pptx.toBuffer());
    const presentation = await parseDocument(path.join(dir, 'lesson.pptx'));
    assert.deepEqual(
      presentation.units.map((u) => u.text),
      ['Nội dung 2', 'Nội dung 1'],
    );
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage().drawText('Photosynthesis produces oxygen.', { x: 50, y: 700, font });
    await writeFile(path.join(dir, 'lesson.pdf'), await pdf.save());
    const parsed = await parseDocument(path.join(dir, 'lesson.pdf'));
    assert.equal(parsed.units[0].label, 'Trang 1');
    assert.match(parsed.units[0].text, /Photosynthesis/);
    const empty = await PDFDocument.create();
    empty.addPage();
    await writeFile(path.join(dir, 'scan.pdf'), await empty.save());
    await assert.rejects(() => parseDocument(path.join(dir, 'scan.pdf')), /Không tìm thấy văn bản/);
    await writeFile(path.join(dir, 'old.doc'), 'old');
    await assert.rejects(() => parseDocument(path.join(dir, 'old.doc')), /\.docx/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('atomic queued saves preserve the last update and never expose encrypted credentials in renderer state', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'note2quiz-store-'));
  try {
    const store = new Store(dir);
    await store.load();
    const deck = deckSchema.parse(demoDeck());
    store.data.decks.push(deck);
    store.data.keys.push({
      id: 'key',
      label: 'Key 1',
      project: '',
      status: 'ready',
      encrypted: 'ciphertext',
    });
    const saves = [];
    for (let i = 0; i < 5; i++) {
      store.data.decks[0].title = `Version ${i}`;
      saves.push(store.save());
    }
    await Promise.all(saves);
    const loaded = new Store(dir);
    await loaded.load();
    assert.equal(loaded.data.decks[0].title, 'Version 4');
    assert.ok(!JSON.stringify(loaded.state()).includes('ciphertext'));
    assert.equal(JSON.parse(await readFile(path.join(dir, 'library.json'), 'utf8')).version, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
