import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractOffline } from '../electron/offline-quiz';
import { pdfText } from '../electron/pdf-text';
import { questionSchema, type DocumentData } from '../shared/model';
import type { TextContent, PDFOperatorList } from 'pdfjs-dist/types/src/display/api.js';

const document = (...pages: string[]): DocumentData => ({
  id: 'formats',
  fileName: 'fixture.txt',
  characters: pages.join('').length,
  warnings: [],
  units: pages.map((text, i) => ({ label: `Trang ${i + 1}`, text })),
});

test('fifty numeric Japanese-style questions retain sections, duplicates and a multi-column answer key', () => {
  const pages = Array.from({ length: 5 }, (_, page) =>
    [
      `問題 ${page + 1} 指示を読んでください。`,
      `Dạng ${page + 1}: Hướng dẫn phần ${page + 1}`,
      ...Array.from({ length: 10 }, (_, i) => {
        const n = page * 10 + i + 1;
        return `問 ${n} 練習の質問 ${n}？\n1. いち ${n}\n2. に ${n}\n3. ${n === 11 ? 'いち' : 'さん'} ${n}\n4. よん ${n}`;
      }),
      `Quiz footer · Page ${page + 1} of 6`,
    ].join('\n'),
  );
  pages.push(
    '解答一覧（Bảng Tổng Hợp Đáp Án — 50 Câu）\n' +
      Array.from({ length: 10 }, (_, row) =>
        Array.from({ length: 5 }, (_, col) => {
          const n = col * 10 + row + 1;
          return `問 ${n} ${(n % 4) + 1}`;
        }).join(' '),
      ).join('\n'),
  );
  const result = extractOffline({ ...document(...pages), fileName: 'Bài tập (50 Câu).pdf' });
  assert.equal(result.questions.length, 50);
  assert.equal(result.report.detected, 50);
  assert.equal(result.report.expected, 50);
  assert.deepEqual(result.report.skipped, []);
  assert.deepEqual(result.report.duplicateOptions, ['11']);
  result.questions.forEach((q, i) => {
    assert.equal(q.text, `練習の質問 ${i + 1}？`);
    assert.equal(q.answerIndex, (i + 1) % 4);
    assert.match(q.context!, new RegExp(`Hướng dẫn phần ${Math.floor(i / 10) + 1}`));
    assert.ok(q.options.every((o) => !/Page|問題|解答|Dạng/.test(o)));
    assert.doesNotThrow(() => questionSchema.parse(q));
  });
});

test('full-width digits, lowercase and parenthesized letters, and circled numeric options', () => {
  const result = extractOffline(
    document(
      'Ｃâu １： Chọn chữ?\n(a) táo (b) cam (c) lê (d) nho\nĐáp án: b\n' +
        'Question 2: Chọn số?\n① Một ② Hai ③ Ba ④ Bốn\nAnswer: ③\n' +
        '問３ 次は？\n１． ひとつ ２． ふたつ ３． みっつ ４． よっつ\n正解：４',
    ),
  );
  assert.equal(result.questions.length, 3);
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [1, 2, 3],
  );
});

test('bare question numbering is distinguished from numeric options and continues across pages', () => {
  const result = extractOffline(
    document(
      'Phần I: Chọn đáp án\n1. Một cộng hai?\n1. Một\n2. Hai',
      '3. Ba\n4. Bốn\nAnswer: 3\n2. Hai cộng hai?\n(1) Ba (2) Bốn (3) Năm (4) Sáu\nAnswer: 2',
    ),
  );
  assert.equal(result.questions.length, 2);
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [2, 1],
  );
  assert.match(result.questions[0].sourceLabel, /Trang 1.*Trang 2/);
});

test('missing/conflicting answers stay blank, incomplete questions are named and expected counts reported', () => {
  const result = extractOffline({
    ...document(
      'Câu 1. Chọn?\nA. Một B. Hai C. Ba D. Bốn\nĐáp án: A\n' +
        'Câu 2. Chọn tiếp?\nA. Một B. Hai C. Ba D. Bốn\n' +
        'Câu 3. Thiếu lựa chọn?\nA. Một\nB. Hai\nBẢNG ĐÁP ÁN\n1. B',
    ),
    fileName: 'Bài kiểm tra (3 câu).txt',
  });
  assert.equal(result.questions.length, 2);
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [null, null],
  );
  assert.match(result.questions[0].explanation, /không thống nhất/);
  assert.equal(result.report.skipped[0].number, '3');
  assert.equal(result.report.expected, 3);
  const empty = extractOffline(document('Bài học chỉ có lý thuyết và không có lựa chọn.'));
  assert.equal(empty.questions.length, 0);
  assert.match(empty.warnings.join(' '), /Đã đọc được văn bản/);
});

test('an inline answer key is not mistaken for the last question’s individual answer', () => {
  const result = extractOffline(
    document(
      'Câu 1. Chọn?\nA. Một B. Hai C. Ba D. Bốn\nCâu 2. Chọn tiếp?\nA. Đỏ B. Cam C. Vàng D. Lục\nĐÁP ÁN: 1.B 2.D',
    ),
  );
  assert.deepEqual(
    result.questions.map((q) => q.answerIndex),
    [1, 3],
  );
  assert.deepEqual(result.questions[1].options, ['Đỏ', 'Cam', 'Vàng', 'Lục']);
});

test('PDF short underlines retain Japanese target words after coordinate transforms; broad rules are ignored', () => {
  const content = {
    items: [
      {
        str: 'あいう えお かき',
        dir: 'ltr',
        width: 75,
        height: 10,
        transform: [10, 0, 0, 10, 10, 50],
        hasEOL: true,
      },
    ],
  } as TextContent;
  const ops = { save: 1, restore: 2, transform: 3, constructPath: 4 };
  const operators = {
    fnArray: [1, 3, 4, 2, 4],
    argsArray: [
      null,
      [2, 0, 0, -2, 10, 60],
      [22, [new Float32Array(13)], new Float32Array([16.25, 5.75, 26.25, 6.25])],
      null,
      [22, [new Float32Array(13)], new Float32Array([0, 47, 500, 48])],
    ],
  } as PDFOperatorList;
  assert.equal(pdfText(content, operators, ops).text, 'あいう 【えお】 かき');
  assert.equal(
    pdfText(content, { fnArray: [], argsArray: [] } as unknown as PDFOperatorList, ops).text,
    'あいう えお かき',
  );
});
