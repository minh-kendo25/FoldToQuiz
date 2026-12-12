import { t } from '../shared/i18n.js';
import type { OfflineQuestion } from '../shared/model';
import { correctAnswers, multiple } from '../shared/answers';
import { expectedAnswers } from '../shared/source-answers';
import { Button } from './ui';

const letters = 'ABCDEFGH';
export function QuestionEditor({
  question: q,
  index,
  disabled,
  onChange,
}: {
  question: OfflineQuestion;
  index: number;
  disabled: boolean;
  onChange: (patch: Partial<OfflineQuestion>) => void;
}) {
  const values = correctAnswers(q),
    multi = multiple(q),
    expected = expectedAnswers(q.text);
  function setAnswer(next: number[]) {
    const sorted = [...new Set(next)].sort((a, b) => a - b);
    onChange({
      answerIndex: sorted[0] ?? null,
      answerIndexes: multi && sorted.length ? sorted : undefined,
      selectionMode: multi ? 'multiple' : 'single',
      proposedAnswerIndexes: undefined,
    });
  }
  return (
    <div className="question-editor">
      <label className="field">
        {t('Nội dung câu')} {index + 1}
        <textarea
          rows={3}
          maxLength={5000}
          value={q.text}
          disabled={disabled}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </label>
      {q.context && (
        <details className="editor-detail">
          <summary>{t('Hướng dẫn của phần này')}</summary>
          <textarea
            aria-label={t('Hướng dẫn / ngữ cảnh')}
            rows={3}
            value={q.context}
            maxLength={2000}
            disabled={disabled}
            onChange={(e) => onChange({ context: e.target.value })}
          />
        </details>
      )}
      <div className="choice-heading">
        <strong>{t('Lựa chọn và đáp án đúng')}</strong>
        <div className="compact-controls">
          <select
            aria-label={t('Kiểu câu {0}', index + 1)}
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
            <option value="single">{t('Chọn một')}</option>
            <option value="multiple">{t('Chọn nhiều')}</option>
          </select>
          <select
            aria-label={t('Số lựa chọn câu {0}', index + 1)}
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
                {n} {t('lựa chọn')}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="field-help">
        {t('Đánh dấu ô bên trái để chọn đáp án đúng. Có thể sửa chữ trực tiếp.')}
      </p>
      <div className="choice-edit-list">
        {q.options.map((option, i) => (
          <div className={`choice-edit-row ${values.includes(i) ? 'is-correct' : ''}`} key={i}>
            <label className="choice-check">
              <input
                type={multi ? 'checkbox' : 'radio'}
                name={'answer-' + q.id}
                aria-label={t('Đáp án đúng câu {0} {1}', index + 1, letters[i])}
                disabled={disabled}
                checked={values.includes(i)}
                onChange={() =>
                  setAnswer(
                    multi
                      ? values.includes(i)
                        ? values.filter((n) => n !== i)
                        : [...values, i]
                      : [i],
                  )
                }
              />
              <span>{letters[i]}</span>
            </label>
            <textarea
              aria-label={t('Lựa chọn {0}', letters[i])}
              rows={option.length > 100 ? 3 : option.length > 45 ? 2 : 1}
              value={option}
              maxLength={2000}
              disabled={disabled}
              onChange={(e) =>
                onChange({ options: q.options.map((o, j) => (j === i ? e.target.value : o)) })
              }
            />
          </div>
        ))}
      </div>
      {expected && values.length !== expected && (
        <p className="inline-warning">
          {t('Đề yêu cầu')} {expected} {t('đáp án; hiện chọn')} {values.length}.
        </p>
      )}
      {!!q.proposedAnswerIndexes?.length && q.answerIndex === null && (
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() =>
            onChange({
              answerIndex: q.proposedAnswerIndexes![0],
              answerIndexes:
                q.proposedAnswerIndexes!.length > 1 ? q.proposedAnswerIndexes : undefined,
              proposedAnswerIndexes: undefined,
            })
          }
        >
          {t('Xác nhận gợi ý:')} {q.proposedAnswerIndexes.map((i) => letters[i]).join(', ')}
        </Button>
      )}
      <details className="editor-detail">
        <summary>{t('Lời giải / giải thích')}</summary>
        <textarea
          aria-label={t('Lời giải')}
          rows={4}
          value={q.explanation}
          maxLength={8000}
          disabled={disabled}
          onChange={(e) => onChange({ explanation: e.target.value })}
        />
      </details>
    </div>
  );
}
