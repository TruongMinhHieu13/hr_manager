/**
 * Danh mục Menu & Quyền tập trung (Permission & Menu Catalog) cho VietSun HRM.
 * Dùng để tự động đồng bộ vào PostgreSQL khi khởi động server,
 * không làm mất cấu hình quyền đã thiết lập và không tự cấp quyền cho nhóm thường.
 */

export const SYSTEM_MENUS = [
  { code: 'dashboard', parentCode: '', name: 'Dashboard', orderIndex: 10 },
  { code: 'employees', parentCode: '', name: 'Quản lý nhân viên', orderIndex: 20 },
  { code: 'training_plans', parentCode: '', name: 'Kế hoạch hội nhập', orderIndex: 30 },
  { code: 'onboarding', parentCode: '', name: 'Hội nhập nhân sự', orderIndex: 40 },

  // Nhóm Hợp đồng
  { code: 'contracts_group', parentCode: '', name: 'Hợp đồng', orderIndex: 50 },
  { code: 'probation_contracts', parentCode: 'contracts_group', name: 'Hợp đồng thử việc (HĐTV)', orderIndex: 51 },
  { code: 'training_contracts', parentCode: 'contracts_group', name: 'Hợp đồng đào tạo nghề (HĐĐT)', orderIndex: 52 },
  { code: 'fixed_term_contracts', parentCode: 'contracts_group', name: 'HĐLĐXĐTH (HĐXĐTH)', orderIndex: 53 },
  { code: 'indefinite_contracts', parentCode: 'contracts_group', name: 'HĐKXĐ (Không xác định thời hạn)', orderIndex: 54 },
  { code: 'created_contracts', parentCode: 'contracts_group', name: 'Hợp đồng đã tạo', orderIndex: 55 },

  // Nhóm Biến động nhân sự
  { code: 'appointments_group', parentCode: '', name: 'Biến động nhân sự', orderIndex: 60 },
  { code: 'personnel_movements', parentCode: 'appointments_group', name: 'Quản lý biến động', orderIndex: 61 },
  { code: 'movement_histories', parentCode: 'appointments_group', name: 'Lịch sử biến động & Chức vụ', orderIndex: 62 },

  // Nhóm Quản lý đồng phục
  { code: 'uniforms_group', parentCode: '', name: 'Quản lý đồng phục', orderIndex: 70 },
  { code: 'uniform_dashboard', parentCode: 'uniforms_group', name: 'Tổng quan đồng phục', orderIndex: 71 },
  { code: 'uniform_items', parentCode: 'uniforms_group', name: 'Danh mục đồng phục', orderIndex: 72 },
  { code: 'uniform_sizes', parentCode: 'uniforms_group', name: 'Size đồng phục', orderIndex: 73 },
  { code: 'uniform_norms', parentCode: 'uniforms_group', name: 'Định mức cấp phát', orderIndex: 74 },
  { code: 'uniform_campaigns', parentCode: 'uniforms_group', name: 'Đợt cấp phát', orderIndex: 75 },
  { code: 'uniform_tracking', parentCode: 'uniforms_group', name: 'Theo dõi cấp phát', orderIndex: 76 },
  { code: 'uniform_reports', parentCode: 'uniforms_group', name: 'Báo cáo đồng phục', orderIndex: 77 },

  { code: 'expiring_contracts', parentCode: '', name: 'Hết hạn hợp đồng', orderIndex: 80 },
  { code: 'resignation', parentCode: '', name: 'Nhân viên nghỉ việc', orderIndex: 90 },
  { code: 'document_templates', parentCode: '', name: 'Mẫu văn bản', orderIndex: 100 },

  // Nhóm Quản lý & In thẻ NV
  { code: 'cards_group', parentCode: '', name: 'Quản lý & In thẻ NV', orderIndex: 110 },
  { code: 'face_crop', parentCode: 'cards_group', name: 'Cắt ảnh thẻ & Tách nền', orderIndex: 111 },
  { code: 'designer', parentCode: 'cards_group', name: 'Thiết kế mẫu thẻ', orderIndex: 112 },
  { code: 'print', parentCode: 'cards_group', name: 'In thẻ nhân viên', orderIndex: 113 },
  { code: 'history', parentCode: 'cards_group', name: 'Lịch sử in thẻ', orderIndex: 114 },

  // Nhóm Quản lý & Tiện ích
  { code: 'birthdays', parentCode: '', name: 'Sinh nhật nhân sự', orderIndex: 120 },
  { code: 'departments', parentCode: '', name: 'Phòng ban & Bộ phận', orderIndex: 130 },

  // Cài đặt hệ thống & Quản trị phân quyền
  { code: 'settings', parentCode: '', name: 'Cài đặt hệ thống', orderIndex: 140 },
  { code: 'rbac_group', parentCode: '', name: 'Quản trị phân quyền', orderIndex: 150 },
  { code: 'rbac_dashboard', parentCode: 'rbac_group', name: 'Dashboard phân quyền', orderIndex: 151 },
  { code: 'rbac_users', parentCode: 'rbac_group', name: 'Quản lý tài khoản', orderIndex: 152 },
  { code: 'rbac_roles', parentCode: 'rbac_group', name: 'Quản lý nhóm quyền & Thiết lập quyền', orderIndex: 153 },
  { code: 'rbac_permissions', parentCode: 'rbac_group', name: 'Danh mục quyền', orderIndex: 154 },
  { code: 'rbac_import_history', parentCode: 'rbac_group', name: 'Lịch sử Import file', orderIndex: 155 },
  { code: 'rbac_audit_logs', parentCode: 'rbac_group', name: 'Nhật ký hoạt động', orderIndex: 156 },
  { code: 'rbac_login_logs', parentCode: 'rbac_group', name: 'Lịch sử đăng nhập', orderIndex: 157 },
];

