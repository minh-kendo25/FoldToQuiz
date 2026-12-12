import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FolderOpen,
  KeyRound,
  MousePointer2,
  Pause,
  Play,
} from 'lucide-react';
import { MAX_KEYS } from '../shared/api-keys';
import { version } from '../package.json';
import { Button } from './ui';
import shots from './guide-shots.json';

export type GuideTopic = 'study' | 'gemini';

const tutorials = {
  study: [
    {
      shot: 'choose',
      title: 'Thêm tài liệu',
      text: 'Vào Tạo bộ đề mới rồi chọn hoặc kéo thả PDF, Word (.docx), PowerPoint (.pptx) hay TXT. Mặc định FoldToQuiz tìm câu hỏi có sẵn và đọc chữ trong ảnh trên máy.',
    },
    {
      shot: 'review',
      title: 'Kiểm tra đáp án',
      text: 'Đối chiếu câu hỏi với nguồn, sửa chữ đọc nhầm và chọn đáp án còn thiếu. Kiểm tra cả các câu có cờ để tránh lưu nhầm đáp án.',
    },
    {
      shot: 'save',
      title: 'Lưu bộ đề',
      text: 'Khi kiểm tra xong, đánh dấu ô xác nhận rồi bấm Lưu bộ đề. Bộ đề sẽ có trong thư viện của bạn.',
    },
    {
      shot: 'practice',
      title: 'Luyện tập',
      text: 'Chọn đáp án để biết ngay đúng hay sai. Bạn cũng có thể chọn Thi thử để xem điểm sau khi nộp hoặc Ôn câu sai để làm lại các câu đã sai.',
    },
  ],
  gemini: [
    {
      shot: 'studio',
      title: 'Lấy khóa ở Google AI Studio',
      text: 'Trong Cài đặt Gemini, mở Google AI Studio rồi đăng nhập vào Google. Vào API Keys, chọn Create API key, chọn dự án, đặt tên nếu được hỏi và sao chép khóa vừa tạo.',
    },
    {
      shot: 'paste',
      title: 'Dán một hoặc nhiều khóa',
      text: 'Quay lại Cài đặt Gemini. Dán vào ô Khóa API Gemini hoặc bấm Dán danh sách. Bạn có thể dán mỗi khóa trên một dòng hoặc phân cách bằng dấu phẩy.',
    },
    {
      shot: 'keys',
      title: 'Lưu khóa theo dự án',
      text: 'Nhập mã dự án Google Cloud nếu bạn biết. Kiểm tra số khóa nhận diện, bấm Thêm khóa rồi bấm Kiểm tra cạnh một khóa đã lưu để thử kết nối với Google.',
    },
  ],
} as const;

