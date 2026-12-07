import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { readOffice } from '../electron/office-layout';
import { parseDocument } from '../electron/parsers';
import { extractOffline } from '../electron/offline-quiz';
import { readingOrder, type LayoutLine } from '../electron/layout';
import { questionSchema, type DocumentData } from '../shared/model';

const question = 'Question 1. Which number is even?\nA. One\nB. Two\nC. Three\nD. Five';
const doc = (text: string): DocumentData => ({
  id: 'fixture',
  fileName: 'fixture.txt',
  units: [{ label: 'Trang 1', text }],
  warnings: [],
  characters: text.length,
});
function word(image: Buffer) {
  const zip = new AdmZip();
  zip.addFile(
    'word/_rels/document.xml.rels',
    Buffer.from(
      '<Relationships><Relationship Id="rId1" Target="media/question.png"/></Relationships>',
    ),
  );
  const picture = '<w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>';
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<w:document><w:body>${picture}<w:p><w:r><w:t>Answer: B</w:t></w:r></w:p>${picture}<w:p><w:r><w:t>Answer: D</w:t></w:r></w:p></w:body></w:document>`,
    ),
  );
  zip.addFile('word/media/question.png', image);
  return zip;
}
function slide(image: Buffer) {
  const zip = new AdmZip();
  zip.addFile(
    'ppt/slides/_rels/slide1.xml.rels',
    Buffer.from(
      '<Relationships><Relationship Id="img" Target="../media/question.png"/></Relationships>',
    ),
  );
  const box = (x: number, y: number, w: number, h: number) =>
    `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
  const caption = (x: number, answer: string) =>
    `<p:sp><p:spPr>${box(x, 400, 200, 30)}</p:spPr><p:txBody><a:p><a:r><a:t>Answer: ${answer}</a:t></a:r></a:p></p:txBody></p:sp>`;
  const picture = (x: number) =>
    `<p:pic><p:blipFill><a:blip r:embed="img"/></p:blipFill><p:spPr>${box(x, 50, 200, 300)}</p:spPr></p:pic>`;
  // Both captions occur first in XML: sorting by drawing/XML order is incorrect.
  zip.addFile(
    'ppt/slides/slide1.xml',
    Buffer.from(
      `<p:sld><p:spTree>${caption(320, 'D')}${caption(20, 'B')}${picture(320)}${picture(20)}</p:spTree></p:sld>`,
    ),
  );
  zip.addFile('ppt/media/question.png', image);
  return zip;
}

test('Word image anchors and PowerPoint columns keep outside captions with the right picture; OCR caches preserve repeated occurrences', async () => {
  for (const [ext, zip] of [
    ['.docx', word(Buffer.from('fixture'))],
    ['.pptx', slide(Buffer.from('fixture'))],
  ] as const) {
    let calls = 0;
    const warnings: string[] = [];
    const units = await readOffice(
      zip,
      ext,
      async () => {
        calls++;
        return { text: question, confidence: 95 };
      },
      warnings,
    );
    assert.equal(calls, 1, 'same image OCR is cached but its occurrences are retained');
    const result = extractOffline({ ...doc(''), units });
    assert.equal(result.questions.length, 2);
    assert.deepEqual(
      result.questions.map((q) => q.answerIndex),
      [1, 3],
    );
    assert.ok(result.questions.every((q) => q.answerEvidence?.kind === 'inline'));
    assert.match(result.questions[0].answerEvidence!.text, /Answer: B/);
    assert.match(result.questions[1].answerEvidence!.text, /Answer: D/);
  }
});

test('reading order separates question columns without treating horizontal A/B/C/D choices as question columns', () => {
  const line = (text: string, x: number, y: number, width = 180): LayoutLine => ({
    text,
    x,
    y,
    width,
    height: 15,
  });
  const ordered = readingOrder([
    line('Question 2. Right?', 300, 50),
    line('Question 1. Left?', 20, 50),
    line('Answer: D', 300, 200),
    line('Answer: B', 20, 200),
  ]);
  assert.deepEqual(
    ordered.map((l) => l.text),
    ['Question 1. Left?', 'Answer: B', 'Question 2. Right?', 'Answer: D'],
  );
  const single = readingOrder([
    line('C. Three', 300, 80, 80),
    line('A. One', 20, 80, 80),
    line('Question 1. Choose?', 20, 50),
    line('D. Four', 440, 80, 80),
    line('B. Two', 160, 80, 80),
  ]);
  assert.deepEqual(
    single.map((l) => l.text),
    ['Question 1. Choose?', 'A. One', 'B. Two', 'C. Three', 'D. Four'],
  );
});

