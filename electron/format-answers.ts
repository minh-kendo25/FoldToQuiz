import { t } from '../shared/i18n.js';
import type { DocumentData, OfflineImport } from '../shared/model.js';
import { correctAnswers } from '../shared/answers.js';
const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
export function applyFormatting(document: DocumentData, result: OfflineImport) {
  for (const q of result.questions) {
    const votes = new Map<string, number[]>();
    for (const unit of document.units) {
      if (!q.sourceLabel.includes(unit.frame?.label ?? unit.label)) continue;
      const body = norm(unit.text),
        caption = unit.frame?.caption?.trim(),
        quote = norm(
          caption && q.sourceQuote.trim().endsWith(caption)
            ? q.sourceQuote.trim().slice(0, -caption.length).trim()
            : q.sourceQuote,
        );
      const at = body.indexOf(quote);
      if (!quote || at < 0 || body.indexOf(quote, at + 1) >= 0) continue;
      for (const kind of ['red', 'bold'] as const) {
        const chosen = new Set<number>();
        for (const mark of unit.emphasis ?? []) {
          if (mark.kind !== kind) continue;
          const t = norm(mark.text);
          if (!t) continue;
          const pos = body.indexOf(t);
          if (pos < at || pos + t.length > at + quote.length || body.indexOf(t, pos + 1) >= 0)
            continue;
          const plain = t.replace(/^(?:\(?[A-H1-8][.):：]?|[①②③④⑤⑥⑦⑧])\s+/u, '');
          q.options.forEach((o, i) => {
            if (norm(o) === plain) chosen.add(i);
          });
        }
        if (chosen.size && chosen.size < q.options.length)
          votes.set(
            kind,
            [...chosen].sort((a, b) => a - b),
          );
      }
    }
    const sets = new Set([...votes.values()].map((v) => v.join(',')));
    if (sets.size !== 1) {
      if (sets.size > 1)
        q.importWarnings = [
          ...(q.importWarnings ?? []),
          t('Màu đỏ và chữ đậm đánh dấu khác nhau; cần đối chiếu.'),
        ].slice(0, 8);
      continue;
    }
    const values = [...votes.values()][0];
    if (correctAnswers(q).length) {
      if (correctAnswers(q).join(',') !== values.join(','))
        q.importWarnings = [
          ...(q.importWarnings ?? []),
          t('Định dạng nổi bật khác đáp án ghi bằng chữ; giữ đáp án chữ để bạn đối chiếu.'),
        ].slice(0, 8);
      continue;
    }
    q.proposedAnswerIndexes = values;
    q.selectionMode = values.length > 1 ? 'multiple' : q.selectionMode;
    q.answerEvidence = {
      kind: 'format',
      label: q.sourceLabel,
      text: t(
        'Lựa chọn {0} có định dạng {1}. Cần xác nhận vì định dạng có thể chỉ để nhấn mạnh.',
        values.map((i) => String.fromCharCode(65 + i)).join(', '),
        [...votes.keys()].join('/'),
      ),
    };
    q.importWarnings = [
      ...(q.importWarnings ?? []),
      t('Gợi ý từ màu đỏ/chữ đậm, chưa coi là đáp án đúng cho đến khi bạn xác nhận.'),
    ].slice(0, 8);
  }
  return result;
}
