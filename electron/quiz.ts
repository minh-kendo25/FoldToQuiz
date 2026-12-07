import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { questionSchema, type Question, type SourceUnit } from '../shared/model.js';

export function splitSources(units: SourceUnit[], limit = 14000): SourceUnit[][] {
  const pieces: SourceUnit[] = [];
  for (const unit of units) {
    for (let at = 0; at < unit.text.length;) {
      let end = Math.min(at + limit, unit.text.length);
      if (end < unit.text.length) {
        const boundary = unit.text.lastIndexOf('\n', end);
        if (boundary > at + limit / 2) end = boundary;
      }
      pieces.push({ label: unit.label, text: unit.text.slice(at, end) });
      at = end;
    }
  }
  const chunks: SourceUnit[][] = [];
  let chunk: SourceUnit[] = [];
  let size = 0;
  for (const p of pieces) {
    if (size + p.text.length > limit && chunk.length) {
      chunks.push(chunk);
      chunk = [];
      size = 0;
    }
    chunk.push(p);
    size += p.text.length;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}
export function allocateChunks(all: SourceUnit[][], count: number) {
  // Visit evenly spaced portions when a small quiz cannot cover every chunk.
  const batches = Math.min(all.length, count);
  const chunks = Array.from(
    { length: batches },
    (_, i) => all[Math.floor((i * all.length) / batches)],
  );
  const counts = chunks.map((_, i) => Math.floor(count / batches) + (i < count % batches ? 1 : 0));
  const requests: SourceUnit[][] = [];
  const sizes: number[] = [];
  chunks.forEach((chunk, i) => {
    let left = counts[i];
    while (left > 0) {
      requests.push(chunk);
      sizes.push(Math.min(8, left));
      left -= Math.min(8, left);
    }
  });
  return { chunks: requests, counts: sizes };
}
const aiQuestion = z.object({
  text: z.string(),
  options: z.array(z.string()).length(4),
  answerIndex: z.number().int().min(0).max(3),
  explanation: z.string(),
  sourceLabel: z.string(),
  sourceQuote: z.string(),
});
const normalize = (s: string) =>
  s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
export function validateGenerated(value: unknown, units: SourceUnit[], max: number): Question[] {
  const parsed = z.object({ questions: z.array(aiQuestion).min(1).max(100) }).parse(value);
  const seen = new Set<string>();
  const questions: Question[] = [];
  for (const q of parsed.questions) {
    const identity = normalize(q.text);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const source = units.find(
      (u) =>
        u.label === q.sourceLabel &&
        normalize(q.sourceQuote).length >= 12 &&
        normalize(u.text).includes(normalize(q.sourceQuote)),
    );
    questions.push(
      questionSchema.parse({
        ...q,
        id: randomUUID(),
        sourceLabel: source?.label ?? 'Chưa xác minh nguồn',
        sourceQuote: source ? q.sourceQuote : '',
        needsReview: !source || new Set(q.options.map(normalize)).size !== 4,
      }),
    );
    if (questions.length === max) break;
  }
  if (!questions.length)
    throw new Error('AI chưa trả về câu hỏi hợp lệ. Hãy thử lại hoặc chọn phần tài liệu khác.');
  return questions;
}
export const responseSchema = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' }, minItems: 4, maxItems: 4 },
          answerIndex: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          sourceLabel: { type: 'STRING' },
          sourceQuote: { type: 'STRING' },
        },
        required: ['text', 'options', 'answerIndex', 'explanation', 'sourceLabel', 'sourceQuote'],
      },
    },
  },
  required: ['questions'],
};
export function demoDeck() {
  return {
    id: randomUUID(),
    title: 'Khởi động cùng Note2Quiz',
    createdAt: new Date().toISOString(),
    fileName: 'Bộ đề mẫu',
    results: {},
    session: null,
    isDemo: true,
    questions: [
      {
        text: 'Khi ôn tập, cách nào giúp bạn phát hiện phần kiến thức chưa nắm vững?',
        options: [
          'Chỉ đọc lại tiêu đề',
          'Tự trả lời câu hỏi rồi kiểm tra đáp án',
          'Bỏ qua câu khó',
          'Chỉ nhìn đáp án đúng',
        ],
        answerIndex: 1,
        explanation:
          'Tự trả lời trước khi xem đáp án giúp bạn nhận ra phần đã nhớ và phần cần ôn lại.',
      },
      {
        text: 'Bạn vừa trả lời sai một câu. Bước tiếp theo hữu ích nhất là gì?',
        options: [
          'Xem giải thích và đối chiếu tài liệu',
          'Xóa câu hỏi ngay',
          'Ghi nhớ vị trí nút đáp án',
          'Bỏ hẳn chủ đề đó',
        ],
        answerIndex: 0,
        explanation: 'Đối chiếu lời giải với tài liệu giúp hiểu nguyên nhân trả lời sai.',
      },
      {
        text: 'Sau khi bộ đề đã được tạo và lưu, bạn có thể làm gì khi không có mạng?',
        options: [
          'Tạo câu mới bằng Gemini',
          'Kiểm tra API key trên Google',
          'Luyện tập và chấm bài đã lưu',
          'Tải model mới',
        ],
        answerIndex: 2,
        explanation:
          'Làm bài, chấm điểm và lưu tiến độ đều chạy trên máy. Tạo đề bằng Gemini cần kết nối mạng.',
      },
      {
        text: 'Đáp án do AI tạo nên được sử dụng như thế nào?',
        options: [
          'Luôn coi là chính xác tuyệt đối',
          'Không cần đọc câu hỏi',
          'Chỉ dựa vào màu xanh trên màn hình',
          'Kiểm tra lại với tài liệu khi có nghi ngờ',
        ],
        answerIndex: 3,
        explanation:
          'AI có thể tạo đáp án sai. Bạn có thể xem trích đoạn nguồn và sửa câu hỏi trước khi học.',
      },
    ].map((q) => ({
      ...q,
      id: randomUUID(),
      sourceLabel: 'Hướng dẫn Note2Quiz',
      sourceQuote: 'Bộ câu hỏi minh họa được viết sẵn để bạn thử giao diện.',
      needsReview: false,
    })),
  };
}
