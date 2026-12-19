import express from 'express';
import { GoogleGenAI } from '@google/genai';
import ExcelJS from 'exceljs';
import { pool } from './db.js';
import { filterSensitiveEmployeeFields, hasPermission } from './rbacMiddleware.js';
import {
  indexExcelFile,
  saveUploadedExcelBuffer,
  syncAllExcelSources,
} from './excelAssistant/excelIndexer.js';
import {
  exportQueryPlanToExcelBuffer,
  getChatSession,
  handleExcelAssistantTurn,
  loadDataDictionaryCatalog,
  shouldRouteToExcel,
} from './excelAssistant/queryEngine.js';

const router = express.Router();

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const TAB_LABELS = {
  dashboard: 'Tổng quan (Dashboard)',
  employees: 'Quản lý nhân viên',
  onboarding: 'Hội nhập nhân sự (Danh sách chờ)',
  training_plans: 'Kế hoạch hội nhập & đào tạo',
  departments: 'Cơ cấu tổ chức & Phòng ban',
  expiring_contracts: 'Hợp đồng sắp hết hạn',
  birthdays: 'Sinh nhật trong tháng',
  probation_contracts: 'Hợp đồng thử việc (HĐTV)',
  training_contracts: 'Hợp đồng đào tạo nghề (HĐĐT)',
  fixed_term_contracts: 'HĐLĐ xác định thời hạn',
  indefinite_contracts: 'HĐLĐ không xác định thời hạn',
  created_contracts: 'Hợp đồng đã tạo',
  personnel_movements: 'Biến động nhân sự',
  movement_histories: 'Lịch sử biến động nhân sự',
  appointments: 'Quyết định bổ nhiệm',
  dismissals: 'Quyết định miễn nhiệm',
  position_histories: 'Lịch sử chức vụ',
  resignation: 'Nhân sự nghỉ việc',
  document_templates: 'Mẫu văn bản',
  face_crop: 'Cắt ảnh thẻ & Tách nền',
  designer: 'Thiết kế mẫu thẻ',
  print: 'In thẻ nhân viên',
  history: 'Lịch sử in & Import',
  settings: 'Cài đặt hệ thống',
  uniform_dashboard: 'Tổng quan đồng phục',
  uniform_items: 'Danh mục đồng phục',
  uniform_sizes: 'Danh mục size đồng phục',
  uniform_norms: 'Định mức cấp phát đồng phục',
  uniform_campaigns: 'Đợt cấp phát đồng phục',
  uniform_tracking: 'Theo dõi cấp phát đồng phục',
  uniform_reports: 'Báo cáo đồng phục',
  rbac_dashboard: 'Dashboard phân quyền',
  rbac_users: 'Quản lý tài khoản',
  rbac_roles: 'Quản lý nhóm quyền',
  rbac_permissions: 'Danh mục quyền',
  rbac_import_history: 'Lịch sử Import file',
  rbac_audit_logs: 'Nhật ký hoạt động',
  rbac_login_logs: 'Lịch sử đăng nhập',
};

