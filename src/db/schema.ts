import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

const WORKSPACE_ID = 'workspace_vietsun_dong_nai_v1';

// Sequence cho số hợp đồng tự động
export const contractNumberSeq = pgSequence('contract_number_seq', {
  startWith: 1080,
  increment: 1,
});

// ============================================================================
// 1. CẤU TRÚC TỔ CHỨC 3 CẤP (divisions -> departments -> sub_departments)
// ============================================================================

export const divisions = pgTable(
  'divisions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).default(''),
    name: varchar('name', { length: 150 }).notNull().unique(),
    description: text('description').default(''),
    status: varchar('status', { length: 30 }).default('active'),
    orderIndex: integer('order_index').default(0),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [index('idx_divisions_owner').on(table.ownerId)]
);

export const parentDepartments = pgTable('parent_departments', {
  id: varchar('id', { length: 100 }).primaryKey(),
  name: varchar('name', { length: 150 }).notNull().unique(),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  orderIndex: integer('order_index').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const departments = pgTable(
  'departments',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    name: varchar('name', { length: 150 }).notNull().unique(),
    parentId: varchar('parent_id', { length: 100 }).references(() => parentDepartments.id, {
      onDelete: 'set null',
    }),
    parentName: varchar('parent_name', { length: 150 }).default(''),
    divisionId: varchar('division_id', { length: 100 }).references(() => divisions.id, {
      onDelete: 'set null',
    }),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    code: varchar('code', { length: 50 }).default(''),
    description: text('description').default(''),
    status: varchar('status', { length: 30 }).default('active'),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    orderIndex: integer('order_index').default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_departments_division').on(table.divisionId),
    index('idx_departments_code').on(table.code),
  ]
);

export const subDepartments = pgTable(
  'sub_departments',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    departmentId: varchar('department_id', { length: 100 }).references(() => departments.id, {
      onDelete: 'cascade',
    }),
    departmentName: varchar('department_name', { length: 150 }).default(''),
    divisionId: varchar('division_id', { length: 100 }).references(() => divisions.id, {
      onDelete: 'set null',
    }),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description').default(''),
    status: varchar('status', { length: 30 }).default('active'),
    orderIndex: integer('order_index').default(0),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_sub_departments_dept').on(table.departmentId),
    index('idx_sub_departments_owner').on(table.ownerId),
  ]
);

// ============================================================================
// 2. HỒ SƠ NHÂN VIÊN, HỢP ĐỒNG, THẺ & MẪU VĂN BẢN
// ============================================================================