test('a Word comment anchored to a picture supplies its original answer once', async () => {
  const zip = word(Buffer.from('fixture'));
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      '<w:document><w:body><w:p><w:commentRangeStart w:id="7"/><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r><w:commentRangeEnd w:id="7"/><w:r><w:commentReference w:id="7"/></w:r></w:p></w:body></w:document>',
    ),
  );
  zip.addFile(
    'word/comments.xml',
    Buffer.from(
      '<w:comments><w:comment w:id="7"><w:p><w:r><w:t>Answer: B</w:t></w:r></w:p></w:comment></w:comments>',
    ),
  );
  const units = await readOffice(
    zip,
    '.docx',
    async () => ({ text: question, confidence: 95 }),
    [],
  );
  const result = extractOffline({ ...doc(''), units });
  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].answerIndex, 1);
  assert.match(result.questions[0].answerEvidence!.label, /Chú thích Word 7/);
  assert.equal(units.filter((u) => u.frame?.caption.includes('Answer: B')).length, 1);
});

test('Word alternate image representations are read once and absolute package relationship paths resolve', async () => {
  const zip = word(Buffer.from('fixture'));
  zip.addFile(
    'word/_rels/document.xml.rels',
    Buffer.from(
      '<Relationships><Relationship Id="rId1" Target="/word/media/question.png"/></Relationships>',
    ),
  );
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      '<w:document><w:body><w:p><mc:AlternateContent><mc:Choice><a:blip r:embed="rId1"/></mc:Choice><mc:Fallback><v:imagedata r:id="rId1"/></mc:Fallback></mc:AlternateContent></w:p><w:p><w:r><w:t>Answer: B</w:t></w:r></w:p></w:body></w:document>',
    ),
  );
  const units = await readOffice(
    zip,
    '.docx',
    async () => ({ text: question, confidence: 95 }),
    [],
  );
  assert.deepEqual(
    extractOffline({ ...doc(''), units }).questions.map((q) => q.answerIndex),
    [1],
  );
});

test('Word table cells retain row associations in answer keys', async () => {
  const zip = new AdmZip();
  const paragraphs = question
    .split('\n')
    .map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`)
    .join('');
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<w:document><w:body>${paragraphs}<w:p><w:r><w:t>BẢNG ĐÁP ÁN</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`,
    ),
  );
  const units = await readOffice(
    zip,
    '.docx',
    async () => {
      throw Error('No images');
    },
    [],
  );
  assert.equal(extractOffline({ ...doc(''), units }).questions[0].answerIndex, 1);
});

test('multiple section answer keys and repeated question numbers do not consume the rest of the exam', () => {
  const result = extractOffline(
    doc(
      `Phần 1: Số học\n${question}\nBẢNG ĐÁP ÁN\n1. B\nPhần 2: Khác\n${question}\nBẢNG ĐÁP ÁN\n1. D`,
    ),
  );
  assert.equal(result.questions.length, 2);
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [1, 3],
  );
});

test('unnumbered questions use option structure and are flagged for scope review; conflicting/low-confidence OCR answers stay blank', () => {
  const result = extractOffline(
    doc(
      'Which number is even?\nA. One B. Two C. Three D. Five\nAnswer: B\nChoose a fruit.\nA. Tree B. Chair C. Apple D. Desk\nAnswer: C',
    ),
  );
  assert.equal(result.questions.length, 2);
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [1, 2],
  );
  assert.ok(result.questions.every((q) => q.importWarnings?.length));
  const conflict = extractOffline(doc(question + '\nAnswer: B\nAnswer: D'));
  assert.equal(conflict.questions[0].answerIndex, null);
  const uncertain = extractOffline({
    ...doc(question + '\nAnswer: B'),
    units: [{ label: 'Ảnh khó đọc', text: question + '\nAnswer: B', confidence: 40 }],
  });
  assert.equal(uncertain.questions[0].answerIndex, null);
  assert.ok(uncertain.questions[0].importWarnings?.length);
});

