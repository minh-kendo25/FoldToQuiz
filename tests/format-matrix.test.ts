import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import { parseDocument } from '../electron/parsers';
import { extractOffline } from '../electron/offline-quiz';
import { allocateChunks, splitSources } from '../shared/request-plan';
import { Gemini } from '../electron/gemini';
const lines = ['Question 1. Which value is even?', 'A. One', 'B. Two', 'C. Three', 'D. Five'];
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
async function fixture(ext: string, style: string, tail: string[]) {
  const all = [...lines, ...tail];
  if (ext === 'txt') return Buffer.from(all.join('\n'));
  if (ext === 'docx' || ext === 'pptx') {
    const zip = new AdmZip();
    const red = style === 'red',
      bold = style === 'bold' || style === 'all-bold';
    const runs = all
      .map((s, i) => {
        const marked = i === 2 || style === 'all-bold';
        return ext === 'docx'
          ? `<w:p><w:r>${marked ? `<w:rPr>${red ? '<w:color w:val="FF0000"/>' : ''}${bold ? '<w:b/>' : ''}</w:rPr>` : ''}<w:t>${esc(s)}</w:t></w:r></w:p>`
          : `<a:p><a:r><a:rPr${marked && bold ? ' b="1"' : ''}>${marked && red ? '<a:solidFill><a:srgbClr val="FF0000"/></a:solidFill>' : ''}</a:rPr><a:t>${esc(s)}</a:t></a:r></a:p>`;
      })
      .join('');
    zip.addFile(
      ext === 'docx' ? 'word/document.xml' : 'ppt/slides/slide1.xml',
      Buffer.from(
        ext === 'docx'
          ? `<w:document><w:body>${runs}</w:body></w:document>`
          : `<p:sld><p:spTree><p:sp><p:txBody>${runs}</p:txBody></p:sp></p:spTree></p:sld>`,
      ),
    );
    return zip.toBuffer();
  }
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([600, 700]);
  if (ext === 'scan') {
    const c = createCanvas(1200, 1400),
      ctx = c.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 1200, 1400);
    ctx.font = '30px Arial';
    all.forEach((s, i) => {
      ctx.fillStyle = style === 'red' && i === 2 ? '#e00000' : 'black';
      ctx.fillText(s, 50, 90 + i * 90);
    });
    page.drawImage(await pdf.embedPng(c.toBuffer('image/png')), {
      x: 0,
      y: 0,
      width: 600,
      height: 700,
    });
  } else {
    const font = await pdf.embedFont(StandardFonts.Helvetica),
      bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    all.forEach((s, i) =>
      page.drawText(s, {
        x: 30,
        y: 650 - i * 40,
        size: 16,
        font: (style === 'bold' && i === 2) || style === 'all-bold' ? bold : font,
        color: style === 'red' && i === 2 ? rgb(1, 0, 0) : rgb(0, 0, 0),
      }),
    );
  }
  return Buffer.from(await pdf.save());
}
for (const ext of ['txt', 'docx', 'pptx', 'pdf', 'scan'])
  for (const [name, tail, answer] of [
    ['inline', ['Answer: B'], 1],
    ['end-key', ['Answer key', '1 B'], 1],
    ['missing', [], null],
    ['conflict', ['Answer: A', 'Answer key', '1 B'], null],
  ] as const) {
    test(`${ext}: ${name} answers from a real file`, async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'n2q-matrix-'));
      try {
        const file = path.join(dir, 'fixture.' + (ext === 'scan' ? 'pdf' : ext));
        await writeFile(file, await fixture(ext, 'plain', [...tail]));
        const result = extractOffline(await parseDocument(file));
        assert.equal(result.questions.length, 1);
        assert.equal(result.questions[0].answerIndex, answer);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }
for (const ext of ['docx', 'pptx', 'pdf', 'scan'])
  for (const style of ext === 'scan' ? ['red'] : ['red', 'bold', 'all-bold'])
    test(`${ext}: ${style} is evidence to confirm, not an invented answer`, async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'n2q-style-'));
      try {
        const file = path.join(dir, 'fixture.' + (ext === 'scan' ? 'pdf' : ext));
        await writeFile(file, await fixture(ext, style, []));
        const doc = await parseDocument(file),
          r = extractOffline(doc);
        assert.equal(r.questions.length, 1);
        assert.equal(r.questions[0].answerIndex, null);
        assert.deepEqual(
          r.questions[0].proposedAnswerIndexes,
          style === 'all-bold' ? undefined : [1],
          JSON.stringify(doc.units),
        );
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
test('many short pages share one request; output and image limits bound requests', () => {
  const pages = Array.from({ length: 100 }, (_, i) => ({
    label: `Page ${i}`,
    text: 'A short section of source.\n',
  }));
  assert.equal(allocateChunks(splitSources(pages), 20).chunks.length, 1);
  const hundred = allocateChunks(splitSources(pages), 100);
  assert.equal(hundred.chunks.length, 5);
  assert.equal(
    hundred.counts.reduce((n, v) => n + v, 0),
    100,
  );
  const scans = Array.from({ length: 13 }, (_, i) => ({
    label: `Page ${i}`,
    text: '',
    frame: {
      id: String(i),
      label: `Page ${i}`,
      assetIds: [String(i).padStart(64, '0')],
      caption: '',
      captionLabel: '',
      warnings: [],
    },
  }));
  const planned = allocateChunks(splitSources(scans), 20);
  assert.equal(planned.chunks.length, 2);
  assert.ok(planned.chunks.every((c) => c.length <= 12));
});
test('Gemini receives a batched payload with inline image and no duplicated frame metadata', async () => {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.contents[0].parts[0].text, 'Ảnh nguồn: Page 1');
    assert.equal(payload.contents[0].parts[1].inlineData.mimeType, 'image/png');
    const sources = JSON.parse(payload.contents[0].parts[2].text).sources;
    assert.equal(sources.length, 10);
    assert.ok(sources.every((u: any) => !u.frame));
    return new Response(
      JSON.stringify({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"questions":[]}' }] } }],
      }),
    );
  };
  try {
    const client = new Gemini(
      () => [{ id: 'x', label: 'test', project: '', status: 'ready', encrypted: 'synthetic' }],
      async (k) => k,
      async () => {},
    );
    await client.generate(
      'model',
      Array.from({ length: 10 }, (_, i) => ({ label: `Page ${i}`, text: 'Test source' })),
      20,
      { title: 'Test', count: 20, difficulty: 'mixed', mode: 'extract' },
      new AbortController().signal,
      () => {},
      [],
      [{ label: 'Page 1', data: 'data:image/png;base64,AAAA' }],
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = old;
  }
});