let aiTableReady = false;
async function ensureAiSettingsTable() {
  if (aiTableReady) return;
  try {
    const check = await pool.query(
      `SELECT to_regclass('public.ai_assistant_settings') IS NOT NULL AS exists`
    );
    if (check.rows[0]?.exists) {
      aiTableReady = true;
      return;
    }
  } catch {
    // Fallback to CREATE TABLE below if introspection check fails
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_assistant_settings (
      id VARCHAR(50) PRIMARY KEY DEFAULT 'default',
      provider VARCHAR(30) DEFAULT 'gemini',
      gemini_api_key TEXT DEFAULT '',
      ollama_url VARCHAR(255) DEFAULT 'http://localhost:11434',
      ollama_model VARCHAR(100) DEFAULT 'qwen2.5:7b',
      updated_by VARCHAR(100) DEFAULT '',
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );
  `);
  aiTableReady = true;
}

async function getAiSettings() {
  await ensureAiSettingsTable();
  const res = await pool.query(
    `SELECT provider, gemini_api_key, ollama_url, ollama_model FROM ai_assistant_settings WHERE id = 'default' LIMIT 1`
  );
  const row = res.rows[0] || {};
  const envKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  const validEnvKey = envKey && envKey !== 'MY_GEMINI_API_KEY' ? envKey : '';
  return {
    provider: row.provider || 'gemini',
    geminiApiKey: row.gemini_api_key || validEnvKey || '',
    hasEnvKey: Boolean(validEnvKey),
    ollamaUrl: row.ollama_url || 'http://localhost:11434',
    ollamaModel: row.ollama_model || 'qwen2.5:7b',
  };
}

/**
 * Chạy query an toàn, trả về null nếu bảng/cột chưa tồn tại
 */
async function safeQuery(sql, params = []) {
  try {
    const res = await pool.query(sql, params);
    return res.rows;
  } catch {
    return null;
  }
}

/**
 * Thu thập số liệu tổng hợp toàn website bằng các câu truy vấn tối ưu (không load all)
 */
async function collectWebsiteSnapshot() {
  const t0 = Date.now();

  const [
    healthRows,
    empStatsRows,
    empStatusRows,
    empGenderRows,
    topDeptRows,
    deptCountRows,
    contractStatsRows,
    resignationStatsRows,
    onboardingStatsRows,
    trainingStatsRows,
    uniformStatsRows,
    auditRecentRows,
    rbacUserCountRows,
  ] = await Promise.all([
    safeQuery('SELECT NOW() AS db_time'),
    safeQuery(`
      SELECT
        COUNT(*)::int AS total_employees,
        COUNT(*) FILTER (WHERE COALESCE(photo_url, '') = '')::int AS missing_photo,
        COUNT(*) FILTER (WHERE COALESCE(print_count, 0) = 0)::int AS never_printed,
        COUNT(*) FILTER (WHERE COALESCE(loai_hd, '') = '')::int AS missing_contract_type
      FROM employees
    `),
    safeQuery(`
      SELECT COALESCE(NULLIF(TRIM(tinh_trang), ''), 'Chưa phân loại') AS status, COUNT(*)::int AS total
      FROM employees
      GROUP BY 1
      ORDER BY total DESC
      LIMIT 8
    `),
    safeQuery(`
      SELECT COALESCE(NULLIF(TRIM(gioi_tinh), ''), 'Chưa rõ') AS gender, COUNT(*)::int AS total
      FROM employees
      GROUP BY 1
      ORDER BY total DESC
    `),
    safeQuery(`
      SELECT COALESCE(NULLIF(TRIM(department), ''), 'Chưa xếp phòng ban') AS department, COUNT(*)::int AS total
      FROM employees
      GROUP BY 1
      ORDER BY total DESC
      LIMIT 8
    `),
    safeQuery(`
      SELECT
        (SELECT COUNT(*)::int FROM divisions) AS divisions,
        (SELECT COUNT(*)::int FROM departments) AS departments,
        (SELECT COUNT(*)::int FROM sub_departments) AS sub_departments
    `),
    safeQuery(`
      SELECT
        COUNT(*)::int AS total_contracts,
        COUNT(*) FILTER (WHERE status = 'Hiệu lực')::int AS active_contracts,
        COUNT(*) FILTER (
          WHERE status = 'Hiệu lực'
            AND end_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
            AND end_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '30 days')
        )::int AS expiring_30d,
        COUNT(*) FILTER (
          WHERE status = 'Hiệu lực'
            AND end_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
            AND end_date::date < CURRENT_DATE
        )::int AS overdue_contracts
      FROM contracts
    `),
    safeQuery(`
      SELECT
        COUNT(*)::int AS total_resignations,
        COUNT(*) FILTER (WHERE trang_thai = 'Đang thực hiện')::int AS pending_resignations
      FROM resignation_applications
    `),
    safeQuery(`
      SELECT
        COUNT(*)::int AS total_candidates,
        COUNT(*) FILTER (WHERE status IN ('waiting', 'pending', 'Đang chờ'))::int AS waiting_candidates
      FROM onboarding_candidates
    `),
    safeQuery(`SELECT COUNT(*)::int AS total_plans FROM training_plans`),
    safeQuery(`
      SELECT
        COUNT(*)::int AS total_campaigns,
        COUNT(*) FILTER (WHERE status IN ('active', 'open', 'Đang mở'))::int AS active_campaigns
      FROM uniform_campaigns
    `),
    safeQuery(`
      SELECT action, module, username, created_at
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT 5
    `),
    safeQuery(`
      SELECT COUNT(*)::int AS total_users,
             COUNT(*) FILTER (WHERE is_active = true)::int AS active_users
      FROM users
    `),
  ]);

  return {
    dbConnected: Boolean(healthRows && healthRows.length > 0),
    dbLatencyMs: Date.now() - t0,
    empStats: empStatsRows?.[0] || {
      total_employees: 0,
      missing_photo: 0,
      never_printed: 0,
      missing_contract_type: 0,
    },
    empStatuses: empStatusRows || [],
    empGenders: empGenderRows || [],
    topDepartments: topDeptRows || [],
    deptCounts: deptCountRows?.[0] || { divisions: 0, departments: 0, sub_departments: 0 },
    contractStats: contractStatsRows?.[0] || {
      total_contracts: 0,
      active_contracts: 0,
      expiring_30d: 0,
      overdue_contracts: 0,
    },
    resignationStats: resignationStatsRows?.[0] || {
      total_resignations: 0,
      pending_resignations: 0,
    },
    onboardingStats: onboardingStatsRows?.[0] || {
      total_candidates: 0,
      waiting_candidates: 0,
    },
    trainingStats: trainingStatsRows?.[0] || { total_plans: 0 },
    uniformStats: uniformStatsRows?.[0] || { total_campaigns: 0, active_campaigns: 0 },
    rbacUsers: rbacUserCountRows?.[0] || { total_users: 0, active_users: 0 },
    recentAudits: auditRecentRows || [],
  };
}

/**
 * Tra cứu nhân viên theo MSNV, tên hoặc phòng ban (LIMIT 10, lọc theo RBAC)
 */
async function searchEmployeesBrief(keyword, reqUser) {
  const clean = String(keyword || '').trim();
  if (!clean) return [];
  const rows = await safeQuery(
    `
    SELECT id, msnv, full_name, department, phong_ban_con, chuc_vu, cong_viec,
           tinh_trang, gioi_tinh, ngay_vao, loai_hd, so_hd, tu_ngay, den_ngay,
           print_count, (COALESCE(photo_url, '') <> '') AS has_photo
    FROM employees
    WHERE msnv ILIKE $1 OR full_name ILIKE $1 OR department ILIKE $1 OR chuc_vu ILIKE $1
    ORDER BY
      CASE WHEN LOWER(msnv) = LOWER($2) THEN 0 ELSE 1 END,
      full_name ASC
    LIMIT 10
    `,
    [`%${clean}%`, clean]
  );
  if (!rows) return [];
  return rows.map((r) => filterSensitiveEmployeeFields(r, reqUser));
}

async function getDepartmentBreakdown() {
  const rows = await safeQuery(`
    SELECT
      COALESCE(NULLIF(TRIM(d.division_name), ''), 'Chưa phân khối') AS division_name,
      d.name AS department_name,
      d.code AS department_code,
      COUNT(e.id)::int AS employee_count
    FROM departments d
    LEFT JOIN employees e ON LOWER(TRIM(e.department)) = LOWER(TRIM(d.name))
    GROUP BY d.division_name, d.name, d.code
    ORDER BY employee_count DESC, d.name ASC
    LIMIT 30
  `);
  return rows || [];
}

async function getExpiringContractsList(days = 30) {
  const safeDays = Math.min(Math.max(Number(days) || 30, 1), 180);
  const rows = await safeQuery(
    `
    SELECT c.id, c.msnv, c.full_name, c.contract_number, c.contract_type, c.end_date, c.department, c.status
    FROM contracts c
    WHERE c.status = 'Hiệu lực'
      AND c.end_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
      AND c.end_date::date <= (CURRENT_DATE + ($1 || ' days')::interval)
    ORDER BY c.end_date::date ASC
    LIMIT 15
    `,
    [safeDays]
  );
  return rows || [];
}

async function getResignationBreakdown() {
  const [byStatus, byReason] = await Promise.all([
    safeQuery(`
      SELECT COALESCE(NULLIF(TRIM(trang_thai), ''), 'Chưa rõ') AS status, COUNT(*)::int AS total
      FROM resignation_applications
      GROUP BY 1
      ORDER BY total DESC
    `),
    safeQuery(`
      SELECT COALESCE(NULLIF(TRIM(nhom_ly_do), ''), 'Khác') AS reason_group, COUNT(*)::int AS total
      FROM resignation_applications
      GROUP BY 1
      ORDER BY total DESC
      LIMIT 8
    `),
  ]);
  return { byStatus: byStatus || [], byReason: byReason || [] };
}

const GEMINI_TOOLS = [
  {
    type: 'function',
    name: 'get_website_overview',
    description:
      'Lấy số liệu tổng quan trực tiếp từ PostgreSQL của toàn bộ website VietSun HRM (nhân sự, phòng ban, hợp đồng, nghỉ việc, hội nhập, đào tạo, đồng phục, RBAC, độ trễ DB).',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'search_employees',
    description:
      'Tra cứu nhanh tối đa 10 nhân viên theo MSNV, họ tên, phòng ban hoặc chức vụ.',
    parameters: {
      type: 'object',
      properties: {
        keyword: {
          type: 'string',
          description: 'MSNV (ví dụ: 90993), họ tên, hoặc tên phòng ban cần tìm.',
        },
      },
      required: ['keyword'],
    },
  },
  {
    type: 'function',
    name: 'get_department_breakdown',
    description: 'Lấy danh sách tối đa 30 phòng ban kèm số lượng nhân sự của từng phòng ban.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_expiring_contracts',
    description: 'Lấy danh sách tối đa 15 hợp đồng đã quá hạn hoặc sắp hết hạn trong N ngày tới.',
    parameters: {
      type: 'object',
      properties: {
        days: {
          type: 'number',
          description: 'Số ngày tới cần kiểm tra (mặc định 30, tối đa 180).',
        },
      },
    },
  },
  {
    type: 'function',
    name: 'get_resignation_breakdown',
    description: 'Lấy thống kê hồ sơ nghỉ việc theo trạng thái và nhóm lý do.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'get_website_modules',
    description: 'Lấy danh sách các trang/chức năng (tab) hiện có trên website VietSun HRM.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'create_excel_export',
    description:
      'Tạo liên kết tải xuống file Excel (.xlsx) khi người dùng yêu cầu xuất Excel / tải báo cáo Excel.',
    parameters: {
      type: 'object',
      properties: {
        reportType: {
          type: 'string',
          enum: ['employees', 'expiring_contracts', 'departments', 'resignations', 'overview'],
          description:
            'Loại báo cáo Excel: employees (danh sách nhân viên), expiring_contracts (HĐ sắp hết hạn/quá hạn), departments (cơ cấu phòng ban), resignations (hồ sơ nghỉ việc), overview (báo cáo tổng quan).',
        },
        keyword: {
          type: 'string',
          description: 'Từ khóa lọc theo tên hoặc MSNV (nếu có).',
        },
        department: {
          type: 'string',
          description: 'Tên phòng ban cần lọc (nếu có).',
        },
        status: {
          type: 'string',
          description: 'Tình trạng làm việc hoặc trạng thái cần lọc (nếu có).',
        },
        missingPhoto: {
          type: 'boolean',
          description: 'Chỉ lọc nhân viên chưa có ảnh thẻ.',
        },
        joinMonth: {
          type: 'number',
          description: 'Lọc nhân viên vào làm trong tháng (1 đến 12, VD: 11 cho tháng 11).',
        },
        joinYear: {
          type: 'number',
          description: 'Lọc nhân viên vào làm trong năm (VD: 2026). Bỏ trống nếu lấy tất cả các năm.',
        },
        gender: {
          type: 'string',
          description: 'Lọc theo giới tính (Nam hoặc Nữ).',
        },
        days: {
          type: 'number',
          description: 'Số ngày cho báo cáo hợp đồng sắp hết hạn (mặc định 30).',
        },
        label: {
          type: 'string',
          description: 'Nhãn hiển thị trên nút tải Excel (tiếng Việt ngắn gọn).',
        },
      },
      required: ['reportType', 'label'],
    },
  },
];

function buildEmployeeFilterWhere({ keyword, department, status, missingPhoto, joinMonth, joinYear, gender }) {
  const conditions = [];
  const params = [];

  if (keyword) {
    params.push(`%${keyword}%`);
    conditions.push(`(msnv ILIKE $${params.length} OR full_name ILIKE $${params.length} OR chuc_vu ILIKE $${params.length})`);
  }
  if (department) {
    params.push(`%${department}%`);
    conditions.push(`department ILIKE $${params.length}`);
  }
  if (status) {
    params.push(`%${status}%`);
    conditions.push(`tinh_trang ILIKE $${params.length}`);
  }
  if (gender) {
    params.push(`%${gender}%`);
    conditions.push(`gioi_tinh ILIKE $${params.length}`);
  }
  if (missingPhoto) {
    conditions.push(`COALESCE(photo_url, '') = ''`);
  }
  if (joinMonth >= 1 && joinMonth <= 12) {
    const m = String(Math.floor(joinMonth));
    const yPattern = joinYear >= 1900 && joinYear <= 2100 ? String(Math.floor(joinYear)) : '\\d{4}';
    const regex = `(^\\d{1,2}[/-]0?${m}[/-]${yPattern}$|^${yPattern}[/-]0?${m}[/-]\\d{1,2}$)`;
    params.push(regex);
    conditions.push(`COALESCE(NULLIF(TRIM(ngay_vao), ''), TRIM(join_date)) ~ $${params.length}`);
  } else if (joinYear >= 1900 && joinYear <= 2100) {
    const y = String(Math.floor(joinYear));
    params.push(`%${y}%`);
    conditions.push(`COALESCE(NULLIF(TRIM(ngay_vao), ''), TRIM(join_date)) LIKE $${params.length}`);
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

function buildExportDescriptor(args = {}) {
  const validTypes = ['employees', 'expiring_contracts', 'departments', 'resignations', 'overview'];
  const reportType = validTypes.includes(args.reportType) ? args.reportType : 'overview';
  const params = new URLSearchParams({ type: reportType });
  if (args.keyword) params.set('keyword', String(args.keyword).trim());
  if (args.department) params.set('department', String(args.department).trim());
  if (args.status) params.set('status', String(args.status).trim());
  if (args.gender) params.set('gender', String(args.gender).trim());
  if (args.missingPhoto) params.set('missingPhoto', 'true');
  if (args.joinMonth) params.set('joinMonth', String(Number(args.joinMonth)));
  if (args.joinYear) params.set('joinYear', String(Number(args.joinYear)));
  if (args.days) params.set('days', String(Number(args.days) || 30));

  const dateTag = new Date().toISOString().slice(0, 10);
  const monthSuffix = args.joinMonth ? `-thang-${args.joinMonth}` : '';
  const filenameMap = {
    employees: `danh-sach-nhan-vien${monthSuffix}-${dateTag}.xlsx`,
    expiring_contracts: `hop-dong-sap-het-han-${dateTag}.xlsx`,
    departments: `co-cau-phong-ban-${dateTag}.xlsx`,
    resignations: `ho-so-nghi-viec-${dateTag}.xlsx`,
    overview: `bao-cao-tong-quan-hrm-${dateTag}.xlsx`,
  };

  return {
    label: args.label || 'Tải file Excel (.xlsx)',
    url: `/assistant/export?${params.toString()}`,
    filename: filenameMap[reportType],
  };
}

async function executeToolCall(name, args, reqUser, snapshotCache, exportList) {
  switch (name) {
    case 'get_website_overview':
      if (!snapshotCache.data) {
        snapshotCache.data = await collectWebsiteSnapshot();
      }
      return snapshotCache.data;
    case 'search_employees':
      return {
        keyword: args?.keyword || '',
        results: await searchEmployeesBrief(args?.keyword || '', reqUser),
      };
    case 'get_department_breakdown':
      return { departments: await getDepartmentBreakdown() };
    case 'get_expiring_contracts':
      return { contracts: await getExpiringContractsList(args?.days) };
    case 'get_resignation_breakdown':
      return await getResignationBreakdown();
    case 'get_website_modules':
      return { modules: TAB_LABELS };
    case 'create_excel_export': {
      const descriptor = buildExportDescriptor(args);
      let matchedCount = null;
      if (args?.reportType === 'employees') {
        const { whereSql, params } = buildEmployeeFilterWhere({
          keyword: args.keyword,
          department: args.department,
          status: args.status,
          gender: args.gender,
          missingPhoto: Boolean(args.missingPhoto),
          joinMonth: Number(args.joinMonth) || 0,
          joinYear: Number(args.joinYear) || 0,
        });
        const countRows = await safeQuery(`SELECT COUNT(*)::int AS total FROM employees ${whereSql}`, params);
        matchedCount = countRows?.[0]?.total ?? null;
      }
      exportList.push(descriptor);
      return { created: true, matchedCount, ...descriptor };
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function suggestActionsFromText(text, activeTab) {
  const norm = normalizeText(text);
  const actions = [];
  const add = (label, tab) => {
    if (!actions.some((a) => a.tab === tab)) actions.push({ label, tab });
  };

  if (norm.includes('het han') || norm.includes('qua han')) add('HĐ sắp hết hạn', 'expiring_contracts');
  if (norm.includes('hop dong')) add('HĐ đã tạo', 'created_contracts');
  if (norm.includes('nhan vien') || norm.includes('msnv')) add('Quản lý nhân viên', 'employees');
  if (norm.includes('phong ban') || norm.includes('co cau')) add('Cơ cấu phòng ban', 'departments');
  if (norm.includes('nghi viec')) add('Nhân sự nghỉ việc', 'resignation');
  if (norm.includes('dong phuc')) add('Tổng quan đồng phục', 'uniform_dashboard');
  if (norm.includes('anh the') || norm.includes('in the')) add('Cắt ảnh thẻ', 'face_crop');
  if (norm.includes('hoi nhap')) add('Hội nhập nhân sự', 'onboarding');
  if (actions.length === 0 && activeTab !== 'dashboard') add('Về Dashboard', 'dashboard');
  return actions.slice(0, 3);
}

async function runGeminiAssistant({ message, activeTab, previousInteractionId, apiKey, reqUser }) {
  const ai = new GoogleGenAI({ apiKey });
  const currentTabName = TAB_LABELS[activeTab] || activeTab || 'Dashboard';

  // Tải sẵn snapshot tổng hợp (~15ms) để Gemini trả lời ngay trong 1 lượt với câu hỏi tổng quan
  const preloadedSnapshot = await collectWebsiteSnapshot();
  const snapshotCache = { data: preloadedSnapshot };
  const exportList = [];

  const systemInstruction = [
    'Bạn là Trợ lý AI Phân tích Hệ thống VietSun HRM (mạng nội bộ LAN, dữ liệu PostgreSQL).',
    `Người dùng: "${reqUser?.username || 'user'}"${reqUser?.isSuperAdmin ? ' (Super Admin)' : ''} | Trang đang mở: "${currentTabName}" (tab="${activeTab}").`,
    `Dữ liệu tổng hợp thực tế hiện tại của website (JSON): ${JSON.stringify(preloadedSnapshot)}`,
    'Quy tắc:',
    '1. Trả lời tiếng Việt ngắn gọn, rõ ràng, đi thẳng vào câu hỏi với số liệu thực tế ở trên. Không bịa số liệu.',
    '2. Nếu câu hỏi đã đủ dữ liệu trong JSON trên (tổng quan website, nhân sự, phòng ban top, hợp đồng, nghỉ việc, đồng phục, độ trễ DB), hãy trả lời NGAY mà không cần gọi thêm tool.',
    '3. Chỉ gọi `search_employees` khi người dùng hỏi một nhân viên/MSNV/chức vụ cụ thể (VD: "Nhân viên 90993"). Nếu không có kết quả, báo rõ là không tìm thấy.',
    '4. Chỉ gọi `get_expiring_contracts` hoặc `get_department_breakdown` khi cần danh sách chi tiết từng hợp đồng/từng phòng ban.',
    '5. Khi người dùng yêu cầu XUẤT FILE EXCEL / TẢI EXCEL, BẮT BUỘC gọi tool `create_excel_export` với đúng `reportType` và đầy đủ bộ lọc (như `joinMonth`, `joinYear`, `department`, `status`, `gender`, `missingPhoto`, `keyword`). Ví dụ: "nhân viên vào làm tháng 11" -> truyền `reportType="employees"`, `joinMonth=11`. Sau đó thông báo số lượng bản ghi khớp (`matchedCount`) và nút tải Excel bên dưới.',
  ].join('\n');

  let interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input: message,
    tools: GEMINI_TOOLS,
    ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
  });

  // Tối đa 2 lượt tool call để đảm bảo phản hồi nhanh
  for (let round = 0; round < 2; round++) {
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const functionCalls = steps.filter((s) => s.type === 'function_call');
    if (functionCalls.length === 0) break;

    const toolResults = [];
    for (const fc of functionCalls) {
      const result = await executeToolCall(
        fc.name,
        fc.arguments || {},
        reqUser,
        snapshotCache,
        exportList
      );
      toolResults.push({
        type: 'function_result',
        name: fc.name,
        call_id: fc.id,
        result: JSON.stringify(result),
      });
    }

    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemInstruction,
      tools: GEMINI_TOOLS,
      previous_interaction_id: interaction.id,
      input: toolResults,
    });
  }

  const replyText =
    interaction?.output_text ||
    'Tôi đã kiểm tra dữ liệu nhưng chưa tổng hợp được câu trả lời. Bạn vui lòng diễn đạt cụ thể hơn nhé.';

  const metrics = snapshotCache.data
    ? [
        { label: 'Nhân sự', value: snapshotCache.data.empStats.total_employees.toLocaleString('vi-VN') },
        { label: 'HĐ hiệu lực', value: snapshotCache.data.contractStats.active_contracts.toLocaleString('vi-VN') },
        { label: 'HĐ sắp hết hạn', value: String(snapshotCache.data.contractStats.expiring_30d) },
      ]
    : [];

  return {
    reply: replyText,
    metrics,
    actions: suggestActionsFromText(replyText, activeTab),
    exports: exportList,
    interactionId: interaction?.id || null,
    source: GEMINI_MODEL,
  };
}

async function runOllamaAssistant({ message, activeTab, ollamaUrl, ollamaModel, reqUser }) {
  const snapshot = await collectWebsiteSnapshot();
  const cleanMsg = message.trim();
  const employeeMatches =
    cleanMsg.length <= 60 ? await searchEmployeesBrief(cleanMsg.replace(/^(nhân viên|nhan vien|msnv|tìm|tim)\s+/i, ''), reqUser) : [];

  const systemPrompt = [
    'Bạn là Trợ lý AI Phân tích Website VietSun HRM (chạy nội bộ LAN). Trả lời tiếng Việt ngắn gọn, chính xác dựa trên dữ liệu JSON sau, không bịa đặt:',
    `Trang hiện tại: ${TAB_LABELS[activeTab] || activeTab}`,
    `Dữ liệu hệ thống: ${JSON.stringify(snapshot)}`,
    employeeMatches.length > 0 ? `Kết quả tìm nhân viên: ${JSON.stringify(employeeMatches)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const resp = await fetch(`${ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ollamaModel || 'qwen2.5:7b',
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`Ollama trả về lỗi HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const replyText = data?.message?.content || 'Không nhận được phản hồi từ Ollama.';

  return {
    reply: replyText,
    metrics: [
      { label: 'Nhân sự', value: snapshot.empStats.total_employees.toLocaleString('vi-VN') },
      { label: 'HĐ hiệu lực', value: snapshot.contractStats.active_contracts.toLocaleString('vi-VN') },
    ],
    actions: suggestActionsFromText(replyText, activeTab),
    source: `ollama:${ollamaModel}`,
  };
}

function normalizeText(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function buildLocalFallback({ message, activeTab, snapshot, matchedEmployees, searchedKeyword }) {
  const q = normalizeText(message);
  const currentTabName = TAB_LABELS[activeTab] || activeTab || 'Trang chủ';
  const lines = [];
  const actions = [];
  const metrics = [];
  const exports = [];

  if (q.includes('excel') || q.includes('xuat file') || q.includes('tai file')) {
    if (q.includes('hop dong') || q.includes('het han')) {
      exports.push(
        buildExportDescriptor({
          reportType: 'expiring_contracts',
          days: 30,
          label: 'Tải Excel HĐ sắp hết hạn',
        })
      );
    } else if (q.includes('phong ban') || q.includes('co cau')) {
      exports.push(
        buildExportDescriptor({
          reportType: 'departments',
          label: 'Tải Excel Cơ cấu phòng ban',
        })
      );
    } else if (q.includes('nghi viec')) {
      exports.push(
        buildExportDescriptor({
          reportType: 'resignations',
          label: 'Tải Excel Hồ sơ nghỉ việc',
        })
      );
    } else if (q.includes('nhan vien') || q.includes('nhan su')) {
      exports.push(
        buildExportDescriptor({
          reportType: 'employees',
          missingPhoto: q.includes('thieu anh') || q.includes('anh the'),
          label: 'Tải Excel Danh sách nhân viên',
        })
      );
    } else {
      exports.push(
        buildExportDescriptor({
          reportType: 'overview',
          label: 'Tải Excel Báo cáo tổng quan',
        })
      );
    }
    lines.push('Đã chuẩn bị xong file Excel theo yêu cầu của bạn. Nhấn nút bên dưới để tải về.');
    return { reply: lines.join('\n'), metrics, actions, exports, source: 'local-fallback' };
  }

  if (searchedKeyword) {
    if (matchedEmployees.length > 0) {
      lines.push(`Tìm thấy **${matchedEmployees.length}** hồ sơ cho \`${searchedKeyword}\`:`);
      matchedEmployees.forEach((emp) => {
        lines.push(
          `- **${emp.msnv}** — ${emp.full_name} (${emp.department || 'Chưa xếp PB'}${emp.chuc_vu ? ` • ${emp.chuc_vu}` : ''}) [${emp.tinh_trang || 'Chưa rõ'}${emp.loai_hd ? ` • ${emp.loai_hd}` : ''}]`
        );
      });
      actions.push({ label: 'Mở Quản lý nhân viên', tab: 'employees' });
      return { reply: lines.join('\n'), metrics, actions, source: 'local-fallback' };
    }
    lines.push(`Không tìm thấy nhân viên nào khớp với \`${searchedKeyword}\` trong cơ sở dữ liệu.`);
    lines.push(`- **Gợi ý:** Nhấn biểu tượng ⚙️ ở góc trên chatbox để gắn **Gemini API Key** hoặc **Ollama** giúp AI hiểu tự nhiên mọi câu hỏi phức tạp.`);
    actions.push({ label: 'Tra cứu trong Nhân viên', tab: 'employees' });
    return { reply: lines.join('\n'), metrics, actions, source: 'local-fallback' };
  }

  lines.push(`**Chế độ thống kê nhanh (Chưa cấu hình AI Key)** • Trang: **${currentTabName}**`);
  lines.push(
    `- Hệ thống có **${snapshot.empStats.total_employees.toLocaleString('vi-VN')}** nhân sự, **${snapshot.deptCounts.departments}** phòng ban, **${snapshot.contractStats.active_contracts.toLocaleString('vi-VN')}** hợp đồng hiệu lực (**${snapshot.contractStats.expiring_30d}** sắp hết hạn trong 30 ngày).`
  );
  if (q.includes('hop dong') || q.includes('het han')) {
    lines.push(`- Hợp đồng quá hạn cần rà soát: **${snapshot.contractStats.overdue_contracts}**.`);
    actions.push({ label: 'HĐ sắp hết hạn', tab: 'expiring_contracts' });
  } else {
    lines.push(`- Nhấn biểu tượng ⚙️ ở góc trên chatbox để nhập **Gemini API Key** (hoặc kết nối **Ollama** nội bộ) để bật AI phân tích thông minh.`);
    actions.push({ label: 'Về Dashboard', tab: 'dashboard' });
  }

  metrics.push(
    { label: 'Nhân sự', value: snapshot.empStats.total_employees.toLocaleString('vi-VN') },
    { label: 'HĐ hiệu lực', value: snapshot.contractStats.active_contracts.toLocaleString('vi-VN') },
    { label: 'Độ trễ DB', value: `${snapshot.dbLatencyMs} ms` }
  );

  return { reply: lines.join('\n'), metrics, actions, source: 'local-fallback' };
}

/**
 * GET /api/assistant/config
 */
router.get('/assistant/config', async (req, res) => {
  try {
    const cfg = await getAiSettings();
    const canEdit = Boolean(req.user?.isSuperAdmin || hasPermission(req.user, ['settings.update']));
    return res.json({
      success: true,
      config: {
        provider: cfg.provider,
        hasGeminiKey: Boolean(cfg.geminiApiKey),
        geminiKeyMasked: cfg.geminiApiKey
          ? `${cfg.geminiApiKey.slice(0, 6)}...${cfg.geminiApiKey.slice(-4)}`
          : '',
        ollamaUrl: cfg.ollamaUrl,
        ollamaModel: cfg.ollamaModel,
        geminiModel: GEMINI_MODEL,
        canEdit,
      },
    });
  } catch (err) {
    console.error('[Assistant] Lỗi đọc cấu hình AI:', err);
    return res.status(500).json({ success: false, error: 'Không đọc được cấu hình AI.' });
  }
});

/**
 * POST /api/assistant/config
 */
router.post('/assistant/config', async (req, res) => {
  try {
    const canEdit = Boolean(req.user?.isSuperAdmin || hasPermission(req.user, ['settings.update']));
    if (!canEdit) {
      return res.status(403).json({
        success: false,
        error: 'Chỉ quản trị viên có quyền cập nhật cấu hình hệ thống mới được đổi thiết lập AI.',
      });
    }

    await ensureAiSettingsTable();
    const current = await getAiSettings();
    const provider = req.body?.provider === 'ollama' ? 'ollama' : 'gemini';
    const incomingKey = typeof req.body?.geminiApiKey === 'string' ? req.body.geminiApiKey.trim() : undefined;
    const geminiApiKey = incomingKey !== undefined ? incomingKey : current.geminiApiKey;
    const ollamaUrl = String(req.body?.ollamaUrl || current.ollamaUrl || 'http://localhost:11434').trim();
    const ollamaModel = String(req.body?.ollamaModel || current.ollamaModel || 'qwen2.5:7b').trim();

    await pool.query(
      `
      INSERT INTO ai_assistant_settings (id, provider, gemini_api_key, ollama_url, ollama_model, updated_by, updated_at)
      VALUES ('default', $1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
      ON CONFLICT (id) DO UPDATE SET
        provider = EXCLUDED.provider,
        gemini_api_key = EXCLUDED.gemini_api_key,
        ollama_url = EXCLUDED.ollama_url,
        ollama_model = EXCLUDED.ollama_model,
        updated_by = EXCLUDED.updated_by,
        updated_at = CURRENT_TIMESTAMP
      `,
      [provider, geminiApiKey, ollamaUrl, ollamaModel, req.user?.username || 'admin']
    );

    return res.json({
      success: true,
      message: 'Đã lưu cấu hình AI thành công.',
    });
  } catch (err) {
    console.error('[Assistant] Lỗi lưu cấu hình AI:', err);
    return res.status(500).json({ success: false, error: 'Không thể lưu cấu hình AI.' });
  }
});

/**
 * POST /api/assistant/chat
 */
router.post('/assistant/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const activeTab = String(req.body?.activeTab || 'dashboard').trim();
    const sessionId = String(req.body?.sessionId || `sess_${req.user?.id || 'anon'}`).trim();
    const mode = String(req.body?.mode || 'auto').trim();
    const clarificationChoice = req.body?.clarificationChoice ? String(req.body.clarificationChoice) : null;
    const previousInteractionId = req.body?.previousInteractionId
      ? String(req.body.previousInteractionId)
      : null;

    if (!message) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập nội dung câu hỏi.' });
    }
    if (message.length > 2000) {
      return res.status(400).json({ success: false, error: 'Câu hỏi quá dài (tối đa 2000 ký tự).' });
    }

    const aiCfg = await getAiSettings();

    // Check if request should be handled by Excel Data Assistant
    if (mode !== 'hrm') {
      const [catalog, session] = await Promise.all([
        loadDataDictionaryCatalog(),
        getChatSession(sessionId),
      ]);
      if (shouldRouteToExcel({ message, catalog, session, mode })) {
        const excelResult = await handleExcelAssistantTurn({
          message,
          sessionId,
          userId: String(req.user?.id || ''),
          aiConfig: aiCfg,
          clarificationChoice,
        });
        if (excelResult.handled) {
          return res.json({ success: true, ...excelResult, timestamp: new Date().toISOString() });
        }
      }
    }

    if (aiCfg.provider === 'gemini' && aiCfg.geminiApiKey) {
      const result = await runGeminiAssistant({
        message,
        activeTab,
        previousInteractionId,
        apiKey: aiCfg.geminiApiKey,
        reqUser: req.user,
      });
      return res.json({ success: true, ...result, timestamp: new Date().toISOString() });
    }

    if (aiCfg.provider === 'ollama' && aiCfg.ollamaUrl) {
      const result = await runOllamaAssistant({
        message,
        activeTab,
        ollamaUrl: aiCfg.ollamaUrl,
        ollamaModel: aiCfg.ollamaModel,
        reqUser: req.user,
      });
      return res.json({ success: true, ...result, timestamp: new Date().toISOString() });
    }

    // Fallback khi chưa cấu hình AI Key
    const snapshot = await collectWebsiteSnapshot();
    const norm = normalizeText(message);
    const searchMatch = norm.match(/^(?:tim|tra cuu|kiem tra|nhan vien|msnv)\s+(.{2,50})$/i);
    let searchedKeyword = '';
    let matchedEmployees = [];
    if (searchMatch && !norm.includes('phan tich') && !norm.includes('tong quan')) {
      searchedKeyword = searchMatch[1].trim();
      matchedEmployees = await searchEmployeesBrief(searchedKeyword, req.user);
    }

    const fallback = buildLocalFallback({
      message,
      activeTab,
      snapshot,
      matchedEmployees,
      searchedKeyword,
    });

    return res.json({
      success: true,
      ...fallback,
      needsAiConfig: true,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Assistant] Lỗi AI chat:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Không thể xử lý yêu cầu AI lúc này.',
    });
  }
});