export function HelpView({
  initialTopic,
  canOpenDemo,
  onDemo,
  onCreate,
  onSettings,
  onStudio,
  onQuota,
  onRelease,
}: {
  initialTopic: GuideTopic;
  canOpenDemo: boolean;
  onDemo: () => void;
  onCreate: () => void;
  onSettings: () => void;
  onStudio: () => void;
  onQuota: () => void;
  onRelease: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [topic, setTopic] = useState(initialTopic);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus();
  }, []);

  return (
    <div className="help-page">
      <header className="guide-header">
        <div>
          <h1 ref={headingRef} tabIndex={-1}>
            Hướng dẫn dùng FoldToQuiz
          </h1>
          <p>Đi theo con trỏ trên từng màn hình để nhập đề, ôn tập hoặc kết nối Gemini.</p>
        </div>
        <Button variant="secondary" onClick={onDemo} disabled={!canOpenDemo}>
          <Play size={16} aria-hidden="true" /> Thử bộ đề mẫu
        </Button>
      </header>

      <div className="guide-topics" role="group" aria-label="Chủ đề hướng dẫn">
        <button type="button" aria-pressed={topic === 'study'} onClick={() => setTopic('study')}>
          <BookOpen size={17} aria-hidden="true" /> Nhập đề và ôn tập
        </button>
        <button type="button" aria-pressed={topic === 'gemini'} onClick={() => setTopic('gemini')}>
          <KeyRound size={17} aria-hidden="true" /> Thiết lập Gemini
        </button>
      </div>

      <Tutorial key={topic} topic={topic} />

      {topic === 'study' ? (
        <section className="guide-notes" aria-labelledby="guide-offline">
          <div className="guide-note">
            <h2 id="guide-offline">Ôn tập không cần khóa Gemini</h2>
            <p>
              Đề mẫu, nhập đề trắc nghiệm có sẵn, đọc chữ trong ảnh và làm bài đều chạy trên máy.
            </p>
            <Button onClick={onCreate}>
              <FolderOpen size={16} aria-hidden="true" /> Tạo đề từ tài liệu
            </Button>
          </div>
          <div className="guide-note">
            <h2>Khi bản scan đọc sai</h2>
            <p>
              Mở <strong>Khung cần xem lại</strong> để kiểm tra ảnh chưa nhận dạng hoặc dùng{' '}
              <strong>Sửa chữ OCR</strong> để sửa văn bản rồi đọc lại.
            </p>
          </div>
        </section>
      ) : (
        <section className="guide-notes" aria-label="Cách dùng khóa API Gemini">
          <div className="guide-note">
            <h2>Tạo và nhập khóa API Gemini</h2>
            <ol>
              <li>
                Mở <strong>Google AI Studio</strong>, đăng nhập bằng tài khoản Google. Nếu lần đầu
                dùng, hoàn tất các bước thiết lập mà Google yêu cầu.
              </li>
              <li>
                Vào <strong>API Keys → Create API key</strong>. Chọn dự án của bạn hoặc dự án mặc
                định nếu có. Nếu thiếu dự án đã có quyền dùng, mở{' '}
                <strong>Projects → Import projects</strong> để đưa dự án vào danh sách.
              </li>
              <li>
                Sao chép khóa về <strong>Cài đặt Gemini</strong>. Dán vào ô{' '}
                <strong>Khóa API Gemini</strong>, chọn <strong>Thêm khóa</strong> rồi bấm{' '}
                <strong>Kiểm tra</strong> cạnh khóa đã lưu. Hãy giữ khóa riêng tư như mật khẩu.
              </li>
            </ol>
            <div className="button-row">
              <Button onClick={onStudio}>
                Mở Google AI Studio <ArrowUpRight size={15} />
              </Button>
              <Button variant="secondary" onClick={onSettings}>
                Mở cài đặt Gemini <ArrowRight size={15} />
              </Button>
            </div>
          </div>
          <div className="guide-note">
            <h2>Thêm nhiều khóa</h2>
            <p>
              Lặp lại <strong>Create API key</strong> trong dự án bạn có quyền quản lý. Dán nhiều
              khóa cùng dự án trong một lần và điền cùng mã dự án. Với các dự án khác nhau, dán và
              lưu từng nhóm riêng.
            </p>
            <p>
              Dùng dấu phẩy hoặc mỗi khóa một dòng. FoldToQuiz hiển thị số khóa nhận diện, bỏ qua
              khóa trùng và lưu tối đa {MAX_KEYS} khóa.
            </p>
            <h2>Hạn mức miễn phí</h2>
            <p>
              Chỉ một số model có gói miễn phí. Google giới hạn số lượt gọi mỗi phút, mỗi ngày và
              lượng token đầu vào mỗi phút. Hạn mức thay đổi theo model và dự án. Các khóa cùng dự
              án chia sẻ cùng hạn mức.
            </p>
            <p>
              Xem mục Rate limits để biết hạn mức của từng dự án và model. Nếu gặp lỗi 429 và các dự
              án đã cấu hình đều hết lượt, FoldToQuiz giữ tiến độ để bạn tiếp tục sau.
            </p>
            <Button variant="secondary" onClick={onQuota}>
              Xem hạn mức trong AI Studio <ArrowUpRight size={15} />
            </Button>
          </div>
          <details className="guide-note guide-privacy">
            <summary>
              Khi nào tài liệu được gửi cho Gemini? <ChevronDown size={16} />
            </summary>
            <p>
              Dùng Gemini khi cần tạo câu hỏi mới từ lý thuyết hoặc đọc bố cục khó. FoldToQuiz hiển
              thị số lượt gọi dự kiến và chỉ gửi văn bản hoặc ảnh nguồn cần xử lý sau khi bạn bấm{' '}
              <strong>Xác nhận dùng Gemini</strong>.
            </p>
          </details>
        </section>
      )}

      <footer className="guide-version">
        <span>FoldToQuiz {version}</span>
        <Button variant="ghost" onClick={onRelease}>
          Xem bản mới trên GitHub <ArrowUpRight size={15} />
        </Button>
      </footer>
    </div>
  );
}

