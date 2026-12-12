import { t } from '../shared/i18n.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { questionSchema, type Question, type SourceUnit } from '../shared/model.js';

export { splitSources, allocateChunks } from '../shared/request-plan.js';
const aiQuestion = z.object({
  text: z.string(),
  options: z.array(z.string()).min(2).max(8),
  answerIndex: z.number().int().min(0).max(7),
  answerIndexes: z.array(z.number().int().min(0).max(7)).min(1).max(8).optional(),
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
    const picture = units.find((u) => u.label === q.sourceLabel && u.frame?.assetIds.length);
    questions.push(
      questionSchema.parse({
        ...q,
        selectionMode: q.answerIndexes && q.answerIndexes.length > 1 ? 'multiple' : 'single',
        id: randomUUID(),
        sourceLabel: source?.label ?? picture?.label ?? t('Chưa xác minh nguồn'),
        sourceAssetIds: picture?.frame?.assetIds,
        sourceQuote: source ? q.sourceQuote : '',
        needsReview:
          !!picture || !source || new Set(q.options.map(normalize)).size !== q.options.length,
      }),
    );
    if (questions.length === max) break;
  }
  if (!questions.length)
    throw new Error(t('AI chưa trả về câu hỏi hợp lệ. Hãy thử lại hoặc chọn phần tài liệu khác.'));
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
          options: { type: 'ARRAY', items: { type: 'STRING' }, minItems: 2, maxItems: 8 },
          answerIndex: { type: 'INTEGER' },
          answerIndexes: { type: 'ARRAY', items: { type: 'INTEGER' }, minItems: 1, maxItems: 8 },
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
    title: t('Khởi động cùng FoldToQuiz'),
    createdAt: new Date().toISOString(),
    fileName: t('Bộ đề mẫu'),
    results: {},
    session: null,
    isDemo: true,
    questions: [
      {
        text: t('Khi ôn tập, cách nào giúp bạn phát hiện phần kiến thức chưa nắm vững?'),
        options: [
          t('Chỉ đọc lại tiêu đề'),
          t('Tự trả lời câu hỏi rồi kiểm tra đáp án'),
          t('Bỏ qua câu khó'),
          t('Chỉ nhìn đáp án đúng'),
        ],
        answerIndex: 1,
        explanation: t(
          'Tự trả lời trước khi xem đáp án giúp bạn nhận ra phần đã nhớ và phần cần ôn lại.',
        ),
      },
      {
        text: t('Bạn vừa trả lời sai một câu. Bước tiếp theo hữu ích nhất là gì?'),
        options: [
          t('Xem giải thích và đối chiếu tài liệu'),
          t('Xóa câu hỏi ngay'),
          t('Ghi nhớ vị trí nút đáp án'),
          t('Bỏ hẳn chủ đề đó'),
        ],
        answerIndex: 0,
        explanation: t('Đối chiếu lời giải với tài liệu giúp hiểu nguyên nhân trả lời sai.'),
      },
      {
        text: t('Sau khi bộ đề đã được tạo và lưu, bạn có thể làm gì khi không có mạng?'),
        options: [
          t('Tạo câu mới bằng Gemini'),
          t('Kiểm tra khóa API Gemini'),
          t('Luyện tập và chấm bài đã lưu'),
          t('Tải model mới'),
        ],
        answerIndex: 2,
        explanation: t(
          'Làm bài, chấm điểm và lưu tiến độ đều chạy trên máy. Tạo đề bằng Gemini cần kết nối mạng.',
        ),
      },
      {
        text: t('Đáp án do AI tạo nên được sử dụng như thế nào?'),
        options: [
          t('Luôn coi là chính xác tuyệt đối'),
          t('Không cần đọc câu hỏi'),
          t('Chỉ dựa vào màu xanh trên màn hình'),
          t('Kiểm tra lại với tài liệu khi có nghi ngờ'),
        ],
        answerIndex: 3,
        explanation: t(
          'AI có thể tạo đáp án sai. Bạn có thể xem trích đoạn nguồn và sửa câu hỏi trước khi học.',
        ),
      },
    ].map((q) => ({
      ...q,
      id: randomUUID(),
      sourceLabel: t('Hướng dẫn FoldToQuiz'),
      sourceQuote: t('Bộ câu hỏi minh họa được viết sẵn để bạn thử giao diện.'),
      needsReview: false,
    })),
  };
}
