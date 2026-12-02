# QUY TẮC CỐT LÕI DỰ ÁN HRM (5.000 NHÂN SỰ - MẠNG NỘI BỘ LAN)

## 1. Kiến trúc & Môi trường
- Hệ thống chạy nội bộ qua Wi-Fi/LAN (không phụ thuộc dịch vụ cloud bên ngoài).
- Database: PostgreSQL. Frontend: Vite/React (ưu tiên build tĩnh chạy qua Nginx, không dùng dev server cho production).
- Luôn tuân thủ các quy định bảo mật và phân quyền trong file `@security_spec.md`.

## 2. Quy tắc Truy vấn & Database (Bắt buộc)
- **Cấm tải toàn bộ dữ liệu (No Load All):** Mọi API lấy danh sách nhân viên, chấm công, hợp đồng, bảng lương BẮT BUỘC phải có phân trang (Pagination: `limit`/`offset` hoặc `cursor`) và lọc/tìm kiếm ở phía Server (Server-side filtering). Tuyệt đối không trả về toàn bộ 5.000 bản ghi một lúc.
- **Chống lỗi N+1 Query:** Luôn dùng `JOIN` hoặc `IN` khi lấy dữ liệu liên quan (phòng ban, chức vụ, ca làm việc), không chạy query trong vòng lặp.
- **Đánh Index:** Mọi bảng mới tạo hoặc cột dùng để lọc/tìm kiếm (`employee_code`, `department_id`, `status`, `check_in_date`, `contract_end_date`) đều phải kèm lệnh `CREATE INDEX`.

## 3. Hiệu năng & Xử lý tác vụ nặng
- Các tác vụ xử lý hàng loạt cho 5.000 người (tính lương, tổng hợp công tháng, xuất file Excel/PDF lớn) phải thiết kế chạy bất đồng bộ (Background Job / Queue) và trả về trạng thái tiến độ, tránh làm treo giao diện hoặc Timeout HTTP.
- API trả về chỉ lấy các cột cần thiết (`SELECT id, name...`), hạn chế `SELECT *`.