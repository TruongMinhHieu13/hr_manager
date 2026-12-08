/**
 * Quản lý định tuyến và đồng bộ URL cho VietSun HRM
 * Giúp các tab có đường dẫn (slug/tiền tố) riêng biệt và không bị reset về trang chủ khi F5
 */

import { ActiveTab } from '../types';

export const TAB_TO_PATH: Record<ActiveTab, string> = {
  dashboard: '/dashboard',
  employees: '/employees',
  onboarding: '/onboarding',
  training_plans: '/training-plans',
  departments: '/departments',
  expiring_contracts: '/expiring-contracts',
  birthdays: '/birthdays',
  probation_contracts: '/probation-contracts',
  training_contracts: '/training-contracts',
  fixed_term_contracts: '/fixed-term-contracts',
  indefinite_contracts: '/indefinite-contracts',
  created_contracts: '/created-contracts',
  personnel_movements: '/personnel-movements',
  movement_histories: '/movement-histories',
  appointments: '/appointments',
  dismissals: '/dismissals',
  position_histories: '/position-histories',
  resignation: '/resignation',
  document_templates: '/document-templates',
  face_crop: '/face-crop',
  designer: '/designer',
  print: '/print',
  history: '/history',
  settings: '/settings',
  uniform_dashboard: '/uniform-dashboard',
  uniform_items: '/uniform-items',
  uniform_sizes: '/uniform-sizes',
  uniform_norms: '/uniform-norms',
  uniform_campaigns: '/uniform-campaigns',
  uniform_tracking: '/uniform-tracking',
  uniform_reports: '/uniform-reports',
  rbac_dashboard: '/rbac-dashboard',
  rbac_users: '/rbac-users',
  rbac_roles: '/rbac-roles',
  rbac_permissions: '/rbac-permissions',
  rbac_import_history: '/rbac-import-history',
  rbac_audit_logs: '/rbac-audit-logs',
  rbac_login_logs: '/rbac-login-logs',
};

export const TAB_TITLES: Record<ActiveTab, string> = {
  dashboard: 'Dashboard - VietSun HRM',
  employees: 'Quản lý nhân viên - VietSun HRM',
  onboarding: 'Hội nhập nhân sự (Danh sách chờ) - VietSun HRM',
  training_plans: 'Kế hoạch hội nhập - VietSun HRM',
  departments: 'Cơ cấu tổ chức & Phòng ban - VietSun HRM',
  expiring_contracts: 'Hợp đồng sắp hết hạn - VietSun HRM',
  birthdays: 'Sinh nhật trong tháng - VietSun HRM',
  probation_contracts: 'Hợp đồng thử việc (HĐTV) - VietSun HRM',
  training_contracts: 'Hợp đồng đào tạo nghề (HĐĐT) - VietSun HRM',
  fixed_term_contracts: 'HĐLĐXĐTH (HĐXĐTH) - VietSun HRM',
  indefinite_contracts: 'HĐKXĐ (Không xác định thời hạn) - VietSun HRM',
  created_contracts: 'Hợp đồng đã tạo - VietSun HRM',
  personnel_movements: 'Quản lý biến động nhân sự - VietSun HRM',
  movement_histories: 'Lịch sử biến động nhân sự - VietSun HRM',
  appointments: 'Quản lý biến động nhân sự - VietSun HRM',
  dismissals: 'Quản lý biến động nhân sự - VietSun HRM',
  position_histories: 'Lịch sử biến động nhân sự - VietSun HRM',
  resignation: 'Nhân sự nghỉ việc - VietSun HRM',
  document_templates: 'Mẫu văn bản - VietSun HRM',
  face_crop: 'Cắt ảnh thẻ & Tách nền - VietSun HRM',
  designer: 'Thiết kế mẫu thẻ - VietSun HRM',
  print: 'In thẻ nhân viên - VietSun HRM',
  history: 'Lịch sử in & Import - VietSun HRM',
  settings: 'Cài đặt hệ thống - VietSun HRM',
  uniform_dashboard: 'Tổng quan đồng phục - VietSun HRM',
  uniform_items: 'Danh mục đồng phục - VietSun HRM',
  uniform_sizes: 'Danh mục size đồng phục - VietSun HRM',
  uniform_norms: 'Định mức cấp phát đồng phục - VietSun HRM',
  uniform_campaigns: 'Quản lý đợt cấp phát đồng phục - VietSun HRM',
  uniform_tracking: 'Theo dõi cấp phát đồng phục - VietSun HRM',
  uniform_reports: 'Báo cáo tổng hợp đồng phục - VietSun HRM',
  rbac_dashboard: 'Dashboard phân quyền - VietSun HRM',
  rbac_users: 'Quản lý tài khoản - VietSun HRM',
  rbac_roles: 'Quản lý nhóm quyền & Thiết lập quyền - VietSun HRM',
  rbac_permissions: 'Danh mục quyền - VietSun HRM',
  rbac_import_history: 'Lịch sử Import file - VietSun HRM',
  rbac_audit_logs: 'Nhật ký hoạt động - VietSun HRM',
  rbac_login_logs: 'Lịch sử đăng nhập - VietSun HRM',
};