export const employees = pgTable(
  'employees',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    msnv: varchar('msnv', { length: 50 }).notNull().unique(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    department: varchar('department', { length: 150 }).notNull(),
    joinDate: varchar('join_date', { length: 50 }).notNull(),
    photoUrl: text('photo_url').default(''),
    printCount: integer('print_count').default(1),
    lastPrintedAt: varchar('last_printed_at', { length: 50 }).default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    stt: varchar('stt', { length: 20 }).default(''),
    donVi: varchar('don_vi', { length: 100 }).default(''),
    tinhTrang: varchar('tinh_trang', { length: 50 }).default(''),
    khoi: varchar('khoi', { length: 100 }).default(''),
    kyHieuPb: varchar('ky_hieu_pb', { length: 50 }).default(''),
    phongBan: varchar('phong_ban', { length: 150 }).default(''),
    phongBanCon: varchar('phong_ban_con', { length: 150 }).default(''),
    ho: varchar('ho', { length: 100 }).default(''),
    ten: varchar('ten', { length: 50 }).default(''),
    congViec: varchar('cong_viec', { length: 150 }).default(''),
    ngayVao: varchar('ngay_vao', { length: 50 }).default(''),
    ngaySinh: varchar('ngay_sinh', { length: 50 }).default(''),
    noiSinh: varchar('noi_sinh', { length: 150 }).default(''),
    nguyenQuan: varchar('nguyen_quan', { length: 150 }).default(''),
    gioiTinh: varchar('gioi_tinh', { length: 20 }).default(''),
    danToc: varchar('dan_toc', { length: 50 }).default(''),
    tonGiao: varchar('ton_giao', { length: 50 }).default(''),
    soNhaThuongTru: varchar('so_nha_thuong_tru', { length: 150 }).default(''),
    phuongXaThuongTru: varchar('phuong_xa_thuong_tru', { length: 150 }).default(''),
    tinhTpThuongTru: varchar('tinh_tp_thuong_tru', { length: 150 }).default(''),
    diaChiThuongTru: text('dia_chi_thuong_tru').default(''),
    soNhaTamTru: varchar('so_nha_tam_tru', { length: 150 }).default(''),
    phuongXaTamTru: varchar('phuong_xa_tam_tru', { length: 150 }).default(''),
    tinhTpTamTru: varchar('tinh_tp_tam_tru', { length: 150 }).default(''),
    cccd: varchar('cccd', { length: 50 }).default(''),
    ngayCapCccd: varchar('ngay_cap_cccd', { length: 50 }).default(''),
    noiCapCccd: varchar('noi_cap_cccd', { length: 150 }).default(''),
    ngayHetHanCccd: varchar('ngay_het_han_cccd', { length: 50 }).default(''),
    trinhDoVanHoa: varchar('trinh_do_van_hoa', { length: 50 }).default(''),
    trinhDoChuyenMon: varchar('trinh_do_chuyen_mon', { length: 150 }).default(''),
    soCmndCu: varchar('so_cmnd_cu', { length: 50 }).default(''),
    trinhDoNgoaiNgu: varchar('trinh_do_ngoai_ngu', { length: 100 }).default(''),
    tayNghe: varchar('tay_nghe', { length: 50 }).default(''),
    daoTao: varchar('dao_tao', { length: 150 }).default(''),
    soDienThoai: varchar('so_dien_thoai', { length: 50 }).default(''),
    tinhTrangHonNhan: varchar('tinh_trang_hon_nhan', { length: 50 }).default(''),
    sucKhoe: varchar('suc_khoe', { length: 50 }).default(''),
    gioiThieu: varchar('gioi_thieu', { length: 150 }).default(''),
    boPhan: varchar('bo_phan', { length: 150 }).default(''),
    loaiHd: varchar('loai_hd', { length: 50 }).default(''),
    thoiHan: varchar('thoi_han', { length: 50 }).default(''),
    phanLoai: varchar('phan_loai', { length: 50 }).default(''),
    soHd: varchar('so_hd', { length: 50 }).default(''),
    tuNgay: varchar('tu_ngay', { length: 50 }).default(''),
    denNgay: varchar('den_ngay', { length: 50 }).default(''),
    khoi2: varchar('khoi2', { length: 100 }).default(''),
    chucVu: varchar('chuc_vu', { length: 100 }).default(''),
    divisionId: varchar('division_id', { length: 100 }).default(''),
    departmentId: varchar('department_id', { length: 100 }).default(''),
    subDepartmentId: varchar('sub_department_id', { length: 100 }).default(''),
    extraData: jsonb('extra_data').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    luongThuViec: varchar('luong_thu_viec', { length: 100 }).default(''),
    luongChinhThuc: varchar('luong_chinh_thuc', { length: 100 }).default(''),
    bacLuong: varchar('bac_luong', { length: 50 }).default(''),
    ngachLuong: varchar('ngach_luong', { length: 100 }).default(''),
    ghiChuHopDong: text('ghi_chu_hop_dong').default(''),
    trangThaiHopDong: varchar('trang_thai_hop_dong', { length: 50 }).default('Hiệu lực'),
    daKyHopDong: boolean('da_ky_hop_dong').default(false),
    ngayKyHopDong: varchar('ngay_ky_hop_dong', { length: 50 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_employees_msnv').on(table.msnv),
    index('idx_employees_cccd').on(table.cccd),
    index('idx_employees_dept').on(table.department),
    index('idx_employees_owner').on(table.ownerId),
    uniqueIndex('uq_employees_cccd')
      .on(sql`LOWER(TRIM(${table.cccd}))`)
      .where(sql`${table.cccd} IS NOT NULL AND TRIM(${table.cccd}) <> ''`),
  ]
);

export const cardTemplates = pgTable('card_templates', {
  id: varchar('id', { length: 100 }).primaryKey(),
  name: varchar('name', { length: 150 }).notNull(),
  layoutStyle: varchar('layout_style', { length: 50 }).default('vietsun_table'),
  orientation: varchar('orientation', { length: 20 }).default('landscape'),
  primaryColor: varchar('primary_color', { length: 30 }).default('#57534e'),
  secondaryColor: varchar('secondary_color', { length: 30 }).default('#f59e0b'),
  backgroundColor: varchar('background_color', { length: 30 }).default('#ffffff'),
  textColor: varchar('text_color', { length: 30 }).default('#1c1917'),
  borderColor: varchar('border_color', { length: 30 }).default('#292524'),
  fontFamily: varchar('font_family', { length: 150 }).default("'Noto Serif', 'Times New Roman', serif"),
  companyBranch: varchar('company_branch', { length: 255 }).default('VIETSUN ĐỒNG NAI'),
  companyNameLine1: varchar('company_name_line1', { length: 255 }).default('CHI NHÁNH CÔNG TY CỔ PHẦN'),
  companyNameLine2: varchar('company_name_line2', { length: 255 }).default('ĐẦU TƯ MẶT TRỜI VIỆT'),
  companyTagline: varchar('company_tagline', { length: 255 }).default('Warming Your Life'),
  logoText: varchar('logo_text', { length: 100 }).default('VIETSUN'),
  logoUrl: text('logo_url').default('/assets/aistudio/VIETSUN_b5e42dd9.png'),
  showStamp: boolean('show_stamp').default(false),
  stampOpacity: numeric('stamp_opacity').default('0'),
  stampOffsetX: numeric('stamp_offset_x').default('0'),
  stampOffsetY: numeric('stamp_offset_y').default('0'),
  nameFontSize: numeric('name_font_size').default('13.5'),
  msnvFontSize: numeric('msnv_font_size').default('14'),
  deptFontSize: numeric('dept_font_size').default('12.5'),
  dateFontSize: numeric('date_font_size').default('12'),
  headerFontSize: numeric('header_font_size').default('8.5'),
  deptPrefix: varchar('dept_prefix', { length: 50 }).default(''),
  photoBgColor: varchar('photo_bg_color', { length: 30 }).default('#ffffff'),
  photoWidthPercent: numeric('photo_width_percent').default('22.5'),
  nameOffsetY: numeric('name_offset_y').default('0'),
  msnvOffsetY: numeric('msnv_offset_y').default('0'),
  deptOffsetY: numeric('dept_offset_y').default('0'),
  dateOffsetY: numeric('date_offset_y').default('0'),
  backTitle: text('back_title').default(''),
  backRules: text('back_rules').default(''),
  backAddress: text('back_address').default(''),
  backPhone: text('back_phone').default(''),
  showQrOnBack: boolean('show_qr_on_back').default(false),
  isDefault: boolean('is_default').default(false),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const importLogs = pgTable('import_logs', {
  id: varchar('id', { length: 100 }).primaryKey(),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  importMode: varchar('import_mode', { length: 50 }).default('add_only'),
  totalRows: integer('total_rows').default(0),
  validCount: integer('valid_count').default(0),
  errorCount: integer('error_count').default(0),
  importedCount: integer('imported_count').default(0),
  updatedCount: integer('updated_count').default(0),
  summaryNote: text('summary_note').default(''),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const printLogs = pgTable('print_logs', {
  id: varchar('id', { length: 100 }).primaryKey(),
  printMode: varchar('print_mode', { length: 50 }).default('a4_grid'),
  templateName: varchar('template_name', { length: 150 }).default(''),
  totalCards: integer('total_cards').default(0),
  totalPages: integer('total_pages').default(1),
  paperSize: varchar('paper_size', { length: 50 }).default('A4'),
  duplex: boolean('duplex').default(false),
  employeeSummary: text('employee_summary').default(''),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const appSettings = pgTable('app_settings', {
  id: varchar('id', { length: 100 }).primaryKey(),
  companyName: varchar('company_name', { length: 255 }).default('CÔNG TY CP ĐẦU TƯ MẶT TRỜI VIỆT'),
  companyBranch: varchar('company_branch', { length: 255 }).default('VIETSUN ĐỒNG NAI'),
  companySubName: varchar('company_sub_name', { length: 255 }).default(''),
  logoUrl: text('logo_url').default('/assets/aistudio/VIETSUN_b5e42dd9.png'),
  defaultPaperSize: varchar('default_paper_size', { length: 20 }).default('A4'),
  defaultCols: integer('default_cols').default(2),
  defaultRows: integer('default_rows').default(5),
  defaultGapMm: numeric('default_gap_mm').default('0'),
  defaultMarginMm: numeric('default_margin_mm').default('0'),
  cardWidthMm: numeric('card_width_mm').default('85.6'),
  cardHeightMm: numeric('card_height_mm').default('54.0'),
  customScript: text('custom_script').default(''),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const documentTemplates = pgTable('document_templates', {
  id: varchar('id', { length: 100 }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  category: varchar('category', { length: 100 }).default('Hồ sơ'),
  fileName: varchar('file_name', { length: 255 }).default(''),
  fileSize: integer('file_size').default(0),
  contentHtml: text('content_html').default(''),
  rawText: text('raw_text').default(''),
  fileDataBase64: text('file_data_base64').default(''),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const resignationApplications = pgTable(
  'resignation_applications',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    employeeId: varchar('employee_id', { length: 100 }),
    msnv: varchar('msnv', { length: 50 }).notNull(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    donVi: varchar('don_vi', { length: 255 }).default(''),
    viTri: varchar('vi_tri', { length: 255 }).default(''),
    soHd: varchar('so_hd', { length: 100 }).default(''),
    loaiHd: varchar('loai_hd', { length: 100 }).default(''),
    nhomLyDo: varchar('nhom_ly_do', { length: 150 }).default('Định hướng cá nhân'),
    lyDo: varchar('ly_do', { length: 255 }).default(''),
    ngayNghi: varchar('ngay_nghi', { length: 50 }).default(''),
    ngayHenTraLuong: varchar('ngay_hen_tra_luong', { length: 50 }).default(''),
    thangBaoCao: varchar('thang_bao_cao', { length: 50 }).default(''),
    nguoiDuyet: varchar('nguoi_duyet', { length: 150 }).default(''),
    yKien: text('y_kien').default(''),
    dienGiai: text('dien_giai').default(''),
    soQuyetDinh: varchar('so_quyet_dinh', { length: 100 }).default(''),
    quyTrinhThoiViec: varchar('quy_trinh_thoi_viec', { length: 150 }).default('Quy trình bàn giao tiêu chuẩn'),
    trangThai: varchar('trang_thai', { length: 50 }).default('Đang thực hiện'),
    noiDungBoSung: text('noi_dung_bo_sung').default(''),
    danhSachCongViec: jsonb('danh_sach_cong_viec').$type<unknown[]>().default(sql`'[]'::jsonb`),
    taiLieuDinhKem: jsonb('tai_lieu_dinh_kem').$type<unknown[]>().default(sql`'[]'::jsonb`),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_resignation_msnv').on(table.msnv),
    index('idx_resignation_trang_thai').on(table.trangThai),
  ]
);

export const contracts = pgTable(
  'contracts',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).default(''),
    fullName: varchar('full_name', { length: 150 }).default(''),
    contractNumber: varchar('contract_number', { length: 100 }).default(''),
    contractType: varchar('contract_type', { length: 100 }).notNull(),
    contractTypeName: varchar('contract_type_name', { length: 150 }).default(''),
    duration: varchar('duration', { length: 50 }).default(''),
    startDate: varchar('start_date', { length: 50 }).notNull(),
    endDate: varchar('end_date', { length: 50 }).default(''),
    status: varchar('status', { length: 50 }).default('Hiệu lực'),
    note: text('note').default(''),
    salary: varchar('salary', { length: 100 }).default(''),
    probationSalary: varchar('probation_salary', { length: 100 }).default(''),
    bacLuong: varchar('bac_luong', { length: 50 }).default(''),
    ngachLuong: varchar('ngach_luong', { length: 50 }).default(''),
    department: varchar('department', { length: 150 }).default(''),
    position: varchar('position', { length: 150 }).default(''),
    signDate: varchar('sign_date', { length: 50 }).default(''),
    extraData: jsonb('extra_data').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_contracts_employee_id').on(table.employeeId),
    index('idx_contracts_msnv').on(table.msnv),
    index('idx_contracts_status').on(table.status),
  ]
);

// ============================================================================
// 3. LỊCH SỬ LÀM VIỆC & BIẾN ĐỘNG NHÂN SỰ
// ============================================================================

export const employeeWorkHistories = pgTable(
  'employee_work_histories',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'restrict' }),
    cccd: varchar('cccd', { length: 50 }).notNull(),
    msnv: varchar('msnv', { length: 50 }).notNull(),
    turnNumber: integer('turn_number').notNull().default(1),
    startDate: date('start_date').notNull(),
    department: varchar('department', { length: 150 }).notNull().default(''),
    position: varchar('position', { length: 100 }).default(''),
    jobTitle: varchar('job_title', { length: 150 }).default(''),
    contractType: varchar('contract_type', { length: 100 }).default('Thử việc'),
    endDate: date('end_date'),
    resignationType: varchar('resignation_type', { length: 50 }),
    resignationReason: text('resignation_reason'),
    rehireEligibility: varchar('rehire_eligibility', { length: 30 }).default('eligible'),
    status: varchar('status', { length: 30 }).notNull().default('active'),
    approvedBy: varchar('approved_by', { length: 100 }).default(''),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    updatedBy: varchar('updated_by', { length: 100 }).default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_work_histories_cccd').on(table.cccd),
    index('idx_work_histories_msnv').on(table.msnv),
    index('idx_work_histories_emp_id').on(table.employeeId),
    index('idx_work_histories_status').on(table.status),
    index('idx_work_histories_start_date').on(table.startDate),
    uniqueIndex('uq_active_work_per_cccd')
      .on(table.cccd)
      .where(sql`${table.status} = 'active' OR ${table.endDate} IS NULL`),
    check('chk_work_history_dates', sql`${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`),
  ]
);

export const workHistoryLogs = pgTable(
  'work_history_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    workHistoryId: varchar('work_history_id', { length: 100 })
      .notNull()
      .references(() => employeeWorkHistories.id, { onDelete: 'cascade' }),
    cccd: varchar('cccd', { length: 50 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    changedBy: varchar('changed_by', { length: 100 }).notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow(),
    oldData: jsonb('old_data'),
    newData: jsonb('new_data'),
    changeNote: text('change_note').default(''),
  },
  (table) => [
    index('idx_wh_logs_wh_id').on(table.workHistoryId),
    index('idx_wh_logs_cccd').on(table.cccd),
  ]
);

export const appointmentDecisions = pgTable(
  'appointment_decisions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    decisionType: varchar('decision_type', { length: 30 }).notNull(),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).notNull().default(''),
    fullName: varchar('full_name', { length: 150 }).notNull().default(''),
    positionTitle: varchar('position_title', { length: 150 }).notNull().default(''),
    jobTitle: varchar('job_title', { length: 150 }).default(''),
    divisionId: varchar('division_id', { length: 100 }).default(''),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    departmentId: varchar('department_id', { length: 100 }).default(''),
    departmentName: varchar('department_name', { length: 150 }).notNull().default(''),
    subDepartmentId: varchar('sub_department_id', { length: 100 }).default(''),
    subDepartmentName: varchar('sub_department_name', { length: 150 }).default(''),
    previousPosition: varchar('previous_position', { length: 150 }).default(''),
    previousJobTitle: varchar('previous_job_title', { length: 150 }).default(''),
    previousDivisionName: varchar('previous_division_name', { length: 150 }).default(''),
    previousDepartment: varchar('previous_department', { length: 150 }).default(''),
    previousBranch: varchar('previous_branch', { length: 200 }).default(''),
    newBranch: varchar('new_branch', { length: 200 }).default(''),
    previousSubDepartment: varchar('previous_sub_department', { length: 150 }).default(''),
    newSubDepartment: varchar('new_sub_department', { length: 150 }).default(''),
    decisionNumber: varchar('decision_number', { length: 100 }).default(''),
    signDate: date('sign_date').notNull(),
    effectiveDate: date('effective_date').notNull(),
    endDate: date('end_date'),
    dispatchEndDate: date('dispatch_end_date'),
    durationText: varchar('duration_text', { length: 150 }).default(''),
    signerName: varchar('signer_name', { length: 150 }).notNull().default(''),
    approverName: varchar('approver_name', { length: 150 }).default(''),
    approvedBy: varchar('approved_by', { length: 100 }).default(''),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    cancelledBy: varchar('cancelled_by', { length: 100 }).default(''),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason').default(''),
    reason: text('reason').default(''),
    notes: text('notes').default(''),
    attachmentName: varchar('attachment_name', { length: 255 }).default(''),
    attachmentPath: varchar('attachment_path', { length: 500 }).default(''),
    attachmentMime: varchar('attachment_mime', { length: 150 }).default(''),
    attachmentSize: integer('attachment_size').default(0),
    status: varchar('status', { length: 40 }).notNull().default('draft'),
    appliedToEmployee: boolean('applied_to_employee').default(false),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    updatedBy: varchar('updated_by', { length: 100 }).default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_appointment_employee').on(table.employeeId),
    index('idx_appointment_type').on(table.decisionType),
    index('idx_appointment_effective').on(table.effectiveDate),
    index('idx_appointment_status').on(table.status),
    uniqueIndex('uq_appointment_decision_number')
      .on(sql`LOWER(TRIM(${table.decisionNumber}))`)
      .where(sql`TRIM(COALESCE(${table.decisionNumber}, '')) <> ''`),
    check(
      'appointment_decisions_decision_type_check',
      sql`${table.decisionType} IN ('thuyen_chuyen', 'bo_nhiem', 'mien_nhiem', 'dieu_dong')`
    ),
  ]
);

export const employeePositionHistories = pgTable(
  'employee_position_histories',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).notNull().default(''),
    fullName: varchar('full_name', { length: 150 }).notNull().default(''),
    movementType: varchar('movement_type', { length: 30 }).default('bo_nhiem'),
    positionTitle: varchar('position_title', { length: 150 }).notNull().default(''),
    jobTitle: varchar('job_title', { length: 150 }).default(''),
    previousPosition: varchar('previous_position', { length: 150 }).default(''),
    previousJobTitle: varchar('previous_job_title', { length: 150 }).default(''),
    previousDivisionName: varchar('previous_division_name', { length: 150 }).default(''),
    previousDepartment: varchar('previous_department', { length: 150 }).default(''),
    previousBranch: varchar('previous_branch', { length: 200 }).default(''),
    newBranch: varchar('new_branch', { length: 200 }).default(''),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    departmentName: varchar('department_name', { length: 150 }).notNull().default(''),
    subDepartmentName: varchar('sub_department_name', { length: 150 }).default(''),
    appointmentDecisionId: varchar('appointment_decision_id', { length: 100 }).references(
      () => appointmentDecisions.id,
      { onDelete: 'set null' }
    ),
    dismissalDecisionId: varchar('dismissal_decision_id', { length: 100 }).references(
      () => appointmentDecisions.id,
      { onDelete: 'set null' }
    ),
    appointmentNumber: varchar('appointment_number', { length: 100 }).default(''),
    dismissalNumber: varchar('dismissal_number', { length: 100 }).default(''),
    decisionNumber: varchar('decision_number', { length: 100 }).default(''),
    approverName: varchar('approver_name', { length: 150 }).default(''),
    reason: text('reason').default(''),
    decisionStatus: varchar('decision_status', { length: 40 }).default('executed'),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
    termEndDate: date('term_end_date'),
    dispatchEndDate: date('dispatch_end_date'),
    durationText: varchar('duration_text', { length: 150 }).default(''),
    isCurrent: boolean('is_current').default(false),
    status: varchar('status', { length: 40 }).notNull().default('active'),
    note: text('note').default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_pos_hist_emp').on(table.employeeId),
    index('idx_pos_hist_current').on(table.employeeId, table.isCurrent),
    index('idx_pos_hist_status').on(table.status),
  ]
);

export const personnelMovementLogs = pgTable(
  'personnel_movement_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    movementId: varchar('movement_id', { length: 100 }).notNull(),
    employeeId: varchar('employee_id', { length: 100 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    actorRole: varchar('actor_role', { length: 50 }).notNull().default('admin'),
    note: text('note').default(''),
    oldStatus: varchar('old_status', { length: 40 }).default(''),
    newStatus: varchar('new_status', { length: 40 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_movement_logs_movement').on(table.movementId),
    index('idx_movement_logs_employee').on(table.employeeId),
  ]
);

// ============================================================================
// 4. HỘI NHẬP NHÂN SỰ (ONBOARDING) & KẾ HOẠCH ĐÀO TẠO
// ============================================================================

export const onboardingDocumentTypes = pgTable('onboarding_document_types', {
  id: varchar('id', { length: 100 }).primaryKey(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  isRequired: boolean('is_required').default(true),
  orderIndex: integer('order_index').default(0),
  isActive: boolean('is_active').default(true),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const trainingPlans = pgTable(
  'training_plans',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    divisionId: varchar('division_id', { length: 100 }).default(''),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    departmentId: varchar('department_id', { length: 100 }).default(''),
    departmentName: varchar('department_name', { length: 150 }).default(''),
    subDepartmentId: varchar('sub_department_id', { length: 100 }).default(''),
    subDepartmentName: varchar('sub_department_name', { length: 150 }).default(''),
    titleName: varchar('title_name', { length: 150 }).default(''),
    positionName: varchar('position_name', { length: 200 }).default(''),
    targetQuantity: integer('target_quantity').notNull().default(0),
    startDate: date('start_date'),
    endDate: date('end_date'),
    status: varchar('status', { length: 50 }).notNull().default('Đang triển khai'),
    note: text('note').default(''),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    updatedBy: varchar('updated_by', { length: 100 }).default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [index('idx_training_plans_status').on(table.status)]
);

export const onboardingCandidates = pgTable(
  'onboarding_candidates',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    cccd: varchar('cccd', { length: 50 }).notNull(),
    ngayCapCccd: varchar('ngay_cap_cccd', { length: 50 }).default(''),
    noiCapCccd: varchar('noi_cap_cccd', { length: 150 }).default(''),
    ngaySinh: varchar('ngay_sinh', { length: 50 }).default(''),
    gioiTinh: varchar('gioi_tinh', { length: 20 }).default(''),
    soDienThoai: varchar('so_dien_thoai', { length: 50 }).default(''),
    email: varchar('email', { length: 150 }).default(''),
    diaChiThuongTru: text('dia_chi_thuong_tru').default(''),
    diaChiHienTai: text('dia_chi_hien_tai').default(''),
    trinhDoHocVan: varchar('trinh_do_hoc_van', { length: 150 }).default(''),
    trinhDoChuyenMon: varchar('trinh_do_chuyen_mon', { length: 150 }).default(''),
    kinhNghiemLamViec: text('kinh_nghiem_lam_viec').default(''),
    noiSinh: varchar('noi_sinh', { length: 150 }).default(''),
    nguyenQuan: varchar('nguyen_quan', { length: 150 }).default(''),
    danToc: varchar('dan_toc', { length: 50 }).default('Kinh'),
    tonGiao: varchar('ton_giao', { length: 50 }).default('Không'),
    tinhTrangHonNhan: varchar('tinh_trang_hon_nhan', { length: 50 }).default(''),
    soCmndCu: varchar('so_cmnd_cu', { length: 50 }).default(''),
    photoUrl: text('photo_url').default(''),
    viTriMongMuon: varchar('vi_tri_mong_muon', { length: 200 }).default(''),
    ghiChuHr: text('ghi_chu_hr').default(''),
    status: varchar('status', { length: 60 }).notNull().default('Mới tiếp nhận'),
    receivedDate: date('received_date').notNull().defaultNow(),
    nextContactDate: date('next_contact_date'),
    lastCalledAt: timestamp('last_called_at', { withTimezone: true }),
    lastCallResult: varchar('last_call_result', { length: 150 }).default(''),
    lastCallNote: text('last_call_note').default(''),
    callCount: integer('call_count').default(0),
    docStatus: varchar('doc_status', { length: 50 }).default('Chưa đủ hồ sơ'),
    docUpdatedAt: timestamp('doc_updated_at', { withTimezone: true }),
    docUpdatedBy: varchar('doc_updated_by', { length: 100 }).default(''),
    convertedEmployeeId: varchar('converted_employee_id', { length: 100 }),
    convertedMsnv: varchar('converted_msnv', { length: 50 }).default(''),
    convertedAt: timestamp('converted_at', { withTimezone: true }),
    convertedBy: varchar('converted_by', { length: 100 }).default(''),
    trainingPlanId: varchar('training_plan_id', { length: 100 }).references(() => trainingPlans.id, {
      onDelete: 'set null',
    }),
    extraData: jsonb('extra_data').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    updatedBy: varchar('updated_by', { length: 100 }).default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_onboarding_cccd')
      .on(sql`LOWER(TRIM(${table.cccd}))`)
      .where(sql`${table.cccd} IS NOT NULL AND TRIM(${table.cccd}) <> ''`),
    index('idx_onboarding_status').on(table.status),
    index('idx_onboarding_next_contact').on(table.nextContactDate),
    index('idx_onboarding_received_date').on(table.receivedDate),
    index('idx_onboarding_training_plan').on(table.trainingPlanId),
  ]
);

export const onboardingCandidateDocuments = pgTable(
  'onboarding_candidate_documents',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    candidateId: varchar('candidate_id', { length: 100 })
      .notNull()
      .references(() => onboardingCandidates.id, { onDelete: 'cascade' }),
    docTypeId: varchar('doc_type_id', { length: 100 }).notNull(),
    docName: varchar('doc_name', { length: 200 }).notNull(),
    isRequired: boolean('is_required').default(true),
    isSubmitted: boolean('is_submitted').default(false),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    fileName: varchar('file_name', { length: 255 }).default(''),
    filePath: varchar('file_path', { length: 500 }).default(''),
    fileMime: varchar('file_mime', { length: 120 }).default(''),
    fileSize: integer('file_size').default(0),
    note: text('note').default(''),
    updatedBy: varchar('updated_by', { length: 100 }).default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique('onboarding_candidate_documents_candidate_id_doc_type_id_key').on(
      table.candidateId,
      table.docTypeId
    ),
    index('idx_onboarding_docs_cand').on(table.candidateId),
  ]
);

export const onboardingCallLogs = pgTable(
  'onboarding_call_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    candidateId: varchar('candidate_id', { length: 100 })
      .notNull()
      .references(() => onboardingCandidates.id, { onDelete: 'cascade' }),
    calledAt: timestamp('called_at', { withTimezone: true }).notNull().defaultNow(),
    callerName: varchar('caller_name', { length: 150 }).notNull(),
    callResult: varchar('call_result', { length: 150 }).notNull(),
    note: text('note').default(''),
    nextContactDate: date('next_contact_date'),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [index('idx_onboarding_calls_cand').on(table.candidateId, table.calledAt)]
);

export const onboardingStatusLogs = pgTable(
  'onboarding_status_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    candidateId: varchar('candidate_id', { length: 100 })
      .notNull()
      .references(() => onboardingCandidates.id, { onDelete: 'cascade' }),
    oldStatus: varchar('old_status', { length: 60 }).default(''),
    newStatus: varchar('new_status', { length: 60 }).notNull(),
    changedBy: varchar('changed_by', { length: 100 }).notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
    reason: text('reason').default(''),
    actionType: varchar('action_type', { length: 50 }).default('status_change'),
  },
  (table) => [index('idx_onboarding_status_logs_cand').on(table.candidateId, table.changedAt)]
);

// ============================================================================
// 5. MODULE QUẢN LÝ CẤP PHÁT ĐỒNG PHỤC (12 BẢNG)
// ============================================================================

export const uniformCategories = pgTable('uniform_categories', {
  id: varchar('id', { length: 100 }).primaryKey(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull().unique(),
  description: text('description').default(''),
  orderIndex: integer('order_index').default(0),
  status: varchar('status', { length: 30 }).default('active'),
  ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const uniformItems = pgTable(
  'uniform_items',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).notNull().unique(),
    name: varchar('name', { length: 200 }).notNull(),
    categoryId: varchar('category_id', { length: 100 }).references(() => uniformCategories.id, {
      onDelete: 'set null',
    }),
    categoryName: varchar('category_name', { length: 150 }).default(''),
    itemType: varchar('item_type', { length: 100 }).notNull(),
    unit: varchar('unit', { length: 50 }).notNull().default('Chiếc'),
    description: text('description').default(''),
    imageUrl: text('image_url').default(''),
    status: varchar('status', { length: 30 }).default('active'),
    note: text('note').default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_uniform_items_category').on(table.categoryId),
    index('idx_uniform_items_status').on(table.status),
  ]
);

export const uniformSizes = pgTable(
  'uniform_sizes',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    itemId: varchar('item_id', { length: 100 }).references(() => uniformItems.id, {
      onDelete: 'set null',
    }),
    itemName: varchar('item_name', { length: 200 }).default(''),
    categoryId: varchar('category_id', { length: 100 }).references(() => uniformCategories.id, {
      onDelete: 'set null',
    }),
    categoryName: varchar('category_name', { length: 150 }).default(''),
    stockQty: integer('stock_qty').notNull().default(0),
    orderIndex: integer('order_index').default(0),
    description: text('description').default(''),
    status: varchar('status', { length: 30 }).default('active'),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_uniform_sizes_code_item_cat').on(
      sql`LOWER(TRIM(${table.code}))`,
      sql`COALESCE(${table.itemId}, '')`,
      sql`COALESCE(${table.categoryId}, '')`
    ),
    index('idx_uniform_sizes_category').on(table.categoryId),
    index('idx_uniform_sizes_item').on(table.itemId),
  ]
);

export const employeeUniformSizes = pgTable(
  'employee_uniform_sizes',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).default(''),
    itemId: varchar('item_id', { length: 100 })
      .notNull()
      .references(() => uniformItems.id, { onDelete: 'cascade' }),
    sizeId: varchar('size_id', { length: 100 }).references(() => uniformSizes.id, {
      onDelete: 'set null',
    }),
    sizeName: varchar('size_name', { length: 100 }).notNull(),
    updatedBy: varchar('updated_by', { length: 150 }).default('HR'),
    note: text('note').default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique('employee_uniform_sizes_employee_id_item_id_key').on(table.employeeId, table.itemId),
    index('idx_emp_uniform_sizes_emp').on(table.employeeId),
    index('idx_emp_uniform_sizes_item').on(table.itemId),
  ]
);

export const uniformNorms = pgTable(
  'uniform_norms',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).notNull().unique(),
    name: varchar('name', { length: 200 }).notNull(),
    companyName: varchar('company_name', { length: 150 }).default(''),
    divisionId: varchar('division_id', { length: 100 }).default(''),
    divisionName: varchar('division_name', { length: 150 }).default(''),
    departmentId: varchar('department_id', { length: 100 }).default(''),
    departmentName: varchar('department_name', { length: 150 }).default(''),
    subDepartmentId: text('sub_department_id').default(''),
    subDepartmentName: text('sub_department_name').default(''),
    subDepartmentIds: jsonb('sub_department_ids').$type<string[]>().default(sql`'[]'::jsonb`),
    subDepartmentNames: jsonb('sub_department_names').$type<string[]>().default(sql`'[]'::jsonb`),
    jobTitle: varchar('job_title', { length: 150 }).default(''),
    employeeGroup: varchar('employee_group', { length: 100 }).default('all'),
    cycleType: varchar('cycle_type', { length: 50 }).notNull().default('yearly'),
    cycleMonths: integer('cycle_months').default(12),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    priority: integer('priority').default(10),
    conditionNote: text('condition_note').default(''),
    isExceptionAllowed: boolean('is_exception_allowed').default(true),
    status: varchar('status', { length: 30 }).default('active'),
    version: integer('version').default(1),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_uniform_norms_status').on(table.status),
    index('idx_uniform_norms_dept').on(table.departmentId),
  ]
);

export const uniformNormDetails = pgTable(
  'uniform_norm_details',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    normId: varchar('norm_id', { length: 100 })
      .notNull()
      .references(() => uniformNorms.id, { onDelete: 'cascade' }),
    itemId: varchar('item_id', { length: 100 })
      .notNull()
      .references(() => uniformItems.id, { onDelete: 'restrict' }),
    itemCode: varchar('item_code', { length: 50 }).default(''),
    itemName: varchar('item_name', { length: 200 }).default(''),
    unit: varchar('unit', { length: 50 }).default('Chiếc'),
    quantity: integer('quantity').notNull(),
    note: text('note').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique('uniform_norm_details_norm_id_item_id_key').on(table.itemId, table.normId),
    index('idx_uniform_norm_details_norm').on(table.normId),
    check('uniform_norm_details_quantity_check', sql`${table.quantity} > 0`),
  ]
);

export const uniformCampaigns = pgTable(
  'uniform_campaigns',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 50 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    year: integer('year').notNull(),
    campaignType: varchar('campaign_type', { length: 50 }).notNull().default('periodic'),
    scopeType: varchar('scope_type', { length: 50 }).notNull().default('company'),
    scopeConfig: jsonb('scope_config').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
    expectedDate: date('expected_date'),
    picName: varchar('pic_name', { length: 150 }).default(''),
    note: text('note').default(''),
    status: varchar('status', { length: 30 }).notNull().default('draft'),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_uniform_campaigns_status').on(table.status),
    index('idx_uniform_campaigns_year').on(table.year),
  ]
);

export const uniformCampaignEmployees = pgTable(
  'uniform_campaign_employees',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    campaignId: varchar('campaign_id', { length: 100 })
      .notNull()
      .references(() => uniformCampaigns.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).notNull(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    department: varchar('department', { length: 150 }).default(''),
    jobTitle: varchar('job_title', { length: 150 }).default(''),
    joinDate: varchar('join_date', { length: 50 }).default(''),
    employeeStatus: varchar('employee_status', { length: 50 }).default(''),
    appliedNormId: varchar('applied_norm_id', { length: 100 }).default(''),
    appliedNormName: varchar('applied_norm_name', { length: 200 }).default(''),
    hasSizeWarning: boolean('has_size_warning').default(false),
    isManual: boolean('is_manual').default(false),
    note: text('note').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique('uniform_campaign_employees_campaign_id_employee_id_key').on(
      table.campaignId,
      table.employeeId
    ),
    index('idx_uce_campaign').on(table.campaignId),
    index('idx_uce_employee').on(table.employeeId),
  ]
);

export const uniformAllocations = pgTable(
  'uniform_allocations',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    campaignId: varchar('campaign_id', { length: 100 })
      .notNull()
      .references(() => uniformCampaigns.id, { onDelete: 'cascade' }),
    campaignEmployeeId: varchar('campaign_employee_id', { length: 100 })
      .notNull()
      .references(() => uniformCampaignEmployees.id, { onDelete: 'cascade' }),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    itemId: varchar('item_id', { length: 100 })
      .notNull()
      .references(() => uniformItems.id, { onDelete: 'restrict' }),
    itemCode: varchar('item_code', { length: 50 }).default(''),
    itemName: varchar('item_name', { length: 200 }).default(''),
    unit: varchar('unit', { length: 50 }).default('Chiếc'),
    sizeId: varchar('size_id', { length: 100 }).references(() => uniformSizes.id, {
      onDelete: 'set null',
    }),
    sizeName: varchar('size_name', { length: 100 }).default(''),
    normQuantity: integer('norm_quantity').notNull().default(0),
    previouslyIssuedQty: integer('previously_issued_qty').notNull().default(0),
    remainingAllowanceQty: integer('remaining_allowance_qty').notNull().default(0),
    plannedQty: integer('planned_qty').notNull().default(0),
    issuedQty: integer('issued_qty').notNull().default(0),
    shortageQty: integer('shortage_qty').notNull().default(0),
    status: varchar('status', { length: 30 }).notNull().default('not_issued'),
    isManual: boolean('is_manual').default(false),
    note: text('note').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    unique('uniform_allocations_campaign_id_employee_id_item_id_key').on(
      table.campaignId,
      table.employeeId,
      table.itemId
    ),
    index('idx_ua_campaign').on(table.campaignId),
    index('idx_ua_employee').on(table.employeeId),
    index('idx_ua_item').on(table.itemId),
    index('idx_ua_status').on(table.status),
    check('uniform_allocations_planned_qty_check', sql`${table.plannedQty} >= 0`),
    check('uniform_allocations_issued_qty_check', sql`${table.issuedQty} >= 0`),
  ]
);

export const uniformIssuances = pgTable(
  'uniform_issuances',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    issuanceCode: varchar('issuance_code', { length: 50 }).notNull().unique(),
    campaignId: varchar('campaign_id', { length: 100 }).references(() => uniformCampaigns.id, {
      onDelete: 'set null',
    }),
    allocationId: varchar('allocation_id', { length: 100 }).references(() => uniformAllocations.id, {
      onDelete: 'set null',
    }),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    msnv: varchar('msnv', { length: 50 }).notNull(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    department: varchar('department', { length: 150 }).default(''),
    itemId: varchar('item_id', { length: 100 })
      .notNull()
      .references(() => uniformItems.id, { onDelete: 'restrict' }),
    itemCode: varchar('item_code', { length: 50 }).default(''),
    itemName: varchar('item_name', { length: 200 }).default(''),
    unit: varchar('unit', { length: 50 }).default('Chiếc'),
    sizeId: varchar('size_id', { length: 100 }).references(() => uniformSizes.id, {
      onDelete: 'set null',
    }),
    sizeName: varchar('size_name', { length: 100 }).default(''),
    plannedQty: integer('planned_qty').notNull().default(0),
    issuedQty: integer('issued_qty').notNull(),
    transactionType: varchar('transaction_type', { length: 50 }).notNull().default('campaign'),
    issuanceDate: date('issuance_date').notNull().defaultNow(),
    issuedBy: varchar('issued_by', { length: 150 }).default('HR'),
    receiverName: varchar('receiver_name', { length: 150 }).default(''),
    reason: text('reason').default(''),
    isOverNorm: boolean('is_over_norm').default(false),
    note: text('note').default(''),
    status: varchar('status', { length: 30 }).notNull().default('completed'),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_ui_campaign').on(table.campaignId),
    index('idx_ui_allocation').on(table.allocationId),
    index('idx_ui_employee').on(table.employeeId),
    index('idx_ui_item').on(table.itemId),
    index('idx_ui_date').on(table.issuanceDate),
    check('uniform_issuances_issued_qty_check', sql`${table.issuedQty} >= 0`),
  ]
);

export const uniformAdjustments = pgTable(
  'uniform_adjustments',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    issuanceId: varchar('issuance_id', { length: 100 })
      .notNull()
      .references(() => uniformIssuances.id, { onDelete: 'cascade' }),
    allocationId: varchar('allocation_id', { length: 100 }).references(() => uniformAllocations.id, {
      onDelete: 'set null',
    }),
    employeeId: varchar('employee_id', { length: 100 })
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    itemId: varchar('item_id', { length: 100 })
      .notNull()
      .references(() => uniformItems.id, { onDelete: 'restrict' }),
    sizeName: varchar('size_name', { length: 100 }).default(''),
    adjustmentType: varchar('adjustment_type', { length: 50 }).notNull().default('return'),
    quantityDelta: integer('quantity_delta').notNull(),
    reason: text('reason').notNull(),
    adjustedBy: varchar('adjusted_by', { length: 150 }).default('HR'),
    adjustmentDate: date('adjustment_date').notNull().defaultNow(),
    note: text('note').default(''),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_uadj_issuance').on(table.issuanceId),
    index('idx_uadj_employee').on(table.employeeId),
  ]
);