test('real offline OCR imports a Word picture with external answers and a hybrid PDF with more than eighty native characters', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'note2quiz-layout-'));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('Network is forbidden in offline layout test');
  };
  try {
    const canvas = createCanvas(1400, 550);
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, 1400, 550);
    context.fillStyle = 'black';
    context.font = '32px Arial';
    question.split('\n').forEach((t, i) => context.fillText(t, 40, 70 + i * 90));
    const image = canvas.toBuffer('image/png');
    const wordPath = path.join(dir, 'picture.docx');
    await writeFile(wordPath, word(image).toBuffer());
    const wordQuiz = extractOffline(await parseDocument(wordPath));
    assert.equal(wordQuiz.questions.length, 2);
    assert.deepEqual(
      wordQuiz.questions.map((q) => q.answerIndex),
      [1, 3],
    );
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([700, 800]);
    page.drawText(
      'This document has native text, a raster question and an answer caption below the picture.',
      { x: 20, y: 760, size: 12, font },
    );
    page.drawImage(await pdf.embedPng(image), { x: 20, y: 340, width: 660, height: 260 });
    page.drawText('Answer: B', { x: 40, y: 300, size: 18, font });
    const file = path.join(dir, 'hybrid.pdf');
    await writeFile(file, await pdf.save());
    const imported = await parseDocument(file);
    assert.ok(imported.units.some((u) => u.label.includes('OCR')));
    const quiz = extractOffline(imported);
    assert.equal(quiz.questions.length, 1);
    assert.equal(quiz.questions[0].answerIndex, 1);
    const columns = await PDFDocument.create();
    const colFont = await columns.embedFont(StandardFonts.Helvetica);
    const colPage = columns.addPage([700, 800]);
    for (let i = 0; i < 2; i++)
      [
        'Question ' + (i + 1) + '. Choose a number?',
        'A. One',
        'B. Two',
        'C. Three',
        'D. Five',
        'Answer: ' + (i ? 'D' : 'B'),
      ].forEach((t, line) =>
        colPage.drawText(t, { x: 30 + i * 330, y: 700 - line * 50, size: 14, font: colFont }),
      );
    const columnPath = path.join(dir, 'columns.pdf');
    await writeFile(columnPath, await columns.save());
    assert.deepEqual(
      extractOffline(await parseDocument(columnPath)).questions.map((q) => q.answerIndex),
      [1, 3],
    );
  } finally {
    globalThis.fetch = originalFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test('bundled Japanese OCR reads a raster question without a network or API key', async () => {
  const { LocalOCR } = await import('../electron/ocr');
  // A fixed raster fixture avoids depending on installed CJK fonts on CI/user machines.
  const image = await readFile(new URL('./fixtures/japanese-question.png', import.meta.url));
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw Error('No network allowed');
  };
  const ocr = new LocalOCR();
  try {
    const result = await ocr.recognize(image, 'Japanese fixture');
    assert.match(result.text, /東京/);
    assert.match(result.text, /大阪/);
    const quiz = extractOffline(doc(result.text));
    assert.equal(quiz.questions.length, 1);
    assert.equal(quiz.questions[0].answerIndex, 0);
  } finally {
    await ocr.close();
    globalThis.fetch = original;
  }
});

test('offline questions support two to eight choices, retain numeric options and validate answer positions', () => {
  const result = extractOffline(
    doc(
      'Question 1. True or false?\nA. True B. False\nAnswer: B\nQuestion 2. Choose a number.\n1. First\n2. Second\n3. Third\n4. Fourth\n5. Fifth\nAnswer: 5\nQuestion 3. Choose an example.\nA. Trees B. Grass C. Water D. e.g. apples E. Stones\nAnswer: E',
    ),
  );
  assert.deepEqual(
    result.questions.map((q) => q.options.length),
    [2, 5, 5],
  );
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [1, 4, 4],
  );
  assert.equal(result.questions[2].options[3], 'e.g. apples');
  assert.ok(result.questions[0].importWarnings?.length);
  result.questions.forEach((q) => assert.doesNotThrow(() => questionSchema.parse(q)));
  assert.equal(questionSchema.safeParse({ ...result.questions[0], answerIndex: 4 }).success, false);
  const invalid = extractOffline(doc('Question 1. Choose?\nA. One B. Two\nAnswer: D'));
  assert.equal(invalid.questions[0].answerIndex, null);
});

test('multi-answer questions retain the entire original answer set', () => {
  for (const suffix of ['\nAnswer: A, C', '\nAnswer: A and C', '\nBẢNG ĐÁP ÁN\n1. A,C']) {
    const quiz = extractOffline(doc(question + suffix));
    assert.equal(quiz.questions.length, 1);
    assert.deepEqual(quiz.questions[0].answerIndexes, [0, 2]);
    assert.equal(quiz.questions[0].selectionMode, 'multiple');
  }
  const normal = extractOffline(
    doc(
      question +
        '\n' +
        question.replace('Question 1.', 'Question 2.') +
        '\nBẢNG ĐÁP ÁN\n1. B, 2. D',
    ),
  );
  assert.deepEqual(
    normal.questions.map((q) => q.answerIndex),
    [1, 3],
  );
});