// Bản đồ ánh xạ tất cả slug (tiếng Anh, tiếng Việt, gạch dưới, gạch ngang) sang ActiveTab
const SLUG_TO_TAB_MAP: Record<string, ActiveTab> = {
  // Dashboard
  dashboard: 'dashboard',
  'tong-quan': 'dashboard',
  tongquan: 'dashboard',
  home: 'dashboard',
  'trang-chu': 'dashboard',
  trangchu: 'dashboard',

  // Employees
  employees: 'employees',
  employee: 'employees',
  'nhan-vien': 'employees',
  nhanvien: 'employees',

  // Onboarding
  onboarding: 'onboarding',
  'hoi-nhap': 'onboarding',
  hoinhap: 'onboarding',
  'cho-hoi-nhap': 'onboarding',
  'danh-sach-cho-hoi-nhap': 'onboarding',

  // Training Plans
  'training-plans': 'training_plans',
  training_plans: 'training_plans',
  'ke-hoach-dao-tao': 'training_plans',
  kehoachdaotao: 'training_plans',

  // Departments
  departments: 'departments',
  department: 'departments',
  'phong-ban': 'departments',
  phongban: 'departments',
  'co-cau-to-chuc': 'departments',

  // Expiring contracts
  'expiring-contracts': 'expiring_contracts',
  expiring_contracts: 'expiring_contracts',
  'hop-dong-het-han': 'expiring_contracts',
  'het-han-hop-dong': 'expiring_contracts',
  hopdonghethan: 'expiring_contracts',

  // Birthdays
  birthdays: 'birthdays',
  birthday: 'birthdays',
  'sinh-nhat': 'birthdays',
  sinhnhat: 'birthdays',

  // Probation contracts
  'probation-contracts': 'probation_contracts',
  probation_contracts: 'probation_contracts',
  'hop-dong-thu-viec': 'probation_contracts',
  hopdongthuviec: 'probation_contracts',
  hdtv: 'probation_contracts',

  // Training contracts
  'training-contracts': 'training_contracts',
  training_contracts: 'training_contracts',
  'hop-dong-dao-tao': 'training_contracts',
  hopdongdaotao: 'training_contracts',
  hddt: 'training_contracts',

  // Fixed-term contracts (HĐLĐXĐTH)
  'fixed-term-contracts': 'fixed_term_contracts',
  fixed_term_contracts: 'fixed_term_contracts',
  hdldxdth: 'fixed_term_contracts',
  hdxdth: 'fixed_term_contracts',
  'hop-dong-xac-dinh-thoi-han': 'fixed_term_contracts',

  // Indefinite contracts (HĐKXĐ)
  'indefinite-contracts': 'indefinite_contracts',
  indefinite_contracts: 'indefinite_contracts',
  hdkxd: 'indefinite_contracts',
  hdkxdth: 'indefinite_contracts',
  hdldkxdth: 'indefinite_contracts',
  'hop-dong-khong-xac-dinh-thoi-han': 'indefinite_contracts',

  // Created contracts
  'created-contracts': 'created_contracts',
  created_contracts: 'created_contracts',
  'hop-dong-da-tao': 'created_contracts',
  hopdongdatao: 'created_contracts',
  contracts: 'created_contracts',

  // Personnel Movements (Biến động nhân sự)
  'personnel-movements': 'personnel_movements',
  personnel_movements: 'personnel_movements',
  'bien-dong-nhan-su': 'personnel_movements',
  biendongnhansu: 'personnel_movements',
  'movement-histories': 'movement_histories',
  movement_histories: 'movement_histories',
  'lich-su-bien-dong': 'movement_histories',
  lichsubiendong: 'movement_histories',
  appointments: 'personnel_movements',
  'bo-nhiem': 'personnel_movements',
  bonhiem: 'personnel_movements',
  dismissals: 'personnel_movements',
  'mien-nhiem': 'personnel_movements',
  miennhiem: 'personnel_movements',
  'position-histories': 'movement_histories',
  position_histories: 'movement_histories',
  'lich-su-chuc-vu': 'movement_histories',
  lichsuchucvu: 'movement_histories',

  // Resignation & Work History
  resignation: 'resignation',
  'nghi-viec': 'resignation',
  nghiviec: 'resignation',
  'nhan-su-nghi-viec': 'resignation',
  'work-history': 'resignation',
  work_history: 'resignation',
  'lich-su-lam-viec': 'resignation',
  lichsulamviec: 'resignation',
  'tai-tuyen-dung': 'resignation',
  taituyendung: 'resignation',

  // Document templates
  'document-templates': 'document_templates',
  document_templates: 'document_templates',
  'mau-van-ban': 'document_templates',
  mauvanban: 'document_templates',

  // Face crop
  'face-crop': 'face_crop',
  face_crop: 'face_crop',
  'cat-anh-the': 'face_crop',
  catanhthe: 'face_crop',
  'tach-nen': 'face_crop',

  // Designer
  designer: 'designer',
  'thiet-ke-the': 'designer',
  thietkethe: 'designer',
  'mau-the': 'designer',

  // Print
  print: 'print',
  'in-the': 'print',
  inthe: 'print',
  'batch-print': 'print',

  // History
  history: 'history',
  'lich-su': 'history',
  lichsu: 'history',
  'nhat-ky': 'history',

  // Settings
  settings: 'settings',
  'cai-dat': 'settings',
  caidat: 'settings',
  'thiet-lap': 'settings',

  // Uniforms
  'uniform-dashboard': 'uniform_dashboard',
  'uniforms/dashboard': 'uniform_dashboard',
  uniform_dashboard: 'uniform_dashboard',
  'dong-phuc': 'uniform_dashboard',
  'uniform-items': 'uniform_items',
  'uniforms/items': 'uniform_items',
  uniform_items: 'uniform_items',
  'danh-muc-dong-phuc': 'uniform_items',
  'uniform-sizes': 'uniform_sizes',
  'uniforms/sizes': 'uniform_sizes',
  uniform_sizes: 'uniform_sizes',
  'danh-muc-size': 'uniform_sizes',
  'uniform-norms': 'uniform_norms',
  'uniforms/norms': 'uniform_norms',
  uniform_norms: 'uniform_norms',
  'dinh-muc-dong-phuc': 'uniform_norms',
  'uniform-campaigns': 'uniform_campaigns',
  'uniforms/campaigns': 'uniform_campaigns',
  uniform_campaigns: 'uniform_campaigns',
  'dot-cap-phat': 'uniform_campaigns',
  'uniform-tracking': 'uniform_tracking',
  'uniforms/tracking': 'uniform_tracking',
  uniform_tracking: 'uniform_tracking',
  'theo-doi-cap-phat': 'uniform_tracking',
  'uniform-reports': 'uniform_reports',
  'uniforms/reports': 'uniform_reports',
  uniform_reports: 'uniform_reports',
  'bao-cao-dong-phuc': 'uniform_reports',
  'rbac-dashboard': 'rbac_dashboard',
  rbac_dashboard: 'rbac_dashboard',
  'rbac-users': 'rbac_users',
  rbac_users: 'rbac_users',
  'rbac-roles': 'rbac_roles',
  rbac_roles: 'rbac_roles',
  'rbac-permissions': 'rbac_permissions',
  rbac_permissions: 'rbac_permissions',
  'rbac-import-history': 'rbac_import_history',
  rbac_import_history: 'rbac_import_history',
  'import-history': 'rbac_import_history',
  'rbac-audit-logs': 'rbac_audit_logs',
  rbac_audit_logs: 'rbac_audit_logs',
  'rbac-login-logs': 'rbac_login_logs',
  rbac_login_logs: 'rbac_login_logs',
};