export const PERMISSIONS_CATALOG = [
  // 1. Dashboard
  { code: 'dashboard.view', name: 'Xem Dashboard tổng quan', moduleCode: 'dashboard', groupCode: 'general', description: 'Truy cập màn hình tổng quan nhân sự', isSensitive: false, isAdminOnly: false, menus: ['dashboard'] },
  { code: 'dashboard.seed_sample', name: 'Tạo dữ liệu mẫu', moduleCode: 'dashboard', groupCode: 'manage', description: 'Khởi tạo dữ liệu nhân viên mẫu', isSensitive: false, isAdminOnly: false, menus: ['dashboard'] },

  // 2. Quản lý nhân viên
  { code: 'employee.view', name: 'Xem danh sách nhân viên', moduleCode: 'employees', groupCode: 'view', description: 'Xem danh sách nhân viên cơ bản', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.view_detail', name: 'Xem chi tiết hồ sơ nhân viên', moduleCode: 'employees', groupCode: 'view', description: 'Mở hồ sơ chi tiết nhân viên', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.create', name: 'Thêm mới nhân viên', moduleCode: 'employees', groupCode: 'crud', description: 'Tạo hồ sơ nhân viên mới', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.update', name: 'Chỉnh sửa nhân viên', moduleCode: 'employees', groupCode: 'crud', description: 'Cập nhật thông tin nhân viên', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.delete', name: 'Xóa nhân viên', moduleCode: 'employees', groupCode: 'crud', description: 'Xóa đơn lẻ hoặc hàng loạt nhân viên', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.import', name: 'Import Excel nhân viên', moduleCode: 'employees', groupCode: 'io', description: 'Import danh sách nhân viên từ Excel', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.export', name: 'Export Excel nhân viên', moduleCode: 'employees', groupCode: 'io', description: 'Xuất danh sách nhân viên ra Excel', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.sync_vietsun', name: 'Đồng bộ VietSun API', moduleCode: 'employees', groupCode: 'manage', description: 'Đồng bộ dữ liệu từ hệ thống VietSun', isSensitive: false, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.view_salary', name: 'Xem thông tin lương nhân viên', moduleCode: 'employees', groupCode: 'sensitive', description: 'Xem mức lương thử việc, lương chính thức, bậc/ngạch lương', isSensitive: true, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.view_sensitive_identity', name: 'Xem định danh cá nhân (CCCD/Ngày sinh)', moduleCode: 'employees', groupCode: 'sensitive', description: 'Xem số CCCD, CMND, ngày sinh, nơi sinh, nguyên quán', isSensitive: true, isAdminOnly: false, menus: ['employees'] },
  { code: 'employee.view_sensitive_contact', name: 'Xem thông tin liên hệ cá nhân', moduleCode: 'employees', groupCode: 'sensitive', description: 'Xem SĐT cá nhân, địa chỉ thường trú và tạm trú', isSensitive: true, isAdminOnly: false, menus: ['employees'] },

  // 3. Kế hoạch hội nhập
  { code: 'training_plan.view', name: 'Xem kế hoạch hội nhập', moduleCode: 'training_plans', groupCode: 'view', description: 'Xem danh sách kế hoạch hội nhập', isSensitive: false, isAdminOnly: false, menus: ['training_plans'] },
  { code: 'training_plan.create', name: 'Tạo kế hoạch hội nhập', moduleCode: 'training_plans', groupCode: 'crud', description: 'Tạo kế hoạch hội nhập mới', isSensitive: false, isAdminOnly: false, menus: ['training_plans'] },
  { code: 'training_plan.update', name: 'Chỉnh sửa kế hoạch hội nhập', moduleCode: 'training_plans', groupCode: 'crud', description: 'Cập nhật kế hoạch hội nhập', isSensitive: false, isAdminOnly: false, menus: ['training_plans'] },
  { code: 'training_plan.delete', name: 'Xóa kế hoạch hội nhập', moduleCode: 'training_plans', groupCode: 'crud', description: 'Xóa kế hoạch hội nhập', isSensitive: false, isAdminOnly: false, menus: ['training_plans'] },
  { code: 'training_plan.manage', name: 'Gán ứng viên & Triển khai kế hoạch', moduleCode: 'training_plans', groupCode: 'manage', description: 'Gán/gỡ ứng viên và triển khai kế hoạch hội nhập', isSensitive: false, isAdminOnly: false, menus: ['training_plans'] },

  // 4. Hội nhập nhân sự
  { code: 'onboarding.view', name: 'Xem danh sách hội nhập', moduleCode: 'onboarding', groupCode: 'view', description: 'Xem danh sách ứng viên chờ hội nhập', isSensitive: false, isAdminOnly: false, menus: ['onboarding'] },
  { code: 'onboarding.create', name: 'Thêm ứng viên hội nhập', moduleCode: 'onboarding', groupCode: 'crud', description: 'Tạo mới ứng viên hội nhập', isSensitive: false, isAdminOnly: false, menus: ['onboarding'] },
  { code: 'onboarding.update', name: 'Chỉnh sửa ứng viên & tài liệu', moduleCode: 'onboarding', groupCode: 'crud', description: 'Cập nhật hồ sơ và tài liệu hội nhập', isSensitive: false, isAdminOnly: false, menus: ['onboarding'] },
  { code: 'onboarding.delete', name: 'Xóa ứng viên hội nhập', moduleCode: 'onboarding', groupCode: 'crud', description: 'Xóa hồ sơ ứng viên hội nhập', isSensitive: false, isAdminOnly: false, menus: ['onboarding'] },
  { code: 'onboarding.manage', name: 'Quản lý lịch hẹn & Chuyển nhân viên', moduleCode: 'onboarding', groupCode: 'manage', description: 'Ghi nhận cuộc gọi, lịch hẹn, đổi trạng thái, chuyển thành nhân viên chính thức', isSensitive: false, isAdminOnly: false, menus: ['onboarding'] },

  // 5. Hợp đồng
  { code: 'contract.view', name: 'Xem danh sách hợp đồng', moduleCode: 'contracts', groupCode: 'view', description: 'Xem HĐTV, HĐĐT, HĐLĐXĐTH và hợp đồng đã tạo', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.view_detail', name: 'Xem chi tiết & hồ sơ hợp đồng', moduleCode: 'contracts', groupCode: 'sensitive', description: 'Xem chi tiết lương, lịch sử ký hợp đồng', isSensitive: true, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.create', name: 'Tạo / Cấp số / Tái ký hợp đồng', moduleCode: 'contracts', groupCode: 'crud', description: 'Tạo mới, cấp số HĐ và tái ký hợp đồng', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.update', name: 'Chỉnh sửa / Xác nhận ký hợp đồng', moduleCode: 'contracts', groupCode: 'crud', description: 'Cập nhật thông tin hợp đồng và trạng thái ký', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.delete', name: 'Xóa hợp đồng', moduleCode: 'contracts', groupCode: 'crud', description: 'Xóa bản ghi hợp đồng', isSensitive: false, isAdminOnly: false, menus: ['created_contracts'] },
  { code: 'contract.import', name: 'Import Excel lương / hợp đồng', moduleCode: 'contracts', groupCode: 'io', description: 'Import cập nhật lương/bậc lương hợp đồng từ Excel', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts'] },
  { code: 'contract.export', name: 'Export Excel hợp đồng', moduleCode: 'contracts', groupCode: 'io', description: 'Xuất danh sách hợp đồng ra Excel', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.print', name: 'In hợp đồng', moduleCode: 'contracts', groupCode: 'io', description: 'In ấn hợp đồng lao động', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },
  { code: 'contract.download', name: 'Tải file hợp đồng Word/PDF', moduleCode: 'contracts', groupCode: 'io', description: 'Tải xuống file hợp đồng đã tạo', isSensitive: false, isAdminOnly: false, menus: ['probation_contracts', 'training_contracts', 'fixed_term_contracts', 'created_contracts'] },

  // 6. Hết hạn hợp đồng
  { code: 'expiring_contract.view', name: 'Xem hợp đồng sắp hết hạn', moduleCode: 'expiring_contracts', groupCode: 'view', description: 'Theo dõi danh sách hợp đồng sắp hết hạn', isSensitive: false, isAdminOnly: false, menus: ['expiring_contracts'] },
  { code: 'expiring_contract.manage', name: 'Xử lý gia hạn hợp đồng', moduleCode: 'expiring_contracts', groupCode: 'manage', description: 'Cập nhật trạng thái hoặc gia hạn hợp đồng sắp hết hạn', isSensitive: false, isAdminOnly: false, menus: ['expiring_contracts'] },
  { code: 'expiring_contract.export', name: 'Export hợp đồng sắp hết hạn', moduleCode: 'expiring_contracts', groupCode: 'io', description: 'Xuất Excel danh sách hợp đồng sắp hết hạn', isSensitive: false, isAdminOnly: false, menus: ['expiring_contracts'] },

  // 7. Biến động nhân sự
  { code: 'appointment.view', name: 'Xem danh sách biến động & lịch sử chức vụ', moduleCode: 'appointments', groupCode: 'view', description: 'Xem các quyết định bổ nhiệm, miễn nhiệm, thuyên chuyển, điều động', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements', 'movement_histories'] },
  { code: 'appointment.view_detail', name: 'Xem chi tiết quyết định biến động', moduleCode: 'appointments', groupCode: 'view', description: 'Xem chi tiết, log và file đính kèm quyết định', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements', 'movement_histories'] },
  { code: 'appointment.create', name: 'Tạo quyết định biến động', moduleCode: 'appointments', groupCode: 'crud', description: 'Lập quyết định bổ nhiệm, miễn nhiệm, điều động', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements'] },
  { code: 'appointment.update', name: 'Sửa / Trình duyệt quyết định', moduleCode: 'appointments', groupCode: 'crud', description: 'Chỉnh sửa và gửi duyệt quyết định', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements'] },
  { code: 'appointment.approve', name: 'Phê duyệt / Hủy quyết định biến động', moduleCode: 'appointments', groupCode: 'approve', description: 'Phê duyệt hoặc hủy bỏ quyết định biến động nhân sự', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements'] },
  { code: 'appointment.delete', name: 'Xóa quyết định biến động', moduleCode: 'appointments', groupCode: 'crud', description: 'Xóa quyết định biến động nhân sự', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements'] },
  { code: 'appointment.export', name: 'Xuất file quyết định biến động', moduleCode: 'appointments', groupCode: 'io', description: 'Xuất Word/Excel quyết định biến động', isSensitive: false, isAdminOnly: false, menus: ['personnel_movements', 'movement_histories'] },

  // 8. Quản lý đồng phục
  { code: 'uniform.dashboard.view', name: 'Xem tổng quan đồng phục', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem dashboard thống kê đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_dashboard'] },
  { code: 'uniform.item.view', name: 'Xem danh mục đồng phục', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem loại và danh mục đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_items'] },
  { code: 'uniform.item.manage', name: 'Quản lý danh mục đồng phục', moduleCode: 'uniforms', groupCode: 'crud', description: 'Thêm, sửa, xóa, import danh mục đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_items'] },
  { code: 'uniform.size.view', name: 'Xem danh mục size & size NV', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem size đồng phục và size nhân viên', isSensitive: false, isAdminOnly: false, menus: ['uniform_sizes'] },
  { code: 'uniform.size.manage', name: 'Quản lý & Import size nhân viên', moduleCode: 'uniforms', groupCode: 'crud', description: 'Cập nhật, import size đồng phục nhân viên', isSensitive: false, isAdminOnly: false, menus: ['uniform_sizes'] },
  { code: 'uniform.norm.view', name: 'Xem định mức cấp phát', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem cấu hình định mức cấp phát đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_norms'] },
  { code: 'uniform.norm.manage', name: 'Thiết lập định mức cấp phát', moduleCode: 'uniforms', groupCode: 'manage', description: 'Tạo, sửa, xóa định mức cấp phát đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_norms'] },
  { code: 'uniform.campaign.view', name: 'Xem đợt cấp phát đồng phục', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem danh sách và chi tiết đợt cấp phát', isSensitive: false, isAdminOnly: false, menus: ['uniform_campaigns', 'uniform_tracking'] },
  { code: 'uniform.campaign.create', name: 'Tạo đợt cấp phát đồng phục', moduleCode: 'uniforms', groupCode: 'crud', description: 'Tạo đợt cấp phát mới', isSensitive: false, isAdminOnly: false, menus: ['uniform_campaigns'] },
  { code: 'uniform.campaign.update', name: 'Cập nhật & Import đợt cấp phát', moduleCode: 'uniforms', groupCode: 'crud', description: 'Cập nhật phân bổ và import Excel phân bổ đợt cấp phát', isSensitive: false, isAdminOnly: false, menus: ['uniform_campaigns'] },
  { code: 'uniform.campaign.delete', name: 'Xóa đợt cấp phát đồng phục', moduleCode: 'uniforms', groupCode: 'crud', description: 'Xóa đợt cấp phát đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_campaigns'] },
  { code: 'uniform.issuance.create', name: 'Ghi nhận cấp phát & điều chỉnh', moduleCode: 'uniforms', groupCode: 'manage', description: 'Ghi nhận cấp phát đồng phục cho nhân viên', isSensitive: false, isAdminOnly: false, menus: ['uniform_tracking'] },
  { code: 'uniform.report.view', name: 'Xem báo cáo & lịch sử cấp phát', moduleCode: 'uniforms', groupCode: 'view', description: 'Xem báo cáo tổng hợp và lịch sử cấp phát đồng phục', isSensitive: false, isAdminOnly: false, menus: ['uniform_reports'] },
  { code: 'uniform.report.export', name: 'Export báo cáo đồng phục', moduleCode: 'uniforms', groupCode: 'io', description: 'Xuất báo cáo đồng phục ra Excel', isSensitive: false, isAdminOnly: false, menus: ['uniform_reports', 'uniform_campaigns', 'uniform_tracking'] },

  // 9. Nhân viên nghỉ việc
  { code: 'resignation.view', name: 'Xem danh sách nghỉ việc', moduleCode: 'resignation', groupCode: 'view', description: 'Xem danh sách đơn và nhân viên nghỉ việc', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.create', name: 'Tạo hồ sơ nghỉ việc', moduleCode: 'resignation', groupCode: 'crud', description: 'Tạo đơn nghỉ việc hoặc cho nghỉ hàng loạt', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.update', name: 'Cập nhật hồ sơ nghỉ việc', moduleCode: 'resignation', groupCode: 'crud', description: 'Cập nhật lý do nghỉ việc và lịch sử làm việc', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.delete', name: 'Xóa đơn nghỉ việc', moduleCode: 'resignation', groupCode: 'crud', description: 'Xóa đơn nghỉ việc', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.import', name: 'Import Excel nghỉ việc', moduleCode: 'resignation', groupCode: 'io', description: 'Import danh sách nghỉ việc từ Excel', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.export', name: 'Export Excel nghỉ việc', moduleCode: 'resignation', groupCode: 'io', description: 'Xuất danh sách nghỉ việc ra Excel', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },
  { code: 'resignation.restore', name: 'Khôi phục nhân viên đi làm lại', moduleCode: 'resignation', groupCode: 'manage', description: 'Khôi phục trạng thái nhân viên từ nghỉ việc sang đang làm việc', isSensitive: false, isAdminOnly: false, menus: ['resignation'] },

  // 10. Mẫu văn bản
  { code: 'document_template.view', name: 'Xem mẫu văn bản', moduleCode: 'document_templates', groupCode: 'view', description: 'Xem danh sách mẫu văn bản Word', isSensitive: false, isAdminOnly: false, menus: ['document_templates'] },
  { code: 'document_template.create', name: 'Tạo / Tải lên mẫu văn bản', moduleCode: 'document_templates', groupCode: 'crud', description: 'Tải lên và lưu mẫu văn bản Word', isSensitive: false, isAdminOnly: false, menus: ['document_templates'] },
  { code: 'document_template.delete', name: 'Xóa mẫu văn bản', moduleCode: 'document_templates', groupCode: 'crud', description: 'Xóa mẫu văn bản', isSensitive: false, isAdminOnly: false, menus: ['document_templates'] },
  { code: 'document_template.download', name: 'Xuất văn bản từ mẫu', moduleCode: 'document_templates', groupCode: 'io', description: 'Sinh và tải văn bản từ mẫu có sẵn', isSensitive: false, isAdminOnly: false, menus: ['document_templates'] },

  // 11. Quản lý & In thẻ NV
  { code: 'card.face_crop', name: 'Cắt ảnh thẻ & Tách nền', moduleCode: 'cards', groupCode: 'manage', description: 'Sử dụng công cụ cắt ảnh thẻ và tách nền', isSensitive: false, isAdminOnly: false, menus: ['face_crop'] },
  { code: 'card.designer.view', name: 'Xem mẫu thiết kế thẻ', moduleCode: 'cards', groupCode: 'view', description: 'Xem các mẫu thiết kế thẻ nhân viên', isSensitive: false, isAdminOnly: false, menus: ['designer'] },
  { code: 'card.designer.manage', name: 'Thiết kế / Sửa / Xóa mẫu thẻ', moduleCode: 'cards', groupCode: 'crud', description: 'Lưu và xóa mẫu thiết kế thẻ nhân viên', isSensitive: false, isAdminOnly: false, menus: ['designer'] },
  { code: 'card.print', name: 'In thẻ nhân viên', moduleCode: 'cards', groupCode: 'io', description: 'In thẻ nhân viên hàng loạt và xuất ảnh/PDF', isSensitive: false, isAdminOnly: false, menus: ['print'] },
  { code: 'card.history.view', name: 'Xem lịch sử in thẻ', moduleCode: 'cards', groupCode: 'view', description: 'Xem lịch sử in thẻ nhân viên', isSensitive: false, isAdminOnly: false, menus: ['history'] },
  { code: 'card.history.clear', name: 'Xóa lịch sử in thẻ', moduleCode: 'cards', groupCode: 'crud', description: 'Dọn dẹp lịch sử in thẻ', isSensitive: false, isAdminOnly: false, menus: ['history'] },

  // 12. Sinh nhật nhân sự
  { code: 'birthday.view', name: 'Xem sinh nhật nhân sự', moduleCode: 'birthdays', groupCode: 'view', description: 'Xem danh sách sinh nhật nhân sự theo tháng', isSensitive: false, isAdminOnly: false, menus: ['birthdays'] },
  { code: 'birthday.export', name: 'Export danh sách sinh nhật', moduleCode: 'birthdays', groupCode: 'io', description: 'Xuất Excel danh sách sinh nhật nhân sự', isSensitive: false, isAdminOnly: false, menus: ['birthdays'] },

  // 13. Phòng ban & Bộ phận
  { code: 'department.view', name: 'Xem cơ cấu phòng ban & bộ phận', moduleCode: 'departments', groupCode: 'view', description: 'Xem Khối, Phòng ban, Bộ phận con', isSensitive: false, isAdminOnly: false, menus: ['departments'] },
  { code: 'department.create', name: 'Thêm phòng ban & bộ phận', moduleCode: 'departments', groupCode: 'crud', description: 'Tạo mới Khối, Phòng ban, Bộ phận con', isSensitive: false, isAdminOnly: false, menus: ['departments'] },
  { code: 'department.update', name: 'Sửa / Sắp xếp phòng ban', moduleCode: 'departments', groupCode: 'crud', description: 'Cập nhật và sắp xếp thứ tự phòng ban', isSensitive: false, isAdminOnly: false, menus: ['departments'] },
  { code: 'department.delete', name: 'Xóa phòng ban & bộ phận', moduleCode: 'departments', groupCode: 'crud', description: 'Xóa Khối, Phòng ban, Bộ phận con', isSensitive: false, isAdminOnly: false, menus: ['departments'] },

  // 14. Cài đặt hệ thống
  { code: 'settings.view', name: 'Xem cài đặt hệ thống', moduleCode: 'settings', groupCode: 'view', description: 'Xem cấu hình thương hiệu và thông số in', isSensitive: false, isAdminOnly: false, menus: ['settings'] },
  { code: 'settings.update', name: 'Cập nhật cài đặt hệ thống', moduleCode: 'settings', groupCode: 'manage', description: 'Lưu thay đổi cài đặt hệ thống', isSensitive: false, isAdminOnly: false, menus: ['settings'] },

  // 15. Quản trị phân quyền & Lịch sử Import tập trung
  { code: 'rbac.dashboard.view', name: 'Xem Dashboard phân quyền', moduleCode: 'rbac', groupCode: 'view', description: 'Xem thống kê tài khoản, nhóm quyền, Import và Audit', isSensitive: false, isAdminOnly: false, menus: ['rbac_dashboard'] },
  { code: 'rbac.user.view', name: 'Xem danh sách & chi tiết tài khoản', moduleCode: 'rbac', groupCode: 'view', description: 'Xem thông tin tài khoản và quyền hiệu lực', isSensitive: true, isAdminOnly: false, menus: ['rbac_users'] },
  { code: 'rbac.user.create', name: 'Tạo tài khoản người dùng', moduleCode: 'rbac', groupCode: 'crud', description: 'Tạo mới tài khoản đăng nhập', isSensitive: true, isAdminOnly: false, menus: ['rbac_users'] },
  { code: 'rbac.user.update', name: 'Sửa tài khoản & Gán nhóm quyền', moduleCode: 'rbac', groupCode: 'crud', description: 'Sửa tài khoản, gán nhóm quyền, khóa/mở khóa, đặt lại mật khẩu', isSensitive: true, isAdminOnly: false, menus: ['rbac_users'] },
  { code: 'rbac.role.view', name: 'Xem danh sách nhóm quyền', moduleCode: 'rbac', groupCode: 'view', description: 'Xem cấu hình các nhóm quyền', isSensitive: false, isAdminOnly: false, menus: ['rbac_roles'] },
  { code: 'rbac.role.create', name: 'Tạo / Sao chép nhóm quyền', moduleCode: 'rbac', groupCode: 'crud', description: 'Tạo nhóm quyền mới hoặc sao chép nhóm quyền', isSensitive: false, isAdminOnly: false, menus: ['rbac_roles'] },
  { code: 'rbac.role.update', name: 'Sửa nhóm quyền & Thiết lập quyền', moduleCode: 'rbac', groupCode: 'crud', description: 'Cấu hình quyền chi tiết cho nhóm quyền', isSensitive: true, isAdminOnly: false, menus: ['rbac_roles'] },
  { code: 'rbac.role.delete', name: 'Xóa / Ngừng hoạt động nhóm quyền', moduleCode: 'rbac', groupCode: 'crud', description: 'Xóa nhóm quyền chưa dùng hoặc ngừng kích hoạt', isSensitive: true, isAdminOnly: false, menus: ['rbac_roles'] },
  { code: 'rbac.permission.view', name: 'Xem danh mục quyền hệ thống', moduleCode: 'rbac', groupCode: 'view', description: 'Xem toàn bộ danh mục quyền và trạng thái gán', isSensitive: false, isAdminOnly: false, menus: ['rbac_permissions'] },
  { code: 'rbac.permission.sync', name: 'Đồng bộ danh mục quyền', moduleCode: 'rbac', groupCode: 'manage', description: 'Đồng bộ quyền mới từ source code vào Database', isSensitive: false, isAdminOnly: false, menus: ['rbac_permissions'] },
  { code: 'rbac.audit_log.view', name: 'Xem nhật ký hoạt động', moduleCode: 'rbac', groupCode: 'view', description: 'Theo dõi Audit Log thao tác toàn hệ thống', isSensitive: false, isAdminOnly: false, menus: ['rbac_audit_logs'] },
  { code: 'rbac.login_log.view', name: 'Xem lịch sử đăng nhập', moduleCode: 'rbac', groupCode: 'view', description: 'Theo dõi lịch sử đăng nhập / đăng xuất', isSensitive: false, isAdminOnly: false, menus: ['rbac_login_logs'] },

  // Lịch sử Import tập trung
  { code: 'import_history.view', name: 'Xem lịch sử Import file', moduleCode: 'import_history', groupCode: 'view', description: 'Xem danh sách lịch sử Import toàn hệ thống hoặc theo module', isSensitive: false, isAdminOnly: false, menus: ['rbac_import_history'] },
  { code: 'import_history.view_detail', name: 'Xem chi tiết kết quả Import', moduleCode: 'import_history', groupCode: 'view', description: 'Xem từng dòng kết quả thành công/thất bại của lần Import', isSensitive: false, isAdminOnly: false, menus: ['rbac_import_history'] },
  { code: 'import_history.download', name: 'Tải file Import gốc', moduleCode: 'import_history', groupCode: 'io', description: 'Tải xuống file gốc đã Import từ vùng lưu trữ bảo mật', isSensitive: true, isAdminOnly: false, menus: ['rbac_import_history'] },
  { code: 'import_history.view_error', name: 'Xem & tải file lỗi Import', moduleCode: 'import_history', groupCode: 'view', description: 'Xem và tải xuống file báo lỗi của lần Import', isSensitive: false, isAdminOnly: false, menus: ['rbac_import_history'] },
  { code: 'import.delete_admin', name: 'Xóa file Import gốc (Chỉ ADMIN CHÍNH)', moduleCode: 'import_history', groupCode: 'admin_only', description: 'Quyền đặc biệt chỉ dành cho ADMIN CHÍNH để xóa file Import gốc/file lỗi', isSensitive: true, isAdminOnly: true, menus: ['rbac_import_history'] },

  // Quyền đặc biệt ADMIN CHÍNH
  { code: 'rbac.super_admin', name: 'Quản trị tối cao ADMIN CHÍNH', moduleCode: 'rbac', groupCode: 'admin_only', description: 'Toàn quyền hệ thống và quản lý tài khoản ADMIN CHÍNH', isSensitive: true, isAdminOnly: true, menus: ['rbac_dashboard', 'rbac_users', 'rbac_roles'] },
];

export const MODULE_LABELS = {
  dashboard: 'Dashboard',
  employees: 'Quản lý nhân viên',
  training_plans: 'Kế hoạch hội nhập',
  onboarding: 'Hội nhập nhân sự',
  contracts: 'Hợp đồng',
  expiring_contracts: 'Hết hạn hợp đồng',
  appointments: 'Biến động nhân sự',
  uniforms: 'Quản lý đồng phục',
  resignation: 'Nhân viên nghỉ việc',
  document_templates: 'Mẫu văn bản',
  cards: 'Quản lý & In thẻ NV',
  birthdays: 'Sinh nhật nhân sự',
  departments: 'Phòng ban & Bộ phận',
  settings: 'Cài đặt hệ thống',
  rbac: 'Quản trị phân quyền',
  import_history: 'Lịch sử Import file',
};
