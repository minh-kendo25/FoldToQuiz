import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  ClipboardPaste,
  Download,
  FileText,
  FolderOpen,
  GraduationCap,
  KeyRound,
  Layers3,
  LayoutGrid,
  LoaderCircle,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  XCircle,
  RotateCcw,
  Pencil,
  CheckCheck,
} from 'lucide-react';
import type {
  AppState,
  Deck,
  DocumentData,
  GenerationOptions,
  Question,
  StudySession,
  OfflineQuestion,
  OfflineImport,
} from '../shared/model';
import { AnswerEditor } from './AnswerEditor';
import { expectedAnswers } from '../shared/source-answers';
import { AssetContext, SourceImages, QuestionImage } from './SourceMedia';
import { correctAnswers, isCorrect, multiple, selection, type Selection } from '../shared/answers';
import { MAX_KEY_INPUT, MAX_KEYS, parseApiKeys } from '../shared/api-keys';
import { version } from '../package.json';

const api = window.note2quiz;
type View = 'library' | 'create' | 'settings' | 'deck' | 'study';
const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const date = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'short' }).format(new Date(value));
function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <button {...props} className={`button ${variant} ${className}`}>
      {children}
    </button>
  );
}
function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand ${small ? 'small' : ''}`}>
      <span className="brand-icon">
        <Layers3 size={22} />
      </span>
      <span>
        Note<span className="brand-two">2</span>Quiz
      </span>
    </div>
  );
}
function Illustration() {
  return (
    <div className="illustration" aria-hidden="true">
      <div className="illus-dot dot-one" />
      <div className="illus-dot dot-two" />
      <div className="paper paper-back">
        <div />
        <div />
        <div />
      </div>
      <div className="paper paper-front">
        <span className="paper-tag">BÀI ÔN TẬP</span>
        <div className="paper-heading" />
        <div className="paper-line" />
        <div className="paper-answer">
          <span>A</span>
          <i />
        </div>
        <div className="paper-answer correct">
          <span>
            <Check size={13} />
          </span>
          <i />
          <CheckCircle2 size={16} />
        </div>
        <div className="paper-answer">
          <span>C</span>
          <i />
        </div>
      </div>
      <div className="illus-check">
        <CheckCheck size={25} />
      </div>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const root = ref.current;
    root?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab' && root) {
        const elements = Array.from(
          root.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input,select,textarea,[tabindex="0"]',
          ),
        );
        const first = elements[0],
          last = elements.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === root)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      before?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <div className="section-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Đóng" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>('library');
  const [selected, setSelected] = useState<string | null>(null);
  const [document, setDocument] = useState<DocumentData | null>(null);
  const [busy, setBusy] = useState('');
  const [readProgress, setReadProgress] = useState('');
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    if (!api) {
      setToast({ text: 'Hãy mở Note2Quiz bằng ứng dụng desktop (npm run dev).', error: true });
      return;
    }
    api
      .state()
      .then(setState)
      .catch((e) => setToast({ text: cleanError(e), error: true }));
    const off = api.onProgress(() => {
      api
        .state()
        .then((s) => {
          if (alive.current) setState(s);
        })
        .catch(() => {});
    });
    const offRead = api.onDocumentProgress(setReadProgress);
    return () => {
      alive.current = false;
      offRead();
      off();
    };
  }, []);
  useEffect(() => {
    if (toast && !toast.error) {
      const timer = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  async function task<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    try {
      return await fn();
    } catch (e) {
      setToast({ text: cleanError(e), error: true });
      return undefined;
    } finally {
      setBusy('');
    }
  }
  function inform(text: string) {
    setToast({ text, error: false });
  }
  async function update(deck: Deck) {
    const s = await api.saveDeck(deck);
    setState(s);
  }
  function openDeck(id: string) {
    setSelected(id);
    setView('deck');
  }
  async function start(deck: Deck, mode: StudySession['mode']) {
    const ids = deck.questions
      .filter((q) => mode !== 'wrong' || deck.results[q.id]?.correct === false)
      .map((q) => q.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    if (!ids.length) return;
    const success = await task('Đang mở bài ôn…', async () => {
      await update({
        ...deck,
        session: { mode, questionIds: ids, answers: {}, index: 0, submitted: false },
      });
      return true;
    });
    if (success) {
      setSelected(deck.id);
      setView('study');
    }
  }
  const active = state?.decks.find((d) => d.id === selected);
  const wrong =
    state?.decks.reduce(
      (sum, d) => sum + Object.values(d.results).filter((r) => !r.correct).length,
      0,
    ) ?? 0;
  const total = state?.decks.reduce((sum, d) => sum + d.questions.length, 0) ?? 0;
  const studied = state?.decks.reduce((sum, d) => sum + Object.keys(d.results).length, 0) ?? 0;
  const decks =
    state?.decks.filter(
      (d) =>
        (d.title + ' ' + d.fileName).toLocaleLowerCase().includes(query.toLocaleLowerCase()) &&
        (filter !== 'wrong' || Object.values(d.results).some((r) => !r.correct)) &&
        (filter !== 'progress' || (!!d.session && !d.session.submitted)),
    ) ?? [];
  const running = state?.job?.status === 'running';
  return (
    <AssetContext.Provider value={{ ...document?.assets, ...active?.assets }}>
      <div className="app-shell" aria-busy={!!busy}>
        <aside className="sidebar">
          <Brand />
          <div className="workspace-label">GÓC HỌC TẬP</div>
          <nav aria-label="Điều hướng chính">
            <button
              className={`nav-item ${['library', 'deck', 'study'].includes(view) ? 'active' : ''}`}
              onClick={() => setView('library')}
            >
              <LayoutGrid size={19} />
              Bộ đề của tôi<span className="nav-count">{state?.decks.length ?? 0}</span>
            </button>
            <button
              className={`nav-item ${view === 'create' ? 'active' : ''}`}
              onClick={() => setView('create')}
            >
              <Plus size={19} />
              Tạo bộ đề mới
            </button>
          </nav>
          <div className="sidebar-tip">
            <span className="tip-icon">
              <BookOpen size={20} />
            </span>
            <strong>Mỗi ngày một chút.</strong>
            <p>
              Ôn lại hôm nay,
              <br />
              tự tin hơn ngày mai.
            </p>
          </div>
          <div className="sidebar-bottom">
            <button
              className={`nav-item ${view === 'settings' ? 'active' : ''}`}
              aria-label="Cài đặt AI"
              aria-describedby="sidebar-key-count"
              onClick={() => setView('settings')}
            >
              <Settings2 size={19} />
              Cài đặt AI
              <span id="sidebar-key-count" className="nav-count" aria-label="Số API key đã lưu">
                {state?.keys.length ?? 0}
              </span>
              <span className={`status-dot ${state?.keys.length ? 'connected' : ''}`} />
            </button>
            <div className="local-note">
              <ShieldCheck size={15} />
              <span>Bộ đề được lưu trên máy</span>
            </div>
            <span className="version">Note2Quiz · v{version}</span>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <span className="breadcrumb">
              Góc học tập <ChevronRight size={14} />
              <strong>
                {view === 'library'
                  ? 'Bộ đề của tôi'
                  : view === 'create'
                    ? 'Tạo bộ đề'
                    : view === 'settings'
                      ? 'Cài đặt AI'
                      : view === 'study'
                        ? 'Luyện tập'
                        : 'Chi tiết bộ đề'}
              </strong>
            </span>
            <span className="topbar-note">
              <span className="status-dot connected" /> Không gian học tập của bạn
            </span>
          </header>
          <main>
            {view === 'library' && (
              <>
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">HỌC THEO CÁCH CỦA BẠN</div>
                    <h1>Hôm nay, mình ôn gì?</h1>
                    <p>Biến tài liệu thành câu hỏi. Hiểu bài hơn qua mỗi lần luyện tập.</p>
                  </div>
                  <Button onClick={() => setView('create')}>
                    <Plus size={18} />
                    Tạo bộ đề
                  </Button>
                </div>
                <section className="hero">
                  <div className="hero-content">
                    <span className="pill">
                      <FileText size={14} />
                      Từ tài liệu đến bài ôn tập
                    </span>
                    <h2>
                      Tài liệu của bạn.
                      <br />
                      Cách ôn tập mới.
                    </h2>
                    <p>
                      Thêm PDF, Word hoặc PowerPoint để tạo
                      <br className="wide-only" /> bộ câu hỏi và bắt đầu luyện tập.
                    </p>
                    <Button onClick={() => setView('create')}>
                      Tạo từ tài liệu <ArrowRight size={17} />
                    </Button>
                    <span className="hero-formats">PDF · DOCX · PPTX · TXT</span>
                  </div>
                  <Illustration />
                </section>
                <div className="stats">
                  <Stat
                    icon={<Layers3 size={21} />}
                    value={state?.decks.length ?? 0}
                    label="Bộ đề của bạn"
                  />
                  <Stat icon={<FileText size={21} />} value={total} label="Câu hỏi đã lưu" />
                  <Stat
                    icon={<CheckCircle2 size={21} />}
                    value={studied}
                    label="Câu đã luyện tập"
                  />
                  <Stat icon={<RotateCcw size={21} />} value={wrong} label="Câu cần ôn lại" />
                </div>
                {state?.job && state.job.status !== 'done' && (
                  <div className="notice job-inline">
                    <LoaderCircle size={20} className={running ? 'spin' : ''} />
                    <div>
                      <strong>
                        {running ? 'Đang tạo' : 'Đã tạm dừng'}: {state.job.options.title}
                      </strong>
                      <p>
                        {state.job.next}/{state.job.chunks.length} phần đã hoàn thành
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => setView('create')}>
                      Xem tiến độ <ArrowRight size={15} />
                    </Button>
                  </div>
                )}
                <section className="library-section">
                  <div className="section-heading">
                    <h2>
                      Bộ đề của tôi <span className="count-label">{state?.decks.length ?? 0}</span>
                    </h2>
                    <Button
                      variant="ghost"
                      disabled={!!busy}
                      onClick={() =>
                        task('Đang nhập bộ đề…', async () => {
                          const s = await api.importDeck();
                          if (s) {
                            setState(s);
                            inform('Đã nhập bộ đề.');
                          }
                        })
                      }
                    >
                      <Download size={16} />
                      Nhập bộ đề
                    </Button>
                  </div>
                  <div className="library-tools">
                    <div className="tabs" role="group" aria-label="Lọc bộ đề">
                      {[
                        ['all', 'Tất cả'],
                        ['progress', 'Đang học'],
                        ['wrong', 'Cần ôn lại'],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          className={filter === id ? 'selected' : ''}
                          onClick={() => setFilter(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="search">
                      <Search size={17} />
                      <input
                        aria-label="Tìm bộ đề"
                        placeholder="Tìm bộ đề…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                  </div>
                  {!state ? (
                    <div className="empty">
                      <LoaderCircle className="spin" />
                      <p>Đang mở thư viện…</p>
                    </div>
                  ) : !decks.length ? (
                    <div className="empty">
                      <span className="empty-icon">
                        <FolderOpen size={31} />
                      </span>
                      <h3>
                        {query || filter !== 'all'
                          ? 'Chưa có bộ đề phù hợp'
                          : 'Bộ đề đầu tiên đang chờ bạn'}
                      </h3>
                      <p>
                        {query || filter !== 'all'
                          ? 'Thử từ khóa hoặc bộ lọc khác nhé.'
                          : 'Thêm tài liệu để bắt đầu, hoặc thử một bài ôn mẫu.'}
                      </p>
                      {!query && filter === 'all' && (
                        <div className="button-row">
                          <Button
                            variant="secondary"
                            onClick={() =>
                              task('Đang mở đề mẫu…', async () => {
                                const s = await api.demo();
                                setState(s);
                                const d = s.decks.find((d) => d.isDemo);
                                if (d) openDeck(d.id);
                              })
                            }
                          >
                            <Play size={16} />
                            Thử bộ đề mẫu
                          </Button>
                          <Button onClick={() => setView('create')}>
                            <Plus size={16} />
                            Tạo bộ đề
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="deck-grid">
                      {decks.map((deck) => {
                        const complete = Object.keys(deck.results).length;
                        const mistakes = Object.values(deck.results).filter(
                          (r) => !r.correct,
                        ).length;
                        return (
                          <article className="deck-card" key={deck.id}>
                            <div className="card-top">
                              <span className="file-icon">
                                <FileText size={22} />
                              </span>
                              <span className="file-badge">
                                {deck.isDemo
                                  ? 'ĐỀ MẪU'
                                  : deck.fileName.split('.').at(-1)?.toUpperCase()}
                              </span>
                              <button
                                className="icon-button"
                                aria-label={`Xóa ${deck.title}`}
                                onClick={() => setDeleteId(deck.id)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                            <button className="card-title" onClick={() => openDeck(deck.id)}>
                              {deck.title}
                            </button>
                            <p className="card-source" title={deck.fileName}>
                              {deck.fileName}
                            </p>
                            <div className="card-meta">
                              <span>
                                <Layers3 size={14} />
                                {deck.questions.length} câu hỏi
                              </span>
                              <span>
                                <Clock3 size={14} />
                                {date(deck.createdAt)}
                              </span>
                            </div>
                            <div className="progress-track">
                              <div
                                style={{ width: `${(complete / deck.questions.length) * 100}%` }}
                              />
                            </div>
                            <div className="card-progress">
                              <span>
                                {complete}/{deck.questions.length} câu đã ôn
                              </span>
                              {mistakes > 0 && (
                                <span className="text-amber">{mistakes} câu sai</span>
                              )}
                            </div>
                            <Button
                              variant="secondary"
                              className="full-width"
                              onClick={() => openDeck(deck.id)}
                            >
                              {deck.session && !deck.session.submitted
                                ? 'Tiếp tục học'
                                : 'Mở bộ đề'}
                              <ArrowRight size={16} />
                            </Button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
                <div className="page-footer">
                  <ShieldCheck size={15} />
                  Luyện tập offline với bộ đề đã lưu. Tạo đề bằng Gemini cần kết nối mạng.
                </div>
              </>
            )}
            {view === 'create' && state && (
              <CreateView
                state={state}
                document={document}
                setDocument={setDocument}
                setState={setState}
                busy={busy}
                task={task}
                openDeck={openDeck}
                settings={() => setView('settings')}
              />
            )}
            {view === 'settings' && state && (
              <SettingsView
                state={state}
                setState={setState}
                busy={busy}
                task={task}
                inform={inform}
              />
            )}
            {view === 'deck' && active && (
              <DeckView
                deck={active}
                busy={busy}
                task={task}
                update={update}
                start={start}
                continueStudy={() => setView('study')}
                back={() => setView('library')}
                inform={inform}
              />
            )}
            {view === 'study' && active?.session && (
              <StudyView
                deck={active}
                busy={busy}
                task={task}
                update={update}
                back={() => setView('deck')}
                start={start}
              />
            )}
          </main>
        </div>
        {busy && (
          <div className="busy-indicator" role="status">
            <LoaderCircle size={16} className="spin" />
            {readProgress || busy}
            {!!readProgress && (
              <button
                className="icon-button"
                aria-label="Dừng đọc tài liệu"
                onClick={() =>
                  void api
                    .cancelDocument()
                    .catch((e) => setToast({ text: cleanError(e), error: true }))
                }
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
        {toast && (
          <div
            className={`toast ${toast.error ? 'error' : ''}`}
            role={toast.error ? 'alert' : 'status'}
          >
            {toast.error ? <XCircle size={19} /> : <CheckCircle2 size={19} />}
            <span>{toast.text}</span>
            <button
              className="icon-button"
              aria-label="Đóng thông báo"
              onClick={() => setToast(null)}
            >
              <X size={17} />
            </button>
          </div>
        )}
        {deleteId && (
          <Modal title="Xóa bộ đề?" onClose={() => setDeleteId(null)}>
            <p>Bộ đề và tiến độ luyện tập của bộ đề này sẽ bị xóa khỏi máy.</p>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setDeleteId(null)}>
                Giữ lại
              </Button>
              <Button
                variant="danger"
                disabled={!!busy}
                onClick={() =>
                  task('Đang xóa…', async () => {
                    setState(await api.deleteDeck(deleteId));
                    setDeleteId(null);
                  })
                }
              >
                Xóa bộ đề
              </Button>
            </div>
          </Modal>
        )}
      </div>
    </AssetContext.Provider>
  );
}
function cleanError(e: unknown) {
  return (e instanceof Error ? e.message : String(e)).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    '',
  );
}
function Stat({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return (
    <div className="stat">
      <span className="stat-icon">{icon}</span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}
type Task = <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
type Common = { state: AppState; setState: (s: AppState) => void; busy: string; task: Task };

function CreateView({
  state,
  setState,
  document,
  setDocument,
  busy,
  task,
  openDeck,
  settings,
}: Common & {
  document: DocumentData | null;
  setDocument: (d: DocumentData | null) => void;
  openDeck: (id: string) => void;
  settings: () => void;
}) {
  const [title, setTitle] = useState(document?.fileName.replace(/\.[^.]+$/, '') ?? '');
  const [count, setCount] = useState(20);
  const [difficulty, setDifficulty] = useState<GenerationOptions['difficulty']>('mixed');
  const [mode, setMode] = useState<GenerationOptions['mode']>('generate');
  const [drag, setDrag] = useState(false);
  const [method, setMethod] = useState<'offline' | 'ai'>('offline');
  const [draft, setDraft] = useState<OfflineImport | null>(null);
  const [sourceEdit, setSourceEdit] = useState<{ index: number; text: string } | null>(null);
  const aiSettingsRef = useRef<HTMLDivElement>(null);
  const job = state.job;
  async function loaded(d: DocumentData | null) {
    if (d) {
      setDocument(d);
      setDraft(null);
      setTitle(d.fileName.replace(/\.[^.]+$/, ''));
      if (method === 'offline') setDraft(await api.extractOffline(d.id));
    }
  }
  const pending = job && job.status !== 'done';
  const editSource = () => {
    if (document) setSourceEdit({ index: 0, text: document.units[0]?.text ?? '' });
  };
  return (
    <div className="narrow-page">
      <div className="eyebrow">TÀI LIỆU → CÂU HỎI → LUYỆN TẬP</div>
      <h1>Tạo bộ đề mới</h1>
      <p className="page-description">Thêm tài liệu của bạn, phần còn lại để Note2Quiz hỗ trợ.</p>
      {sourceEdit && document && (
        <Modal title="Sửa văn bản đã đọc" onClose={() => setSourceEdit(null)}>
          <p>
            Đối chiếu tài liệu gốc và sửa chữ OCR hoặc nhãn câu hỏi bị đọc sai. Thay đổi chỉ áp dụng
            cho bản nhập trong app.
          </p>
          <label className="field">
            Trang / vị trí
            <select
              value={sourceEdit.index}
              onChange={(e) => {
                const index = Number(e.target.value);
                setSourceEdit({ index, text: document.units[index].text });
              }}
            >
              {document.units.map((u, i) => (
                <option value={i} key={i}>
                  {i + 1}. {u.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Văn bản
            <textarea
              rows={14}
              maxLength={600000}
              value={sourceEdit.text}
              onChange={(e) => setSourceEdit({ ...sourceEdit, text: e.target.value })}
            />
          </label>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setSourceEdit(null)}>
              Hủy
            </Button>
            <Button
              disabled={!!busy}
              onClick={() =>
                task('Đang đọc lại bản đã sửa…', async () => {
                  const updated = await api.editSource({ documentId: document.id, ...sourceEdit });
                  setDocument(updated);
                  setDraft(await api.extractOffline(updated.id));
                  setSourceEdit(null);
                  setMethod('offline');
                })
              }
            >
              Áp dụng và đọc lại
            </Button>
          </div>
        </Modal>
      )}
      {job?.status === 'done' && (
        <div className="notice success">
          <CheckCircle2 />
          <div>
            <strong>{job.message}</strong>
            <p>Đáp án do AI đề xuất có thể cần chỉnh sửa.</p>
          </div>
          <Button onClick={() => openDeck(job.deckId!)}>
            Xem bộ đề <ArrowRight size={16} />
          </Button>
        </div>
      )}
      {pending ? (
        <section className="panel job-panel">
          <div className="section-heading">
            <h2>{job.status === 'running' ? 'Đang tạo câu hỏi' : 'Phiên tạo đề đã tạm dừng'}</h2>
            <span className="pill">
              {job.next}/{job.chunks.length} phần
            </span>
          </div>
          <h3>{job.options.title}</h3>
          <p>{job.document.fileName}</p>
          <div className="progress-track large">
            <div style={{ width: `${(job.next / job.chunks.length) * 100}%` }} />
          </div>
          <p className="job-message" role="status">
            {job.status === 'running' && <LoaderCircle className="spin" size={17} />} {job.message}
          </p>
          <p className="muted">
            Đã lưu {job.questions.length} câu hỏi. Khi tiếp tục, các phần hoàn thành sẽ được giữ
            lại.
          </p>
          <div className="button-row">
            {job.status === 'running' ? (
              <Button
                variant="secondary"
                disabled={!!busy}
                onClick={() =>
                  task('Đang tạm dừng…', async () => {
                    await api.pauseJob();
                    setState(await api.state());
                  })
                }
              >
                <Pause size={16} />
                Tạm dừng
              </Button>
            ) : (
              <>
                <Button
                  disabled={!!busy}
                  onClick={() =>
                    task('Đang tiếp tục…', async () => {
                      await api.resumeJob();
                      setState(await api.state());
                    })
                  }
                >
                  <Play size={16} />
                  Tiếp tục
                </Button>
                <Button variant="secondary" onClick={settings}>
                  Cài đặt AI
                </Button>
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() =>
                    task('Đang bỏ phiên…', async () => setState(await api.discardJob()))
                  }
                >
                  Bỏ phiên tạo đề
                </Button>
              </>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="step-heading">
              <span>1</span>
              <h2>Thêm tài liệu</h2>
            </div>
            <div
              className={`drop-zone ${drag ? 'dragging' : ''} ${document ? 'has-file' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const file = e.dataTransfer.files[0];
                if (file && !busy)
                  void task('Đang đọc tài liệu…', async () =>
                    loaded(await api.importDropped(file)),
                  );
              }}
            >
              {document ? (
                <>
                  <span className="upload-icon">
                    <FileText size={28} />
                  </span>
                  <h3>{document.fileName}</h3>
                  <p>
                    Đã đọc được văn bản · {document.units.length} phần ·{' '}
                    {document.characters.toLocaleString('vi-VN')} ký tự
                  </p>
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() =>
                      task('Đang đọc tài liệu…', async () => loaded(await api.chooseDocument()))
                    }
                  >
                    Chọn tài liệu khác
                  </Button>
                </>
              ) : (
                <>
                  <span className="upload-icon">
                    <Upload size={28} />
                  </span>
                  <h3>Kéo thả tài liệu vào đây</h3>
                  <p>PDF, Word, PowerPoint hoặc TXT · Tối đa 40 MB</p>
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() =>
                      task('Đang đọc tài liệu…', async () => loaded(await api.chooseDocument()))
                    }
                  >
                    <FolderOpen size={17} />
                    Chọn tài liệu
                  </Button>
                  <span className="small-note">
                    Đọc chữ và ảnh trong PDF/Word/PowerPoint bằng OCR Việt/Anh/Nhật trên máy.
                  </span>
                </>
              )}
            </div>
            {document && (
              <details className="source-preview" id="document-text">
                <summary>
                  Xem văn bản đã đọc <ChevronDown size={15} />
                </summary>
                <div className="source-scroll">
                  {document.units.slice(0, 5).map((u, i) => (
                    <div key={i}>
                      <strong>{u.label}</strong>
                      <p>{u.text.slice(0, 2500)}</p>
                    </div>
                  ))}
                  {document.units.length > 5 && <p>Đang xem 5 phần đầu của tài liệu.</p>}
                </div>
                <Button variant="secondary" disabled={!!busy} onClick={editSource}>
                  <Pencil size={16} />
                  Sửa văn bản đã đọc
                </Button>
              </details>
            )}
            {!!document?.warnings.length && (
              <div className="notice warning">
                <FileText size={18} />
                <div>
                  {document.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              </div>
            )}
          </section>
          <section className="panel">
            <div className="step-heading">
              <span>2</span>
              <h2>Thiết lập bộ đề</h2>
            </div>
            <label className="field">
              Tên bộ đề
              <input
                maxLength={160}
                placeholder="Ví dụ: Sinh học — Chương 1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="field">
              Cách tạo bộ đề
              <select
                aria-label="Cách tạo bộ đề"
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
              >
                <option value="offline">Không cần key — chuyển đề trắc nghiệm có sẵn</option>
                <option value="ai">Dùng Gemini — tạo hoặc trích câu hỏi bằng AI</option>
              </select>
            </label>
            {method === 'ai' && (
              <div ref={aiSettingsRef} tabIndex={-1}>
                <div className="form-grid">
                  <label className="field">
                    Số câu hỏi
                    <input
                      type="number"
                      min={4}
                      max={100}
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                    />
                    <span className="field-help">Từ 4 đến 100 câu, tùy nội dung tài liệu.</span>
                  </label>
                  <label className="field">
                    Độ khó
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                    >
                      <option value="mixed">Kết hợp các mức độ</option>
                      <option value="easy">Cơ bản</option>
                      <option value="medium">Vừa sức</option>
                      <option value="hard">Nâng cao</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  Cách tạo câu hỏi
                  <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                    <option value="generate">Tạo câu hỏi từ nội dung tài liệu</option>
                    <option value="extract">Chuyển câu trắc nghiệm có sẵn thành bộ đề</option>
                  </select>
                </label>
              </div>
            )}
          </section>
          <div className="privacy-line">
            <ShieldCheck size={18} />
            <p>
              {method === 'offline'
                ? 'Đọc đề có sẵn trên máy, không cần key. Nhận 2–8 lựa chọn bằng chữ hoặc số và đáp án gốc. Bố cục chưa nhận được sẽ có thông báo và lựa chọn dùng AI.'
                : 'Nội dung văn bản sẽ được gửi trực tiếp đến Google bằng API key của bạn. Bộ đề được lưu trên máy.'}
            </p>
          </div>
          {method === 'offline' ? (
            <>
              <div className="create-footer">
                <span>
                  <ShieldCheck size={16} />
                  Không cần API key · OCR offline
                </span>
                <Button
                  disabled={!!busy || !document || !title.trim()}
                  onClick={() =>
                    task('Đang chuyển đề có sẵn…', async () =>
                      setDraft(await api.extractOffline(document!.id)),
                    )
                  }
                >
                  Đọc câu hỏi có sẵn <ArrowRight size={17} />
                </Button>
              </div>
              {draft && (
                <OfflineReview
                  draft={draft}
                  setDraft={setDraft}
                  busy={busy}
                  onEditSource={editSource}
                  onUseAI={() => {
                    setMode('extract');
                    setCount(
                      Math.min(
                        100,
                        Math.max(4, draft.report.expected ?? draft.report.detected ?? 20),
                      ),
                    );
                    setMethod('ai');
                    requestAnimationFrame(() => {
                      aiSettingsRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      });
                      aiSettingsRef.current?.focus({ preventScroll: true });
                    });
                  }}
                  onSave={(questions) =>
                    task('Đang lưu bộ đề…', async () => {
                      const result = await api.saveOffline({
                        documentId: document!.id,
                        title,
                        questions,
                      });
                      setState(result.state);
                      openDeck(result.deckId);
                    })
                  }
                />
              )}
            </>
          ) : !state.keys.length ? (
            <div className="notice">
              <KeyRound size={20} />
              <div>
                <strong>Tạo đề bằng Gemini cần API key</strong>
                <p>
                  Làm bộ đề đã lưu, nhập bộ đề và thử đề mẫu đều không cần key. Key chỉ dùng khi gọi
                  AI.
                </p>
              </div>
              <Button variant="secondary" onClick={settings}>
                Cài đặt AI <ArrowRight size={16} />
              </Button>
            </div>
          ) : (
            <div className="create-footer">
              <span>
                <span className="status-dot connected" />
                {state.keys.length} key đã lưu · {state.settings.model}
              </span>
              <Button
                disabled={
                  !!busy ||
                  !document ||
                  !title.trim() ||
                  !Number.isInteger(count) ||
                  count < 4 ||
                  count > 100
                }
                onClick={() =>
                  task('Đang bắt đầu…', async () => {
                    await api.generate({
                      documentId: document!.id,
                      options: { title, count, difficulty, mode },
                    });
                    setState(await api.state());
                  })
                }
              >
                Tạo câu hỏi <ArrowRight size={17} />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
function OfflineReview({
  draft,
  setDraft,
  busy,
  onSave,
  onUseAI,
  onEditSource,
}: {
  draft: OfflineImport;
  setDraft: (draft: OfflineImport) => void;
  busy: string;
  onSave: (questions: Question[]) => Promise<unknown>;
  onUseAI: () => void;
  onEditSource: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [framesChecked, setFramesChecked] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const firstId = draft.questions[0]?.id;
  useEffect(() => {
    setConfirmed(false);
    setFramesChecked(false);
    resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    resultRef.current?.focus({ preventScroll: true });
  }, [firstId]);
  const missing = draft.questions.filter(
    (q) =>
      q.answerIndex === null ||
      (!!expectedAnswers(q.text) && correctAnswers(q).length !== expectedAnswers(q.text)),
  ).length;
  const invalid = draft.questions.some((q) => !q.text.trim() || q.options.some((o) => !o.trim()));
  const empty = !draft.questions.length;
  const partial =
    draft.report.skipped.length > 0 ||
    !!draft.report.unresolvedFrames?.length ||
    (draft.report.expected !== null && draft.questions.length < draft.report.expected);
  const change = (index: number, patch: Partial<OfflineQuestion>) => {
    setConfirmed(false);
    setDraft({
      ...draft,
      questions: draft.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    });
  };
  return (
    <section
      ref={resultRef}
      tabIndex={-1}
      className="panel offline-review"
      aria-label="Kết quả đọc đề"
    >
      <div className="section-heading">
        <h2>
          {empty
            ? 'Đã đọc tài liệu, chưa tách được câu hỏi'
            : partial
              ? 'Đã nhận một phần đề'
              : `Đã nhận ${draft.questions.length} câu hỏi`}
        </h2>
        {!empty && (
          <span className="count-label">
            {missing ? `${missing} câu cần chọn đáp án` : 'Có đủ đáp án gốc'}
          </span>
        )}
      </div>
      <div
        className={`notice ${empty || partial || missing || draft.report.duplicateOptions.length ? 'warning' : 'success'}`}
        role="status"
      >
        <FileText size={18} />
        <div>
          {draft.warnings.slice(1).map((warning, i) => (
            <p key={i}>{warning}</p>
          ))}
          <p>
            {empty
              ? 'Bố cục này chưa được bộ đọc trên máy nhận diện. Bạn không cần sửa đề về một mẫu cố định: hãy thử AI để phân tích văn bản.'
              : `Đã lấy ${draft.questions.length} câu và ${draft.questions.length - missing} đáp án từ tài liệu. Kiểm tra bên dưới rồi lưu để bắt đầu ôn.`}
          </p>
          {!!missing && (
            <p>
              Không tìm thấy hoặc đáp án không thống nhất: app để trống, không tự đoán. Chọn đáp án
              sau khi đối chiếu bản gốc.
            </p>
          )}
          {(empty || partial) && (
            <div className="button-row import-actions">
              <Button variant="secondary" onClick={onUseAI}>
                Thử nhận dạng bằng AI <ArrowRight size={16} />
              </Button>
              <Button variant="secondary" onClick={onEditSource}>
                <Pencil size={16} />
                Sửa chữ và đọc lại offline
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const preview = window.document.getElementById(
                    'document-text',
                  ) as HTMLDetailsElement | null;
                  if (preview) {
                    preview.open = true;
                    preview.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    preview.querySelector('summary')?.focus();
                  }
                }}
              >
                Xem văn bản đã đọc
              </Button>
            </div>
          )}
          {(empty || partial) && (
            <p>
              Chọn AI sẽ mở thiết lập để bạn xem trước. Chỉ khi bấm “Tạo câu hỏi”, văn bản mới được
              gửi đến Google bằng key của bạn.
            </p>
          )}
        </div>
      </div>
      {!!draft.report.skipped.length && (
        <details className="source-preview">
          <summary>Các câu chưa nhập được ({draft.report.skipped.length})</summary>
          <ul>
            {draft.report.skipped.map((s, i) => (
              <li key={i}>
                Câu {s.number}: {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!!draft.report.unresolvedFrames?.length && (
        <details className="unresolved-frames">
          <summary>Khung cần xem lại ({draft.report.unresolvedFrames.length})</summary>
          <p>
            Kiểm tra các ảnh này. Bạn có thể nhập tay câu chưa đọc được hoặc bỏ qua ảnh ngoài đề.
          </p>
          {draft.report.unresolvedFrames.map((frame) => (
            <details key={frame.id} className="question-preview">
              <summary>
                {frame.label} · {frame.reason}
              </summary>
              <SourceImages ids={frame.assetIds} />
              <pre className="frame-ocr">{frame.text || 'Chưa nhận được chữ.'}</pre>
              <div className="button-row">
                <Button
                  variant="secondary"
                  disabled={!!busy}
                  onClick={() => {
                    setConfirmed(false);
                    setFramesChecked(false);
                    setDraft({
                      ...draft,
                      questions: [
                        ...draft.questions,
                        {
                          id: crypto.randomUUID(),
                          text: 'Xem ảnh câu hỏi gốc.',
                          options: ['', '', '', ''],
                          answerIndex: null,
                          explanation: '',
                          sourceLabel: frame.label,
                          sourceQuote: frame.text.slice(0, 8000),
                          needsReview: true,
                          sourceAssetIds: frame.assetIds,
                          showSourceImage: true,
                          importWarnings: [
                            'Câu thêm từ khung chưa nhận được; cần nhập lựa chọn và đối chiếu đáp án.',
                          ],
                        },
                      ],
                      report: {
                        ...draft.report,
                        unresolvedFrames: draft.report.unresolvedFrames!.filter(
                          (f) => f.id !== frame.id,
                        ),
                      },
                    });
                  }}
                >
                  Thêm khung này thành câu hỏi
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setConfirmed(false);
                    setDraft({
                      ...draft,
                      report: {
                        ...draft.report,
                        unresolvedFrames: draft.report.unresolvedFrames!.filter(
                          (f) => f.id !== frame.id,
                        ),
                      },
                    });
                  }}
                >
                  Bỏ qua khung ngoài đề
                </Button>
              </div>
            </details>
          ))}
        </details>
      )}
      {!!draft.report.unresolvedFrames?.length && (
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={framesChecked}
            onChange={(e) => setFramesChecked(e.target.checked)}
          />
          Tôi đã xem các khung chưa nhận và xác nhận bỏ qua chúng
        </label>
      )}
      {!empty && <h3>Kiểm tra đề trước khi lưu</h3>}
      {draft.questions.map((q, index) => (
        <details
          key={q.id}
          className="question-preview"
          open={q.answerIndex === null ? true : undefined}
        >
          <summary>
            <span className="question-number">{index + 1}</span>
            <span>
              {q.text}
              {q.answerIndex === null && <small className="review-tag">Chưa có đáp án đúng</small>}
              {!!q.importWarnings?.length && (
                <small className="review-tag">Cần kiểm tra cách đọc / ghép câu</small>
              )}
              {new Set(q.options.map((o) => o.trim())).size !== q.options.length && (
                <small className="review-tag">Bản gốc có lựa chọn trùng</small>
              )}
            </span>
            <ChevronDown size={16} />
          </summary>
          <div className="question-preview-body">
            <div className={q.sourceAssetIds?.length ? 'review-grid' : ''}>
              {!!q.sourceAssetIds?.length && (
                <aside className="review-original">
                  <strong>Ảnh gốc · đối chiếu câu và đáp án</strong>
                  <SourceImages ids={q.sourceAssetIds} />
                </aside>
              )}
              <div className="review-fields">
                {!!q.importWarnings?.length && (
                  <div className="notice warning">{q.importWarnings.join(' ')}</div>
                )}
                {!!q.context && (
                  <label className="field">
                    Hướng dẫn / ngữ cảnh
                    <textarea
                      maxLength={2000}
                      rows={3}
                      value={q.context}
                      onChange={(e) => change(index, { context: e.target.value })}
                    />
                  </label>
                )}
                <label className="field">
                  Nội dung câu {index + 1}
                  <textarea
                    maxLength={5000}
                    value={q.text}
                    rows={2}
                    onChange={(e) => change(index, { text: e.target.value })}
                  />
                </label>
                {q.options.map((option, i) => (
                  <label className="field" key={i}>
                    Lựa chọn {letters[i]}
                    <input
                      maxLength={2000}
                      value={option}
                      onChange={(e) =>
                        change(index, {
                          options: q.options.map((o, j) => (j === i ? e.target.value : o)),
                        })
                      }
                    />
                  </label>
                ))}
                <AnswerEditor
                  question={q}
                  label={`Đáp án đúng câu ${index + 1}`}
                  disabled={!!busy}
                  onChange={(patch) => change(index, patch)}
                />
                <Source question={{ ...q, answerIndex: q.answerIndex ?? 0 }} />
                <Button
                  variant="ghost"
                  onClick={() => {
                    setConfirmed(false);
                    setDraft({
                      ...draft,
                      questions: draft.questions.filter((_, i) => i !== index),
                    });
                  }}
                >
                  <Trash2 size={15} />
                  Bỏ câu này
                </Button>
              </div>
            </div>
          </div>
        </details>
      ))}
      {!!draft.questions.length && (
        <>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Tôi đã đối chiếu câu hỏi và đáp án với tài liệu gốc
          </label>
          <Button
            disabled={
              !!busy ||
              !!missing ||
              invalid ||
              !confirmed ||
              (!!draft.report.unresolvedFrames?.length && !framesChecked)
            }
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
            <Check size={16} />
            Lưu bộ đề đã kiểm tra
          </Button>
          {(missing > 0 || invalid) && (
            <p className="field-help">
              {missing ? `Cần chọn đáp án cho ${missing} câu trước khi lưu. ` : ''}
              {invalid ? 'Điền đầy đủ nội dung câu hỏi và các lựa chọn.' : ''}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function SettingsView({
  state,
  setState,
  busy,
  task,
  inform,
}: Common & { inform: (s: string) => void }) {
  const [text, setText] = useState('');
  const [project, setProject] = useState('');
  const [model, setModel] = useState(state.settings.model);
  const [models, setModels] = useState<string[]>([]);
  const parsed = parseApiKeys(text);
  return (
    <div className="narrow-page">
      <div className="eyebrow">AI CỦA BẠN, KEY CỦA BẠN</div>
      <h1>Cài đặt AI</h1>
      <p className="page-description">Kết nối Gemini bằng API key từ Google AI Studio.</p>
      <section className="panel">
        <div className="section-heading">
          <h2>
            <KeyRound size={20} />
            API key của bạn
          </h2>
          <span className="count-label" data-testid="saved-key-count">
            Đã lưu {state.keys.length}/{MAX_KEYS} key
          </span>
        </div>
        <p className="muted">
          Dán cả danh sách từ Google AI Studio: ngăn cách bằng dấu phẩy, xuống dòng hoặc dạng
          [key1,key2,…]. Hỗ trợ key AIza và AQ.
        </p>
        <Button
          variant="ghost"
          onClick={() => task('Đang mở Google AI Studio…', () => api.openAiStudio())}
        >
          Mở Google AI Studio <ArrowUpRight size={15} />
        </Button>
        <div className="field">
          <label htmlFor="api-key-input">API key</label>
          <span className="key-paste-tools">
            <Button
              variant="secondary"
              disabled={!!busy}
              onClick={() =>
                task('Đang dán danh sách…', async () => setText(await api.pasteApiKeys()))
              }
            >
              <ClipboardPaste size={15} />
              Dán danh sách
            </Button>
            {!!text && (
              <Button variant="ghost" onClick={() => setText('')}>
                Xóa nội dung
              </Button>
            )}
          </span>
          <textarea
            id="api-key-input"
            className="key-input"
            aria-label="API key"
            autoComplete="off"
            spellCheck={false}
            placeholder="[AQ.…, AQ.…, AIza…] hoặc mỗi key một dòng"
            maxLength={MAX_KEY_INPUT}
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span
            className={`key-input-summary ${parsed.invalidPositions.length ? 'has-error' : ''}`}
            data-testid="key-input-summary"
            role="status"
            aria-live="polite"
          >
            Nhận diện {parsed.keys.length} key
            {parsed.duplicates ? ` · ${parsed.duplicates} key trùng trong danh sách` : ''}
            {parsed.invalidPositions.length
              ? ` · ${parsed.invalidPositions.length} mục chưa đúng định dạng (vị trí ${parsed.invalidPositions.slice(0, 6).join(', ')})`
              : ''}
          </span>
          <span className="field-help">
            Đây là kiểm tra định dạng. Bấm “Kiểm tra” sau khi lưu để kiểm tra kết nối Google.
          </span>
        </div>
        <label className="field">
          Nhóm project <span className="optional">(không bắt buộc)</span>
          <input
            placeholder="Ví dụ: project-hoc-tap"
            maxLength={100}
            value={project}
            onChange={(e) => setProject(e.target.value)}
          />
          <span className="field-help">
            Đặt cùng tên nhóm cho các key thuộc cùng một Google Cloud project.
          </span>
        </label>
        <Button
          disabled={
            !!busy ||
            !parsed.keys.length ||
            !!parsed.invalidPositions.length ||
            state.job?.status === 'running'
          }
          onClick={() =>
            task('Đang lưu key…', async () => {
              const result = await api.addKeys({ text, project });
              setState(result.state);
              setText('');
              inform(
                `Đã thêm ${result.added} key; tổng ${result.state.keys.length} key đã lưu.${result.duplicates ? ` Bỏ qua ${result.duplicates} key trùng.` : ''}`,
              );
            })
          }
        >
          <Plus size={17} />
          {parsed.keys.length ? `Thêm ${parsed.keys.length} key` : 'Thêm key'}
        </Button>
        <div className="key-list">
          {state.keys.map((key) => (
            <div className="key-row" key={key.id}>
              <span className="key-symbol">
                <KeyRound size={18} />
              </span>
              <div className="key-detail">
                <strong>{key.label}</strong>
                <span>
                  {key.project || 'Chưa gắn nhóm project'} ·{' '}
                  {key.status === 'invalid'
                    ? 'Cần kiểm tra'
                    : key.until && key.until > Date.now()
                      ? 'Đang chờ quota'
                      : 'Đã lưu'}
                </span>
                {key.message && (
                  <small>
                    {key.message}
                    {key.until && key.until > Date.now()
                      ? ` Thử sau ${new Date(key.until).toLocaleString('vi-VN')}.`
                      : ''}
                  </small>
                )}
              </div>
              <Button
                variant="ghost"
                disabled={!!busy || state.job?.status === 'running'}
                onClick={() =>
                  task('Đang kiểm tra kết nối…', async () => {
                    const result = await api.checkKey(key.id);
                    setModels(result.models);
                    setState(await api.state());
                    inform(result.message);
                  })
                }
              >
                Kiểm tra
              </Button>
              <button
                className="icon-button"
                aria-label={`Xóa ${key.label}`}
                disabled={!!busy || state.job?.status === 'running'}
                onClick={() =>
                  task('Đang xóa key…', async () => setState(await api.removeKey(key.id)))
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
        <div className="notice warning">
          <Clock3 size={19} />
          <div>
            <strong>Hạn mức được tính theo project</strong>
            <p>
              Nhiều key cùng project dùng chung quota. Khi chạm giới hạn, ứng dụng tạm nghỉ nhóm đó
              và kiểm tra cấu hình khác; nếu không còn cấu hình khả dụng, tiến độ được giữ lại.
            </p>
          </div>
        </div>
      </section>
      <section className="panel">
        <h2>Model tạo câu hỏi</h2>
        <label className="field">
          Tên model
          <input
            list="gemini-models"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="gemini-flash-latest"
          />
          <datalist id="gemini-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <span className="field-help">
            Bấm “Kiểm tra” ở một key để lấy danh sách model. Quyền sử dụng và free tier tùy project.
          </span>
        </label>
        <Button
          variant="secondary"
          disabled={!!busy || !model.trim() || state.job?.status === 'running'}
          onClick={() =>
            task('Đang lưu model…', async () => {
              setState(await api.saveSettings({ model }));
              inform('Đã lưu model.');
            })
          }
        >
          Lưu model
        </Button>
      </section>
      <div className="privacy-line">
        <ShieldCheck size={20} />
        <p>
          Key được mã hóa bằng cơ chế bảo vệ của hệ điều hành. Key không được đưa vào bộ đề xuất ra
          hoặc trả về giao diện sau khi lưu.
        </p>
      </div>
    </div>
  );
}
type DeckProps = {
  deck: Deck;
  busy: string;
  task: Task;
  update: (d: Deck) => Promise<void>;
  start: (d: Deck, m: StudySession['mode']) => Promise<void>;
  back: () => void;
};
function DeckView({
  deck,
  busy,
  task,
  update,
  start,
  back,
  continueStudy,
  inform,
}: DeckProps & { continueStudy: () => void; inform: (s: string) => void }) {
  const [editing, setEditing] = useState<OfflineQuestion | null>(null);
  const [title, setTitle] = useState(deck.title);
  const [editTitle, setEditTitle] = useState(false);
  const [replaceMode, setReplaceMode] = useState<StudySession['mode'] | null>(null);
  const wrong = Object.values(deck.results).filter((r) => !r.correct).length;
  function begin(mode: StudySession['mode']) {
    if (deck.session && !deck.session.submitted) setReplaceMode(mode);
    else void start(deck, mode);
  }
  return (
    <>
      <button className="back-link" onClick={back}>
        <ArrowLeft size={16} />
        Bộ đề của tôi
      </button>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{deck.isDemo ? 'BỘ ĐỀ MẪU' : 'BỘ ĐỀ CỦA BẠN'}</div>
          <div className="title-row">
            <h1>{deck.title}</h1>
            <button
              className="icon-button"
              aria-label="Đổi tên bộ đề"
              onClick={() => setEditTitle(true)}
            >
              <Pencil size={17} />
            </button>
          </div>
          <p>
            {deck.questions.length} câu hỏi · {deck.fileName}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={!!busy}
          onClick={() =>
            task('Đang xuất bộ đề…', async () => {
              if (await api.exportDeck(deck.id))
                inform('Đã xuất bộ đề. Không bao gồm key hoặc tiến độ cá nhân.');
            })
          }
        >
          <Download size={17} />
          Xuất bộ đề
        </Button>
      </div>
      {deck.session && !deck.session.submitted && (
        <div className="notice">
          <BookOpen size={21} />
          <div>
            <strong>Bạn có một bài đang làm</strong>
            <p>
              Đã trả lời {Object.keys(deck.session.answers).length}/
              {deck.session.questionIds.length} câu. Tiến độ đã được lưu.
            </p>
          </div>
          <Button onClick={continueStudy}>
            Học tiếp <ArrowRight size={16} />
          </Button>
        </div>
      )}
      <div className="study-modes">
        <button onClick={() => begin('practice')} disabled={!!busy}>
          <span className="mode-icon">
            <BookOpen size={25} />
          </span>
          <h3>Luyện tập</h3>
          <p>Biết đúng, sai ngay sau mỗi câu.</p>
          <span>
            Bắt đầu học <ArrowRight size={16} />
          </span>
        </button>
        <button onClick={() => begin('exam')} disabled={!!busy}>
          <span className="mode-icon blue">
            <GraduationCap size={25} />
          </span>
          <h3>Thi thử</h3>
          <p>Làm hết bài rồi xem kết quả.</p>
          <span>
            Bắt đầu làm bài <ArrowRight size={16} />
          </span>
        </button>
        <button onClick={() => begin('wrong')} disabled={!!busy || !wrong}>
          <span className="mode-icon amber">
            <RotateCcw size={25} />
          </span>
          <h3>
            Ôn câu sai <span className="count-label">{wrong}</span>
          </h3>
          <p>Tập trung vào phần cần ôn lại.</p>
          <span>
            {wrong ? 'Ôn lại ngay' : 'Chưa có câu trả lời sai'}{' '}
            {wrong > 0 && <ArrowRight size={16} />}
          </span>
        </button>
      </div>
      {!deck.isDemo && (
        <div className="notice warning">
          <ShieldCheck size={19} />
          <div>
            <strong>Kiểm tra trước khi học</strong>
            <p>
              Đáp án do AI đề xuất có thể sai. Đối chiếu trích đoạn nguồn và chỉnh sửa khi cần.
              {deck.questions.some((q) => q.needsReview) &&
                ` Có ${deck.questions.filter((q) => q.needsReview).length} câu cần kiểm tra nguồn.`}
            </p>
          </div>
        </div>
      )}
      <section className="panel">
        <div className="section-heading">
          <h2>Câu hỏi trong bộ đề</h2>
          <span className="muted">{deck.questions.length} câu</span>
        </div>
        <div className="question-list">
          {deck.questions.map((q, i) => (
            <details key={q.id} className="question-preview">
              <summary>
                <span className="question-number">{i + 1}</span>
                <span>
                  {q.text}
                  {q.needsReview && <small className="review-tag">Cần kiểm tra nguồn</small>}
                </span>
                <ChevronDown size={17} />
              </summary>
              <div className="question-preview-body">
                {q.context && <p className="question-context">{q.context}</p>}
                <div className="preview-options">
                  {q.options.map((o, j) => (
                    <div className={correctAnswers(q).includes(j) ? 'correct' : ''} key={j}>
                      <strong>{letters[j]}</strong>
                      {o}
                      {correctAnswers(q).includes(j) && <Check size={17} />}
                    </div>
                  ))}
                </div>
                <p>
                  <strong>Giải thích: </strong>
                  {q.explanation}
                </p>
                <Source question={q} />
                <Button variant="ghost" onClick={() => setEditing(structuredClone(q))}>
                  <Pencil size={15} />
                  Sửa câu hỏi
                </Button>
              </div>
            </details>
          ))}
        </div>
      </section>
      {editing && (
        <Modal title="Sửa câu hỏi" onClose={() => setEditing(null)}>
          {!!editing.context && (
            <label className="field">
              Hướng dẫn / ngữ cảnh
              <textarea
                maxLength={2000}
                rows={3}
                value={editing.context}
                onChange={(e) => setEditing({ ...editing, context: e.target.value })}
              />
            </label>
          )}
          <label className="field">
            Câu hỏi
            <textarea
              rows={3}
              value={editing.text}
              onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            />
          </label>
          {editing.options.map((o, i) => (
            <label key={i} className="field">
              Đáp án {letters[i]}
              <input
                value={o}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    options: editing.options.map((v, j) => (j === i ? e.target.value : v)),
                  })
                }
              />
            </label>
          ))}
          <AnswerEditor
            question={editing}
            label="Đáp án đúng"
            disabled={!!busy}
            onChange={(patch) => setEditing({ ...editing, ...patch })}
          />
          <label className="field">
            Giải thích
            <textarea
              rows={3}
              value={editing.explanation}
              onChange={(e) => setEditing({ ...editing, explanation: e.target.value })}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={!editing.needsReview}
              onChange={(e) => setEditing({ ...editing, needsReview: !e.target.checked })}
            />
            Tôi đã kiểm tra câu hỏi và đáp án
          </label>
          <p className="field-help">
            Lưu chỉnh sửa sẽ xóa kết quả cũ của câu này và đặt lại bài đang làm.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Hủy
            </Button>
            <Button
              disabled={
                !!busy ||
                editing.answerIndex === null ||
                !editing.text.trim() ||
                editing.options.some((o) => !o.trim())
              }
              onClick={() =>
                task('Đang lưu câu hỏi…', async () => {
                  const results = { ...deck.results };
                  delete results[editing.id];
                  await update({
                    ...deck,
                    questions: deck.questions.map((q) =>
                      q.id === editing.id ? { ...editing, answerIndex: editing.answerIndex! } : q,
                    ),
                    results,
                    session: null,
                  });
                  setEditing(null);
                })
              }
            >
              Lưu câu hỏi
            </Button>
          </div>
        </Modal>
      )}
      {editTitle && (
        <Modal title="Đổi tên bộ đề" onClose={() => setEditTitle(false)}>
          <label className="field">
            Tên bộ đề
            <input maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="modal-actions">
            <Button
              disabled={!!busy || !title.trim()}
              onClick={() =>
                task('Đang lưu tên…', async () => {
                  await update({ ...deck, title: title.trim() });
                  setEditTitle(false);
                })
              }
            >
              Lưu tên
            </Button>
          </div>
        </Modal>
      )}
      {replaceMode && (
        <Modal title="Bắt đầu bài mới?" onClose={() => setReplaceMode(null)}>
          <p>Bài đang làm sẽ được thay bằng bài mới. Lịch sử câu đúng, sai vẫn được giữ lại.</p>
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setReplaceMode(null);
                continueStudy();
              }}
            >
              Tiếp tục bài cũ
            </Button>
            <Button
              onClick={() => {
                const mode = replaceMode;
                setReplaceMode(null);
                void start(deck, mode);
              }}
            >
              Bắt đầu bài mới
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
function Source({ question: q }: { question: Question }) {
  return (
    <details className="source-box">
      <summary>
        <FileText size={15} />
        {q.sourceLabel || 'Nguồn tài liệu'}
        <ChevronDown size={14} />
      </summary>
      <SourceImages ids={q.sourceAssetIds} />
      <blockquote>
        {q.sourceQuote || 'Chưa xác minh được trích đoạn nguồn. Hãy đối chiếu tài liệu gốc.'}
      </blockquote>
      {q.answerEvidence && (
        <p className="answer-evidence">
          <strong>Vị trí đáp án gốc:</strong> {q.answerEvidence.label}
          <br />
          {q.answerEvidence.text}
        </p>
      )}
    </details>
  );
}
function StudyView({ deck, busy, task, update, back, start }: DeckProps) {
  const [confirm, setConfirm] = useState(false);
  const session = deck.session!;
  const questions = session.questionIds
    .map((id) => deck.questions.find((q) => q.id === id))
    .filter((q): q is Question => !!q);
  const q = questions[session.index];
  const chosen = q ? session.answers[q.id] : undefined;
  const picked = selection(chosen);
  const draftPicks = q ? (session.drafts?.[q.id] ?? picked) : [];
  const reveal = session.mode !== 'exam' && chosen !== undefined;
  const effectiveAnswers: Record<string, Selection> = { ...session.answers };
  if (session.mode === 'exam')
    for (const [id, values] of Object.entries(session.drafts ?? {})) {
      if (values.length) effectiveAnswers[id] = values;
      else delete effectiveAnswers[id];
    }
  const answered = Object.keys(effectiveAnswers).length;
  const score = questions.filter((q) => isCorrect(q, effectiveAnswers[q.id])).length;
  const formatAnswer = (question: Question, value: Selection | undefined) =>
    selection(value)
      .map((i) => letters[i] + '. ' + question.options[i])
      .join(' · ') || 'Chưa trả lời';
  async function submitAnswer(value: Selection) {
    if (busy || reveal) return;
    await task('Đang lưu câu trả lời…', async () => {
      const next = { ...session, answers: { ...session.answers, [q.id]: value } };
      const results = { ...deck.results };
      if (session.mode !== 'exam')
        results[q.id] = {
          correct: isCorrect(q, value),
          attempts: (results[q.id]?.attempts ?? 0) + 1,
          lastAnswer: selection(value)[0] ?? -1,
          lastAnswers: selection(value),
        };
      await update({ ...deck, session: next, results });
    });
  }
  async function answer(index: number) {
    if (busy || reveal) return;
    if (!multiple(q)) {
      await submitAnswer(index);
      return;
    }
    const values = draftPicks.includes(index)
      ? draftPicks.filter((i) => i !== index)
      : [...draftPicks, index].sort((a, b) => a - b);
    await task('Đang lưu lựa chọn…', () =>
      update({ ...deck, session: { ...session, drafts: { ...session.drafts, [q.id]: values } } }),
    );
  }
  async function navigate(index: number) {
    await task('Đang lưu tiến độ…', () => update({ ...deck, session: { ...session, index } }));
  }
  async function finish() {
    await task('Đang lưu kết quả…', async () => {
      const results = { ...deck.results };
      if (session.mode === 'exam')
        for (const question of questions) {
          const value = effectiveAnswers[question.id];
          results[question.id] = {
            correct: isCorrect(question, value),
            attempts: (results[question.id]?.attempts ?? 0) + 1,
            lastAnswer: selection(value)[0] ?? -1,
            lastAnswers: selection(value),
          };
        }
      await update({
        ...deck,
        results,
        session: { ...session, answers: effectiveAnswers, submitted: true },
      });
      setConfirm(false);
    });
  }
  if (session.submitted)
    return (
      <div className="narrow-page">
        <button className="back-link" onClick={back}>
          <ArrowLeft size={16} />
          Về bộ đề
        </button>
        <section className="panel result-panel">
          <span className="result-icon">
            <GraduationCap size={38} />
          </span>
          <span className="eyebrow">ĐÃ HOÀN THÀNH</span>
          <h1>Thêm một bước tiến!</h1>
          <p>{deck.title}</p>
          <div className="result-score">
            {score}
            <span> / {questions.length}</span>
          </div>
          <p>câu trả lời đúng · {Math.round((score / questions.length) * 100)}%</p>
          <div className="result-stats">
            <span>
              <CheckCircle2 size={17} />
              {score} đúng
            </span>
            <span>
              <XCircle size={17} />
              {answered - score} sai
            </span>
            <span>{questions.length - answered} chưa trả lời</span>
          </div>
          <div className="button-row centered">
            <Button onClick={() => void start(deck, 'practice')}>
              <RotateCcw size={17} />
              Luyện lại
            </Button>
            <Button variant="secondary" onClick={back}>
              Về bộ đề
            </Button>
          </div>
        </section>
        <section className="panel">
          <h2>Xem lại bài làm</h2>
          {questions.map((question, i) => {
            const answer = effectiveAnswers[question.id];
            return (
              <details key={question.id} className="question-preview">
                <summary>
                  <span
                    className={`question-number ${isCorrect(question, answer) ? 'good' : 'bad'}`}
                  >
                    {i + 1}
                  </span>
                  <span>{question.text}</span>
                  <ChevronDown size={16} />
                </summary>
                <div className="question-preview-body">
                  <p>
                    Bạn chọn: <strong>{formatAnswer(question, answer)}</strong>
                  </p>
                  <p className="text-green">
                    Đáp án đúng: <strong>{formatAnswer(question, correctAnswers(question))}</strong>
                  </p>
                  <p>{question.explanation}</p>
                  <Source question={question} />
                </div>
              </details>
            );
          })}
        </section>
      </div>
    );
  if (!q)
    return (
      <div className="empty">
        <h2>Bài làm chưa có câu hỏi hợp lệ.</h2>
        <Button onClick={back}>Về bộ đề</Button>
      </div>
    );
  return (
    <>
      <button className="back-link" onClick={back}>
        <ArrowLeft size={16} />
        Lưu và về bộ đề
      </button>
      <div className="study-header">
        <div>
          <span className="eyebrow">
            {session.mode === 'exam'
              ? 'THI THỬ'
              : session.mode === 'wrong'
                ? 'ÔN CÂU SAI'
                : 'LUYỆN TẬP'}
          </span>
          <h1>{deck.title}</h1>
        </div>
        <Button variant="secondary" disabled={!!busy} onClick={() => setConfirm(true)}>
          {session.mode === 'exam' ? 'Nộp bài' : 'Kết thúc'} <CheckCheck size={17} />
        </Button>
      </div>
      <div className="study-layout">
        <section className="panel question-panel">
          <div className="question-top">
            <span>
              Câu <strong>{session.index + 1}</strong> / {questions.length}
            </span>
            <span>{answered} câu đã trả lời</span>
          </div>
          <div className="progress-track">
            <div style={{ width: `${(answered / questions.length) * 100}%` }} />
          </div>
          {q.context && <p className="question-context">{q.context}</p>}
          <h2>{q.text}</h2>
          <QuestionImage question={q} />
          {multiple(q) && (
            <p className="multi-instruction">
              Chọn tất cả đáp án đúng, rồi bấm{' '}
              {session.mode === 'exam' ? 'Ghi nhận đáp án' : 'Kiểm tra đáp án'}. Chọn đủ và không
              chọn thừa mới tính đúng.
            </p>
          )}
          <div className="answer-options">
            {q.options.map((option, i) => {
              const cls = reveal
                ? correctAnswers(q).includes(i)
                  ? 'correct'
                  : picked.includes(i)
                    ? 'incorrect'
                    : ''
                : (multiple(q) ? draftPicks : picked).includes(i)
                  ? 'chosen'
                  : '';
              return (
                <button
                  key={q.id + i}
                  className={`answer-option ${cls}`}
                  role={multiple(q) ? 'checkbox' : undefined}
                  aria-checked={multiple(q) ? draftPicks.includes(i) : undefined}
                  disabled={!!busy || reveal}
                  onClick={() => void answer(i)}
                >
                  {multiple(q) && (
                    <span className="choice-checkbox" aria-hidden="true">
                      {(reveal ? picked : draftPicks).includes(i) ? '✓' : ''}
                    </span>
                  )}
                  <span className="answer-letter">{letters[i]}</span>
                  <span>{option}</span>
                  {reveal && correctAnswers(q).includes(i) ? (
                    <CheckCircle2 size={21} />
                  ) : reveal && picked.includes(i) ? (
                    <XCircle size={21} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {multiple(q) && !reveal && (
            <Button
              disabled={!!busy || !draftPicks.length}
              onClick={() => void submitAnswer(draftPicks)}
            >
              {session.mode === 'exam' ? 'Ghi nhận đáp án' : 'Kiểm tra đáp án'}
            </Button>
          )}
          {reveal && (
            <div
              className={`answer-feedback ${isCorrect(q, chosen) ? 'good' : 'bad'}`}
              role="status"
            >
              <strong>
                {isCorrect(q, chosen) ? <CheckCircle2 size={20} /> : <XCircle size={20} />}{' '}
                {isCorrect(q, chosen)
                  ? 'Chính xác!'
                  : 'Chưa đúng. Đáp án đúng: ' +
                    correctAnswers(q)
                      .map((i) => letters[i])
                      .join(', ') +
                    '.'}
              </strong>
              <p>{q.explanation}</p>
              {q.needsReview && (
                <p className="text-amber">Câu này cần kiểm tra lại nguồn và đáp án.</p>
              )}
              <Source question={q} />
            </div>
          )}
          <div className="question-navigation">
            <Button
              variant="secondary"
              disabled={!!busy || session.index === 0}
              onClick={() => void navigate(session.index - 1)}
            >
              <ArrowLeft size={16} />
              Câu trước
            </Button>
            {session.index < questions.length - 1 ? (
              <Button disabled={!!busy} onClick={() => void navigate(session.index + 1)}>
                Câu tiếp <ArrowRight size={16} />
              </Button>
            ) : (
              <Button disabled={!!busy} onClick={() => setConfirm(true)}>
                {session.mode === 'exam' ? 'Nộp bài' : 'Xem kết quả'}
                <CheckCheck size={17} />
              </Button>
            )}
          </div>
        </section>
        <aside className="panel question-map">
          <h3>Danh sách câu hỏi</h3>
          <div className="question-map-grid">
            {questions.map((item, i) => {
              const answer = effectiveAnswers[item.id];
              return (
                <button
                  key={item.id}
                  aria-label={`Đến câu ${i + 1}`}
                  aria-current={i === session.index ? 'step' : undefined}
                  className={`${i === session.index ? 'current' : ''} ${answer !== undefined ? (session.mode === 'exam' ? 'filled' : isCorrect(item, answer) ? 'good' : 'bad') : ''}`}
                  disabled={!!busy}
                  onClick={() => void navigate(i)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p>
            <span className="status-dot connected" />
            Tiến độ được tự động lưu.
          </p>
          {session.mode === 'exam' && <p>Đáp án và giải thích sẽ hiện sau khi nộp bài.</p>}
        </aside>
      </div>
      {confirm && (
        <Modal
          title={session.mode === 'exam' ? 'Nộp bài thi thử?' : 'Kết thúc bài ôn?'}
          onClose={() => setConfirm(false)}
        >
          <p>
            Bạn đã trả lời {answered}/{questions.length} câu.
            {answered < questions.length
              ? ' Các câu chưa trả lời sẽ được tính là chưa hoàn thành.'
              : ''}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Làm tiếp
            </Button>
            <Button disabled={!!busy} onClick={() => void finish()}>
              Xem kết quả
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
