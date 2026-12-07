import { randomUUID } from 'node:crypto';
import type { DocumentData, OfflineImport, OfflineQuestion } from '../shared/model.js';

// Parse structure and original answers only. Never infer correctness from option content.
const ascii = (text: string) =>
  text.replace(/[Ａ-Ｚａ-ｚ０-９．：（）]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const explicit =
  /^\s*(?:câu(?:\s+hỏi)?|question|q\s*[.:]?|問(?!題))\s*(\d{1,4})\s*[.:)\-]?\s*(.*)$/iu;
const bare = /^\s*(\d{1,4})\s*[.)]\s*(\S.*)$/u;
const section = /^\s*(?:phần|part|section|dạng|問題)\s*(?:\d+|[IVX]+)\b/iu;
const tableHeading =
  /^\s*(?:解答(?:一覧)?|答え(?:一覧)?|answer\s*key|answers\s*$|(?:bảng\s+)?(?:tổng\s+hợp\s+)?đáp\s*án)(?:\s|[(:：—–-]|$)/iu;
const localAnswer =
  /(?:đáp\s*án(?:\s*đúng)?|answer|正解|答え)\s*[:：=\-]\s*([A-Ha-h1-8①②③④⑤⑥⑦⑧])(?:\b|(?=[\s。.,;]|$))/iu;
const tablePair =
  /(?:^|[\s:：,;|])(?:(?:câu|question|問)\s*)?(\d{1,4})\s*[.\-:)]?\s*([A-Ha-h1-8①②③④⑤⑥⑦⑧])(?=$|[\s,;|])/giu;
const answerIndex = (s: string) => {
  const c = s.toUpperCase();
  return /^[A-H]$/.test(c)
    ? c.charCodeAt(0) - 65
    : /^[1-8]$/.test(c)
      ? Number(c) - 1
      : '①②③④⑤⑥⑦⑧'.indexOf(c);
};
const extraAnswer = (text: string, end: number) =>
  text
    .slice(end)
    .match(/^\s*(?:[,;/&+–-]|\b(?:và|and)\b)\s*([A-Ha-h1-8①②③④⑤⑥⑦⑧])(?=$|[\s,;/&+–-])/iu)?.[1];
type Marker = { index: number; end: number; value: number; family: 'letter' | 'number' };
function markers(text: string): Marker[] {
  return [
    ...text.matchAll(
      /(?:^|\s)(?:\(([A-Ha-h1-8])\)|([A-Ha-h1-8])[.):：](?![a-z]\.)|([①②③④⑤⑥⑦⑧]))\s*/gu,
    ),
  ].map((m) => {
    const token = m[1] || m[2] || m[3];
    return {
      index: m.index,
      end: m.index + m[0].length,
      value: answerIndex(token),
      family: /^[A-Ha-h]$/.test(token) ? 'letter' : 'number',
    };
  });
}
function optionSequence(text: string): Marker[] | null {
  const all = markers(text);
  for (const family of ['letter', 'number'] as const) {
    const list = all.filter((m) => m.family === family);
    for (let i = 0; i <= list.length - 2; i++) {
      const sequence = list.slice(i);
      if (sequence.length <= 8 && sequence.every((m, j) => m.value === j)) return sequence;
    }
  }
  return null;
}

