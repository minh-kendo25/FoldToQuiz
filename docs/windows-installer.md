# Bộ cài Windows

`npm run dist` tạo bộ cài NSIS có hướng dẫn, dùng `build/installer.nsh` để mở rộng template của electron-builder. Không thay app ID/GUID hay cơ chế cập nhật/gỡ cài chuẩn.

1. Chào mừng: tên, phiên bản, tác giả và nhận diện Note2Quiz.
2. Giấy phép và dữ liệu: bản MIT nguyên văn, thông tin offline/Gemini; ô đồng ý chưa được chọn sẵn và chặn bước tiếp theo khi chưa chọn.
3. Phạm vi cài: mặc định tài khoản hiện tại; mọi người dùng có thể cần quyền quản trị.
4. Thư mục: cho phép thay đổi nơi cài.
5. Sẵn sàng cài: xác nhận thư mục, chọn shortcut Desktop và Start Menu. Nút Quay lại giữ lựa chọn.
6. Hoàn tất: có thể mở Note2Quiz ngay.

Gỡ cài thông thường chỉ gỡ ứng dụng/shortcut, giữ dữ liệu ôn tập. Cơ chế dòng lệnh của electron-builder như `/S`, `/currentuser`, `/allusers`, `/D=…`, `--no-desktop-shortcut` và cập nhật tự động vẫn dùng hành vi gốc. Trang tùy chọn chỉ áp dụng lựa chọn shortcut khi người dùng thực sự xem và xác nhận trang đó.

`npm run installer:assets` vẽ bitmap sidebar/header và tạo RTF giấy phép từ `LICENSE`; không cần tải asset. Bản vẽ sinh ra được lưu trong repo để cả lệnh electron-builder trực tiếp cũng dùng được. Sửa nội dung giấy phép/thông tin trong `scripts/installer-assets.mjs` rồi chạy lại lệnh này.

Chạy **Windows checks and release** thủ công trên nhánh `main` khi cần kiểm thử bản đóng gói. Workflow chạy `scripts/installer-smoke.ps1` trên runner Windows riêng để cài vào đường dẫn có dấu cách, kiểm tra phiên bản, tác giả và shortcut, mở app đã cài, cài lại rồi gỡ để kiểm tra dữ liệu còn giữ. Có thể chạy `npm test` và `npm run test:e2e` trên máy khi sửa mã.

Để phát hành, cập nhật phiên bản và ghi chú, rồi bật `draft_release` khi chạy workflow. Sau khi toàn bộ bước kiểm thử đạt, workflow đưa hai file `.exe` và `SHA256SUMS.txt` từ runner thẳng vào bản phát hành nháp. Kiểm tra nội dung bản nháp trước khi công bố. Mỗi lần chạy chỉ build một lần và dùng GitHub Releases để lưu file tải xuống.

Các trường CompanyName/Publisher mô tả tác giả. Hiện không có chứng thư ký mã được cấu hình: cả app và bộ cài còn unsigned. Không tạo chứng thư tự ký hoặc tìm cách bỏ qua SmartScreen. Muốn xác minh nhà phát hành cần cấu hình dịch vụ/chứng thư ký mã được Windows tin cậy.