export const uniformAuditLogs = pgTable(
  'uniform_audit_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    entityType: varchar('entity_type', { length: 80 }).notNull(),
    entityId: varchar('entity_id', { length: 100 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    actorName: varchar('actor_name', { length: 150 }).default('HR'),
    summary: text('summary').default(''),
    beforeData: jsonb('before_data'),
    afterData: jsonb('after_data'),
    ownerId: varchar('owner_id', { length: 100 }).default(WORKSPACE_ID),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_ual_entity').on(table.entityType, table.entityId),
    index('idx_ual_created').on(table.createdAt),
  ]
);

// ============================================================================
// 6. RBAC, FIREBASE AUTH USERS, IMPORT HISTORIES, AUDIT LOGS & SYSTEM RESET
// ============================================================================

export const users = pgTable(
  'users',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    uid: text('uid')
      .notNull()
      .unique()
      .default(sql`'local_' || md5(random()::text || clock_timestamp()::text)`),
    username: varchar('username', { length: 100 }).notNull().unique(),
    passwordHash: text('password_hash').notNull().default(''),
    fullName: varchar('full_name', { length: 150 }).notNull().default(''),
    email: varchar('email', { length: 150 }).notNull().default(''),
    phone: varchar('phone', { length: 50 }).default(''),
    employeeId: varchar('employee_id', { length: 100 }).references(() => employees.id, {
      onDelete: 'set null',
    }),
    isSuperAdmin: boolean('is_super_admin').notNull().default(false),
    status: varchar('status', { length: 30 }).notNull().default('active'),
    permissionVersion: integer('permission_version').notNull().default(1),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_users_username').on(table.username),
    index('idx_users_username').on(table.username),
    index('idx_users_employee_id').on(table.employeeId),
    index('idx_users_status').on(table.status),
  ]
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    userId: varchar('user_id', { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ipAddress: varchar('ip_address', { length: 100 }).default(''),
    userAgent: text('user_agent').default(''),
    rememberMe: boolean('remember_me').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_user_sessions_token_hash').on(table.tokenHash),
    index('idx_user_sessions_user').on(table.userId),
    index('idx_user_sessions_token').on(table.tokenHash),
    index('idx_user_sessions_expires').on(table.expiresAt),
  ]
);

export const roles = pgTable(
  'roles',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 100 }).notNull().unique(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description').default(''),
    isSystem: boolean('is_system').notNull().default(false),
    status: varchar('status', { length: 30 }).notNull().default('active'),
    createdBy: varchar('created_by', { length: 100 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_roles_code').on(table.code),
    index('idx_roles_code').on(table.code),
    index('idx_roles_status').on(table.status),
  ]
);

export const permissions = pgTable(
  'permissions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 120 }).notNull().unique(),
    name: varchar('name', { length: 200 }).notNull(),
    moduleCode: varchar('module_code', { length: 100 }).notNull(),
    groupCode: varchar('group_code', { length: 100 }).notNull().default('general'),
    description: text('description').default(''),
    isSensitive: boolean('is_sensitive').notNull().default(false),
    isAdminOnly: boolean('is_admin_only').notNull().default(false),
    status: varchar('status', { length: 30 }).notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_permissions_code').on(table.code),
    index('idx_permissions_module').on(table.moduleCode),
    index('idx_permissions_code').on(table.code),
  ]
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    roleId: varchar('role_id', { length: 100 })
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: varchar('permission_id', { length: 100 })
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_role_permissions_pair').on(table.roleId, table.permissionId),
    index('idx_role_permissions_role').on(table.roleId),
    index('idx_role_permissions_perm').on(table.permissionId),
  ]
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    userId: varchar('user_id', { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: varchar('role_id', { length: 100 })
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow(),
    assignedBy: varchar('assigned_by', { length: 100 }).default(''),
  },
  (table) => [
    uniqueIndex('uq_user_roles_pair').on(table.userId, table.roleId),
    index('idx_user_roles_user').on(table.userId),
    index('idx_user_roles_role').on(table.roleId),
  ]
);

