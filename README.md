# Note2Quiz

Tiếng Việt · [English](README.en.md)

**Tài liệu của bạn. Cách ôn tập mới.**

Ứng dụng Windows mã nguồn mở giúp chuyển PDF, Word và PowerPoint thành bộ câu hỏi trắc nghiệm bằng Gemini, sử dụng **API key của chính bạn**. Luyện tập, thi thử và ôn lại câu sai ngay trên máy.

> Phiên bản đầu: 0.1.0. Câu hỏi và đáp án do AI tạo cần được kiểm tra với tài liệu gốc.

## Tải ứng dụng Windows

[![Tải portable — mở dùng ngay](docs/download-portable.svg)](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.1.0-x64-portable.exe)
[![Tải bộ cài Windows](docs/download-setup.svg)](https://github.com/minh-kendo25/Note2Quiz/releases/latest/download/Note2Quiz-0.1.0-x64-setup.exe)

**Windows 10/11 64-bit.** Chọn **portable** để mở dùng thử mà không cần cài đặt, hoặc **bộ cài** để thêm ứng dụng và shortcut vào máy. Không cần cài Node.js khi dùng các file `.exe` này.

[Xem các bản phát hành và mã SHA-256](https://github.com/minh-kendo25/Note2Quiz/releases). Nếu repo đang private, bạn cần đăng nhập GitHub bằng tài khoản có quyền truy cập để tải.

Mở app → **Cài đặt AI** → thêm API key → **Tạo bộ đề**. Có sẵn bộ đề mẫu để thử giao diện không cần key. Bản đầu chưa ký số, chưa hỗ trợ PDF scan/OCR; phần Gemini đã được kiểm thử tự động bằng phản hồi giả lập, chưa xác minh bằng API key thật.

![Thư viện bộ đề Note2Quiz](docs/screenshots/library.png)

![Luyện tập với phản hồi đúng sai và giải thích](docs/screenshots/practice.png)

## Có gì trong bản này?

- Nhập PDF có văn bản, `.docx`, `.pptx` và `.txt` (tối đa 40 MB / 600.000 ký tự).
- Tạo câu hỏi từ lý thuyết hoặc trích câu trắc nghiệm có sẵn, 4–100 câu mỗi bộ đề.
- Trích đoạn nguồn kèm nhãn trang, slide hoặc đoạn để đối chiếu.
- Xem và sửa câu hỏi, đáp án, lời giải trước khi học.
- Luyện tập báo đúng/sai ngay, thi thử chấm sau khi nộp bài và ôn câu sai.
- Tự lưu bài đang làm, khôi phục sau khi đóng ứng dụng.
- Nhập/xuất bộ đề JSON để chia sẻ; file xuất không chứa API key hoặc lịch sử cá nhân.
- Nhiều API key, nhóm theo project, chờ quota và chuyển sang cấu hình còn khả dụng.
- Lưu tiến độ tạo đề theo từng phần, tạm dừng và tiếp tục sau.
- Bộ đề mẫu để thử mà không cần API key.

## Chạy từ mã nguồn

Yêu cầu: Windows 10/11 64-bit, Node.js 22.12+ (khuyên dùng Node.js 24 LTS), npm.

```powershell
npm ci
npm run dev
```

Kiểm tra và đóng gói:

```powershell
npm test
npm run test:e2e
npm run dist
```

Bộ cài `.exe` nằm trong `release/`. Để tạo bản chạy không cần cài đặt:

```powershell
npm run dist:portable
```

Bản tự build chưa có chữ ký nhà phát hành. Electron cần tải binary khi cài dependency lần đầu. Bộ cài Windows được build trên Windows.

Nếu Electron chưa tải runtime sau `npm ci`, chạy `npx install-electron --no` rồi chạy lại. Có thể dùng biến môi trường `NOTE2QUIZ_DATA_DIR` để chọn thư mục dữ liệu riêng; mặc định ứng dụng vẫn lưu trong thư mục dữ liệu hệ điều hành.

## Kết nối Gemini

1. Tạo API key tại [Google AI Studio](https://aistudio.google.com/apikey).
2. Mở **Cài đặt AI**, dán mỗi key một dòng. Nếu các key cùng Google Cloud project, đặt cùng tên **Nhóm project**.
3. Bấm **Kiểm tra** để kiểm tra kết nối và lấy danh sách model hỗ trợ `generateContent`.
4. Chọn model có quyền sử dụng trong project, bấm **Lưu model**. Giá trị mặc định là alias `gemini-flash-latest`; quyền truy cập/free tier cần kiểm tra trong tài khoản của bạn.
5. Mở **Tạo bộ đề**, nhập tài liệu rồi tạo câu hỏi.

**Google tính quota theo project, không phải từng key.** Thêm key của cùng project không tăng hạn mức. Ứng dụng không tạo key/project hay bảo đảm sử dụng miễn phí không giới hạn. Khi nhận 429, nhóm project được tạm nghỉ; nếu không còn cấu hình dùng được, công việc được lưu và tạm dừng. Giới hạn ngày chờ đến kỳ reset theo giờ Pacific của Google; lỗi tạm thời có số lần retry giới hạn. Tên nhóm do người dùng nhập: ứng dụng không thể suy ra project từ chuỗi API key.

Đọc [hạn mức Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) và kiểm tra quota/model hiện có trong AI Studio. Kiểm tra kết nối thành công không đồng nghĩa còn quota tạo nội dung. Key gắn project trả phí có thể phát sinh chi phí theo thiết lập Google của bạn.

## Dữ liệu và quyền riêng tư

- Bộ đề, tiến độ, văn bản của phiên tạo đề và key mã hóa nằm trong thư mục dữ liệu ứng dụng của Electron (`app.getPath('userData')`; trên Windows thường trong `%APPDATA%/Note2Quiz` hoặc `%APPDATA%/note2quiz`).
- API key được mã hóa bằng Electron safeStorage / Windows DPAPI. Không lưu key dạng văn bản, không gửi key về renderer sau khi lưu. Các chương trình chạy dưới cùng tài khoản Windows vẫn có thể tiếp cận dữ liệu theo mô hình bảo vệ của Windows.
- Khi tạo câu hỏi, **văn bản tài liệu được gửi trực tiếp đến Google**. Không có máy chủ trung gian của Note2Quiz. Chính sách xử lý dữ liệu và giá áp dụng theo dịch vụ Google đang dùng.
- Làm bài, chấm điểm và lưu tiến độ với bộ đề đã tạo không cần mạng.
- Bộ đề xuất có câu hỏi, lời giải và trích đoạn tài liệu. Chỉ chia sẻ nội dung bạn có quyền chia sẻ.

## Giới hạn hiện tại

- Chưa hỗ trợ OCR, ảnh trong tài liệu, công thức dạng ảnh, file `.doc`/`.ppt` cũ hoặc PDF có mật khẩu. Lưu file Office cũ thành `.docx`/`.pptx` trước khi nhập.
- Bố cục, bảng phức tạp và công thức có thể mất thông tin khi trích chữ. Có màn hình xem văn bản đã đọc để kiểm tra.
- Trích đoạn được kiểm tra có xuất hiện trong phần văn bản gửi AI. Điều này **không chứng minh đáp án đúng về mặt kiến thức**; người dùng vẫn cần kiểm tra.
- Tài liệu được chia thành các phần. Khi số câu ít hơn số phần, lấy các phần trải đều; không đảm bảo bao phủ toàn bộ kiến thức.
- Chế độ trích câu có sẵn giữ tối đa số câu đã chọn; có thể tạo ít hơn nếu thiếu nội dung, trùng câu hoặc không đủ dữ kiện. Chưa phải bộ phân tích tất cả định dạng đề thi.
- Thi thử chưa có đồng hồ đếm ngược; app chưa có đồng bộ cloud, auto update hoặc tài khoản.
- Bộ đề JSON là định dạng của Note2Quiz, không tự thực thi mã hoặc HTML.

## Cấu trúc

```text
electron/   Tiến trình desktop, đọc tài liệu, Gemini, lưu trữ mã hóa, IPC
src/        Giao diện React tiếng Việt
shared/     Kiểu dữ liệu và kiểm tra cấu trúc bằng Zod
tests/      Kiểm tra đọc file, quota, nguồn và khôi phục dữ liệu
scripts/    Build, dev và kiểm thử desktop
```

Giao diện renderer chạy sandbox, context isolation, không có Node integration; mọi cuộc gọi Google nằm ở main process. Không tải mã hoặc font từ bên ngoài.

## Đóng góp

Đọc [CONTRIBUTING.md](CONTRIBUTING.md). Bạn có thể giúp bằng cách gửi lỗi đọc đề (kèm tài liệu mẫu đã loại dữ liệu riêng tư), cải thiện giao diện, bổ sung khả năng tiếp cận hoặc sửa lỗi. Nếu Note2Quiz hữu ích, một ngôi sao giúp người khác tìm thấy dự án.

## License

[MIT](LICENSE).
