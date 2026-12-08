# QUY TẮC THIẾT KẾ & GIAO DIỆN HỆ THỐNG HRM (SPEC)

## 1. Quy tắc Thông báo & Hộp thoại (Bắt buộc)
- **Cấm sử dụng hộp thoại mặc định của trình duyệt:** Tuyệt đối **không** dùng `window.alert()`, `window.confirm()`, `window.prompt()` (khung thông báo dạng `localhost says ...`) cho bất kỳ thông báo lỗi, cảnh báo, thành công hay xác nhận nào.
- **Sử dụng Modal nội bộ của hệ thống:** Mọi thông báo, cảnh báo, xác nhận thao tác phải dùng component `NotificationModal` (`src/components/NotificationModal.tsx`) hoặc banner/modal React thiết kế đồng bộ theo giao diện hệ thống.