/**
 * Chuẩn hóa một chuỗi slug thành ActiveTab tương ứng
 */
export function matchSlugToTab(rawSlug: string): ActiveTab | null {
  if (!rawSlug) return null;
  const slug = rawSlug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!slug) return null;

  if (slug in SLUG_TO_TAB_MAP) {
    return SLUG_TO_TAB_MAP[slug];
  }

  // Thử bỏ dấu gạch ngang hoặc gạch dưới
  const simplified = slug.replace(/[-_]/g, '');
  if (simplified in SLUG_TO_TAB_MAP) {
    return SLUG_TO_TAB_MAP[simplified];
  }

  return null;
}

/**
 * Đọc tab hiện tại từ URL (hỗ trợ pathname, hash, query params)
 */
export function getTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'dashboard';

  try {
    // 1. Kiểm tra hash (ví dụ: #/employees hoặc #nhan-vien)
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    if (hash) {
      const tabFromHash = matchSlugToTab(hash);
      if (tabFromHash) return tabFromHash;
    }

    // 2. Kiểm tra query parameters (ví dụ: ?tab=employees)
    const searchParams = new URLSearchParams(window.location.search);
    const tabParam = searchParams.get('tab') || searchParams.get('page');
    if (tabParam) {
      const tabFromParam = matchSlugToTab(tabParam);
      if (tabFromParam) return tabFromParam;
    }

    // 3. Kiểm tra pathname (ví dụ: /employees, /uniform-campaigns, /uniforms/campaigns)
    const pathname = window.location.pathname;
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      const fullPathSlug = segments.join('/');
      const tabFromFullPath = matchSlugToTab(fullPathSlug);
      if (tabFromFullPath) return tabFromFullPath;

      const lastSegment = segments[segments.length - 1];
      const tabFromPath = matchSlugToTab(lastSegment);
      if (tabFromPath) return tabFromPath;
    }
  } catch (err) {
    console.warn('Lỗi phân tích route từ URL:', err);
  }

  return 'dashboard';
}

/**
 * Lấy đường dẫn URL đại diện cho một tab
 */
export function getPathForTab(tab: ActiveTab): string {
  return TAB_TO_PATH[tab] || `/${tab}`;
}

/**
 * Cập nhật tiêu đề trang
 */
export function updateDocumentTitle(tab: ActiveTab) {
  if (typeof document !== 'undefined') {
    document.title = TAB_TITLES[tab] || 'VietSun HRM';
  }
}
