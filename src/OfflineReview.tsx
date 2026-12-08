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
    <section ref={root} className="offline-review" aria-label="Kết quả đọc đề">
      <div className="review-heading">
        <div>
          <span className="eyebrow">KIỂM TRA TRƯỚC KHI LƯU</span>
          <h2>
            {draft.questions.length
              ? `Đã nhận ${draft.questions.length} câu hỏi`
              : 'Chưa nhận được câu hỏi'}
          </h2>
          <p>
            {draft.questions.length
              ? `${draft.questions.length - missing.length} câu có đáp án · ${title}`
              : 'Xem các khung ảnh hoặc sửa văn bản đã đọc để tiếp tục.'}
          </p>
        </div>
        <div className="review-tools">
          <Button variant="ghost" disabled={!!busy} onClick={onEditSource}>
            <FileText size={16} />
            Sửa chữ OCR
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
              <Sparkles size={16} /> Thử nhận dạng bằng AI
            </Button>
          )}
        </div>
      </div>
      <div className="review-tabs" role="group" aria-label="Lọc câu hỏi">
        <button
          className={filter === 'all' ? 'active' : ''}
          aria-pressed={filter === 'all'}
          onClick={() => tab('all')}
        >
          Tất cả <span>{draft.questions.length}</span>
        </button>
        <button
          className={filter === 'missing' ? 'active' : ''}
          aria-pressed={filter === 'missing'}
          onClick={() => tab('missing')}
        >
          <AlertCircle size={15} />
          Cần bổ sung{' '}
          <span>{draft.questions.filter((q) => needsAnswer(q) || incomplete(q)).length}</span>
        </button>
        <button
          className={filter === 'frames' ? 'active' : ''}
          aria-pressed={filter === 'frames'}
          onClick={() => tab('frames')}
        >
          <Image size={15} />
          Khung cần xem lại <span>{frames.length}</span>
        </button>
      </div>
      {draft.report.expected && draft.report.expected !== draft.questions.length && (
        <div className="notice warning">
          Tài liệu ghi {draft.report.expected} câu, hiện nhận được {draft.questions.length}. Hãy
          kiểm tra phần còn thiếu.
        </div>
      )}
      {filter === 'frames' ? (
        <div className="frame-review">
          <div className="section-heading">
            <div>
              <h3>
                {frames.length ? 'Đây có phải câu hỏi bị bỏ sót?' : 'Không còn khung cần xem lại'}
              </h3>
              <p className="muted">
                Ảnh logo hoặc quảng cáo có thể bỏ qua. Câu chưa đọc được có thể thêm thủ công.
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
                  <summary>Chữ đã đọc</summary>
                  <pre className="frame-ocr">{frame.text || 'Chưa nhận được chữ.'}</pre>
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
                            importWarnings: ['Câu thêm thủ công từ ảnh gốc.'],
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
                    Thêm thành câu hỏi
                  </Button>
                  <Button variant="ghost" disabled={!!busy} onClick={() => removeFrame(frame.id)}>
                    Bỏ qua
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
              Tôi đã xem các khung chưa nhận và xác nhận bỏ qua chúng
            </label>
          )}
        </div>
      ) : (
        <div className="review-workbench">
          <aside className="review-question-nav">
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Tìm câu trong bản nhập"
                placeholder="Tìm câu…"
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
            <nav aria-label="Danh sách câu đã nhận">
              {visible.map((item) => {
                const n = draft.questions.indexOf(item),
                  problem = needsAnswer(item) || incomplete(item);
                return (
                  <button
                    key={item.id}
                    className={`review-question-link ${q?.id === item.id ? 'active' : ''}`}
                    aria-current={q?.id === item.id ? 'true' : undefined}
                    aria-label={`Câu ${n + 1}: ${item.text || 'Chưa có nội dung'}`}
                    title={item.text}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className={`review-index ${problem ? 'pending' : ''}`}>{n + 1}</span>
                    <span>
                      {item.text || 'Câu chưa có nội dung'}
                      <small>{problem ? 'Cần bổ sung' : item.sourceLabel || 'Có đáp án'}</small>
                    </span>
                    {problem && <span className="pending-dot" />}
                  </button>
                );
              })}
            </nav>
            {!visible.length && (
              <p className="muted nav-empty">
                {filter === 'missing' ? 'Đã bổ sung đủ câu hỏi.' : 'Không tìm thấy câu phù hợp.'}
              </p>
            )}
          </aside>
          <div className="review-current">
            {q ? (
              <>
                <div className="review-current-heading">
                  <div>
                    <strong>
                      Câu {index + 1} <span>/ {draft.questions.length}</span>
                    </strong>
                    <span className={`review-status ${needsAnswer(q) ? 'pending' : 'ready'}`}>
                      {needsAnswer(q) ? 'Thiếu đáp án' : 'Đã có đáp án'}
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
                        {showOriginal ? 'Ẩn bản gốc' : 'Xem bản gốc'}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      aria-label={`Bỏ câu ${index + 1}`}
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
                          Lưu ý khi đọc câu này
                        </summary>
                        {q.importWarnings.map((w, i) => (
                          <p key={i}>{w}</p>
                        ))}
                      </details>
                    )}
                    <details className="source-box">
                      <summary>
                        <FileText size={15} />
                        Văn bản và vị trí đáp án
                        <ChevronDown size={14} />
                      </summary>
                      {q.answerEvidence && (
                        <p className="answer-evidence">
                          <strong>{q.answerEvidence.label}</strong>
                          <br />
                          {q.answerEvidence.text}
                        </p>
                      )}
                      <blockquote>{q.sourceQuote || 'Chưa có trích đoạn nguồn.'}</blockquote>
                    </details>
                  </div>
                  {showOriginal && !!q.sourceAssetIds?.length && (
                    <aside className="review-original">
                      <div>
                        <Image size={16} />
                        <strong>Bản gốc</strong>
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
                    Câu trước
                  </Button>
                  <span>
                    {index + 1} / {draft.questions.length}
                  </span>
                  <Button
                    variant="secondary"
                    disabled={!next || !!busy}
                    onClick={() => next && setSelected(next.id)}
                  >
                    Câu tiếp
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </>
            ) : (
              <div className="empty">
                <CheckCircle2 size={28} />
                <h3>{draft.questions.length ? 'Không có câu phù hợp' : 'Chưa có câu hỏi'}</h3>
                <p>
                  {draft.questions.length
                    ? 'Thử bộ lọc hoặc từ khóa khác.'
                    : 'Mở “Khung cần xem lại” để thêm câu từ ảnh, hoặc sửa chữ OCR.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {!!draft.report.skipped.length && (
        <details className="editor-detail skipped-review">
          <summary>{draft.report.skipped.length} câu chưa tách đủ nội dung</summary>
          {draft.report.skipped.map((s, i) => (
            <p key={i}>
              Câu {s.number}: {s.reason}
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
              Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc
            </label>
            {!title.trim() ? (
              <button
                className="text-action warning-link"
                onClick={() => document.getElementById('deck-title-input')?.focus()}
              >
                Đặt tên bộ đề trước khi lưu
                <ArrowRight size={13} />
              </button>
            ) : firstProblem ? (
              <button className="text-action warning-link" onClick={() => tab('missing')}>
                Cần bổ sung {draft.questions.filter((q) => needsAnswer(q) || incomplete(q)).length}{' '}
                câu · Xem ngay
                <ArrowRight size={13} />
              </button>
            ) : frames.length && !framesChecked ? (
              <button className="text-action warning-link" onClick={() => tab('frames')}>
                Còn {frames.length} khung cần xác nhận · Xem ngay
                <ArrowRight size={13} />
              </button>
            ) : (
              <span className="save-hint">
                <CheckCircle2 size={14} />
                {confirmed
                  ? 'Sẵn sàng lưu và bắt đầu ôn'
                  : 'Đánh dấu xác nhận sau khi đối chiếu để lưu'}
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
            Lưu bộ đề
          </Button>
        </footer>
      )}
    </section>
  );
}