export function extractOffline(document: DocumentData): OfflineImport {
  const rows = document.units
    .flatMap((unit) =>
      unit.text.split(/\r?\n/).map((text) => ({
        text: ascii(text).trim(),
        label: unit.label,
        confidence: unit.confidence,
        scope: 0,
      })),
    )
    .filter(
      (row) =>
        row.text &&
        !/(?:\bPage\s+\d+\s+(?:of|\/)\s*\d+|^Trang\s+\d+\s*\/\s*\d+\s*$)/iu.test(row.text),
    );
  type Row = (typeof rows)[number];
  const bodyRows: Row[] = [];
  const answerTable = new Map<string, { value: number; row: Row; multiple?: boolean }[]>();
  let inTable = false;
  let scope = 0;
  for (const row of rows) {
    if (section.test(row.text)) {
      scope++;
      inTable = false;
    }
    row.scope = scope;
    const heading =
      tableHeading.test(row.text) &&
      (!localAnswer.test(row.text) || [...row.text.matchAll(tablePair)].length > 1);
    if (heading) inTable = true;
    else if (
      inTable &&
      explicit.test(row.text) &&
      /\p{L}/u.test(row.text.replace(explicit, '$2')) &&
      row.text.replace(tablePair, '').replace(/[\s,;|:：.()\-]/g, '')
    )
      inTable = false;
    if (inTable) {
      for (const match of row.text.matchAll(tablePair)) {
        const n = String(Number(match[1]));
        const values = answerTable.get(n) ?? [];
        const extra = extraAnswer(row.text, match.index + match[0].length);
        values.push({ value: answerIndex(match[2]), row, multiple: !!extra });
        answerTable.set(n, values);
      }
    } else bodyRows.push(row);
  }
  type Start = {
    index: number;
    end: number;
    number: string;
    heading: string;
    context: string;
    scope: number;
  };
  const starts: Start[] = [];
  const inferred = new Map<number, string>();
  for (let index = 1; index < bodyRows.length; index++) {
    const first = markers(bodyRows[index].text)[0];
    if (!first || first.value !== 0 || first.index !== 0) continue;
    let stem = index - 1;
    let hasNamedStem = false;
    for (let back = index - 1; back >= Math.max(0, index - 8); back--) {
      const t = bodyRows[back].text;
      if (explicit.test(t) || bare.test(t)) {
        hasNamedStem = true;
        break;
      }
      if (localAnswer.test(t) || markers(t).length || section.test(t)) break;
      stem = back;
    }
    if (
      hasNamedStem ||
      stem < 0 ||
      localAnswer.test(bodyRows[stem].text) ||
      markers(bodyRows[stem].text).length ||
      section.test(bodyRows[stem].text)
    )
      continue;
    inferred.set(stem, `auto-${inferred.size + 1}`);
  }
  let context = '';
  let sectionRows: string[] | null = null;
  for (const [index, row] of bodyRows.entries()) {
    if (section.test(row.text)) {
      if (starts.length && !sectionRows) starts[starts.length - 1].end = index;
      // A translated instruction immediately after a section title belongs to the same context.
      if (!sectionRows || !/^dạng/iu.test(row.text)) sectionRows = [];
      sectionRows.push(row.text);
      context = sectionRows.join('\n');
      continue;
    }
    const named = row.text.match(explicit);
    const numbered = row.text.match(bare);
    let match: RegExpMatchArray | string[] | null =
      named ?? (inferred.has(index) ? ['', inferred.get(index)!, row.text] : null);
    if (!match && numbered) {
      const previous = starts.at(-1);
      const previousBody = previous
        ? [previous.heading, ...bodyRows.slice(previous.index + 1, index).map((r) => r.text)].join(
            '\n',
          )
        : '';
      // Numeric options follow a stem; bare question numbers follow a completed option group.
      // Lettered incomplete questions can still be delimited by the next question number.
      if (
        sectionRows ||
        !previous ||
        (optionSequence(previousBody) &&
          Number(numbered[1]) !== optionSequence(previousBody)!.length + 1) ||
        markers(previousBody).some((m) => m.family === 'letter')
      )
        match = numbered;
    }
    if (match) {
      if (starts.length)
        starts[starts.length - 1].end = Math.min(starts[starts.length - 1].end, index);
      starts.push({
        index,
        end: bodyRows.length,
        number: inferred.has(index) ? match[1] : String(Number(match[1])),
        heading: match[2],
        context,
        scope: row.scope,
      });
      sectionRows = null;
    } else if (sectionRows) {
      sectionRows.push(row.text);
      context = sectionRows.join('\n').slice(0, 2000);
    }
  }
  const questions: OfflineQuestion[] = [];
  const origins: { number: string; question: OfflineQuestion; local: boolean; scope: number }[] =
    [];
  const skipped: OfflineImport['report']['skipped'] = [];
  const duplicateOptions: string[] = [];
  for (const start of starts) {
    const block = bodyRows.slice(start.index, start.end);
    const body = [start.heading, ...block.slice(1).map((r) => r.text)].join('\n');
    const localMatches = [...body.matchAll(new RegExp(localAnswer.source, 'giu'))];
    const local = localMatches[0];
    const explanationAt = body.search(
      /(?:^|\n)\s*(?:giải\s*thích|lời\s*giải|explanation|解説)\s*[:：]/iu,
    );
    const cuts = [local?.index ?? -1, explanationAt].filter((n) => n >= 0);
    const content = cuts.length ? body.slice(0, Math.min(...cuts)) : body;
    const optionsAt = optionSequence(content);
    if (!optionsAt) {
      skipped.push({
        number: start.number,
        reason: 'Chưa tách được nhóm 2–8 lựa chọn có nhãn liên tiếp.',
      });
      continue;
    }
    const stem = content.slice(0, optionsAt[0].index).trim();
    const options = optionsAt.map((m, j) =>
      content.slice(m.end, optionsAt[j + 1]?.index ?? content.length).trim(),
    );
    if (!stem || options.some((o) => !o)) {
      skipped.push({ number: start.number, reason: 'Nội dung câu hỏi hoặc lựa chọn đang trống.' });
      continue;
    }
    const allEntries = answerTable.get(start.number) ?? [];
    const ownEntries = allEntries.filter((e) => e.row.scope === start.scope);
    const repeated = starts.filter((s) => s.number === start.number).length > 1;
    const entries =
      repeated && ownEntries.length ? ownEntries : repeated && local ? [] : allEntries;
    if (
      localMatches.some((m) => extraAnswer(body, m.index + m[0].length)) ||
      entries.some((e) => e.multiple)
    ) {
      skipped.push({
        number: start.number,
        reason:
          'Nguồn ghi nhiều đáp án đúng. Chế độ hiện tại chấm một đáp án, nên chưa nhập câu này.',
      });
      continue;
    }
    const table = new Set(entries.map((e) => e.value));
    const tableValue = table.size === 1 ? [...table][0] : null;
    const localValues = new Set(localMatches.map((m) => answerIndex(m[1])));
    const localValue = localValues.size === 1 ? [...localValues][0] : null;
    const conflict =
      [...localValues, ...table].some((value) => value >= options.length) ||
      localValues.size > 1 ||
      (table.size > 0 && (table.size > 1 || (localValue !== null && tableValue !== localValue)));
    const answer = conflict ? null : (localValue ?? tableValue);
    const answerRow = local
      ? block.find((r) => new RegExp(localAnswer.source, 'iu').test(r.text))
      : entries[0]?.row;
    const confidence = Math.min(...block.map((r) => r.confidence ?? 100));
    const importWarnings =
      confidence < 65
        ? [
            'Chữ OCR trong câu này khó đọc; cần đối chiếu bản gốc. Điểm OCR không phải độ đúng của đáp án.',
          ]
        : [];
    if (start.number.startsWith('auto-'))
      importWarnings.push(
        'Câu không đánh số: ghép theo vị trí nội dung và nhóm lựa chọn. Hãy đối chiếu phạm vi câu.',
      );
    const uncertainAnswer = answerRow?.confidence !== undefined && answerRow.confidence < 65;
    if (uncertainAnswer)
      importWarnings.push('Đáp án nằm trong vùng OCR khó đọc; app để trống để tránh gán sai.');
    const duplicates =
      new Set(options.map((o) => o.replace(/\s+/g, ' ').toLocaleLowerCase())).size !==
      options.length;
    if (duplicates) duplicateOptions.push(start.number);
    const explanation = conflict
      ? 'Các đáp án trong tài liệu không thống nhất. Hãy đối chiếu và chọn đáp án.'
      : explanationAt >= 0
        ? body
            .slice(explanationAt)
            .replace(/^\s*(?:giải\s*thích|lời\s*giải|explanation|解説)\s*[:：]\s*/iu, '')
            .trim()
        : answer === null
          ? 'Chưa có đáp án gốc. Hãy chọn đáp án sau khi kiểm tra tài liệu.'
          : 'Đáp án được lấy từ tài liệu gốc; hãy kiểm tra lại trước khi học.';
    const question: OfflineQuestion = {
      id: randomUUID(),
      text: stem.slice(0, 5000),
      context: start.context.slice(0, 2000),
      options: options.map((o) => o.slice(0, 2000)),
      answerIndex: uncertainAnswer ? null : answer,
      importWarnings,
      answerEvidence:
        answer !== null && answerRow
          ? {
              kind: local ? 'inline' : 'table',
              label: answerRow.label.slice(0, 200),
              text: answerRow.text.slice(0, 500),
            }
          : undefined,
      explanation: explanation.slice(0, 8000),
      sourceLabel: [...new Set(block.map((r) => r.label))].join(' / ').slice(0, 200),
      sourceQuote: block
        .map((r) => r.text)
        .join('\n')
        .slice(0, 8000),
      needsReview: true,
    };
    questions.push(question);
    origins.push({ number: start.number, question, local: !!local, scope: start.scope });
  }
  for (const origin of origins) {
    const sameNumber = origins.filter((o) => o.number === origin.number);
    if (origin.local || sameNumber.length <= 1) continue;
    const entries = answerTable.get(origin.number) ?? [];
    const distinctScopes = new Set(sameNumber.map((o) => o.scope)).size === sameNumber.length;
    const scopedEntries = entries.filter((e) => e.row.scope === origin.scope);
    const eachHasOwnKey = sameNumber.every((o) => entries.some((e) => e.row.scope === o.scope));
    const values = new Set(scopedEntries.map((e) => e.value));
    if (
      distinctScopes &&
      eachHasOwnKey &&
      values.size === 1 &&
      [...values].every((value) => value < origin.question.options.length) &&
      scopedEntries.every((e) => (e.row.confidence ?? 100) >= 65)
    ) {
      origin.question.answerIndex = [...values][0];
      origin.question.answerEvidence = {
        kind: 'table',
        label: scopedEntries[0].row.label.slice(0, 200),
        text: scopedEntries[0].row.text.slice(0, 500),
      };
      origin.question.explanation = 'Đáp án từ bảng đáp án của cùng phần trong tài liệu.';
    } else {
      origin.question.answerIndex = null;
      origin.question.answerEvidence = undefined;
      origin.question.explanation =
        'Số câu bị lặp giữa các phần; không tự gán từ bảng đáp án. Hãy đối chiếu và chọn đáp án.';
    }
  }
  const counts = new Map<number, number>();
  for (const q of questions) counts.set(q.options.length, (counts.get(q.options.length) ?? 0) + 1);
  if (counts.size > 1) {
    const usual = [...counts].sort(
      (a, b) => b[1] - a[1] || Math.abs(a[0] - 4) - Math.abs(b[0] - 4),
    )[0][0];
    for (const q of questions)
      if (q.options.length !== usual)
        q.importWarnings?.push(
          `Câu có ${q.options.length} lựa chọn, khác mức phổ biến ${usual} lựa chọn trong đề. Kiểm tra có lựa chọn bị mất khi đọc hay không.`,
        );
  }
  const intro = ascii(
    document.fileName +
      '\n' +
      rows
        .slice(0, 8)
        .map((r) => r.text)
        .join('\n'),
  );
  const count = intro.match(
    /(?:số\s*lượng\s*[:：]?\s*|tổng\s*(?:số\s*)?)(\d{1,3})\s*câu|(?:\(|全\s*)(\d{1,3})\s*(?:câu|問)/iu,
  );
  const expected = count ? Number(count[1] || count[2]) : null;
  const warnings = [
    `Đã nhận ${Math.min(questions.length, 500)} câu.${skipped.length ? ` Bỏ qua ${skipped.length} câu chưa tách đầy đủ.` : ''}`,
  ];
  if (expected && expected !== questions.length)
    warnings.push(
      `Tài liệu ghi ${expected} câu nhưng mới nhận được ${questions.length} câu. Hãy kiểm tra phần còn thiếu.`,
    );
  if (duplicateOptions.length)
    warnings.push(
      `Câu ${duplicateOptions.join(', ')} có lựa chọn trùng nhau trong bản gốc. App giữ nguyên; hãy kiểm tra trước khi lưu.`,
    );
  if (questions.length > 500)
    warnings.push('Chỉ lấy 500 câu đầu. Hãy chia tài liệu nếu muốn nhập thêm.');
  if (!questions.length)
    warnings.push(
      'Đã đọc được văn bản nhưng chưa nhận ra cấu trúc câu hỏi và các lựa chọn. Bạn có thể dùng AI để xử lý bố cục khác hoặc xem văn bản đã đọc nếu tài liệu bị lỗi OCR.',
    );
  return {
    questions: questions.slice(0, 500),
    warnings,
    report: { detected: starts.length, skipped, expected, duplicateOptions },
  };
}
