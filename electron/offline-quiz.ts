import { randomUUID } from 'node:crypto';
import type { DocumentData, OfflineQuestion } from '../shared/model.js';

// This is deterministic extraction, not answer generation. Missing answers stay null.
export function extractOffline(document: DocumentData) {
  const rows = document.units.flatMap((unit) =>
    unit.text.split(/\r?\n/).map((text) => ({ text, label: unit.label })),
  );
  const answerTable = new Map<string, number>();
  let inTable = false;
  for (const row of rows) {
    if (/^\s*(?:bảng\s+)?đáp\s*án\s*[:：]?\s*$/iu.test(row.text)) {
      inTable = true;
      continue;
    }
    if (inTable)
      for (const match of row.text.matchAll(
        /(?:^|[\s,;|])(?:câu\s*)?(\d{1,4})\s*[.\-:)]?\s*([A-D])(?=$|[\s,;|])/giu,
      ))
        answerTable.set(match[1], match[2].toUpperCase().charCodeAt(0) - 65);
  }
  const starts: { index: number; number: string; heading: string }[] = [];
  rows.forEach((row, index) => {
    const match = row.text.match(
      /^\s*(?:(?:câu|question)\s*(\d{1,4})\s*[:.)-]?\s*(.*)|(\d{1,4})[.)]\s+(.+))$/iu,
    );
    if (match) starts.push({ index, number: match[1] || match[3], heading: match[2] ?? match[4] });
  });
  const questions: OfflineQuestion[] = [];
  const answerOrigins: { number: string; question: OfflineQuestion; local: boolean }[] = [];
  let skipped = 0;
  starts.forEach((start, i) => {
    const blockRows = rows.slice(start.index, starts[i + 1]?.index ?? rows.length);
    const raw = [start.heading, ...blockRows.slice(1).map((row) => row.text)].join('\n');
    const tableAt = raw.search(/^\s*(?:bảng\s+)?đáp\s*án\s*[:：]?\s*$/imu);
    const body = tableAt >= 0 ? raw.slice(0, tableAt) : raw;
    const answerMatch = body.match(/(?:đáp\s*án|answer|đáp\s*án\s*đúng)\s*[:：-]\s*([A-D])\b/iu);
    const explanationAt = body.search(/(?:^|\n)\s*(?:giải\s*thích|lời\s*giải)\s*[:：]/iu);
    const answerAt = answerMatch?.index ?? -1;
    const cut = [answerAt, explanationAt].filter((n) => n >= 0);
    const content = cut.length ? body.slice(0, Math.min(...cut)) : body;
    const markers = [...content.matchAll(/(?:^|\s)([A-D])[.):：]\s*/giu)];
    if (markers.length !== 4 || markers.map((m) => m[1].toUpperCase()).join('') !== 'ABCD') {
      skipped++;
      return;
    }
    const text = content.slice(0, markers[0].index).trim();
    const options = markers.map((marker, j) =>
      content
        .slice(marker.index! + marker[0].length, markers[j + 1]?.index ?? content.length)
        .trim(),
    );
    if (!text || options.some((option) => !option) || new Set(options).size !== 4) {
      skipped++;
      return;
    }
    const answerIndex = answerMatch
      ? answerMatch[1].toUpperCase().charCodeAt(0) - 65
      : (answerTable.get(start.number) ?? null);
    const explanation =
      explanationAt >= 0
        ? body
            .slice(explanationAt)
            .replace(/^\s*(?:giải\s*thích|lời\s*giải)\s*[:：]\s*/iu, '')
            .trim()
        : answerIndex === null
          ? 'Chưa có đáp án gốc. Hãy chọn đáp án sau khi kiểm tra tài liệu.'
          : 'Đáp án được lấy từ tài liệu gốc; hãy kiểm tra lại trước khi học.';
    const labels = [...new Set(blockRows.map((row) => row.label))].join(' / ').slice(0, 200);
    questions.push({
      id: randomUUID(),
      text: text.slice(0, 5000),
      options: options.map((option) => option.slice(0, 2000)),
      answerIndex,
      explanation: explanation.slice(0, 8000),
      sourceLabel: labels,
      sourceQuote: blockRows
        .map((row) => row.text)
        .join('\n')
        .slice(0, 8000),
      needsReview: true,
    });
    answerOrigins.push({
      number: start.number,
      question: questions[questions.length - 1],
      local: !!answerMatch,
    });
  });
  for (const origin of answerOrigins) {
    if (
      !origin.local &&
      answerOrigins.filter((other) => other.number === origin.number).length > 1
    ) {
      origin.question.answerIndex = null;
      origin.question.explanation =
        'Số câu bị lặp giữa các phần; không tự gán từ bảng đáp án. Hãy đối chiếu và chọn đáp án.';
    }
  }
  const warnings = [
    `Đã nhận ${questions.length} câu có đủ A/B/C/D.${skipped ? ` Bỏ qua ${skipped} khối chưa nhận diện đầy đủ.` : ''}`,
  ];
  if (questions.length > 500)
    warnings.push('Chỉ lấy 500 câu đầu. Hãy chia tài liệu nếu muốn nhập thêm.');
  if (!questions.length)
    warnings.push(
      'Cần câu được đánh số (Câu 1 hoặc 1.) và bốn lựa chọn A./B./C./D. Hãy kiểm tra văn bản OCR hoặc dùng chế độ AI.',
    );
  return { questions: questions.slice(0, 500), warnings };
}
