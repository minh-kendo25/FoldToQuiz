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
  /(?:đáp\s*án(?:\s*đúng)?|answer|正解|答え)\s*[:：=\-]\s*([A-Da-d1-4①②③④])(?:\b|(?=[\s。.,;]|$))/iu;
const tablePair =
  /(?:^|[\s:：,;|])(?:(?:câu|question|問)\s*)?(\d{1,4})\s*[.\-:)]?\s*([A-Da-d1-4①②③④])(?=$|[\s,;|])/giu;
const answerIndex = (s: string) => {
  const c = s.toUpperCase();
  return /^[A-D]$/.test(c)
    ? c.charCodeAt(0) - 65
    : /^[1-4]$/.test(c)
      ? Number(c) - 1
      : '①②③④'.indexOf(c);
};
type Marker = { index: number; end: number; value: number; family: 'letter' | 'number' };
function markers(text: string): Marker[] {
  return [...text.matchAll(/(?:^|\s)(?:\(([A-Da-d1-4])\)|([A-Da-d1-4])[.):：]|([①②③④]))\s*/gu)].map(
    (m) => {
      const token = m[1] || m[2] || m[3];
      return {
        index: m.index,
        end: m.index + m[0].length,
        value: answerIndex(token),
        family: /^[A-Da-d]$/.test(token) ? 'letter' : 'number',
      };
    },
  );
}
function optionSequence(text: string): Marker[] | null {
  const all = markers(text);
  for (const family of ['letter', 'number'] as const) {
    const list = all.filter((m) => m.family === family);
    for (let i = 0; i <= list.length - 4; i++) {
      const four = list.slice(i, i + 4);
      if (four.every((m, j) => m.value === j) && list.length === i + 4) return four;
    }
  }
  return null;
}

export function extractOffline(document: DocumentData): OfflineImport {
  const rows = document.units
    .flatMap((unit) =>
      unit.text.split(/\r?\n/).map((text) => ({ text: ascii(text).trim(), label: unit.label })),
    )
    .filter(
      (row) =>
        row.text &&
        !/(?:\bPage\s+\d+\s+(?:of|\/)\s*\d+|^Trang\s+\d+\s*\/\s*\d+\s*$)/iu.test(row.text),
    );
  const tableAt = rows.findIndex(
    (r) =>
      tableHeading.test(r.text) &&
      (!localAnswer.test(r.text) || [...r.text.matchAll(tablePair)].length > 1),
  );
  const answerTable = new Map<string, Set<number>>();
  if (tableAt >= 0) {
    for (const row of rows.slice(tableAt)) {
      for (const match of row.text.matchAll(tablePair)) {
        const number = String(Number(match[1]));
        const values = answerTable.get(number) ?? new Set<number>();
        values.add(answerIndex(match[2]));
        answerTable.set(number, values);
      }
    }
  }
  type Start = { index: number; end: number; number: string; heading: string; context: string };
  const starts: Start[] = [];
  let context = '';
  let sectionRows: string[] | null = null;
  const bodyRows = tableAt < 0 ? rows : rows.slice(0, tableAt);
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
    let match = named;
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
        optionSequence(previousBody) ||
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
        number: String(Number(match[1])),
        heading: match[2],
        context,
      });
      sectionRows = null;
    } else if (sectionRows) {
      sectionRows.push(row.text);
      context = sectionRows.join('\n').slice(0, 2000);
    }
  }
  const questions: OfflineQuestion[] = [];
  const origins: { number: string; question: OfflineQuestion; local: boolean }[] = [];
  const skipped: OfflineImport['report']['skipped'] = [];
  const duplicateOptions: string[] = [];
  for (const start of starts) {
    const block = bodyRows.slice(start.index, start.end);
    const body = [start.heading, ...block.slice(1).map((r) => r.text)].join('\n');
    const local = body.match(localAnswer);
    const explanationAt = body.search(
      /(?:^|\n)\s*(?:giải\s*thích|lời\s*giải|explanation|解説)\s*[:：]/iu,
    );
    const cuts = [local?.index ?? -1, explanationAt].filter((n) => n >= 0);
    const content = cuts.length ? body.slice(0, Math.min(...cuts)) : body;
    const optionsAt = optionSequence(content);
    if (!optionsAt) {
      skipped.push({ number: start.number, reason: 'Chưa tách được đủ 4 lựa chọn theo thứ tự.' });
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
    const table = answerTable.get(start.number);
    const tableValue = table?.size === 1 ? [...table][0] : null;
    const localValue = local ? answerIndex(local[1]) : null;
    const conflict =
      !!table && (table.size > 1 || (localValue !== null && tableValue !== localValue));
    const answer = conflict ? null : (localValue ?? tableValue);
    const duplicates =
      new Set(options.map((o) => o.replace(/\s+/g, ' ').toLocaleLowerCase())).size !== 4;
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
      answerIndex: answer,
      explanation: explanation.slice(0, 8000),
      sourceLabel: [...new Set(block.map((r) => r.label))].join(' / ').slice(0, 200),
      sourceQuote: block
        .map((r) => r.text)
        .join('\n')
        .slice(0, 8000),
      needsReview: true,
    };
    questions.push(question);
    origins.push({ number: start.number, question, local: !!local });
  }
  for (const origin of origins) {
    if (!origin.local && origins.filter((o) => o.number === origin.number).length > 1) {
      origin.question.answerIndex = null;
      origin.question.explanation =
        'Số câu bị lặp giữa các phần; không tự gán từ bảng đáp án. Hãy đối chiếu và chọn đáp án.';
    }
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
      'Đã đọc được văn bản nhưng chưa nhận ra cấu trúc câu hỏi và 4 lựa chọn. Bạn có thể dùng AI để xử lý bố cục khác hoặc xem văn bản đã đọc nếu tài liệu bị lỗi OCR.',
    );
  return {
    questions: questions.slice(0, 500),
    warnings,
    report: { detected: starts.length, skipped, expected, duplicateOptions },
  };
}
