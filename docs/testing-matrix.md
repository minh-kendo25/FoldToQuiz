# Ma trận hồi quy bộ đọc

Chạy `npm test` và `npm run test:e2e`. Các mẫu trong kiểm thử được tạo bằng mã, không lấy đề cá nhân đưa lên repo.

| Nhóm                                 | Trường hợp được kiểm tra                                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| TXT, DOCX, PPTX, PDF chữ và PDF scan | Đáp án dưới câu, bảng cuối file, thiếu đáp án, hai nguồn mâu thuẫn                                                                                   |
| Word/PPT/PDF chữ                     | Màu đỏ, chữ đậm một lựa chọn, toàn bộ lựa chọn đậm                                                                                                   |
| PDF scan, ảnh trong Word/PPT         | OCR thật và gợi ý từ chữ đỏ                                                                                                                          |
| Nhiều bố cục                         | Cột, bảng, câu qua trang, ảnh chia mảnh, ảnh lặp, neo ảnh Word, vị trí PowerPoint, chú thích Word                                                    |
| Kiểu câu                             | 2–8 lựa chọn; chữ/số/số khoanh tròn/toàn chiều rộng; câu nhiều đáp án; số câu lặp theo phần                                                          |
| An toàn khi ghép                     | Không rò gợi ý định dạng sang câu khác có cùng lựa chọn; không gán bảng đáp án mơ hồ; không lấy đáp án đầu của tập nhiều đáp án                      |
| Gemini                               | Gom 100 trang chữ ngắn thành 1 lượt cho 20 câu, chia 100 câu thành 5 lượt, gom nhiều ảnh, truyền ảnh không lặp metadata, không gọi API trước nút tạo |
| Desktop                              | Lọc/tìm/sửa 101 câu; thiết lập key rồi quay lại; giữ bài làm; nhập/xuất ảnh; portable mở hai lần; thử bản exe đóng gói                               |

Các con số request là kết quả với dữ liệu giả lập cụ thể, không phải cam kết cho mọi tài liệu. Mỗi nhóm còn phụ thuộc dung lượng, ảnh và số câu yêu cầu; retry phát sinh thêm lượt. Kiểm thử Gemini dùng phản hồi giả lập, không tiêu quota Google.

Chưa tuyên bố hỗ trợ toàn bộ biến thể định dạng, chữ viết tay, in đậm trong ảnh, màu theme/kế thừa, công thức/hình vector phức tạp, Office nhị phân cũ hoặc file hỏng. Gợi ý màu/đậm phải được đối chiếu trước khi chấm. Tài liệu không chứa đáp án không thể có đáp án đúng chỉ bằng quy tắc định dạng.
