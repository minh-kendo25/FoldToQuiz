import { t } from '../shared/i18n.js';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Image,
  Search,
  Sparkles,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type { OfflineImport, OfflineQuestion, Question } from '../shared/model';
import { correctAnswers } from '../shared/answers';
import { expectedAnswers } from '../shared/source-answers';
import { SourceImages } from './SourceMedia';
import { QuestionEditor } from './QuestionEditor';
import { Button } from './ui';

const needsAnswer = (q: OfflineQuestion) =>
  q.answerIndex === null ||
  (!!expectedAnswers(q.text) && correctAnswers(q).length !== expectedAnswers(q.text));
const incomplete = (q: OfflineQuestion) => !q.text.trim() || q.options.some((o) => !o.trim());
export function OfflineReview({
  draft,
  setDraft,
  busy,
  onSave,
  onUseAI,
  onEditSource,
  title,
}: {
  draft: OfflineImport;
  setDraft: (d: OfflineImport) => void;
  busy: string;
  onSave: (q: Question[]) => Promise<unknown>;
  onUseAI: () => void;
  onEditSource: () => void;
  title: string;
}) {
  const [confirmed, setConfirmed] = useState(false),
    [framesChecked, setFramesChecked] = useState(false);
  const [filter, setFilter] = useState<'all' | 'missing' | 'frames'>('all'),
    [query, setQuery] = useState(''),
    [selected, setSelected] = useState(''),
    [showOriginal, setShowOriginal] = useState(true);
  const root = useRef<HTMLElement>(null),
    firstId = draft.questions[0]?.id;
  useEffect(() => {
    setConfirmed(false);
    setFramesChecked(false);
    setSelected(draft.questions.find(needsAnswer)?.id ?? firstId ?? '');
    setFilter('all');
    setQuery('');
    root.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [firstId]);
  const missing = draft.questions.filter(needsAnswer),
    invalid = draft.questions.filter(incomplete),
    frames = draft.report.unresolvedFrames ?? [];
  const visible = draft.questions.filter(
    (q, i) =>
      (filter !== 'missing' || needsAnswer(q) || incomplete(q)) &&
      `${i + 1} ${q.text}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  const q = (query ? visible : draft.questions).find((q) => q.id === selected) ?? visible[0],
    index = q ? draft.questions.indexOf(q) : -1;
  const visibleIndex = visible.findIndex((item) => item.id === q?.id);
  const previous = visibleIndex > 0 ? visible[visibleIndex - 1] : undefined;
  const next = visibleIndex < 0 ? visible[0] : visible[visibleIndex + 1];
  const firstProblem = draft.questions.find((q) => needsAnswer(q) || incomplete(q));
  const canSave =
    !!title.trim() &&
    !!draft.questions.length &&
    !busy &&
    !missing.length &&
    !invalid.length &&
    confirmed &&
    (!frames.length || framesChecked);
  function change(patch: Partial<OfflineQuestion>) {
    setConfirmed(false);
    setDraft({
      ...draft,
      questions: draft.questions.map((item) => (item.id === q?.id ? { ...item, ...patch } : item)),
    });
  }
  function tab(next: typeof filter) {
    setFilter(next);
    setQuery('');
    if (next === 'missing') setSelected(firstProblem?.id ?? '');
  }
  function removeFrame(id: string) {
    setConfirmed(false);
    setDraft({
      ...draft,
      report: { ...draft.report, unresolvedFrames: frames.filter((f) => f.id !== id) },
    });
  }
  return (
    <section ref={root} className="offline-review" aria-label={t('Kết quả đọc đề')}>
      <div className="review-heading">
        <div>
          <span className="eyebrow">{t('KIỂM TRA TRƯỚC KHI LƯU')}</span>
          <h2>
            {draft.questions.length
              ? t('Đã nhận {0} câu hỏi', draft.questions.length)
              : t('Chưa nhận được câu hỏi')}
          </h2>
          <p>
            {draft.questions.length
              ? t('{0} câu có đáp án · {1}', draft.questions.length - missing.length, title)
              : t('Xem các khung ảnh hoặc sửa văn bản đã đọc để tiếp tục.')}
          </p>
        </div>
        <div className="review-tools">
          <Button variant="ghost" disabled={!!busy} onClick={onEditSource}>
            <FileText size={16} />
            {t('Sửa chữ OCR')}
          </Button>
          {(!draft.questions.length ||
            missing.length > 0 ||
            draft.report.skipped.length > 0 ||
            frames.length > 0) && (
            <Button
              variant="secondary"
              className="ai-suggestion"
              disabled={!!busy}
              onClick={onUseAI}
            >
              <Sparkles size={16} /> {t('Thử nhận dạng bằng AI')}
            </Button>
          )}
        </div>
      </div>
      <div className="review-tabs" role="group" aria-label={t('Lọc câu hỏi')}>
        <button
          className={filter === 'all' ? 'active' : ''}
          aria-pressed={filter === 'all'}
          onClick={() => tab('all')}
        >
          {t('Tất cả')} <span>{draft.questions.length}</span>
        </button>
        <button
          className={filter === 'missing' ? 'active' : ''}
          aria-pressed={filter === 'missing'}
          onClick={() => tab('missing')}
        >
          <AlertCircle size={15} />
          {t('Cần bổ sung')}{' '}
          <span>{draft.questions.filter((q) => needsAnswer(q) || incomplete(q)).length}</span>
        </button>
        <button
          className={filter === 'frames' ? 'active' : ''}
          aria-pressed={filter === 'frames'}
          onClick={() => tab('frames')}
        >
          <Image size={15} />
          {t('Khung cần xem lại')} <span>{frames.length}</span>
        </button>
      </div>
      {draft.report.expected && draft.report.expected !== draft.questions.length && (
        <div className="notice warning">
          {t('Tài liệu ghi')} {draft.report.expected} {t('câu, hiện nhận được')}{' '}
          {draft.questions.length}
          {t('. Hãy kiểm tra phần còn thiếu.')}
        </div>
      )}
      {filter === 'frames' ? (
        <div className="frame-review">
          <div className="section-heading">
            <div>
              <h3>
                {frames.length
                  ? t('Đây có phải câu hỏi bị bỏ sót?')
                  : t('Không còn khung cần xem lại')}
              </h3>
              <p className="muted">
                {t(
                  'Ảnh logo hoặc quảng cáo có thể bỏ qua. Câu chưa đọc được có thể thêm thủ công.',
                )}
              </p>
            </div>
          </div>
          <div className="frame-gallery">
            {frames.map((frame) => (
              <article key={frame.id} className="frame-card">
                <div className="frame-card-title">
                  <Image size={16} />
                  <strong>{frame.label}</strong>
                </div>
                <SourceImages ids={frame.assetIds} />
                <details className="editor-detail">
                  <summary>{t('Chữ đã đọc')}</summary>
                  <pre className="frame-ocr">{frame.text || t('Chưa nhận được chữ.')}</pre>
                </details>
                <div className="button-row">
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() => {
                      const id = crypto.randomUUID();
                      setConfirmed(false);
                      setFramesChecked(false);
                      setDraft({
                        ...draft,
                        questions: [
                          ...draft.questions,
                          {
                            id,
                            text: '',
                            options: ['', '', '', ''],
                            answerIndex: null,
                            explanation: '',
                            sourceLabel: frame.label,
                            sourceQuote: frame.text.slice(0, 8000),
                            needsReview: true,
                            sourceAssetIds: frame.assetIds,
                            showSourceImage: true,
                            importWarnings: [t('Câu thêm thủ công từ ảnh gốc.')],
                          },
                        ],
                        report: {
                          ...draft.report,
                          unresolvedFrames: frames.filter((f) => f.id !== frame.id),
                        },
                      });
                      setSelected(id);
                      setFilter('all');
                      setQuery('');
                    }}
                  >
                    {t('Thêm thành câu hỏi')}
                  </Button>
                  <Button variant="ghost" disabled={!!busy} onClick={() => removeFrame(frame.id)}>
                    {t('Bỏ qua')}
                  </Button>
                </div>
              </article>
            ))}
          </div>
          {!!frames.length && (
            <label className="checkbox-label frame-confirm">
              <input
                type="checkbox"
                checked={framesChecked}
                onChange={(e) => setFramesChecked(e.target.checked)}
              />
              {t('Tôi đã xem các khung chưa nhận và xác nhận bỏ qua chúng')}
            </label>
          )}
        </div>
      ) : (
        <div className="review-workbench">
          <aside className="review-question-nav">
            <label className="search">
              <Search size={16} />
              <input
                aria-label={t('Tìm câu trong bản nhập')}
                placeholder={t('Tìm câu…')}
                value={query}
                onChange={(e) => {
                  const value = e.target.value;
                  setQuery(value);
                  const matches = draft.questions.filter(
                    (item) =>
                      (filter !== 'missing' || needsAnswer(item) || incomplete(item)) &&
                      `${draft.questions.indexOf(item) + 1} ${item.text}`
                        .toLocaleLowerCase()
                        .includes(value.toLocaleLowerCase()),
                  );
                  if (matches.length && !matches.some((item) => item.id === selected))
                    setSelected(matches[0].id);
                }}
              />
            </label>
            <nav aria-label={t('Danh sách câu đã nhận')}>
              {visible.map((item) => {
                const n = draft.questions.indexOf(item),
                  problem = needsAnswer(item) || incomplete(item);
                return (
                  <button
                    key={item.id}
                    className={`review-question-link ${q?.id === item.id ? 'active' : ''}`}
                    aria-current={q?.id === item.id ? 'true' : undefined}
                    aria-label={t('Câu {0}: {1}', n + 1, item.text || t('Chưa có nội dung'))}
                    title={item.text}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className={`review-index ${problem ? 'pending' : ''}`}>{n + 1}</span>
                    <span>
                      {item.text || t('Câu chưa có nội dung')}
                      <small>
                        {problem ? t('Cần bổ sung') : item.sourceLabel || t('Có đáp án')}
                      </small>
                    </span>
                    {problem && <span className="pending-dot" />}
                  </button>
                );
              })}
            </nav>
            {!visible.length && (
              <p className="muted nav-empty">
                {filter === 'missing'
                  ? t('Đã bổ sung đủ câu hỏi.')
                  : t('Không tìm thấy câu phù hợp.')}
              </p>
            )}
          </aside>
          <div className="review-current">
            {q ? (
              <>
                <div className="review-current-heading">
                  <div>
                    <strong>
                      {t('Câu')} {index + 1} <span>/ {draft.questions.length}</span>
                    </strong>
                    <span className={`review-status ${needsAnswer(q) ? 'pending' : 'ready'}`}>
                      {needsAnswer(q) ? t('Thiếu đáp án') : t('Đã có đáp án')}
                    </span>
                  </div>
                  <div className="button-row">
                    {!!q.sourceAssetIds?.length && (
                      <Button
                        variant="secondary"
                        aria-pressed={showOriginal}
                        onClick={() => setShowOriginal(!showOriginal)}
                      >
                        <Image size={15} />
                        {showOriginal ? t('Ẩn bản gốc') : t('Xem bản gốc')}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      aria-label={t('Bỏ câu {0}', index + 1)}
                      disabled={!!busy}
                      onClick={() => {
                        const next = draft.questions[index + 1] ?? draft.questions[index - 1];
                        setSelected(next?.id ?? '');
                        setConfirmed(false);
                        setDraft({
                          ...draft,
                          questions: draft.questions.filter((item) => item.id !== q.id),
                        });
                      }}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </div>
                <div
                  className={`review-grid ${showOriginal && q.sourceAssetIds?.length ? 'with-original' : ''}`}
                >
                  <div className="review-fields">
                    <QuestionEditor
                      key={q.id}
                      question={q}
                      index={index}
                      disabled={!!busy}
                      onChange={change}
                    />
                    {!!q.importWarnings?.length && (
                      <details className="editor-detail review-reading-notes">
                        <summary>
                          <AlertCircle size={15} />
                          {t('Lưu ý khi đọc câu này')}
                        </summary>
                        {q.importWarnings.map((w, i) => (
                          <p key={i}>{w}</p>
                        ))}
                      </details>
                    )}
                    <details className="source-box">
                      <summary>
                        <FileText size={15} />
                        {t('Văn bản và vị trí đáp án')}
                        <ChevronDown size={14} />
                      </summary>
                      {q.answerEvidence && (
                        <p className="answer-evidence">
                          <strong>{q.answerEvidence.label}</strong>
                          <br />
                          {q.answerEvidence.text}
                        </p>
                      )}
                      <blockquote>{q.sourceQuote || t('Chưa có trích đoạn nguồn.')}</blockquote>
                    </details>
                  </div>
                  {showOriginal && !!q.sourceAssetIds?.length && (
                    <aside className="review-original">
                      <div>
                        <Image size={16} />
                        <strong>{t('Bản gốc')}</strong>
                        <span>{q.sourceLabel}</span>
                      </div>
                      <SourceImages ids={q.sourceAssetIds} />
                    </aside>
                  )}
                </div>
                <div className="review-pagination">
                  <Button
                    variant="ghost"
                    disabled={!previous || !!busy}
                    onClick={() => previous && setSelected(previous.id)}
                  >
                    <ArrowLeft size={16} />
                    {t('Câu trước')}
                  </Button>
                  <span>
                    {index + 1} / {draft.questions.length}
                  </span>
                  <Button
                    variant="secondary"
                    disabled={!next || !!busy}
                    onClick={() => next && setSelected(next.id)}
                  >
                    {t('Câu tiếp')}
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </>
            ) : (
              <div className="empty">
                <CheckCircle2 size={28} />
                <h3>{draft.questions.length ? t('Không có câu phù hợp') : t('Chưa có câu hỏi')}</h3>
                <p>
                  {draft.questions.length
                    ? t('Thử bộ lọc hoặc từ khóa khác.')
                    : t('Mở “Khung cần xem lại” để thêm câu từ ảnh, hoặc sửa chữ OCR.')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {!!draft.report.skipped.length && (
        <details className="editor-detail skipped-review">
          <summary>
            {draft.report.skipped.length} {t('câu chưa tách đủ nội dung')}
          </summary>
          {draft.report.skipped.map((s, i) => (
            <p key={i}>
              {t('Câu')} {s.number}: {s.reason}
            </p>
          ))}
        </details>
      )}
      {!!draft.questions.length && (
        <footer className="review-savebar">
          <div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t('Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc')}
            </label>
            {!title.trim() ? (
              <button
                className="text-action warning-link"
                onClick={() => document.getElementById('deck-title-input')?.focus()}
              >
                {t('Đặt tên bộ đề trước khi lưu')}
                <ArrowRight size={13} />
              </button>
            ) : firstProblem ? (
              <button className="text-action warning-link" onClick={() => tab('missing')}>
                {t(
                  'Cần bổ sung {0} câu · Xem ngay',
                  draft.questions.filter((q) => needsAnswer(q) || incomplete(q)).length,
                )}
                <ArrowRight size={13} />
              </button>
            ) : frames.length && !framesChecked ? (
              <button className="text-action warning-link" onClick={() => tab('frames')}>
                {t('Còn')} {frames.length} {t('khung cần xác nhận · Xem ngay')}
                <ArrowRight size={13} />
              </button>
            ) : (
              <span className="save-hint">
                <CheckCircle2 size={14} />
                {confirmed
                  ? t('Sẵn sàng lưu và bắt đầu ôn')
                  : t('Đánh dấu xác nhận sau khi đối chiếu để lưu')}
              </span>
            )}
          </div>
          <Button
            disabled={!canSave}
            onClick={() =>
              void onSave(
                draft.questions.map((q) => ({
                  ...q,
                  answerIndex: q.answerIndex!,
                  needsReview: false,
                })),
              )
            }
          >
            <Check size={17} />
            {t('Lưu bộ đề')}
          </Button>
        </footer>
      )}
    </section>
  );
}