export const systemMenus = pgTable(
  'system_menus',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    code: varchar('code', { length: 100 }).notNull().unique(),
    parentCode: varchar('parent_code', { length: 100 }).default(''),
    name: varchar('name', { length: 150 }).notNull(),
    orderIndex: integer('order_index').default(0),
    status: varchar('status', { length: 30 }).default('active'),
  },
  (table) => [uniqueIndex('uq_system_menus_code').on(table.code)]
);

export const menuPermissions = pgTable(
  'menu_permissions',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    menuCode: varchar('menu_code', { length: 100 })
      .notNull()
      .references(() => systemMenus.code, { onDelete: 'cascade' }),
    permissionCode: varchar('permission_code', { length: 120 })
      .notNull()
      .references(() => permissions.code, { onDelete: 'cascade' }),
  },
  (table) => [uniqueIndex('uq_menu_permissions_pair').on(table.menuCode, table.permissionCode)]
);

export const importHistories = pgTable(
  'import_histories',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    importCode: varchar('import_code', { length: 60 }).notNull().unique(),
    moduleCode: varchar('module_code', { length: 80 }).notNull(),
    moduleName: varchar('module_name', { length: 150 }).default(''),
    originalFileName: varchar('original_file_name', { length: 255 }).notNull(),
    storedFilePath: text('stored_file_path').notNull(),
    fileExtension: varchar('file_extension', { length: 30 }).default(''),
    fileSize: bigint('file_size', { mode: 'number' }).default(0),
    fileMimeType: varchar('file_mime_type', { length: 150 }).default(''),
    fileHash: varchar('file_hash', { length: 128 }).notNull(),
    uploadedBy: varchar('uploaded_by', { length: 100 }).default(''),
    importedBy: varchar('imported_by', { length: 100 }).default(''),
    importedByName: varchar('imported_by_name', { length: 150 }).default(''),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }).defaultNow(),
    totalRows: integer('total_rows').default(0),
    successRows: integer('success_rows').default(0),
    failedRows: integer('failed_rows').default(0),
    status: varchar('status', { length: 40 }).notNull().default('success'),
    errorFilePath: text('error_file_path').default(''),
    errorSummary: text('error_summary').default(''),
    isDeleted: boolean('is_deleted').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: varchar('deleted_by', { length: 100 }).default(''),
    deletedByName: varchar('deleted_by_name', { length: 150 }).default(''),
    deletionReason: text('deletion_reason').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_import_histories_code').on(table.importCode),
    index('idx_import_histories_module').on(table.moduleCode),
    index('idx_import_histories_status').on(table.status),
    index('idx_import_histories_created').on(table.createdAt),
    index('idx_import_histories_user').on(table.importedBy),
  ]
);

