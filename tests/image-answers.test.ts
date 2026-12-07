import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extractOffline } from '../electron/offline-quiz';
import { parseDocument } from '../electron/parsers';
import { MediaStore, assetId } from '../electron/media';
import { Store } from '../electron/store';
import { demoDeck } from '../electron/quiz';
import { correctAnswers, isCorrect, selection } from '../shared/answers';
import { parseAnswerSymbols } from '../shared/source-answers';
import { deckSchema, questionSchema, type DocumentData } from '../shared/model';

function framed(text: string, caption: string, confidence = 95): DocumentData {
  return {
    id: 'fixture',
    fileName: 'fixture.pdf',
    characters: text.length,
    warnings: [],
    units: [
      {
        label: 'Trang 1 · OCR',
        text,
        confidence,
        frame: {
          id: 'f1',
          label: 'Trang 1 · khung 1',
          assetIds: ['a'.repeat(64)],
          caption,
          captionLabel: 'Trang 1 · chú thích',
          warnings: [],
        },
      },
    ],
  };
}
const stem = 'Which values are even? (select two answers)\nA. Two\nB. Three\nC. Four\nD. Five';

test('outside captions retain every correct choice and exact-set grading rejects omissions and extras', () => {
  const [q] = extractOffline(framed(stem, 'AC\nTwo and four are even.')).questions;
  assert.deepEqual(correctAnswers(q), [0, 2]);
  assert.equal(q.selectionMode, 'multiple');
  assert.equal(q.answerEvidence?.label, 'Trang 1 · chú thích');
  assert.equal(q.explanation, 'Two and four are even.');
  assert.equal(isCorrect(q, [2, 0]), true);
  for (const answer of [[0], [2], [0, 1, 2], [], undefined])
    assert.equal(isCorrect(q, answer), false);
  assert.deepEqual(selection(0), [0]);
  assert.equal(isCorrect({ answerIndex: 0 }, 0), true);
  assert.ok(questionSchema.safeParse(q).success);
});

test('ambiguous, conflicting and wrong-count answer evidence stays ungraded; textual matches need confirmation', () => {
  for (const [text, caption] of [
    [stem, 'A'],
    [stem + '\nAnswer: B', 'AC'],
    [stem, 'A-C'],
  ]) {
    const [q] = extractOffline(framed(text, caption)).questions;
    assert.equal(q.answerIndex, null);
    assert.deepEqual(correctAnswers(q), []);
  }
  const [q] = extractOffline(
    framed('What color?\nA. Red\nB. Blue', 'Blue (the source explanation)'),
  ).questions;
  assert.equal(q.answerIndex, null);
  assert.deepEqual(q.proposedAnswerIndexes, [1]);
  const both = extractOffline(
    framed('Question 1. First?\nA. One\nB. Two\nQuestion 2. Second?\nA. Three\nB. Four', 'B'),
  ).questions;
  assert.equal(both.length, 2);
  assert.ok(both.every((q) => q.answerIndex === null));
});

test('frame parsing repairs an isolated missing label dot and does not split inline parenthesized numbers into questions', () => {
  const result = extractOffline(
    framed(
      'The guide uses anchors from (1) to (7).\nSelect the named scale from 1 to 7.\nA Nominal\nB. Differential\nC. Ordinal\nD. Ratio',
      'B',
    ),
  );
  assert.equal(result.questions.length, 1);
  assert.match(result.questions[0].text, /anchors from \(1\) to \(7\)/);
  assert.deepEqual(result.questions[0].options, ['Nominal', 'Differential', 'Ordinal', 'Ratio']);
  assert.equal(result.questions[0].answerIndex, 1);
  const empty = extractOffline(framed('An unreadable graphic without choice labels', 'B'));
  assert.equal(empty.questions.length, 0);
  assert.equal(empty.report.unresolvedFrames?.length, 1);
});

test('standalone source symbols accept full-width and delimited sets without interpreting words or ranges', () => {
  for (const s of ['ＣＥ', 'C,E', '(C;E)', '3/5', 'c và e', 'C and E'])
    assert.deepEqual(parseAnswerSymbols(s), [2, 4]);
  for (const s of ['ACE theory', 'bad', 'A-C', 'Answer A', 'A+I'])
    assert.equal(parseAnswerSymbols(s), null);
  assert.equal(parseAnswerSymbols('E', 4), null);
});

