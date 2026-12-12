# Bộ cài Windows

`npm run dist` tạo bộ cài NSIS có hướng dẫn, dùng `build/installer.nsh` để mở rộng template của electron-builder. Không thay app ID/GUID hay cơ chế cập nhật/gỡ cài chuẩn.

Khi đổi tên hiển thị từ Note2Quiz sang FoldToQuiz ở bản 0.7.4, dự án giữ app ID, `Note2Quiz.exe` và thư mục dữ liệu cũ để bộ cài nhận bản đã cài và dùng lại thư viện. Hai file tải xuống, cửa sổ, shortcut và mục gỡ cài hiển thị tên FoldToQuiz.

1. Chào mừng: tên, phiên bản, tác giả và nhận diện FoldToQuiz.
2. Giấy phép và dữ liệu: bản MIT nguyên văn, thông tin offline/Gemini; ô đồng ý chưa được chọn sẵn và chặn bước tiếp theo khi chưa chọn.
3. Phạm vi cài: mặc định tài khoản hiện tại; mọi người dùng có thể cần quyền quản trị.
4. Thư mục: cho phép thay đổi nơi cài.
5. Sẵn sàng cài: xác nhận thư mục, chọn shortcut Desktop và Start Menu. Nút Quay lại giữ lựa chọn.
6. Hoàn tất: có thể mở FoldToQuiz ngay.

Gỡ cài thông thường chỉ gỡ ứng dụng/shortcut, giữ dữ liệu ôn tập. Cơ chế dòng lệnh của electron-builder như `/S`, `/currentuser`, `/allusers`, `/D=…`, `--no-desktop-shortcut` và cập nhật tự động vẫn dùng hành vi gốc. Trang tùy chọn chỉ áp dụng lựa chọn shortcut khi người dùng thực sự xem và xác nhận trang đó.

`npm run installer:assets` vẽ bitmap sidebar/header và tạo RTF giấy phép từ `LICENSE`; không cần tải asset. Bản vẽ sinh ra được lưu trong repo để cả lệnh electron-builder trực tiếp cũng dùng được. Sửa nội dung giấy phép/thông tin trong `scripts/installer-assets.mjs` rồi chạy lại lệnh này.

Chạy **Windows checks and release** thủ công trên nhánh `main` khi cần kiểm thử bản đóng gói. Workflow chạy `scripts/installer-smoke.ps1` trên runner Windows riêng để cài vào đường dẫn có dấu cách, kiểm tra phiên bản, tác giả và shortcut, mở app đã cài, cài lại rồi gỡ để kiểm tra dữ liệu còn giữ. Có thể chạy `npm test` và `npm run test:e2e` trên máy khi sửa mã.

## Cập nhật trong ứng dụng từ 0.8.0

- Bản cài NSIS kiểm tra `releases/latest/download/latest.yml` trên GitHub sau khi mở khoảng 1,5 giây và mỗi 6 giờ. Chỉ lần kiểm tra lúc khởi động mới tự mở hộp thoại nếu có bản mới và người dùng chưa bắt đầu thao tác khác. Có thể kiểm tra ngay ở **Cập nhật**. Kho riêng tư cần tải thủ công trong trình duyệt đã đăng nhập. Không nhúng token GitHub vào ứng dụng.
- Bộ cài nhận `--updated /S --force-run` sẽ hiển thị cửa sổ trạng thái trong lúc thay tệp rồi mở lại ứng dụng. Kiểm thử Windows kiểm tra cửa sổ đó, số tệp cài đặt và việc mở lại app. Khi nâng cấp thư viện OCR, kiểm tra lại các phụ thuộc của worker trong `asarUnpack`.
- Khi bạn chọn tải, ứng dụng ưu tiên dùng bộ cài cũ trong bộ nhớ đệm và các tệp `.blockmap` để tải phần thay đổi. Nếu thiếu dữ liệu hoặc máy chủ không hỗ trợ, ứng dụng có thể tải trọn bộ cài. Giữ lại tệp bản đồ ở cả các bản phát hành cũ.
- Ứng dụng kiểm tra chữ ký Ed25519 của thông tin phiên bản, đường dẫn, kích thước và SHA-512. Ứng dụng đối chiếu bộ cài khi tải xong và ngay trước khi cài. Chỉ **Cài và mở lại** mới bắt đầu nâng cấp. Hãy lưu chỉnh sửa và đợi quá trình đọc tài liệu hoặc tạo đề hoàn tất trước khi cài.
- Chạy `npm run test:updates` trên Windows để thử bằng máy chủ cục bộ và khóa tạm. Bài thử dùng tệp giả, kiểm tra tải vi sai, tải toàn bộ, chữ ký sai, bộ cài bị sửa và bước lưu tiến độ.

## Phát hành

1. Dùng cùng khóa ký cho các phiên bản. GitHub Actions secret `FOLDTOQUIZ_UPDATE_KEY` chứa khóa riêng Ed25519 dạng PKCS#8 DER mã hóa base64. Kho mã nguồn chỉ chứa khóa công khai trong `electron/update-public-key.json`. Giữ bản sao khóa riêng được bảo vệ ở ngoài kho. Thay khóa đột ngột sẽ khiến các bản cũ từ chối cập nhật.
2. Cập nhật phiên bản và ghi chú trong `docs/releases`, rồi bật `draft_release` khi chạy workflow. Sau kiểm thử, bước ký kiểm tra cặp khóa và tạo `latest.yml` chỉ cho bộ cài Windows x64. Workflow đưa hai tệp `.exe`, `.exe.blockmap` của bộ cài, `latest.yml` và `SHA256SUMS.txt` vào cùng một bản nháp.
3. Kiểm tra tệp và phiên bản trước khi công bố dưới dạng bản ổn định mới nhất. Giữ nguyên tên tệp và tag `vX.Y.Z`. Khi kho công khai, kiểm tra cập nhật từ bản đã cài trước đó. Không phát hành tệp `latest.yml` chưa ký do lệnh đóng gói cục bộ sinh ra.

Các trường CompanyName/Publisher mô tả tác giả. Hiện không có chứng thư ký mã được cấu hình: cả app và bộ cài còn unsigned. Không tạo chứng thư tự ký hoặc tìm cách bỏ qua SmartScreen. Muốn xác minh nhà phát hành cần cấu hình dịch vụ/chứng thư ký mã được Windows tin cậy.