export const importHistoryDetails = pgTable(
  'import_history_details',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    importHistoryId: varchar('import_history_id', { length: 100 })
      .notNull()
      .references(() => importHistories.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    recordIdentifier: varchar('record_identifier', { length: 200 }).default(''),
    status: varchar('status', { length: 30 }).notNull(),
    errorMessage: text('error_message').default(''),
    resultData: jsonb('result_data').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
  },
  (table) => [
    index('idx_import_details_history').on(table.importHistoryId),
    index('idx_import_details_status').on(table.status),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    userId: varchar('user_id', { length: 100 }).default(''),
    username: varchar('username', { length: 100 }).default(''),
    fullName: varchar('full_name', { length: 150 }).default(''),
    action: varchar('action', { length: 100 }).notNull(),
    moduleCode: varchar('module_code', { length: 100 }).notNull(),
    targetId: varchar('target_id', { length: 100 }).default(''),
    description: text('description').default(''),
    oldData: jsonb('old_data'),
    newData: jsonb('new_data'),
    ipAddress: varchar('ip_address', { length: 100 }).default(''),
    status: varchar('status', { length: 30 }).default('success'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_audit_logs_created').on(table.createdAt),
    index('idx_audit_logs_module').on(table.moduleCode),
    index('idx_audit_logs_user').on(table.userId),
  ]
);

export const loginLogs = pgTable(
  'login_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    userId: varchar('user_id', { length: 100 }).default(''),
    username: varchar('username', { length: 100 }).notNull(),
    ipAddress: varchar('ip_address', { length: 100 }).default(''),
    userAgent: text('user_agent').default(''),
    status: varchar('status', { length: 30 }).notNull(),
    failureReason: text('failure_reason').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_login_logs_created').on(table.createdAt),
    index('idx_login_logs_username').on(table.username),
    index('idx_login_logs_status').on(table.status),
  ]
);

