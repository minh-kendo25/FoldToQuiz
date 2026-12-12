import {
  t,
  quantity,
  locale,
  setLanguage,
  currentLanguage,
  type Language,
} from '../shared/i18n.js';
import { aiSources, splitSources, allocateChunks } from '../shared/request-plan';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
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
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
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
  UpdateState,
} from '../shared/model';
import { QuestionEditor } from './QuestionEditor';
import { Button } from './ui';
import { OfflineReview } from './OfflineReview';
import { AiActivity } from './AiActivity';
import { HelpView, type GuideTopic } from './HelpView';
import { UpdatePanel } from './UpdatePanel';
import { AssetContext, SourceImages, QuestionImage } from './SourceMedia';
import { correctAnswers, isCorrect, multiple, selection, type Selection } from '../shared/answers';
import { MAX_KEY_INPUT, MAX_KEYS, parseApiKeys } from '../shared/api-keys';
import { version } from '../package.json';

const api = window.note2quiz;
type View = 'library' | 'create' | 'help' | 'settings' | 'deck' | 'study';
const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const date = (value: string) =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(new Date(value));
function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand ${small ? 'small' : ''}`}>
      <img className="brand-icon" src={`${import.meta.env.BASE_URL}icon.png`} alt="" />
      <span>
        Fold<span className="brand-accent">To</span>Quiz
      </span>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent(onClose);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const root = ref.current;
    root?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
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
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <div className="section-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label={t('Đóng')} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>('library');
  const [guideTopic, setGuideTopic] = useState<GuideTopic>('study');
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'manual' });
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [document, setDocument] = useState<DocumentData | null>(null);
  const [busy, setBusy] = useState('');
  const [readProgress, setReadProgress] = useState('');
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const alive = useRef(true);
  const startupNoticeHandled = useRef(false);
  useEffect(() => {
    if (
      !state ||
      startupNoticeHandled.current ||
      updateState.status !== 'available' ||
      !updateState.startup
    )
      return;
    startupNoticeHandled.current = true;
    // If the user already started a task, leave the update in the sidebar.
    if (view === 'library' && !deleteId && !busy && !query && !updatesOpen) setUpdatesOpen(true);
  }, [state, updateState, view, deleteId, busy, query, updatesOpen]);
  useEffect(() => {
    alive.current = true;
    if (!api) {
      setToast({ text: t('Hãy mở FoldToQuiz bằng ứng dụng desktop (npm run dev).'), error: true });
      return;
    }
    api
      .state()
      .then((initial) => {
        if (alive.current) {
          setLanguage(initial.settings.language ?? 'vi');
          setState(initial);
        }
      })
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
    const offUpdates = api.onUpdate(setUpdateState);
    api
      .updateState()
      .then(setUpdateState)
      .catch(() => {});
    return () => {
      alive.current = false;
      offRead();
      offUpdates();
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
  function runUpdate(action: () => Promise<void>) {
    void action().catch((e) => setToast({ text: cleanError(e), error: true }));
  }
  const [changingLanguage, setChangingLanguage] = useState(false);
  async function selectLanguage(next: Language) {
    if (changingLanguage || !state || next === currentLanguage()) return;
    setChangingLanguage(true);
    try {
      await api.saveLanguage(next);
      setLanguage(next);
      setToast(null);
      setState(
        (previous) =>
          previous && { ...previous, settings: { ...previous.settings, language: next } },
      );
    } catch {
      setToast({ text: t('Không lưu được ngôn ngữ.'), error: true });
    } finally {
      setChangingLanguage(false);
    }
  }
  function openUpdates() {
    setUpdatesOpen(true);
    if (['idle', 'current', 'error'].includes(updateState.status)) runUpdate(api.checkUpdate);
  }
  async function update(deck: Deck) {
    const s = await api.saveDeck(deck);
    setState(s);
  }
  function openDeck(id: string) {
    setSelected(id);
    setView('deck');
  }
  function openHelp(topic: GuideTopic) {
    setGuideTopic(topic);
    setView('help');
  }
  function openDemo() {
    void task(t('Đang mở đề mẫu…'), async () => {
      const next = await api.demo();
      setState(next);
      const demo = next.decks.find((deck) => deck.isDemo);
      if (demo) openDeck(demo.id);
    });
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
    const success = await task(t('Đang mở bài ôn…'), async () => {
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
  const hasUpdate = updateState.status === 'available' || updateState.status === 'ready';
  const updateLabel =
    updateState.status === 'available'
      ? t('Có bản mới')
      : updateState.status === 'ready'
        ? t('Cài và mở lại')
        : updateState.status === 'downloading'
          ? t('Đang tải {0}%', updateState.percent)
          : t('Cập nhật');
  return (
    <AssetContext.Provider value={{ ...document?.assets, ...active?.assets }}>
      <div className="app-shell" aria-busy={!!busy}>
        <aside className="sidebar">
          <Brand />
          <div className="workspace-label">{t('GÓC HỌC TẬP')}</div>
          <nav aria-label={t('Điều hướng chính')}>
            <button
              className={`nav-item ${['library', 'deck', 'study'].includes(view) ? 'active' : ''}`}
              onClick={() => setView('library')}
              title={t('Bộ đề của tôi')}
            >
              <LayoutGrid size={19} />
              {t('Bộ đề của tôi')}
              <span className="nav-count">{state?.decks.length ?? 0}</span>
            </button>
            <button
              className={`nav-item ${view === 'create' ? 'active' : ''}`}
              onClick={() => setView('create')}
              title={t('Tạo bộ đề mới')}
            >
              <Plus size={19} />
              {t('Tạo bộ đề mới')}
            </button>
            <button
              className={`nav-item ${view === 'help' ? 'active' : ''}`}
              aria-current={view === 'help' ? 'page' : undefined}
              onClick={() => openHelp('study')}
              title={t('Hướng dẫn')}
            >
              <CircleHelp size={19} aria-hidden="true" />
              {t('Hướng dẫn')}
            </button>
          </nav>
          <div className="sidebar-bottom">
            <div className="language-switch" role="group" aria-label="Ngôn ngữ / Language">
              {(['vi', 'en'] as const).map((code) => (
                <button
                  type="button"
                  key={code}
                  lang={code}
                  aria-label={code === 'vi' ? 'Tiếng Việt' : 'English'}
                  title={code === 'vi' ? 'Tiếng Việt' : 'English'}
                  aria-pressed={currentLanguage() === code}
                  disabled={!state || changingLanguage || !!busy}
                  onClick={() => void selectLanguage(code)}
                >
                  <span>{code === 'vi' ? 'Tiếng Việt' : 'English'}</span>
                  <b aria-hidden="true">{code.toUpperCase()}</b>
                </button>
              ))}
            </div>
            <button
              className={`nav-item update-button ${hasUpdate ? 'update-highlight' : ''}`}
              title={updateLabel}
              aria-label={t('Cập nhật FoldToQuiz')}
              onClick={openUpdates}
            >
              <RefreshCw size={18} className={updateState.status === 'downloading' ? 'spin' : ''} />
              {updateLabel}
            </button>
            <button
              className={`nav-item ${view === 'settings' ? 'active' : ''}`}
              aria-label={t('Cài đặt Gemini')}
              aria-describedby="sidebar-key-count"
              onClick={() => setView('settings')}
            >
              <Settings2 size={19} />
              {t('Cài đặt Gemini')}
              <span
                id="sidebar-key-count"
                className="nav-count"
                aria-label={t('Số khóa API Gemini đã lưu')}
              >
                {state?.keys.length ?? 0}
              </span>
              <span className={`status-dot ${state?.keys.length ? 'connected' : ''}`} />
            </button>
            <div className="local-note">
              <ShieldCheck size={15} />
              <span>{t('Bộ đề được lưu trên máy')}</span>
            </div>
            <span className="version">FoldToQuiz · v{version}</span>
          </div>
        </aside>
        <div className="main-shell">
          <main>
            {view === 'library' && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>{t('Bộ đề của tôi')}</h1>
                    <p>{t('Chọn bộ đề để ôn tập, hoặc tạo bộ đề từ tài liệu của bạn.')}</p>
                  </div>
                  <Button onClick={() => setView('create')}>
                    <Plus size={18} />
                    {t('Tạo bộ đề')}
                  </Button>
                </div>
                {!!state?.decks.length && (
                  <div className="stats">
                    <Stat
                      icon={<Layers3 size={21} />}
                      value={state?.decks.length ?? 0}
                      label={t('Bộ đề của bạn')}
                    />
                    <Stat icon={<FileText size={21} />} value={total} label={t('Câu hỏi đã lưu')} />
                    <Stat
                      icon={<CheckCircle2 size={21} />}
                      value={studied}
                      label={t('Câu đã luyện tập')}
                    />
                    <Stat
                      icon={<RotateCcw size={21} />}
                      value={wrong}
                      label={t('Câu cần ôn lại')}
                    />
                  </div>
                )}
                {state?.job && state.job.status !== 'done' && (
                  <div className="notice job-inline">
                    <LoaderCircle size={20} className={running ? 'spin' : ''} />
                    <div>
                      <strong>
                        {running ? t('Đang tạo') : t('Đã tạm dừng')}: {state.job.options.title}
                      </strong>
                      <p>
                        {state.job.next}/{state.job.chunks.length} {t('phần đã hoàn thành')}
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => setView('create')}>
                      {t('Xem tiến độ')} <ArrowRight size={15} />
                    </Button>
                  </div>
                )}
                <section className="library-section">
                  <div className="section-heading">
                    <h2>
                      {t('Các bộ đề')}{' '}
                      <span className="count-label">{state?.decks.length ?? 0}</span>
                    </h2>
                    <Button
                      variant="ghost"
                      disabled={!!busy}
                      onClick={() =>
                        task(t('Đang nhập bộ đề…'), async () => {
                          const s = await api.importDeck();
                          if (s) {
                            setState(s);
                            inform(t('Đã nhập bộ đề.'));
                          }
                        })
                      }
                    >
                      <Download size={16} />
                      {t('Nhập bộ đề')}
                    </Button>
                  </div>
                  {!!state?.decks.length && (
                    <div className="library-tools">
                      <div className="tabs" role="group" aria-label={t('Lọc bộ đề')}>
                        {[
                          ['all', t('Tất cả')],
                          ['progress', t('Đang học')],
                          ['wrong', t('Cần ôn lại')],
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
                          aria-label={t('Tìm bộ đề')}
                          placeholder={t('Tìm bộ đề…')}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                  {!state ? (
                    <div className="empty">
                      <LoaderCircle className="spin" />
                      <p>{t('Đang mở thư viện…')}</p>
                    </div>
                  ) : !decks.length ? (
                    <div className="empty">
                      <span className="empty-icon">
                        <FolderOpen size={31} />
                      </span>
                      <h3>
                        {query || filter !== 'all'
                          ? t('Chưa có bộ đề phù hợp')
                          : t('Thư viện của bạn còn trống')}
                      </h3>
                      <p>
                        {query || filter !== 'all'
                          ? t('Thử từ khóa hoặc bộ lọc khác nhé.')
                          : t('Thêm PDF, Word hoặc PowerPoint để có bộ câu hỏi đầu tiên.')}
                      </p>
                      {!query && filter === 'all' && (
                        <div className="button-row">
                          <Button variant="secondary" onClick={openDemo} disabled={!!busy}>
                            <Play size={16} />
                            {t('Thử bộ đề mẫu')}
                          </Button>
                          <Button onClick={() => setView('create')}>
                            <Plus size={16} />
                            {t('Tạo bộ đề')}
                          </Button>
                          <Button variant="ghost" onClick={() => openHelp('study')}>
                            <CircleHelp size={16} aria-hidden="true" />
                            {t('Xem hướng dẫn')}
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
                                  ? t('ĐỀ MẪU')
                                  : deck.fileName.split('.').at(-1)?.toUpperCase()}
                              </span>
                              <button
                                className="icon-button"
                                aria-label={t('Xóa {0}', deck.title)}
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
                                {deck.questions.length} {quantity('câu hỏi', deck.questions.length)}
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
                                {complete}/{deck.questions.length} {t('câu đã ôn')}
                              </span>
                              {mistakes > 0 && (
                                <span className="text-amber">
                                  {mistakes} {t('câu sai')}
                                </span>
                              )}
                            </div>
                            <Button
                              variant="secondary"
                              className="full-width"
                              onClick={() => openDeck(deck.id)}
                            >
                              {deck.session && !deck.session.submitted
                                ? t('Tiếp tục học')
                                : t('Mở bộ đề')}
                              <ArrowRight size={16} />
                            </Button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
            {view === 'help' && (
              <HelpView
                initialTopic={guideTopic}
                canOpenDemo={!!state && !busy}
                onDemo={openDemo}
                onCreate={() => setView('create')}
                onSettings={() => setView('settings')}
                onStudio={() => task(t('Đang mở Google AI Studio…'), () => api.openAiStudio())}
                onQuota={() => task(t('Đang mở trang hạn mức…'), () => api.openGeminiQuota())}
                onRelease={openUpdates}
              />
            )}
            {state && (
              <div hidden={view !== 'create'}>
                <CreateView
                  active={view === 'create'}
                  state={state}
                  document={document}
                  setDocument={setDocument}
                  setState={setState}
                  busy={busy}
                  task={task}
                  openDeck={openDeck}
                  settings={() => setView('settings')}
                />
              </div>
            )}
            {state && (
              <div hidden={view !== 'settings'}>
                <SettingsView
                  state={state}
                  setState={setState}
                  busy={busy}
                  task={task}
                  inform={inform}
                  onHelp={() => openHelp('gemini')}
                />
              </div>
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
        {updatesOpen && (
          <Modal
            title={t('Cập nhật FoldToQuiz')}
            onClose={() => {
              if (updateState.status !== 'installing') setUpdatesOpen(false);
            }}
          >
            <UpdatePanel
              update={updateState}
              blocked={!!busy || running}
              run={runUpdate}
              close={() => setUpdatesOpen(false)}
            />
          </Modal>
        )}
        {busy && (
          <div className="busy-indicator" role="status">
            <LoaderCircle size={16} className="spin" />
            {readProgress || busy}
            {!!readProgress && (
              <button
                className="icon-button"
                aria-label={t('Dừng đọc tài liệu')}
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
              aria-label={t('Đóng thông báo')}
              onClick={() => setToast(null)}
            >
              <X size={17} />
            </button>
          </div>
        )}
        {deleteId && (
          <Modal title={t('Xóa bộ đề?')} onClose={() => setDeleteId(null)}>
            <p>{t('Bộ đề và tiến độ luyện tập của bộ đề này sẽ bị xóa khỏi máy.')}</p>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setDeleteId(null)}>
                {t('Giữ lại')}
              </Button>
              <Button
                variant="danger"
                disabled={!!busy}
                onClick={() =>
                  task(t('Đang xóa…'), async () => {
                    setState(await api.deleteDeck(deleteId));
                    setDeleteId(null);
                  })
                }
              >
                {t('Xóa bộ đề')}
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
  active,
  state,
  setState,
  document,
  setDocument,
  busy,
  task,
  openDeck,
  settings,
}: Common & {
  active: boolean;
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
  const [aiConfirmation, setAiConfirmation] = useState<{
    documentId: string;
    options: GenerationOptions;
    fallback: boolean;
  } | null>(null);
  const promptedDocument = useRef<string | null>(null);
  const aiSettingsRef = useRef<HTMLDivElement>(null);
  const jobRef = useRef<HTMLElement>(null);
  const plannedCount = aiConfirmation?.options.count ?? count;
  const plannedMode = aiConfirmation?.options.mode ?? mode;
  const requestPlan = useMemo(
    () =>
      document && Number.isInteger(plannedCount) && plannedCount >= 4 && plannedCount <= 100
        ? allocateChunks(splitSources(aiSources(document, plannedMode)), plannedCount)
        : null,
    [document, plannedMode, plannedCount],
  );
  const job = state.job;
  const pending = job && job.status !== 'done';
  useEffect(() => {
    if (active && pending) jobRef.current?.scrollIntoView({ block: 'start' });
  }, [active, pending, job?.id]);

  function reviewWithAI(
    d: DocumentData,
    result: OfflineImport,
    deckTitle: string,
    automatic = false,
  ) {
    const options: GenerationOptions = {
      title: (deckTitle.trim() || d.fileName.replace(/\.[^.]+$/, '')).slice(0, 160),
      count: Math.min(100, Math.max(4, result.report.expected ?? result.report.detected ?? 20)),
      difficulty: 'mixed',
      mode: 'extract',
    };
    if (state.keys.length) {
      if (automatic && promptedDocument.current === d.id) return;
      promptedDocument.current = d.id;
      setAiConfirmation({ documentId: d.id, options, fallback: true });
    } else if (!automatic) {
      configureAI(options);
      settings();
    }
  }
  function configureAI(options: GenerationOptions, focusSettings = true) {
    setMode(options.mode);
    setCount(options.count);
    setDifficulty(options.difficulty);
    setMethod('ai');
    requestAnimationFrame(() => {
      if (focusSettings) {
        aiSettingsRef.current?.scrollIntoView({ block: 'center' });
        aiSettingsRef.current?.focus({ preventScroll: true });
      }
    });
  }
  async function readOffline(d: DocumentData, deckTitle: string) {
    const result = await api.extractOffline(d.id);
    setDraft(result);
    if (!result.questions.length || (result.report.expected ?? 0) > result.questions.length)
      reviewWithAI(d, result, deckTitle, true);
  }
  async function loaded(d: DocumentData | null) {
    if (d) {
      const deckTitle = d.fileName.replace(/\.[^.]+$/, '').slice(0, 160);
      setDocument(d);
      setDraft(null);
      setAiConfirmation(null);
      setTitle(deckTitle);
      if (method === 'offline') await readOffline(d, deckTitle);
    }
  }
  const editSource = () => {
    if (document) setSourceEdit({ index: 0, text: document.units[0]?.text ?? '' });
  };
  return (
    <div className={`create-page ${draft && method === 'offline' ? 'has-review' : ''}`}>
      <h1>{t('Tạo bộ đề mới')}</h1>
      <p className="page-description">{t('Chọn tài liệu, kiểm tra câu hỏi và bắt đầu ôn tập.')}</p>
      <ol className="creation-steps" aria-label={t('Tiến trình tạo đề')}>
        <li className={!document ? 'current' : 'done'}>
          <span>{document ? <Check size={13} /> : 1}</span>
          {t('Chọn tài liệu')}
        </li>
        <li className={draft ? 'current' : ''}>
          <span>2</span>
          {t('Kiểm tra câu hỏi')}
        </li>
        <li>
          <span>3</span>
          {t('Bắt đầu ôn')}
        </li>
      </ol>
      {active && aiConfirmation && document?.id === aiConfirmation.documentId && !pending && (
        <Modal
          title={t('Dùng Gemini để tạo bộ đề?')}
          className="ai-confirm"
          onClose={() => setAiConfirmation(null)}
        >
          <p>
            {aiConfirmation.fallback
              ? t(
                  'Kết quả đọc trên máy còn thiếu. Gemini có thể thử nhận dạng câu hỏi từ tài liệu gốc.',
                )
              : t('Gemini sẽ xử lý tài liệu để tạo bộ đề theo thiết lập của bạn.')}
          </p>
          <div className="ai-confirm-file">
            <FileText size={20} aria-hidden="true" />
            <div>
              <strong>{document.fileName}</strong>
              <span>
                {t('Dự kiến')} {requestPlan?.chunks.length ?? 0} {t('lượt gọi · tối đa')}{' '}
                {aiConfirmation.options.count} {t('câu')}
              </span>
            </div>
          </div>
          <p className="ai-consent">
            <ShieldCheck size={17} aria-hidden="true" />
            {t(
              'Khi xác nhận, văn bản và ảnh nguồn cần xử lý (nếu có) sẽ được gửi đến Google bằng API khóa đã lưu. Số lượt có thể tăng nếu cần thử lại.',
            )}
          </p>
          <div className="modal-actions ai-confirm-actions">
            {aiConfirmation.fallback && (
              <Button
                variant="ghost"
                onClick={() => {
                  configureAI(aiConfirmation.options);
                  setAiConfirmation(null);
                }}
              >
                {t('Chỉnh thiết lập')}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setAiConfirmation(null)}>
              {aiConfirmation.fallback ? t('Xem kết quả offline') : t('Hủy')}
            </Button>
            <Button
              className="ai-action"
              disabled={!!busy || !state.keys.length || !requestPlan?.chunks.length}
              onClick={() => {
                configureAI(aiConfirmation.options, false);
                setAiConfirmation(null);
                void task(t('Đang bắt đầu…'), async () => {
                  await api.generate({
                    documentId: aiConfirmation.documentId,
                    options: aiConfirmation.options,
                  });
                  setState(await api.state());
                });
              }}
            >
              <Sparkles size={16} /> {t('Xác nhận dùng Gemini')}
            </Button>
          </div>
        </Modal>
      )}
      {active && sourceEdit && document && (
        <Modal title={t('Sửa văn bản đã đọc')} onClose={() => setSourceEdit(null)}>
          <p>
            {t(
              'Đối chiếu tài liệu gốc và sửa chữ OCR hoặc nhãn câu hỏi bị đọc sai. Thay đổi chỉ áp dụng cho bản nhập trong app.',
            )}
          </p>
          <label className="field">
            {t('Trang / vị trí')}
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
            {t('Văn bản')}
            <textarea
              rows={14}
              maxLength={600000}
              value={sourceEdit.text}
              onChange={(e) => setSourceEdit({ ...sourceEdit, text: e.target.value })}
            />
          </label>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setSourceEdit(null)}>
              {t('Hủy')}
            </Button>
            <Button
              disabled={!!busy}
              onClick={() =>
                task(t('Đang đọc lại bản đã sửa…'), async () => {
                  const updated = await api.editSource({ documentId: document.id, ...sourceEdit });
                  setDocument(updated);
                  setSourceEdit(null);
                  setMethod('offline');
                  await readOffline(updated, title);
                })
              }
            >
              {t('Áp dụng và đọc lại')}
            </Button>
          </div>
        </Modal>
      )}
      {job?.status === 'done' && (
        <div className="notice success">
          <CheckCircle2 />
          <div>
            <strong>{job.message}</strong>
            <p>{t('Đáp án do AI đề xuất có thể cần chỉnh sửa.')}</p>
          </div>
          <Button onClick={() => openDeck(job.deckId!)}>
            {t('Xem bộ đề')} <ArrowRight size={16} />
          </Button>
        </div>
      )}
      {pending ? (
        <section ref={jobRef} className="panel job-panel">
          {job.status === 'running' && <AiActivity />}
          <div className="section-heading">
            <h2>
              {job.status === 'running'
                ? t('Gemini đang tạo câu hỏi')
                : t('Phiên tạo đề đã tạm dừng')}
            </h2>
            <span className="pill">
              {job.next}/{job.chunks.length} {quantity('phần', job.chunks.length)}
            </span>
          </div>
          <h3>{job.options.title}</h3>
          <p>{job.document.fileName}</p>
          <div
            className="progress-track large"
            role="progressbar"
            aria-label={t('Tiến độ tạo đề')}
            aria-valuenow={job.next}
            aria-valuemax={job.chunks.length}
          >
            <div style={{ width: `${(job.next / job.chunks.length) * 100}%` }} />
          </div>
          <p className="job-message" role="status">
            {job.status === 'running' && <LoaderCircle className="spin" size={17} />} {job.message}
          </p>
          <p className="muted">
            {t('Đã lưu')} {job.questions.length}{' '}
            {t('câu hỏi. Khi tiếp tục, các phần hoàn thành sẽ được giữ lại.')}
          </p>
          <div className="button-row">
            {job.status === 'running' ? (
              <Button
                variant="secondary"
                disabled={!!busy}
                onClick={() =>
                  task(t('Đang tạm dừng…'), async () => {
                    await api.pauseJob();
                    setState(await api.state());
                  })
                }
              >
                <Pause size={16} />
                {t('Tạm dừng')}
              </Button>
            ) : (
              <>
                <Button
                  disabled={!!busy}
                  onClick={() =>
                    task(t('Đang tiếp tục…'), async () => {
                      await api.resumeJob();
                      setState(await api.state());
                    })
                  }
                >
                  <Play size={16} />
                  {t('Tiếp tục')}
                </Button>
                <Button variant="secondary" onClick={settings}>
                  {t('Cài đặt Gemini')}
                </Button>
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() =>
                    task(t('Đang bỏ phiên…'), async () => setState(await api.discardJob()))
                  }
                >
                  {t('Bỏ phiên tạo đề')}
                </Button>
              </>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className={`panel document-panel ${document ? 'is-loaded' : ''}`}>
            <div className="section-heading">
              <h2>{t('Thêm tài liệu')}</h2>
              <span className="muted">PDF · Word · PowerPoint · TXT</span>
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
                  void task(t('Đang đọc tài liệu…'), async () =>
                    loaded(await api.importDropped(file)),
                  );
              }}
            >
              {document ? (
                <>
                  <span className="upload-icon">
                    <FileText size={28} />
                  </span>
                  <div className="file-summary">
                    <h3>{document.fileName}</h3>
                    <p>
                      {t('Đã đọc ·')} {document.units.length} {t('phần ·')}{' '}
                      {document.characters.toLocaleString(locale())} {t('ký tự')}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() =>
                      task(t('Đang đọc tài liệu…'), async () => loaded(await api.chooseDocument()))
                    }
                  >
                    {t('Chọn tài liệu khác')}
                  </Button>
                </>
              ) : (
                <>
                  <span className="upload-icon">
                    <Upload size={28} />
                  </span>
                  <h3>{t('Kéo thả tài liệu vào đây')}</h3>
                  <p>{t('PDF, Word, PowerPoint hoặc TXT · Tối đa 40 MB')}</p>
                  <Button
                    variant="primary"
                    disabled={!!busy}
                    onClick={() =>
                      task(t('Đang đọc tài liệu…'), async () => loaded(await api.chooseDocument()))
                    }
                  >
                    <FolderOpen size={17} />
                    {t('Chọn tài liệu')}
                  </Button>
                  <span className="small-note">
                    {t(
                      'Đọc cả tài liệu scan bằng OCR trên máy. Nhập đề có sẵn không cần khóa API.',
                    )}
                  </span>
                </>
              )}
            </div>
            {document && (
              <details className="source-preview" id="document-text">
                <summary>
                  {t('Xem văn bản đã đọc')} <ChevronDown size={15} />
                </summary>
                <div className="source-scroll">
                  {document.units.slice(0, 5).map((u, i) => (
                    <div key={i}>
                      <strong>{u.label}</strong>
                      <p>{u.text.slice(0, 2500)}</p>
                    </div>
                  ))}
                  {document.units.length > 5 && <p>{t('Đang xem 5 phần đầu của tài liệu.')}</p>}
                </div>
                <Button variant="secondary" disabled={!!busy} onClick={editSource}>
                  <Pencil size={16} />
                  {t('Sửa văn bản đã đọc')}
                </Button>
              </details>
            )}
            {!!document?.warnings.length && (
              <details className="document-notes">
                <summary>
                  {document.warnings.length} {t('lưu ý về tài liệu')} <ChevronDown size={14} />
                </summary>
                <div className="notice warning">
                  <FileText size={18} />
                  <div>
                    {document.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                </div>
              </details>
            )}
          </section>
          <section className={`panel import-settings ${!document ? 'awaiting-file' : ''}`}>
            <div className="import-settings-grid">
              <label className="field">
                {t('Tên bộ đề')}
                <input
                  id="deck-title-input"
                  maxLength={160}
                  placeholder={t('Ví dụ: Sinh học — Chương 1')}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="field">
                {t('Cách tạo bộ đề')}
                <select
                  aria-label={t('Cách tạo bộ đề')}
                  value={method}
                  onChange={(e) => {
                    const next = e.target.value as typeof method;
                    setMethod(next);
                    if (next === 'offline' && document && !draft)
                      void task(t('Đang đọc câu hỏi…'), () => readOffline(document, title));
                  }}
                >
                  <option value="offline">{t('Nhập đề có sẵn · Không cần khóa API')}</option>
                  <option value="ai">{t('Tạo với Gemini · Cần khóa API')}</option>
                </select>
              </label>
            </div>
            {method === 'ai' && (
              <div ref={aiSettingsRef} tabIndex={-1}>
                <div className="form-grid">
                  <label className="field">
                    {t('Số câu hỏi')}
                    <input
                      type="number"
                      min={4}
                      max={100}
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                    />
                    <span className="field-help">
                      {t('Từ 4 đến 100 câu, tùy nội dung tài liệu.')}
                    </span>
                  </label>
                  <label className="field">
                    {t('Độ khó')}
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                    >
                      <option value="mixed">{t('Kết hợp các mức độ')}</option>
                      <option value="easy">{t('Cơ bản')}</option>
                      <option value="medium">{t('Vừa sức')}</option>
                      <option value="hard">{t('Nâng cao')}</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  {t('Cách tạo câu hỏi')}
                  <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                    <option value="generate">{t('Tạo câu hỏi từ nội dung tài liệu')}</option>
                    <option value="extract">
                      {t('Chuyển câu trắc nghiệm có sẵn thành bộ đề')}
                    </option>
                  </select>
                </label>
              </div>
            )}
          </section>
          {method === 'ai' && (
            <div className="privacy-line">
              <ShieldCheck size={18} />
              <p>
                {requestPlan
                  ? t(
                      'Dự kiến {0} lượt gọi tạo nội dung, gom theo dung lượng, không theo từng trang. Lượt thử lại có thể làm tăng tổng. ',
                      requestPlan.chunks.length,
                    )
                  : ''}{' '}
                {t('Bạn sẽ xác nhận trước khi gửi văn bản và ảnh nguồn (nếu có) đến Google.')}
              </p>
            </div>
          )}
          {method === 'offline' ? (
            <>
              {!draft && document && (
                <div className="create-footer">
                  <span>
                    <ShieldCheck size={16} />
                    {t('Đọc chữ trên máy · Không cần khóa API')}
                  </span>
                  <Button
                    disabled={!!busy || !document || !title.trim()}
                    onClick={() =>
                      task(t('Đang chuyển đề có sẵn…'), () => readOffline(document, title))
                    }
                  >
                    {t('Đọc câu hỏi có sẵn')} <ArrowRight size={17} />
                  </Button>
                </div>
              )}
              {draft && (
                <OfflineReview
                  title={title}
                  draft={draft}
                  setDraft={setDraft}
                  busy={busy}
                  onEditSource={editSource}
                  onUseAI={() => document && reviewWithAI(document, draft, title)}
                  onSave={(questions) =>
                    task(t('Đang lưu bộ đề…'), async () => {
                      const result = await api.saveOffline({
                        documentId: document!.id,
                        title,
                        questions,
                      });
                      setState(result.state);
                      setDraft(null);
                      setDocument(null);
                      setTitle('');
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
                <strong>{t('Tạo đề bằng Gemini cần khóa API')}</strong>
                <p>{t('Bạn vẫn có thể nhập đề có sẵn, thử đề mẫu và ôn tập trên máy.')}</p>
              </div>
              <Button variant="secondary" onClick={settings}>
                {t('Cài đặt Gemini')} <ArrowRight size={16} />
              </Button>
            </div>
          ) : (
            <div className="create-footer">
              <span>
                <span className="status-dot connected" />
                {state.keys.length} {t('khóa đã lưu ·')} {state.settings.model}
              </span>
              <Button
                className="ai-action"
                disabled={
                  !!busy ||
                  !document ||
                  !title.trim() ||
                  !Number.isInteger(count) ||
                  count < 4 ||
                  count > 100 ||
                  !requestPlan?.chunks.length
                }
                onClick={() =>
                  document &&
                  setAiConfirmation({
                    documentId: document.id,
                    options: { title: title.trim(), count, difficulty, mode },
                    fallback: false,
                  })
                }
              >
                <Sparkles size={17} /> {t('Tạo câu hỏi')} <ArrowRight size={17} />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
function SettingsView({
  state,
  setState,
  busy,
  task,
  inform,
  onHelp,
}: Common & { inform: (s: string) => void; onHelp: () => void }) {
  const [text, setText] = useState('');
  const [project, setProject] = useState('');
  const [model, setModel] = useState(state.settings.model);
  const [models, setModels] = useState<string[]>([]);
  const parsed = parseApiKeys(text);
  return (
    <div className="narrow-page">
      <h1>{t('Cài đặt Gemini')}</h1>
      <p className="page-description">
        {t('Dùng khóa API từ Google AI Studio để tạo câu hỏi với Gemini.')}
      </p>
      <section className="panel">
        <div className="section-heading">
          <h2>
            <KeyRound size={20} />
            {t('Khóa API Gemini')}
          </h2>
          <span className="count-label" data-testid="saved-key-count">
            {t('Đã lưu')} {state.keys.length}/{MAX_KEYS} {t('khóa')}
          </span>
        </div>
        <p className="muted">
          {t(
            'Dán một hoặc nhiều khóa. Bạn có thể xuống dòng, dùng dấu phẩy hoặc dán cả danh sách trong dấu ngoặc vuông.',
          )}
        </p>
        <div className="button-row key-help-actions">
          <Button variant="secondary" onClick={onHelp}>
            <CircleHelp size={16} aria-hidden="true" /> {t('Hướng dẫn lấy khóa')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => task(t('Đang mở Google AI Studio…'), () => api.openAiStudio())}
          >
            {t('Mở Google AI Studio')} <ArrowUpRight size={15} />
          </Button>
        </div>
        <div className="field">
          <label htmlFor="api-key-input">{t('Khóa API Gemini')}</label>
          <span className="key-paste-tools">
            <Button
              variant="secondary"
              disabled={!!busy}
              onClick={() =>
                task(t('Đang dán danh sách…'), async () => setText(await api.pasteApiKeys()))
              }
            >
              <ClipboardPaste size={15} />
              {t('Dán danh sách')}
            </Button>
            {!!text && (
              <Button variant="ghost" onClick={() => setText('')}>
                {t('Xóa nội dung')}
              </Button>
            )}
          </span>
          <textarea
            id="api-key-input"
            className="key-input"
            aria-label={t('Khóa API Gemini')}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('[AQ.…, AQ.…, AIza…] hoặc mỗi khóa một dòng')}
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
            {t('Nhận diện')} {parsed.keys.length} {quantity('khóa', parsed.keys.length)}
            {parsed.duplicates ? t(' · {0} khóa trùng trong danh sách', parsed.duplicates) : ''}
            {parsed.invalidPositions.length
              ? t(
                  ' · {0} mục chưa đúng định dạng (vị trí {1})',
                  parsed.invalidPositions.length,
                  parsed.invalidPositions.slice(0, 6).join(', '),
                )
              : ''}
          </span>
          <span className="field-help">
            {t('Đây là kiểm tra định dạng. Bấm “Kiểm tra” sau khi lưu để kiểm tra kết nối Google.')}
          </span>
        </div>
        <label className="field">
          {t('Dự án Google Cloud')} <span className="optional">{t('(không bắt buộc)')}</span>
          <input
            placeholder={t('Ví dụ: project-hoc-tap')}
            maxLength={100}
            value={project}
            onChange={(e) => setProject(e.target.value)}
          />
          <span className="field-help">
            {t('Dán theo từng dự án và dùng cùng một mã dự án cho các khóa thuộc dự án đó.')}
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
            task(t('Đang lưu khóa…'), async () => {
              const result = await api.addKeys({ text, project });
              setState(result.state);
              setText('');
              inform(
                t(
                  'Đã thêm {0} khóa; tổng {1} khóa đã lưu.{2}',
                  result.added,
                  result.state.keys.length,
                  result.duplicates ? t(' Bỏ qua {0} khóa trùng.', result.duplicates) : '',
                ),
              );
            })
          }
        >
          <Plus size={17} />
          {parsed.keys.length ? quantity('Thêm {0} khóa', parsed.keys.length) : t('Thêm khóa')}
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
                  {key.project || t('Chưa gắn dự án')} ·{' '}
                  {key.status === 'invalid'
                    ? t('Cần kiểm tra')
                    : key.until && key.until > Date.now()
                      ? t('Đang chờ hạn mức')
                      : t('Đã lưu')}
                </span>
                {key.message && (
                  <small>
                    {key.message}
                    {key.until && key.until > Date.now()
                      ? t(' Thử sau {0}.', new Date(key.until).toLocaleString(locale()))
                      : ''}
                  </small>
                )}
              </div>
              <Button
                variant="ghost"
                disabled={!!busy || state.job?.status === 'running'}
                onClick={() =>
                  task(t('Đang kiểm tra kết nối…'), async () => {
                    const result = await api.checkKey(key.id);
                    setModels(result.models);
                    setState(await api.state());
                    inform(result.message);
                  })
                }
              >
                {t('Kiểm tra')}
              </Button>
              <button
                className="icon-button"
                aria-label={t('Xóa {0}', key.label)}
                disabled={!!busy || state.job?.status === 'running'}
                onClick={() =>
                  task(t('Đang xóa khóa…'), async () => setState(await api.removeKey(key.id)))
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
            <strong>{t('Hạn mức tính theo dự án Google Cloud')}</strong>
            <p>
              {t(
                'Các khóa cùng dự án dùng chung hạn mức. Nếu hết hạn mức, FoldToQuiz giữ tiến độ để bạn tiếp tục sau.',
              )}
            </p>
          </div>
        </div>
      </section>
      <section className="panel">
        <h2>{t('Model tạo câu hỏi')}</h2>
        <label className="field">
          {t('Tên model')}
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
            {t('Bấm “Kiểm tra” cạnh một khóa đã lưu để xem các model dự án có quyền dùng.')}
          </span>
        </label>
        <Button
          variant="secondary"
          disabled={!!busy || !model.trim() || state.job?.status === 'running'}
          onClick={() =>
            task(t('Đang lưu model…'), async () => {
              setState(await api.saveSettings({ model }));
              inform(t('Đã lưu model.'));
            })
          }
        >
          {t('Lưu model')}
        </Button>
      </section>
      <div className="privacy-line">
        <ShieldCheck size={20} />
        <p>
          {t(
            'FoldToQuiz mã hóa khóa bằng cơ chế bảo vệ của Windows và giữ khóa ngoài các bộ đề xuất ra.',
          )}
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
        {t('Bộ đề của tôi')}
      </button>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{deck.isDemo ? t('BỘ ĐỀ MẪU') : t('BỘ ĐỀ CỦA BẠN')}</div>
          <div className="title-row">
            <h1>{deck.title}</h1>
            <button
              className="icon-button"
              aria-label={t('Đổi tên bộ đề')}
              onClick={() => setEditTitle(true)}
            >
              <Pencil size={17} />
            </button>
          </div>
          <p>
            {deck.questions.length} {t('câu hỏi ·')} {deck.fileName}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={!!busy}
          onClick={() =>
            task(t('Đang xuất bộ đề…'), async () => {
              if (await api.exportDeck(deck.id))
                inform(t('Đã xuất bộ đề. Không bao gồm key hoặc tiến độ cá nhân.'));
            })
          }
        >
          <Download size={17} />
          {t('Xuất bộ đề')}
        </Button>
      </div>
      {deck.session && !deck.session.submitted && (
        <div className="notice">
          <BookOpen size={21} />
          <div>
            <strong>{t('Bạn có một bài đang làm')}</strong>
            <p>
              {t('Đã trả lời')} {Object.keys(deck.session.answers).length}/
              {deck.session.questionIds.length} {t('câu. Tiến độ đã được lưu.')}
            </p>
          </div>
          <Button onClick={continueStudy}>
            {t('Học tiếp')} <ArrowRight size={16} />
          </Button>
        </div>
      )}
      <section aria-labelledby="study-modes-title" className="study-mode-section">
        <h2 id="study-modes-title">{t('Chọn cách ôn tập')}</h2>
        <div className="study-modes">
          <article className="study-mode practice-mode">
            <span className="mode-icon">
              <BookOpen size={25} />
            </span>
            <h3>{t('Luyện tập')}</h3>
            <p>{t('Biết đúng, sai ngay sau mỗi câu.')}</p>
            <Button
              onClick={() => begin('practice')}
              disabled={!!busy}
              aria-label={t('Bắt đầu luyện tập')}
            >
              {t('Bắt đầu luyện tập')} <ArrowRight size={16} />
            </Button>
          </article>
          <article className="study-mode">
            <span className="mode-icon">
              <GraduationCap size={25} />
            </span>
            <h3>{t('Thi thử')}</h3>
            <p>{t('Làm hết bài rồi xem kết quả.')}</p>
            <Button
              variant="secondary"
              onClick={() => begin('exam')}
              disabled={!!busy}
              aria-label={t('Bắt đầu thi thử')}
            >
              {t('Bắt đầu thi thử')} <ArrowRight size={16} />
            </Button>
          </article>
          <article className="study-mode">
            <span className="mode-icon amber">
              <RotateCcw size={25} />
            </span>
            <h3>
              {t('Ôn câu sai')} <span className="count-label">{wrong}</span>
            </h3>
            <p>
              {wrong
                ? t('Làm lại các câu bạn từng trả lời sai.')
                : t('Có thể ôn lại sau khi trả lời sai.')}
            </p>
            <Button variant="secondary" onClick={() => begin('wrong')} disabled={!!busy || !wrong}>
              {t('Ôn câu sai')} <ArrowRight size={16} />
            </Button>
          </article>
        </div>
      </section>
      {deck.questions.some((q) => q.needsReview) && (
        <div className="notice warning">
          <ShieldCheck size={19} />
          <div>
            <strong>{t('Kiểm tra trước khi học')}</strong>
            <p>
              {t('Đối chiếu câu hỏi và đáp án với tài liệu gốc; có thể chỉnh sửa bên dưới.')}
              {deck.questions.some((q) => q.needsReview) &&
                t(
                  ' Có {0} câu cần kiểm tra nguồn.',
                  deck.questions.filter((q) => q.needsReview).length,
                )}
            </p>
          </div>
        </div>
      )}
      <section className="panel">
        <div className="section-heading">
          <h2>{t('Câu hỏi trong bộ đề')}</h2>
          <span className="muted">
            {deck.questions.length} {quantity('câu', deck.questions.length)}
          </span>
        </div>
        <div className="question-list">
          {deck.questions.map((q, i) => (
            <details key={q.id} className="question-preview">
              <summary>
                <span className="question-number">{i + 1}</span>
                <span>
                  {q.text}
                  {q.needsReview && <small className="review-tag">{t('Cần kiểm tra nguồn')}</small>}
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
                  <strong>{t('Giải thích:')} </strong>
                  {q.explanation}
                </p>
                <Source question={q} />
                <Button variant="ghost" onClick={() => setEditing(structuredClone(q))}>
                  <Pencil size={15} />
                  {t('Sửa câu hỏi')}
                </Button>
              </div>
            </details>
          ))}
        </div>
      </section>
      {editing && (
        <Modal title={t('Sửa câu hỏi')} onClose={() => setEditing(null)}>
          <QuestionEditor
            question={editing}
            index={deck.questions.findIndex((q) => q.id === editing.id)}
            disabled={!!busy}
            onChange={(patch) => setEditing({ ...editing, ...patch })}
          />
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={!editing.needsReview}
              onChange={(e) => setEditing({ ...editing, needsReview: !e.target.checked })}
            />
            {t('Tôi đã kiểm tra câu hỏi và đáp án')}
          </label>
          <p className="field-help">
            {t('Lưu chỉnh sửa sẽ xóa kết quả cũ của câu này và đặt lại bài đang làm.')}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              {t('Hủy')}
            </Button>
            <Button
              disabled={
                !!busy ||
                editing.answerIndex === null ||
                !editing.text.trim() ||
                editing.options.some((o) => !o.trim())
              }
              onClick={() =>
                task(t('Đang lưu câu hỏi…'), async () => {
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
              {t('Lưu câu hỏi')}
            </Button>
          </div>
        </Modal>
      )}
      {editTitle && (
        <Modal title={t('Đổi tên bộ đề')} onClose={() => setEditTitle(false)}>
          <label className="field">
            {t('Tên bộ đề')}
            <input maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="modal-actions">
            <Button
              disabled={!!busy || !title.trim()}
              onClick={() =>
                task(t('Đang lưu tên…'), async () => {
                  await update({ ...deck, title: title.trim() });
                  setEditTitle(false);
                })
              }
            >
              {t('Lưu tên')}
            </Button>
          </div>
        </Modal>
      )}
      {replaceMode && (
        <Modal title={t('Bắt đầu bài mới?')} onClose={() => setReplaceMode(null)}>
          <p>
            {t('Bài đang làm sẽ được thay bằng bài mới. Lịch sử câu đúng, sai vẫn được giữ lại.')}
          </p>
          <div className="modal-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setReplaceMode(null);
                continueStudy();
              }}
            >
              {t('Tiếp tục bài cũ')}
            </Button>
            <Button
              onClick={() => {
                const mode = replaceMode;
                setReplaceMode(null);
                void start(deck, mode);
              }}
            >
              {t('Bắt đầu bài mới')}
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
        {q.sourceLabel || t('Nguồn tài liệu')}
        <ChevronDown size={14} />
      </summary>
      <SourceImages ids={q.sourceAssetIds} />
      <blockquote>
        {q.sourceQuote || t('Chưa xác minh được trích đoạn nguồn. Hãy đối chiếu tài liệu gốc.')}
      </blockquote>
      {q.answerEvidence && (
        <p className="answer-evidence">
          <strong>{t('Vị trí đáp án gốc:')}</strong> {q.answerEvidence.label}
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
      .join(' · ') || t('Chưa trả lời');
  async function submitAnswer(value: Selection) {
    if (busy || reveal) return;
    await task(t('Đang lưu câu trả lời…'), async () => {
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
    await task(t('Đang lưu lựa chọn…'), () =>
      update({ ...deck, session: { ...session, drafts: { ...session.drafts, [q.id]: values } } }),
    );
  }
  async function navigate(index: number) {
    await task(t('Đang lưu tiến độ…'), () => update({ ...deck, session: { ...session, index } }));
  }
  async function finish() {
    await task(t('Đang lưu kết quả…'), async () => {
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
          {t('Về bộ đề')}
        </button>
        <section className="panel result-panel">
          <span className="result-icon">
            <GraduationCap size={38} />
          </span>
          <span className="eyebrow">{t('ĐÃ HOÀN THÀNH')}</span>
          <h1>{t('Thêm một bước tiến!')}</h1>
          <p>{deck.title}</p>
          <div className="result-score">
            {score}
            <span> / {questions.length}</span>
          </div>
          <p>
            {t('câu trả lời đúng ·')} {Math.round((score / questions.length) * 100)}%
          </p>
          <div className="result-stats">
            <span>
              <CheckCircle2 size={17} />
              {score} {t('đúng')}
            </span>
            <span>
              <XCircle size={17} />
              {answered - score} {t('sai')}
            </span>
            <span>
              {questions.length - answered} {t('chưa trả lời')}
            </span>
          </div>
          <div className="button-row centered">
            <Button onClick={() => void start(deck, 'practice')}>
              <RotateCcw size={17} />
              {t('Luyện lại')}
            </Button>
            <Button variant="secondary" onClick={back}>
              {t('Về bộ đề')}
            </Button>
          </div>
        </section>
        <section className="panel">
          <h2>{t('Xem lại bài làm')}</h2>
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
                    {t('Bạn chọn:')} <strong>{formatAnswer(question, answer)}</strong>
                  </p>
                  <p className="text-green">
                    {t('Đáp án đúng:')}{' '}
                    <strong>{formatAnswer(question, correctAnswers(question))}</strong>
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
        <h2>{t('Bài làm chưa có câu hỏi hợp lệ.')}</h2>
        <Button onClick={back}>{t('Về bộ đề')}</Button>
      </div>
    );
  return (
    <>
      <button className="back-link" onClick={back}>
        <ArrowLeft size={16} />
        {t('Lưu và về bộ đề')}
      </button>
      <div className="study-header">
        <div>
          <span className="eyebrow">
            {session.mode === 'exam'
              ? t('THI THỬ')
              : session.mode === 'wrong'
                ? t('ÔN CÂU SAI')
                : t('LUYỆN TẬP')}
          </span>
          <h1>{deck.title}</h1>
        </div>
        <Button variant="secondary" disabled={!!busy} onClick={() => setConfirm(true)}>
          {session.mode === 'exam' ? t('Nộp bài') : t('Kết thúc')} <CheckCheck size={17} />
        </Button>
      </div>
      <div className="study-layout">
        <section className="panel question-panel">
          <div className="question-top">
            <span>
              {t('Câu')} <strong>{session.index + 1}</strong> / {questions.length}
            </span>
            <span>
              {answered} {t('câu đã trả lời')}
            </span>
          </div>
          <div className="progress-track">
            <div style={{ width: `${(answered / questions.length) * 100}%` }} />
          </div>
          {q.context && <p className="question-context">{q.context}</p>}
          <h2>{q.text}</h2>
          <QuestionImage question={q} />
          {multiple(q) && (
            <p className="multi-instruction">
              {t('Chọn tất cả đáp án đúng, rồi bấm')}{' '}
              {session.mode === 'exam' ? t('Ghi nhận đáp án') : t('Kiểm tra đáp án')}
              {t('. Chọn đủ và không chọn thừa mới tính đúng.')}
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
              {session.mode === 'exam' ? t('Ghi nhận đáp án') : t('Kiểm tra đáp án')}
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
                  ? t('Chính xác!')
                  : t('Chưa đúng. Đáp án đúng: ') +
                    correctAnswers(q)
                      .map((i) => letters[i])
                      .join(', ') +
                    '.'}
              </strong>
              <p>{q.explanation}</p>
              {q.needsReview && (
                <p className="text-amber">{t('Câu này cần kiểm tra lại nguồn và đáp án.')}</p>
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
              {t('Câu trước')}
            </Button>
            {session.index < questions.length - 1 ? (
              <Button disabled={!!busy} onClick={() => void navigate(session.index + 1)}>
                {t('Câu tiếp')} <ArrowRight size={16} />
              </Button>
            ) : (
              <Button disabled={!!busy} onClick={() => setConfirm(true)}>
                {session.mode === 'exam' ? t('Nộp bài') : t('Xem kết quả')}
                <CheckCheck size={17} />
              </Button>
            )}
          </div>
        </section>
        <aside className="panel question-map">
          <h3>{t('Danh sách câu hỏi')}</h3>
          <div className="question-map-grid">
            {questions.map((item, i) => {
              const answer = effectiveAnswers[item.id];
              return (
                <button
                  key={item.id}
                  aria-label={t('Đến câu {0}', i + 1)}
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
            {t('Tiến độ được tự động lưu.')}
          </p>
          {session.mode === 'exam' && <p>{t('Đáp án và giải thích sẽ hiện sau khi nộp bài.')}</p>}
        </aside>
      </div>
      {confirm && (
        <Modal
          title={session.mode === 'exam' ? t('Nộp bài thi thử?') : t('Kết thúc bài ôn?')}
          onClose={() => setConfirm(false)}
        >
          <p>
            {t('Bạn đã trả lời')} {answered}/{questions.length} {t('câu.')}
            {answered < questions.length
              ? t(' Các câu chưa trả lời sẽ được tính là chưa hoàn thành.')
              : ''}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t('Làm tiếp')}
            </Button>
            <Button disabled={!!busy} onClick={() => void finish()}>
              {t('Xem kết quả')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
