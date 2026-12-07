import type { OfflineQuestion } from '../shared/model';
import { correctAnswers, multiple } from '../shared/answers';
import { expectedAnswers } from '../shared/source-answers';
const letters = 'ABCDEFGH';
export function AnswerEditor({
  question: q,
  label,
  onChange,
  disabled = false,
}: {
  question: OfflineQuestion;
  label: string;
  onChange: (patch: Partial<OfflineQuestion>) => void;
  disabled?: boolean;
}) {
  const values = correctAnswers(q),
    multi = multiple(q),
    expected = expectedAnswers(q.text);
  const set = (next: number[]) => {
    const sorted = [...new Set(next)].sort((a, b) => a - b);
    onChange({
      answerIndex: sorted[0] ?? null,
      answerIndexes: multi && sorted.length ? sorted : undefined,
      selectionMode: multi ? 'multiple' : 'single',
      proposedAnswerIndexes: undefined,
    });
  };
  return (
    <div className="answer-editor">
      <div className="form-grid">
        <label className="field">
          Kiểu câu
          <select
            aria-label={'Kiểu ' + label}
            value={multi ? 'multiple' : 'single'}
            disabled={disabled}
            onChange={(e) =>
              onChange({
                selectionMode: e.target.value as 'single' | 'multiple',
                answerIndex: values[0] ?? null,
                answerIndexes: e.target.value === 'multiple' && values.length ? values : undefined,
              })
            }
          >
            <option value="single">Chọn một đáp án</option>
            <option value="multiple">Chọn nhiều đáp án</option>
          </select>
        </label>
        <label className="field">
          Số lựa chọn
          <select
            aria-label={'Số lựa chọn ' + label}
            value={q.options.length}
            disabled={disabled}
            onChange={(e) => {
              const n = Number(e.target.value),
                kept = values.filter((i) => i < n);
              onChange({
                options: Array.from({ length: n }, (_, i) => q.options[i] ?? ''),
                answerIndex: kept[0] ?? null,
                answerIndexes: multi && kept.length ? kept : undefined,
                proposedAnswerIndexes: undefined,
              });
            }}
          >
            {[2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {multi ? (
        <fieldset className="correct-answer-set">
          <legend>{label}</legend>
          {q.options.map((o, i) => (
            <label key={i}>
              <input
                type="checkbox"
                disabled={disabled}
                aria-label={`${label} ${letters[i]}`}
                checked={values.includes(i)}
                onChange={() =>
                  set(values.includes(i) ? values.filter((n) => n !== i) : [...values, i])
                }
              />
              <span>
                <strong>{letters[i]}.</strong> {o}
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="field">
          {label}
          <select
            aria-label={label}
            value={q.answerIndex ?? ''}
            disabled={disabled}
            onChange={(e) => set(e.target.value === '' ? [] : [Number(e.target.value)])}
          >
            <option value="">Chọn sau khi kiểm tra tài liệu</option>
            {q.options.map((o, i) => (
              <option key={i} value={i}>
                {letters[i]}. {o}
              </option>
            ))}
          </select>
        </label>
      )}
      {expected && values.length !== expected ? (
        <p className="text-amber">
          Câu ghi chọn {expected} đáp án; đang đánh dấu {values.length}. Hãy đối chiếu nội dung và
          đáp án.
        </p>
      ) : null}
      {q.proposedAnswerIndexes?.length && q.answerIndex === null ? (
        <button
          className="button secondary"
          disabled={disabled}
          onClick={() =>
            onChange({
              answerIndex: q.proposedAnswerIndexes![0],
              answerIndexes:
                q.proposedAnswerIndexes!.length > 1 ? q.proposedAnswerIndexes : undefined,
              selectionMode: q.proposedAnswerIndexes!.length > 1 ? 'multiple' : q.selectionMode,
              proposedAnswerIndexes: undefined,
            })
          }
        >
          Xác nhận gợi ý: {q.proposedAnswerIndexes.map((i) => letters[i]).join(', ')}
        </button>
      ) : null}
    </div>
  );
}
