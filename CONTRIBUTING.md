# Đóng góp cho FoldToQuiz

Cảm ơn bạn đã giúp ứng dụng dễ học và dễ dùng hơn.

1. Với thay đổi lớn, mở issue mô tả vấn đề và hành vi mong muốn trước.
2. Fork repo, tạo nhánh riêng, cài bằng `npm ci`.
3. Giữ giao diện tiếng Việt rõ ràng; tránh hiệu ứng gây phân tâm.
4. Chạy `npm test` và `npm run test:e2e` trên Windows trước khi gửi pull request.
5. Mô tả cách kiểm tra và giới hạn còn lại trong PR.

Không đưa API key thật, file thư viện cá nhân, tài liệu có bản quyền không được phép chia sẻ hoặc dữ liệu riêng tư vào commit, screenshot, issue hay log. Các test Gemini phải dùng fetch giả, không gọi API thật.

Nếu sửa phần đóng gói, cần tạo bản portable rồi chạy `npm run test:portable`. Các lần mở phải dùng thư mục giải nén riêng; phiên thứ hai đóng không được làm mất file PDF/OCR của phiên đầu.

Khi báo lỗi, ghi rõ phiên bản Windows, phiên bản FoldToQuiz, loại tài liệu và các bước tái hiện. Nếu gửi tài liệu mẫu, hãy tạo một ví dụ tối giản bạn có quyền chia sẻ.