for (const ext of ['docx', 'pptx'])
  test(ext + ': red answer inside an embedded picture', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'n2q-image-style-'));
    try {
      const canvas = createCanvas(1200, 700),
        ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1200, 700);
      ctx.font = '30px Arial';
      lines.forEach((s, i) => {
        ctx.fillStyle = i === 2 ? '#d00000' : 'black';
        ctx.fillText(s, 50, 80 + i * 90);
      });
      const zip = new AdmZip(),
        base = ext === 'docx' ? 'word/document.xml' : 'ppt/slides/slide1.xml',
        rel = ext === 'docx' ? 'word/_rels/document.xml.rels' : 'ppt/slides/_rels/slide1.xml.rels';
      zip.addFile(
        base,
        Buffer.from(
          ext === 'docx'
            ? '<w:document><w:body><w:p><w:r><w:drawing><a:blip r:embed="img"/></w:drawing></w:r></w:p></w:body></w:document>'
            : '<p:sld><p:spTree><p:pic><p:blipFill><a:blip r:embed="img"/></p:blipFill></p:pic></p:spTree></p:sld>',
        ),
      );
      zip.addFile(
        rel,
        Buffer.from(
          '<Relationships><Relationship Id="img" Target="' +
            (ext === 'docx' ? 'media/q.png' : '../media/q.png') +
            '"/></Relationships>',
        ),
      );
      zip.addFile((ext === 'docx' ? 'word' : 'ppt') + '/media/q.png', canvas.toBuffer('image/png'));
      const f = path.join(dir, 'fixture.' + ext);
      await writeFile(f, zip.toBuffer());
      const r = extractOffline(await parseDocument(f));
      assert.equal(r.questions[0].answerIndex, null);
      assert.deepEqual(r.questions[0].proposedAnswerIndexes, [1]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

test('numbered image question can use a separate final answer table', () => {
  const r = extractOffline({
    id: 'x',
    fileName: 'f.pdf',
    characters: 200,
    warnings: [],
    units: [
      {
        label: 'Image 1',
        text: lines.join('\n'),
        frame: {
          id: 'f',
          label: 'Image 1',
          assetIds: [],
          caption: '',
          captionLabel: '',
          warnings: [],
        },
      },
      { label: 'Page 2', text: 'Answer key\n1 B' },
    ],
  });
  assert.equal(r.questions.length, 1);
  assert.equal(r.questions[0].answerIndex, 1);
  assert.equal(r.questions[0].answerEvidence?.kind, 'table');
});

test('formatting never leaks between questions with repeated option text', () => {
  const text = 'Question 1. First?\nA. Yes\nB. No\nQuestion 2. Second?\nA. Yes\nB. No';
  const r = extractOffline({
    id: 'x',
    fileName: 'f.docx',
    characters: text.length,
    warnings: [],
    units: [{ label: 'Word', text, emphasis: [{ text: 'B. No', kind: 'bold' }] }],
  });
  assert.equal(r.questions.length, 2);
  assert.ok(r.questions.every((q) => q.answerIndex === null && !q.proposedAnswerIndexes));
});

for (const [stem, key, expected] of [
  ['Who answered?', 'Answer is B', [1]],
  ['Which value?', 'Correct answers: B', [1]],
  ['Select two answers', 'Answers: BD', [1, 3]],
] as const)
  test('inline answer wording: ' + key, () => {
    const text = ['Question 1. ' + stem, ...lines.slice(1), key].join('\n');
    const r = extractOffline({
      id: 'x',
      fileName: 'f.txt',
      characters: text.length,
      warnings: [],
      units: [{ label: 'text', text }],
    });
    assert.equal(r.questions.length, 1);
    assert.deepEqual(r.questions[0].answerIndexes ?? [r.questions[0].answerIndex], [...expected]);
  });