test('real PDF joins visible cross-page tiles, ignores an off-page duplicate and associates bare multi/true-false captions offline', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n2q-frames-'));
  try {
    const full = createCanvas(960, 540),
      ctx = full.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = 'black';
    ctx.font = '27px Arial';
    [
      'Which numbers are even? (select two answers)',
      'A. Two',
      'B. Three',
      'C. Four',
      'D. Five',
    ].forEach((line, i) => ctx.fillText(line, 40, 70 + i * 70));
    const crop = (y: number, h: number) => {
      const c = createCanvas(960, h);
      c.getContext('2d').drawImage(full, 0, y, 960, h, 0, 0, 960, h);
      return c.toBuffer('image/png');
    };
    const pdf = await PDFDocument.create(),
      font = await pdf.embedFont(StandardFonts.Helvetica);
    const top = await pdf.embedPng(crop(0, 200)),
      tail = await pdf.embedPng(crop(200, 340));
    const p1 = pdf.addPage([500, 600]);
    p1.drawText('An unrelated title', { x: 20, y: 550, font, size: 14 });
    p1.drawImage(top, { x: 10, y: 0, width: 480, height: 100 });
    const p2 = pdf.addPage([500, 600]);
    p2.drawImage(top, { x: 10, y: 600, width: 480, height: 100 });
    p2.drawImage(tail, { x: 10, y: 430, width: 480, height: 170 });
    p2.drawText('AC', { x: 20, y: 410, font, size: 14 });
    p2.drawText('Two and four are even.', { x: 20, y: 390, font, size: 12 });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = 'black';
    ['Is five an even number?', 'A. True', 'B. False'].forEach((line, i) =>
      ctx.fillText(line, 40, 70 + i * 70),
    );
    p2.drawImage(await pdf.embedPng(full.toBuffer('image/png')), {
      x: 10,
      y: 100,
      width: 480,
      height: 270,
    });
    p2.drawText('False', { x: 20, y: 80, font, size: 14 });
    const file = path.join(directory, 'tiled.pdf');
    await writeFile(file, await pdf.save());
    const media = new MediaStore(directory);
    const doc = await parseDocument(file, { onAsset: (m, b) => media.put(m, b) });
    const result = extractOffline(doc);
    assert.equal(result.questions.length, 2);
    assert.deepEqual(result.questions.map(correctAnswers), [[0, 2], [1]]);
    assert.equal(result.report.joinedFrames, 1);
    assert.equal(result.report.unresolvedFrames?.length, 0);
    assert.match(result.questions[0].sourceLabel, /1–2/);
    assert.equal(doc.assets![result.questions[0].sourceAssetIds![0]].height, 540);
    assert.match((await media.get(result.questions[0].sourceAssetIds![0]))!, /^data:image\/jpeg;/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('media round-trip verifies hashes, dimensions and paths; pruning preserves shared and unrelated files', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n2q-media-'));
  try {
    const store = new MediaStore(directory),
      c = createCanvas(40, 30),
      data = c.toBuffer('image/png');
    const meta = {
      id: assetId(data),
      width: 40,
      height: 30,
      kind: 'question' as const,
      label: 'fixture',
    };
    await store.import(meta, 'data:image/png;base64,' + data.toString('base64'));
    assert.equal(await store.get(meta.id), 'data:image/png;base64,' + data.toString('base64'));
    await assert.rejects(
      store.import({ ...meta, width: 41 }, 'data:image/png;base64,' + data.toString('base64')),
    );
    await assert.rejects(
      store.import(
        { ...meta, id: '0'.repeat(64) },
        'data:image/png;base64,' + data.toString('base64'),
      ),
    );
    assert.equal(await store.get('../library.json'), null);
    await writeFile(path.join(store.directory, 'leave-me.txt'), 'unrelated');
    await store.prune(new Set([meta.id]));
    assert.equal((await readdir(store.directory)).length, 2);
    await store.prune(new Set());
    assert.deepEqual(await readdir(store.directory), ['leave-me.txt']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('PDF native text over a raster background remains readable and visible in source assets', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n2q-overlay-'));
  try {
    const pdf = await PDFDocument.create(),
      font = await pdf.embedFont(StandardFonts.Helvetica),
      page = pdf.addPage([500, 600]);
    const background = createCanvas(960, 800),
      ctx = background.getContext('2d');
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, 960, 800);
    page.drawImage(await pdf.embedPng(background.toBuffer('image/png')), {
      x: 10,
      y: 100,
      width: 480,
      height: 400,
    });
    ['Question 1. Which value is even?', 'A. Three', 'B. Four', 'Answer: B'].forEach((line, i) =>
      page.drawText(line, { x: 30, y: 460 - i * 50, font, size: 15 }),
    );
    const file = path.join(directory, 'overlay.pdf');
    await writeFile(file, await pdf.save());
    const media = new MediaStore(directory),
      doc = await parseDocument(file, { onAsset: (m, b) => media.put(m, b) }),
      result = extractOffline(doc);
    assert.equal(result.questions.length, 1);
    assert.equal(result.questions[0].answerIndex, 1);
    assert.match(result.questions[0].text, /Which value is even/);
    assert.ok(result.questions[0].sourceAssetIds?.length);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a numbered native question after an image answer remains a separate question in source order', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n2q-mixed-'));
  try {
    const pdf = await PDFDocument.create(),
      font = await pdf.embedFont(StandardFonts.Helvetica),
      page = pdf.addPage([500, 700]);
    const image = createCanvas(960, 400),
      ctx = image.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 960, 400);
    ctx.fillStyle = 'black';
    ctx.font = '30px Arial';
    ['Which value is even?', 'A. Two', 'B. Three'].forEach((s, i) =>
      ctx.fillText(s, 40, 60 + i * 75),
    );
    page.drawImage(await pdf.embedPng(image.toBuffer('image/png')), {
      x: 10,
      y: 400,
      width: 480,
      height: 200,
    });
    ['A', 'Question 2. Which color is named?', 'A. Seven', 'B. Blue', 'Answer: B'].forEach((s, i) =>
      page.drawText(s, { x: 20, y: 380 - i * 45, font, size: 14 }),
    );
    const file = path.join(directory, 'mixed.pdf');
    await writeFile(file, await pdf.save());
    const result = extractOffline(await parseDocument(file));
    assert.equal(result.questions.length, 2);
    assert.match(result.questions[0].text, /even/);
    assert.match(result.questions[1].text, /color/);
    assert.deepEqual(result.questions.map(correctAnswers), [[0], [1]]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('v1 library migration keeps numeric answers, encrypted keys and an immutable backup; v2 retains multi-answer drafts', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'n2q-migrate-'));
  try {
    const deck = deckSchema.parse(demoDeck()),
      q = deck.questions[0];
    deck.session = {
      mode: 'practice',
      questionIds: [q.id],
      answers: { [q.id]: q.answerIndex },
      index: 0,
      submitted: false,
    };
    const original = JSON.stringify({
      version: 1,
      decks: [deck],
      settings: { model: 'gemini-flash-latest' },
      keys: [{ id: 'old', encrypted: 'ciphertext', label: 'Old', project: '', status: 'ready' }],
      job: null,
    });
    await writeFile(path.join(directory, 'library.json'), original);
    const store = new Store(directory);
    await store.load();
    assert.equal(await readFile(path.join(directory, 'library.v1.backup.json'), 'utf8'), original);
    assert.equal(store.data.decks[0].session?.answers[q.id], q.answerIndex);
    q.answerIndex = 0;
    q.answerIndexes = [0, 2];
    q.selectionMode = 'multiple';
    deck.session = {
      mode: 'practice',
      questionIds: [q.id],
      answers: {},
      drafts: { [q.id]: [2] },
      index: 0,
      submitted: false,
    };
    store.data.decks = [deckSchema.parse(deck)];
    await store.save();
    const reload = new Store(directory);
    await reload.load();
    assert.deepEqual(reload.data.decks[0].session?.drafts?.[q.id], [2]);
    assert.deepEqual(correctAnswers(reload.data.decks[0].questions[0]), [0, 2]);
    assert.equal(reload.data.keys[0].encrypted, 'ciphertext');
    assert.equal(await readFile(path.join(directory, 'library.v1.backup.json'), 'utf8'), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
