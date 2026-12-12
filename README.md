# FoldToQuiz

Tiếng Việt · [English](README.en.md)

**Tài liệu của bạn. Cách ôn tập mới.**

Ứng dụng Windows mã nguồn mở giúp chuyển đề có sẵn trong PDF, Word và PowerPoint thành bộ câu hỏi trắc nghiệm **offline, không cần key**. Có thể dùng thêm Gemini với **API key của chính bạn** để tạo câu hỏi mới từ lý thuyết. Luyện tập, thi thử và ôn lại câu sai ngay trên máy.

> Từ phiên bản 0.7.4, Note2Quiz có tên mới là **FoldToQuiz**. Bạn có thể cài đè để giữ thư viện và tiến độ hiện có.

## Tải ứng dụng Windows

[![Tải FoldToQuiz cho Windows](docs/download-setup.svg)](https://github.com/minh-kendo25/FoldToQuiz/releases/download/v0.8.2/FoldToQuiz-0.8.2-x64-setup.exe)

**Windows 10/11 64-bit.** Tải về, mở file `.exe` và làm theo hướng dẫn cài đặt. Không cần cài Node.js.

Bộ cài: **Chào mừng → Giấy phép và dữ liệu → Phạm vi cài → Thư mục → Shortcut → Hoàn tất**. Ô đồng ý giấy phép cần được chọn trước khi tiếp tục. [Chi tiết bộ cài và kiểm thử](docs/windows-installer.md).

**Đổi ngôn ngữ** bằng cách chọn **Tiếng Việt** hoặc **English** ở thanh bên. Ứng dụng ghi nhớ lựa chọn. Nội dung bộ đề đã lưu và câu hỏi nhập từ tài liệu được giữ nguyên.

**Đang dùng bản 0.7.x hoặc cũ hơn?** Lưu bài, đóng ứng dụng và cài đè bản mới nhất một lần. Bạn có thể giữ lại bộ đề, tiến độ và khóa Gemini đã lưu.

Từ bản cài 0.8.0, mở **Cập nhật** ở thanh bên → **Tải bản cập nhật** → **Cài và mở lại** khi học xong. Ứng dụng tự kiểm tra GitHub Releases sau khi mở và mỗi 6 giờ. Bước này cần bản phát hành công khai và không gửi đề hay khóa Gemini. Bạn vẫn có thể học khi mất mạng. Bản portable cần tải thủ công.

Từ bản cài 0.8.2, khi có phiên bản mới hơn, hộp thoại cập nhật xuất hiện một lần lúc mở thư viện. Chọn **Để sau** để tiếp tục học. Khi bạn đồng ý cài, ứng dụng đóng và bộ cài hiển thị trạng thái cho đến khi sẵn sàng mở lại FoldToQuiz. Quá trình này có thể mất vài phút.

[Xem các bản phát hành và mã SHA-256](https://github.com/minh-kendo25/FoldToQuiz/releases). Nếu repo đang private, bạn cần đăng nhập GitHub bằng tài khoản có quyền truy cập để tải.

Mở **Hướng dẫn** ở thanh bên để xem trình diễn nhập đề, kiểm tra đáp án, ôn tập hoặc thiết lập Gemini.

**Không cần key**. Mở **Tạo bộ đề** → thêm tài liệu → kiểm tra câu hỏi và đáp án đã nhận → lưu. Nếu đọc thiếu, bạn có thể sửa kết quả hoặc chọn **Thử nhận dạng bằng AI**. Khi đã có key, app có thể hiện hộp xác nhận ngay sau khi quét. Gemini chỉ nhận nội dung khi bạn bấm **Xác nhận dùng Gemini**. Nhập bộ đề, làm bài và đề mẫu cũng không cần key.

Để tạo câu hỏi mới từ lý thuyết, thêm khóa API trong **Cài đặt Gemini** rồi chọn **Tạo với Gemini** khi tạo đề. Kiểm thử tự động dùng phản hồi Gemini giả lập. Các file `.exe` chưa có chữ ký số.

![Thư viện bộ đề FoldToQuiz](docs/screenshots/library.png)

![Luyện tập với phản hồi đúng sai và giải thích](docs/screenshots/practice.png)

[Xem giao diện kiểm tra đề, chỉnh đáp án và đối chiếu ảnh gốc](docs/screenshots/review.png).

## Có gì trong bản này?

- Nhập PDF, `.docx`, `.pptx` và `.txt` (tối đa 40 MB / 600.000 ký tự).
- OCR Việt/Anh/Nhật viết ngang, model đóng gói sẵn. Đọc cả PDF scan và trang vừa có chữ vừa có ảnh; ghép với chữ gốc theo vị trí. Không cần key, tải model hay gửi tài liệu lên cloud.
- Word giữ ảnh đúng vị trí trong nội dung; PowerPoint dùng tọa độ các khối để xếp thứ tự đọc/cột. Câu trong ảnh có thể ghép với đáp án ngoài ảnh; đọc chú thích Word gắn vào ảnh. Ảnh lặp được đọc tại từng vị trí, không xóa mất lần xuất hiện.
- Đọc nhiều bảng đáp án theo từng phần; giữ vị trí/trích đoạn đáp án để kiểm tra. Câu không đánh số được thử ghép theo nhóm lựa chọn và gắn cờ kiểm tra. Đáp án OCR khó đọc hoặc mâu thuẫn được để trống.
- Đối chiếu ảnh câu hỏi và vùng đáp án ngay cạnh nội dung đã nhận; phóng to ảnh. Các mảnh PDF nối qua trang được gắn cờ kiểm tra. Khung chưa đọc được vẫn hiện để nhập tay hoặc xác nhận bỏ qua.
- Nhận đáp án rời như `A`, `CD`, `C,E` và True/False ngay sau ảnh. Đáp án nhiều lựa chọn dùng ô chọn và nút xác nhận; chọn thiếu hoặc thừa đều tính sai. Bản nháp lựa chọn được lưu khi đóng app.
- Sửa chữ OCR và đọc lại ngay trong app, hoàn toàn offline; file gốc được giữ nguyên.
- Nhận đề đánh số `Câu 1`, `Question 1`, `Q1`, `問1` hoặc `1.`; từ 2–8 lựa chọn bằng chữ/số, gồm kiểu ngoặc, số khoanh tròn và ký tự toàn chiều rộng. Câu có số lựa chọn khác phần lớn đề được gắn cờ để kiểm tra. Đọc bảng đáp án nhiều cột; thiếu/không thống nhất thì để trống, không tự đoán.
- Giữ hướng dẫn từng phần, chỉ rõ câu bị bỏ qua và cảnh báo lựa chọn trùng trong bản gốc. Một số gạch chân trong văn bản Nhật của PDF được giữ bằng `【…】`; đây không phải công cụ giữ toàn bộ định dạng PDF. Đề có bố cục khác có thể cần AI và kiểm tra lại.
- Tạo câu hỏi từ lý thuyết hoặc trích câu trắc nghiệm có sẵn, 4–100 câu mỗi bộ đề.
- Trích đoạn nguồn kèm nhãn trang, slide hoặc đoạn để đối chiếu.
- Xem và sửa câu hỏi, đáp án, lời giải trước khi học.
- Luyện tập báo đúng/sai ngay, thi thử chấm sau khi nộp bài và ôn câu sai.
- Tự lưu bài đang làm, khôi phục sau khi đóng ứng dụng.
- Nhập/xuất bộ đề JSON kèm ảnh nguồn để chia sẻ; file xuất không chứa API key hoặc lịch sử cá nhân. Vẫn đọc bộ đề v1; thư viện cũ được sao lưu trước khi chuyển sang v2.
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

Sau khi đóng gói portable, chạy `npm run test:portable`. Kiểm thử này mở file portable thật, mở lần thứ hai, đợi phiên thứ hai kết thúc rồi kiểm tra PDF và OCR ở phiên đầu vẫn hoạt động; không dùng bộ nạp Electron của Playwright.

Bản tự build chưa có chữ ký nhà phát hành. Electron cần tải binary khi cài dependency lần đầu. Bộ cài Windows được build trên Windows.

Nếu Electron chưa tải runtime sau `npm ci`, chạy `npx install-electron --no` rồi chạy lại. Có thể dùng biến môi trường `NOTE2QUIZ_DATA_DIR` để chọn thư mục dữ liệu riêng; mặc định ứng dụng vẫn lưu trong thư mục dữ liệu hệ điều hành.

## Kết nối Gemini

1. Đăng nhập và chọn **Create API key** trong **API Keys**. Chọn dự án Google Cloud rồi sao chép khóa. [Google AI Studio](https://aistudio.google.com/apikey)
2. Mở **Cài đặt Gemini**, bấm **Dán danh sách** hoặc Ctrl+V trong ô **Khóa API Gemini**. Bạn có thể dán nhiều khóa theo dòng hoặc cách nhau bằng dấu phẩy. Điền cùng mã dự án cho các khóa trong cùng dự án và lưu riêng từng nhóm. FoldToQuiz hiển thị số khóa nhận diện, bỏ qua khóa trùng và lưu tối đa 50 khóa.
3. Bấm **Kiểm tra** để kiểm tra kết nối và lấy danh sách model hỗ trợ `generateContent`.
4. Chọn model có quyền sử dụng trong project, bấm **Lưu model**. Giá trị mặc định là alias `gemini-flash-latest`; quyền truy cập/free tier cần kiểm tra trong tài khoản của bạn.
5. Mở **Tạo bộ đề**, nhập tài liệu và chọn **Tạo câu hỏi**. Kiểm tra tên file và số lượt dự kiến rồi bấm **Xác nhận dùng Gemini**.

**Google tính quota theo project, không phải từng key.** Thêm key của cùng project không tăng hạn mức. Ứng dụng không tạo key/project hay bảo đảm sử dụng miễn phí không giới hạn. Khi nhận 429, nhóm project được tạm nghỉ; nếu không còn cấu hình dùng được, công việc được lưu và tạm dừng. Giới hạn ngày chờ đến kỳ reset theo giờ Pacific của Google; lỗi tạm thời có số lần retry giới hạn. Tên nhóm do người dùng nhập: ứng dụng không thể suy ra project từ chuỗi API key.

Đọc [hạn mức Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) và kiểm tra quota/model hiện có trong AI Studio. Kiểm tra kết nối thành công không đồng nghĩa còn quota tạo nội dung. Key gắn project trả phí có thể phát sinh chi phí theo thiết lập Google của bạn.

## Dữ liệu và quyền riêng tư

- Bộ đề, tiến độ, ảnh nguồn trong `media/`, văn bản của phiên tạo đề và key mã hóa nằm trong thư mục dữ liệu ứng dụng của Electron (`app.getPath('userData')`; trên Windows thường trong `%APPDATA%/Note2Quiz` hoặc `%APPDATA%/note2quiz`). Ảnh không còn được đề/phiên tạo đề sử dụng được dọn ở lần mở tiếp theo. Khi chuyển từ thư viện v1, app giữ `library.v1.backup.json`.
- API key được mã hóa bằng Electron safeStorage / Windows DPAPI. Không lưu key dạng văn bản, không gửi key về renderer sau khi lưu. Các chương trình chạy dưới cùng tài khoản Windows vẫn có thể tiếp cận dữ liệu theo mô hình bảo vệ của Windows.
- Sau khi bạn xác nhận dùng Gemini, **văn bản và ảnh nguồn cần xử lý được gửi trực tiếp đến Google**. OCR và chuyển đề offline chạy trên máy. Chính sách xử lý dữ liệu và giá áp dụng theo dịch vụ Google đang dùng.
- Làm bài, chấm điểm và lưu tiến độ với bộ đề đã tạo không cần mạng.
- Bộ đề xuất có câu hỏi, lời giải và trích đoạn tài liệu. Chỉ chia sẻ nội dung bạn có quyền chia sẻ.

## Giới hạn hiện tại

- Hỗ trợ một hoặc nhiều đáp án đúng, 2–8 lựa chọn. Không có đáp án rõ ràng thì để trống; gợi ý trùng nội dung lời giải cần người dùng xác nhận trước khi chấm.
- Chưa hỗ trợ `.doc`/`.ppt` cũ hoặc PDF có mật khẩu. Lưu file Office cũ thành `.docx`/`.pptx` trước khi nhập.
- Mỗi tài liệu tối đa 500 khung/trang OCR, PDF tối đa 400 trang. Ảnh rất nhỏ và lớp chữ lỗi vẫn có thể cần xử lý riêng. Bản xem ảnh giới hạn tổng 20 MB mỗi tài liệu và được thu nhỏ; app sẽ cảnh báo nếu không giữ thêm được ảnh.
- OCR có thể sai với chữ viết tay, ảnh mờ, nhiều cột, hình vector và công thức. Word dùng thứ tự neo ảnh trong XML, PowerPoint dùng tọa độ; chữ xoay, khối chồng nhau, bố cục tự do và thứ tự neo ảnh nổi khác thứ tự nhìn thấy vẫn có thể ghép sai. Ảnh EMF/WMF và nội dung nhúng kiểu OLE chưa được OCR.
- Trích đề offline dùng quy tắc cấu trúc và vị trí, không tự hiểu lý thuyết hoặc suy luận đáp án. Khung không tách được câu/lựa chọn được đưa vào mục xem lại; bạn có thể nhập tay kèm ảnh gốc. Không bảo đảm đúng với mọi bố cục đề.
- Giữ bản xem ảnh raster và vùng chữ cạnh ảnh trong PDF, không tái tạo toàn bộ định dạng Word/PPT hoặc hình vector. Ghép mảnh cần cùng bề rộng và vị trí tiếp nối rõ ràng; có thể ghép sai hoặc bỏ sót. Chỉ tô màu/gạch chân không có nhãn đáp án chưa được coi là đáp án đúng. OCR và đáp án vẫn cần đối chiếu trước khi lưu.
- Trích đoạn được kiểm tra có xuất hiện trong phần văn bản gửi AI. Điều này **không chứng minh đáp án đúng về mặt kiến thức**; người dùng vẫn cần kiểm tra.
- Tài liệu được chia thành các phần. Khi số câu ít hơn số phần, lấy các phần trải đều; không đảm bảo bao phủ toàn bộ kiến thức.
- Chế độ trích câu có sẵn giữ tối đa số câu đã chọn; có thể tạo ít hơn nếu thiếu nội dung, trùng câu hoặc không đủ dữ kiện. Chưa phải bộ phân tích tất cả định dạng đề thi.
- Thi thử chưa có đồng hồ đếm ngược. Ứng dụng chưa có đồng bộ đám mây hoặc tài khoản.
- Bộ đề JSON là định dạng của FoldToQuiz, không tự thực thi mã hoặc HTML.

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

Đọc [CONTRIBUTING.md](CONTRIBUTING.md). Bạn có thể giúp bằng cách gửi lỗi đọc đề (kèm tài liệu mẫu đã loại dữ liệu riêng tư), cải thiện giao diện, bổ sung khả năng tiếp cận hoặc sửa lỗi. Nếu FoldToQuiz hữu ích, một ngôi sao giúp người khác tìm thấy dự án.

## License

[MIT](LICENSE).

Dữ liệu OCR từ Tesseract `tessdata_fast` dùng [Apache License 2.0](resources/ocr/LICENSE); nguồn và SHA-256 nằm trong [resources/ocr/README.md](resources/ocr/README.md).

### Lưu ý cho người sửa đóng gói

Repo ghim `electron-builder` 26.18.1. Trong implementation của phiên bản này, `portable.unpackDirName: true` bỏ define `UNPACK_DIR_NAME` để template dùng `$PLUGINSDIR\app` riêng cho mỗi lần chạy. Tài liệu một số phiên bản mô tả boolean theo cách khác; khi nâng cấp builder, phải chạy kiểm thử portable thật để xác nhận không dùng chung thư mục TEMP. Không đặt thư mục giải nén cố định giữa các phiên.
