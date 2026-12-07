import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import AdmZip from 'adm-zip';
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';
import { parseApiKeys, prepareKeyImport, MAX_KEYS } from '../shared/api-keys';
import { extractOffline } from '../electron/offline-quiz';
import { parseDocument } from '../electron/parsers';
import type { DocumentData } from '../shared/model';

const fakeKey = (i: number) => 'AQ.' + `synthetic-test-${i}-`.padEnd(50, 'x');
test('paste a bracketed comma-separated list of twelve AQ keys, JSON or multiple lines', () => {
  const keys = Array.from({ length: 12 }, (_, i) => fakeKey(i));
  for (const input of [
    `[${keys.join(',')}]`,
    JSON.stringify(keys),
    keys.join('\r\n'),
    keys.join('; '),
  ]) {
    const parsed = parseApiKeys(input);
    assert.deepEqual(parsed.keys, keys);
    assert.equal(parsed.invalidPositions.length, 0);
    assert.equal(parsed.total, 12);
  }
  assert.equal(parseApiKeys('AIza' + 'x'.repeat(35)).keys.length, 1);
});
test('deduplicate within and across pastes before the fifty-key limit; never echo secrets in errors', () => {
  const existing = Array.from({ length: MAX_KEYS }, (_, i) => fakeKey(i));
  assert.deepEqual(prepareKeyImport(`[${existing[0]},${existing[1]},${existing[0]}]`, existing), {
    keys: [],
    duplicates: 3,
  });
  assert.throws(() => prepareKeyImport(fakeKey(500), existing), /Tối đa 50/);
  const bad = 'private-unknown-secret';
  assert.equal(parseApiKeys(`[${fakeKey(0)},${bad}]`).invalidPositions[0], 2);
  try {
    prepareKeyImport(`[${fakeKey(0)},${bad}]`, []);
    assert.fail('Expected rejection');
  } catch (error) {
    assert.ok(!(error as Error).message.includes(bad));
  }
});
function document(units: DocumentData['units']): DocumentData {
  return {
    id: 'test',
    fileName: 'lesson.txt',
    units,
    characters: units.reduce((n, u) => n + u.text.length, 0),
    warnings: [],
  };
}
test('offline extraction handles inline options, page breaks and original answers without guessing', () => {
  const result = extractOffline(
    document([
      {
        label: 'Trang 1',
        text: 'Câu 1. Một cộng một bằng?\nA. Một B. Hai C. Ba D. Bốn\nĐáp án: B\nCâu 2. Chọn số chẵn.\nA. Một\nB. Ba',
      },
      { label: 'Trang 2', text: 'C. Bốn\nD. Năm' },
    ]),
  );
  assert.equal(result.questions.length, 2);
  assert.equal(result.questions[0].answerIndex, 1);
  assert.equal(result.questions[1].answerIndex, null);
  assert.match(result.questions[1].sourceLabel, /Trang 1.*Trang 2/);
});
test('offline extraction reads a separate answer table and skips incomplete questions', () => {
  const result = extractOffline(
    document([
      {
        label: 'Văn bản',
        text: '1. Câu có bốn lựa chọn?\nA. A1\nB. B1\nC. C1\nD. D1\n2. Câu thiếu lựa chọn?\nA. A2\nB. B2\nBẢNG ĐÁP ÁN\n1. C 2. A',
      },
    ]),
  );
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].answerIndex, 2);
  assert.match(result.warnings[0], /Bỏ qua/);
});
test('real local OCR reads an image-only PDF and an embedded Word image with no network', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'note2quiz-ocr-'));
  try {
    const canvas = createCanvas(1400, 600);
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, 1400, 600);
    context.fillStyle = 'black';
    context.font = '30px Arial';
    [
      'Question 1. Which gas is produced by photosynthesis?',
      'A. Oxygen',
      'B. Nitrogen',
      'C. Helium',
      'D. Neon',
      'Answer: A',
    ].forEach((line, i) => context.fillText(line, 40, 65 + i * 70));
    const image = canvas.toBuffer('image/png');
    const pdf = await PDFDocument.create();
    const embedded = await pdf.embedPng(image);
    pdf.addPage([700, 300]).drawImage(embedded, { x: 0, y: 0, width: 700, height: 300 });
    const pdfPath = path.join(dir, 'scan.pdf');
    await writeFile(pdfPath, await pdf.save());
    const messages: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('Network is forbidden in OCR test');
    };
    try {
      const read = await parseDocument(pdfPath, { onProgress: (m) => messages.push(m) });
      assert.match(read.units[0].text, /Oxygen/i);
      assert.match(read.units[0].label, /OCR/);
      assert.ok(messages.some((m) => m.includes('OCR')));
      const quiz = extractOffline(read);
      assert.equal(quiz.questions.length, 1);
      assert.equal(quiz.questions[0].answerIndex, 0);
      const zip = new AdmZip();
      zip.addFile(
        '[Content_Types].xml',
        Buffer.from(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        ),
      );
      zip.addFile(
        '_rels/.rels',
        Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        ),
      );
      zip.addFile(
        'word/document.xml',
        Buffer.from(
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>',
        ),
      );
      zip.addFile('word/media/image1.png', image);
      const docxPath = path.join(dir, 'image.docx');
      await writeFile(docxPath, zip.toBuffer());
      const word = await parseDocument(docxPath);
      assert.match(word.units[0].label, /Word.*OCR/);
      assert.match(word.units[0].text, /Oxygen/i);
      const slides = new AdmZip();
      slides.addFile('ppt/media/image1.png', image);
      const slidesPath = path.join(dir, 'images.pptx');
      await writeFile(slidesPath, slides.toBuffer());
      const presentation = await parseDocument(slidesPath);
      assert.match(presentation.units[0].label, /PowerPoint.*OCR/);
      assert.match(presentation.units[0].text, /Oxygen/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
    const abort = new AbortController();
    abort.abort();
    await assert.rejects(() => parseDocument(pdfPath, { signal: abort.signal }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('repeated question numbers do not silently inherit an ambiguous answer-table entry', () => {
  const block = 'Câu 1. Chọn đáp án?\nA. Một\nB. Hai\nC. Ba\nD. Bốn';
  const result = extractOffline(
    document([
      { label: 'Phần I', text: block },
      { label: 'Phần II', text: block + '\nBẢNG ĐÁP ÁN\n1. B' },
    ]),
  );
  assert.equal(result.questions.length, 2);
  assert.ok(result.questions.every((q) => q.answerIndex === null));
});