export const systemResetLogs = pgTable(
  'system_reset_logs',
  {
    id: varchar('id', { length: 100 }).primaryKey(),
    userId: varchar('user_id', { length: 100 }).default(''),
    username: varchar('username', { length: 100 }).default(''),
    fullName: varchar('full_name', { length: 200 }).default(''),
    action: varchar('action', { length: 80 }).notNull(),
    status: varchar('status', { length: 30 }).notNull(),
    backupSqlFile: varchar('backup_sql_file', { length: 255 }).default(''),
    backupSqlSizeBytes: bigint('backup_sql_size_bytes', { mode: 'number' }).default(0),
    backupSqlSha256: varchar('backup_sql_sha256', { length: 128 }).default(''),
    backupFilesZip: varchar('backup_files_zip', { length: 255 }).default(''),
    totalRowsAffected: integer('total_rows_affected').default(0),
    details: jsonb('details').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    errorMessage: text('error_message').default(''),
    ipAddress: varchar('ip_address', { length: 100 }).default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index('idx_system_reset_logs_created_at').on(table.createdAt),
    index('idx_system_reset_logs_user_id').on(table.userId),
  ]
);

export const aiAssistantSettings = pgTable('ai_assistant_settings', {
  id: varchar('id', { length: 50 }).primaryKey().default('default'),
  provider: varchar('provider', { length: 30 }).default('gemini'),
  geminiApiKey: text('gemini_api_key').default(''),
  ollamaUrl: varchar('ollama_url', { length: 255 }).default('http://localhost:11434'),
  ollamaModel: varchar('ollama_model', { length: 100 }).default('qwen2.5:7b'),
  updatedBy: varchar('updated_by', { length: 100 }).default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});
