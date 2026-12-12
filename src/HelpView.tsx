import { useEffect, useRef } from 'react';
import { ChevronDown, FolderOpen, Play } from 'lucide-react';
import { Button } from './ui';

export function HelpView({
  canOpenDemo,
  onDemo,
  onCreate,
}: {
  canOpenDemo: boolean;
  onDemo: () => void;
  onCreate: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus();
  }, []);

  return (
    <div className="narrow-page help-page">
      <div className="panel help-intro">
        <h1 ref={headingRef} tabIndex={-1}>
          Hướng dẫn dùng FoldToQuiz
        </h1>
        <p>Thử một bộ đề mẫu hoặc tạo bộ đề từ tài liệu của bạn ngay trên máy.</p>
        <div className="button-row">
          <Button onClick={onDemo} disabled={!canOpenDemo}>
            <Play size={16} aria-hidden="true" />
            Thử bộ đề mẫu
          </Button>
          <Button variant="secondary" onClick={onCreate}>
            <FolderOpen size={16} aria-hidden="true" />
            Tạo đề từ tài liệu
          </Button>
        </div>
      </div>

      <section className="panel" aria-labelledby="help-steps-title">
        <h2 id="help-steps-title">Từ tài liệu đến bộ đề</h2>
        <ol className="help-steps">
          <li>
            <h3>Chọn tài liệu</h3>
            <p>
              Mở <strong>Tạo bộ đề mới</strong> rồi chọn hoặc kéo thả PDF, Word (.docx), PowerPoint
              (.pptx) hoặc TXT. Với tài liệu đã có câu hỏi, giữ mặc định{' '}
              <strong>Nhập đề có sẵn</strong> để đọc trên máy.
            </p>
          </li>
          <li>
            <h3>Kiểm tra câu hỏi và đáp án</h3>
            <p>
              Đối chiếu với nguồn, sửa chỗ đọc nhầm và chọn đáp án còn thiếu. Khi đã kiểm tra xong,
              bấm <strong>Lưu bộ đề</strong>.
            </p>
          </li>
          <li>
            <h3>Chọn cách ôn</h3>
            <p>
              Chọn <strong>Luyện tập</strong> để biết đúng sai ngay, <strong>Thi thử</strong> để xem
              điểm sau khi nộp bài, hoặc <strong>Ôn câu sai</strong> để làm lại các câu từng trả lời
              sai.
            </p>
          </li>
        </ol>
      </section>

      <section className="panel help-faq" aria-labelledby="help-faq-title">
        <h2 id="help-faq-title">Câu hỏi thường gặp</h2>
        <details>
          <summary>
            Có bắt buộc dùng API key không? <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <p>Đề mẫu, nhập đề có sẵn, đọc chữ trong ảnh và làm bài đều dùng được offline.</p>
        </details>
        <details>
          <summary>
            Làm gì khi đề scan đọc thiếu câu hoặc sai chữ?{' '}
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <p>
            Mở <strong>Khung cần xem lại</strong> nếu có ảnh chưa nhận dạng, hoặc chọn{' '}
            <strong>Sửa chữ OCR</strong> để sửa văn bản rồi đọc lại. Đối chiếu đáp án với ảnh gốc
            trước khi lưu.
          </p>
        </details>
        <details>
          <summary>
            Khi nào nên dùng Gemini? <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <p>
            Dùng Gemini để tạo câu hỏi mới từ lý thuyết hoặc hỗ trợ đọc đề có bố cục khó. Dán key từ
            Google AI Studio vào <strong>Cài đặt AI</strong>. Nội dung cần xử lý được gửi đến Google
            khi bạn bấm <strong>Xác nhận dùng Gemini</strong>.
          </p>
        </details>
      </section>
    </div>
  );
}
