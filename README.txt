L1210 Print Helper Desktop

Mục tiêu
- Ứng dụng desktop Windows giúp in PDF cho Epson L1210 và các máy in không hỗ trợ duplex tự động.
- Ứng dụng chuẩn bị sẵn từng lượt in, cho xem trước PDF đã xử lý, rồi gửi lệnh in trực tiếp đến máy in đã chọn.

Cài đặt
1. Mở PowerShell tại thư mục dự án.
2. Chạy `npm install`
3. Chạy `npm start`

Lệnh hỗ trợ
- `npm start`: mở ứng dụng Electron.
- `npm run check`: kiểm tra nhanh cú pháp của `main.js` và `app.js`.

Cách dùng
1. Chọn file PDF.
2. Chọn máy in trong danh sách Windows.
3. Nhập khoảng trang nếu cần, ví dụ `1-10, 12, 15-18`.
4. Chọn chế độ:
   - `In 1 mặt`
   - `In 2 mặt thủ công`
5. Bấm `Xử lý file cho lượt in`.
6. Kiểm tra file preview vừa tạo.
7. Bấm `Gửi lệnh in lượt hiện tại`.

Quy trình in 2 mặt thủ công
1. In lượt đầu.
2. Chờ máy in ra xong toàn bộ giấy.
3. Đảo giấy theo đúng cách bạn vẫn dùng với máy in đó.
4. Bấm `Đã đổi đầu giấy, mở lượt tiếp theo`.
5. Kiểm tra preview của lượt tiếp theo.
6. Bấm `Gửi lệnh in lượt hiện tại` để in lượt còn lại.

Mẹo thao tác
- Nếu bạn không chắc cách đảo giấy khi in trang chẵn trước hoặc lẻ trước, hãy thử bằng tài liệu 2-4 trang trước khi in tài liệu dài.
- Ứng dụng chỉ xác nhận khi Windows đã nhận job in, không đọc được trạng thái cảm biến vật lý của máy in.
- Nếu không thấy máy in trong ứng dụng, hãy kiểm tra lại danh sách `Printers` của Windows rồi bấm tải lại.

Ghi chú kỹ thuật
- Stack hiện tại: `Electron + pdf-lib + pdf-to-printer`.
- Ứng dụng ghi log nhẹ vào console của Electron cho các bước: nạp máy in, chọn file, lập kế hoạch in, gửi job in.