function Tutorial({ topic }: { topic: GuideTopic }) {
  const steps = tutorials[topic];
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [replay, setReplay] = useState(0);
  const current = steps[step];
  const [x, y, width, height] = shots[current.shot];
  const marker = {
    '--hot-x': x + '%',
    '--hot-y': y + '%',
    '--hot-width': width + '%',
    '--hot-height': height + '%',
  } as CSSProperties;

  useEffect(() => {
    if (!playing) return;
    const timeout = window.setTimeout(() => {
      if (step === steps.length - 1) setPlaying(false);
      else setStep(step + 1);
    }, 6500);
    return () => window.clearTimeout(timeout);
  }, [playing, step, steps.length]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const { shot } of steps) {
      const image = new Image();
      image.src = import.meta.env.BASE_URL + 'guide/' + shot + '.webp';
    }
  }, [steps]);

  function select(index: number) {
    setPlaying(false);
    setStep(index);
    setReplay((previous) => previous + 1);
  }

  function togglePlayback() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (step === steps.length - 1) setStep(0);
    setReplay((previous) => previous + 1);
    setPlaying(true);
  }

  return (
    <section className="guide-viewer" aria-label="Trình diễn thao tác">
      <div className="guide-toolbar">
        <div className="guide-steps" role="group" aria-label="Các bước">
          {steps.map(({ title }, index) => (
            <button
              type="button"
              key={title}
              aria-pressed={index === step}
              onClick={() => select(index)}
            >
              <span>{index + 1}</span> {title}
            </button>
          ))}
        </div>
        <div className="guide-controls">
          <Button
            variant="ghost"
            aria-label="Bước trước"
            onClick={() => select(step - 1)}
            disabled={step === 0}
          >
            <ArrowLeft size={17} />
          </Button>
          <Button onClick={togglePlayback}>
            {playing ? <Pause size={16} /> : <Play size={16} />}{' '}
            {playing ? 'Tạm dừng' : 'Phát hướng dẫn'}
          </Button>
          <Button
            variant="ghost"
            aria-label="Bước tiếp theo"
            onClick={() => select(step + 1)}
            disabled={step === steps.length - 1}
          >
            <ArrowRight size={17} />
          </Button>
        </div>
      </div>
      <div className="guide-stage" aria-hidden="true">
        <div className="guide-window">
          <div className="guide-window-bar">
            <img src={import.meta.env.BASE_URL + 'icon.png'} alt="" /> FoldToQuiz
          </div>
          <div className="guide-screen" data-shot={current.shot}>
            <img
              className="guide-screenshot"
              src={import.meta.env.BASE_URL + 'guide/' + current.shot + '.webp'}
              alt=""
              draggable={false}
            />
            <div className="guide-markers" key={current.shot + replay} style={marker}>
              <div className="guide-target" />
              <div className="guide-cursor">
                <MousePointer2 size={25} fill="currentColor" />
              </div>
              <div className="guide-click" />
            </div>
          </div>
        </div>
      </div>

      <div className="guide-caption" aria-live="polite">
        <h2>{current.title}</h2>
        <p>{current.text}</p>
      </div>
    </section>
  );
}