function styleHeaderRow(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
  row.alignment = { vertical: 'middle', horizontal: 'center' };
  row.height = 24;
}

/**
 * GET /api/assistant/export
 * Xuất báo cáo Excel (.xlsx) theo yêu cầu từ chatbox (tuân thủ giới hạn cột & RBAC)
 */
router.get('/assistant/export', async (req, res) => {
  try {
    const type = String(req.query.type || 'overview').trim();
    const keyword = String(req.query.keyword || '').trim();
    const department = String(req.query.department || '').trim();
    const status = String(req.query.status || '').trim();
    const gender = String(req.query.gender || '').trim();
    const missingPhoto = req.query.missingPhoto === 'true';
    const joinMonth = Number(req.query.joinMonth) || 0;
    const joinYear = Number(req.query.joinYear) || 0;
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'VietSun HRM AI Assistant';
    workbook.created = new Date();

    const dateTag = new Date().toISOString().slice(0, 10);
    let filename = `bao-cao-hrm-${dateTag}.xlsx`;

    if (type === 'employees') {
      const monthSuffix = joinMonth >= 1 && joinMonth <= 12 ? `-thang-${joinMonth}` : '';
      filename = `danh-sach-nhan-vien${monthSuffix}-${dateTag}.xlsx`;
      const { whereSql, params } = buildEmployeeFilterWhere({
        keyword,
        department,
        status,
        gender,
        missingPhoto,
        joinMonth,
        joinYear,
      });
      const rows =
        (await safeQuery(
          `
          SELECT msnv, full_name, department, phong_ban_con, chuc_vu, cong_viec,
                 gioi_tinh, COALESCE(NULLIF(TRIM(ngay_vao), ''), join_date) AS ngay_vao,
                 tinh_trang, loai_hd, so_hd, den_ngay
          FROM employees
          ${whereSql}
          ORDER BY msnv ASC
          LIMIT 5000
          `,
          params
        )) || [];

      const sheet = workbook.addWorksheet('Danh sách nhân viên');
      sheet.columns = [
        { header: 'STT', key: 'stt', width: 7 },
        { header: 'MSNV', key: 'msnv', width: 14 },
        { header: 'Họ và tên', key: 'full_name', width: 28 },
        { header: 'Phòng ban', key: 'department', width: 24 },
        { header: 'Tổ / PB con', key: 'phong_ban_con', width: 20 },
        { header: 'Chức vụ', key: 'chuc_vu', width: 18 },
        { header: 'Công việc', key: 'cong_viec', width: 20 },
        { header: 'Giới tính', key: 'gioi_tinh', width: 12 },
        { header: 'Ngày vào', key: 'ngay_vao', width: 14 },
        { header: 'Tình trạng', key: 'tinh_trang', width: 16 },
        { header: 'Loại HĐ', key: 'loai_hd', width: 16 },
        { header: 'Số HĐ', key: 'so_hd', width: 18 },
        { header: 'Hết hạn HĐ', key: 'den_ngay', width: 14 },
      ];
      styleHeaderRow(sheet.getRow(1));

      rows.forEach((raw, idx) => {
        const r = filterSensitiveEmployeeFields(raw, req.user);
        sheet.addRow({
          stt: idx + 1,
          msnv: r.msnv || '',
          full_name: r.full_name || '',
          department: r.department || '',
          phong_ban_con: r.phong_ban_con || '',
          chuc_vu: r.chuc_vu || '',
          cong_viec: r.cong_viec || '',
          gioi_tinh: r.gioi_tinh || '',
          ngay_vao: r.ngay_vao || '',
          tinh_trang: r.tinh_trang || '',
          loai_hd: r.loai_hd || '',
          so_hd: r.so_hd || '',
          den_ngay: r.den_ngay || '',
        });
      });
    } else if (type === 'expiring_contracts') {
      filename = `hop-dong-sap-het-han-${dateTag}.xlsx`;
      const rows =
        (await safeQuery(
          `
          SELECT msnv, full_name, department, contract_number, contract_type, start_date, end_date, status
          FROM contracts
          WHERE status = 'Hiệu lực'
            AND end_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
            AND end_date::date <= (CURRENT_DATE + ($1 || ' days')::interval)
          ORDER BY end_date::date ASC
          LIMIT 2000
          `,
          [days]
        )) || [];

      const sheet = workbook.addWorksheet('HĐ sắp hết hạn');
      sheet.columns = [
        { header: 'STT', key: 'stt', width: 7 },
        { header: 'MSNV', key: 'msnv', width: 14 },
        { header: 'Họ và tên', key: 'full_name', width: 28 },
        { header: 'Phòng ban', key: 'department', width: 24 },
        { header: 'Số HĐ', key: 'contract_number', width: 20 },
        { header: 'Loại HĐ', key: 'contract_type', width: 20 },
        { header: 'Ngày bắt đầu', key: 'start_date', width: 15 },
        { header: 'Ngày hết hạn', key: 'end_date', width: 15 },
        { header: 'Trạng thái', key: 'status', width: 15 },
      ];
      styleHeaderRow(sheet.getRow(1));
      rows.forEach((r, idx) => sheet.addRow({ stt: idx + 1, ...r }));
    } else if (type === 'departments') {
      filename = `co-cau-phong-ban-${dateTag}.xlsx`;
      const rows = await getDepartmentBreakdown();
      const sheet = workbook.addWorksheet('Cơ cấu phòng ban');
      sheet.columns = [
        { header: 'STT', key: 'stt', width: 7 },
        { header: 'Khối', key: 'division_name', width: 28 },
        { header: 'Mã PB', key: 'department_code', width: 14 },
        { header: 'Phòng ban', key: 'department_name', width: 32 },
        { header: 'Số lượng nhân sự', key: 'employee_count', width: 18 },
      ];
      styleHeaderRow(sheet.getRow(1));
      rows.forEach((r, idx) => sheet.addRow({ stt: idx + 1, ...r }));
    } else if (type === 'resignations') {
      filename = `ho-so-nghi-viec-${dateTag}.xlsx`;
      const rows =
        (await safeQuery(
          `
          SELECT msnv, full_name, don_vi, vi_tri, nhom_ly_do, ly_do, ngay_nghi, trang_thai
          FROM resignation_applications
          ORDER BY created_at DESC
          LIMIT 2000
          `
        )) || [];
      const sheet = workbook.addWorksheet('Hồ sơ nghỉ việc');
      sheet.columns = [
        { header: 'STT', key: 'stt', width: 7 },
        { header: 'MSNV', key: 'msnv', width: 14 },
        { header: 'Họ và tên', key: 'full_name', width: 28 },
        { header: 'Đơn vị / PB', key: 'don_vi', width: 24 },
        { header: 'Vị trí', key: 'vi_tri', width: 20 },
        { header: 'Nhóm lý do', key: 'nhom_ly_do', width: 22 },
        { header: 'Lý do chi tiết', key: 'ly_do', width: 30 },
        { header: 'Ngày nghỉ', key: 'ngay_nghi', width: 15 },
        { header: 'Trạng thái', key: 'trang_thai', width: 18 },
      ];
      styleHeaderRow(sheet.getRow(1));
      rows.forEach((r, idx) => sheet.addRow({ stt: idx + 1, ...r }));
    } else {
      filename = `bao-cao-tong-quan-hrm-${dateTag}.xlsx`;
      const snap = await collectWebsiteSnapshot();
      const sheet = workbook.addWorksheet('Tổng quan hệ thống');
      sheet.columns = [
        { header: 'Chỉ số', key: 'metric', width: 36 },
        { header: 'Giá trị', key: 'value', width: 24 },
      ];
      styleHeaderRow(sheet.getRow(1));
      const summaryRows = [
        { metric: 'Tổng số nhân sự', value: snap.empStats.total_employees },
        { metric: 'Nhân sự thiếu ảnh thẻ', value: snap.empStats.missing_photo },
        { metric: 'Nhân sự chưa từng in thẻ', value: snap.empStats.never_printed },
        { metric: 'Số Khối', value: snap.deptCounts.divisions },
        { metric: 'Số Phòng ban', value: snap.deptCounts.departments },
        { metric: 'Số Tổ / Bộ phận con', value: snap.deptCounts.sub_departments },
        { metric: 'Tổng số Hợp đồng', value: snap.contractStats.total_contracts },
        { metric: 'Hợp đồng đang hiệu lực', value: snap.contractStats.active_contracts },
        { metric: 'Hợp đồng sắp hết hạn (30 ngày)', value: snap.contractStats.expiring_30d },
        { metric: 'Hợp đồng đã quá hạn', value: snap.contractStats.overdue_contracts },
        { metric: 'Tổng hồ sơ nghỉ việc', value: snap.resignationStats.total_resignations },
        { metric: 'Ứng viên hội nhập', value: snap.onboardingStats.total_candidates },
        { metric: 'Đợt cấp phát đồng phục', value: snap.uniformStats.total_campaigns },
        { metric: 'Độ trễ PostgreSQL (ms)', value: snap.dbLatencyMs },
      ];
      summaryRows.forEach((r) => sheet.addRow(r));
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (err) {
    console.error('[Assistant] Lỗi xuất Excel:', err);
    return res.status(500).json({ success: false, error: 'Không thể xuất file Excel.' });
  }
});

/**
 * GET /api/assistant/excel/datasets
 * Danh sách các file/sheet Excel đã lập chỉ mục và Data Dictionary
 */
router.get('/assistant/excel/datasets', async (req, res) => {
  try {
    const catalog = await loadDataDictionaryCatalog();
    const datasetsRes = await pool.query(`
      SELECT id, original_name AS "originalName", source_type AS "sourceType",
             file_size AS "fileSize", total_sheets AS "totalSheets", total_rows AS "totalRows",
             status, indexed_by AS "indexedBy", indexed_at AS "indexedAt"
      FROM excel_datasets
      ORDER BY indexed_at DESC
      LIMIT 100
    `);

    const sheetsWithDict = catalog.sheets.map((s) => ({
      ...s,
      columns: (catalog.dictBySheet.get(s.sheetId) || []).map((c) => ({
        actualColumn: c.actualColumn,
        displayName: c.displayName,
        description: c.description,
        dataType: c.dataType,
        sampleValues: c.sampleValues,
        synonyms: c.synonyms,
        relatedColumns: c.relatedColumns,
        nullCount: c.nullCount,
        distinctCount: c.distinctCount,
      })),
    }));

    return res.json({
      success: true,
      datasets: datasetsRes.rows,
      sheets: sheetsWithDict,
    });
  } catch (err) {
    console.error('[ExcelAssistant] Lỗi tải datasets:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/assistant/excel/sync
 * Quét và lập chỉ mục các file Excel từ storage/imports và storage/excel_assistant
 */
router.post('/assistant/excel/sync', async (req, res) => {
  try {
    const aiCfg = await getAiSettings();
    const synced = await syncAllExcelSources({
      aiConfig: aiCfg,
      indexedBy: req.user?.username || 'user',
    });
    return res.json({ success: true, synced });
  } catch (err) {
    console.error('[ExcelAssistant] Lỗi đồng bộ Excel:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/assistant/excel/upload
 * Tải lên file Excel trực tiếp từ Chatbox để lập chỉ mục vào Data Dictionary
 */
router.post('/assistant/excel/upload', async (req, res) => {
  try {
    const fileName = String(req.body?.fileName || 'data.xlsx').trim();
    const fileBase64 = String(req.body?.fileBase64 || '');
    if (!fileBase64) {
      return res.status(400).json({ success: false, error: 'Thiếu nội dung file Excel.' });
    }
    const commaIdx = fileBase64.indexOf(',');
    const rawB64 = commaIdx !== -1 && fileBase64.startsWith('data:') ? fileBase64.slice(commaIdx + 1) : fileBase64;
    const buffer = Buffer.from(rawB64, 'base64');

    const saved = saveUploadedExcelBuffer({ buffer, originalFileName: fileName });
    const aiCfg = await getAiSettings();
    const indexed = await indexExcelFile({
      filePath: saved.filePath,
      originalName: saved.originalName,
      sourceType: 'assistant_upload',
      indexedBy: req.user?.username || 'user',
      aiConfig: aiCfg,
      forceReindex: true,
    });

    return res.json({ success: true, dataset: indexed });
  } catch (err) {
    console.error('[ExcelAssistant] Lỗi upload Excel:', err);
    return res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/assistant/excel/datasets/:id
 */
router.delete('/assistant/excel/datasets/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    await pool.query(`DELETE FROM excel_datasets WHERE id = $1`, [id]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/assistant/excel/export/:exportId
 * Xuất đúng tập dữ liệu đã lọc từ truy vấn Excel
 */
router.get('/assistant/excel/export/:exportId', async (req, res) => {
  try {
    const exportId = String(req.params.exportId || '').trim();
    const { buffer, filename } = await exportQueryPlanToExcelBuffer(exportId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(Buffer.from(buffer));
  } catch (err) {
    return res.status(404).json({ success: false, error: err.message });
  }
});

export default router;
