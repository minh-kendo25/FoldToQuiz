# Dữ liệu OCR đóng gói

Tiếng Việt (`vie`), tiếng Anh (`eng`) và tiếng Nhật viết ngang (`jpn`) được đóng gói để OCR hoạt động trên máy mà không tải model hoặc gửi ảnh đến dịch vụ bên ngoài.

- Nguồn: https://github.com/tesseract-ocr/tessdata_fast
- Revision: `87416418657359cb625c412a48b6e1d6d41c29bd`
- Giấy phép: Apache License 2.0, xem [LICENSE](LICENSE).
- SHA-256 `eng.traineddata`: `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`
- SHA-256 `vie.traineddata`: `79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1`
- SHA-256 `jpn.traineddata`: `1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d`

Các file được lấy nguyên bản từ revision trên. OCR dùng Tesseract.js với LSTM. Kết quả OCR cần được kiểm tra, đặc biệt với chữ viết tay, ảnh mờ, nhiều cột hoặc công thức.
