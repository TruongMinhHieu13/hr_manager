import express from 'express';
import fs from 'fs';
import path from 'path';
import { pool } from './db.js';
import { cleanVietnameseDiacritics } from './routes.js';
import { hasPermission, requirePermission } from './rbacMiddleware.js';

const router = express.Router();
const WORKSPACE_ID = 'workspace_vietsun_dong_nai_v1';
const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'onboarding');

const ALLOWED_STATUSES = [
  'Mới tiếp nhận',
  'Chờ biên chế',
  'Đang liên hệ',
  'Chờ phản hồi ứng viên',
  'Chờ bổ sung hồ sơ',
  'Đủ điều kiện nhận việc',
  'Đã nhận việc',
  'Không còn nhu cầu',
  'Không phù hợp',
];

const ALLOWED_CALL_RESULTS = [
  'Đã gọi – Ứng viên đồng ý tiếp tục chờ',
  'Đã gọi – Ứng viên muốn đi làm ngay',
  'Đã gọi – Ứng viên chưa có nhu cầu',
  'Đã gọi – Ứng viên hẹn liên hệ lại',
  'Không nghe máy',
  'Không liên lạc được',
  'Số điện thoại không đúng',
  'Kết quả khác',
];

function getActorName(req, bodyActor) {
  if (req.user?.fullName) return req.user.fullName;
  if (req.user?.username) return req.user.username;
  const fromBody = (bodyActor || '').toString().trim();
  if (fromBody) return fromBody;
  return 'Người dùng';
}

function requireHrOrAdmin(req, res, next) {
  if (!hasPermission(req.user, ['onboarding.create', 'onboarding.update', 'onboarding.delete', 'onboarding.manage'])) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền thực hiện thao tác quản lý hồ sơ hội nhập.',
    });
  }
  next();
}

function splitFullName(fullName) {
  const clean = cleanVietnameseDiacritics((fullName || '').trim()).replace(/\s+/g, ' ');
  if (!clean) return { ho: '', ten: '', fullName: '' };
  const parts = clean.split(' ');
  if (parts.length === 1) return { ho: '', ten: parts[0], fullName: clean };
  const ten = parts[parts.length - 1];
  const ho = parts.slice(0, -1).join(' ');
  return { ho, ten, fullName: clean };
}

function ensureUploadDir(candidateId) {
  const safeId = (candidateId || 'misc').replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(UPLOAD_ROOT, safeId);
  fs.mkdirSync(dir, { recursive: true });
  return { dir, safeId };
}

function saveOnboardingDocFile(candidateId, docTypeId, fileDataBase64, fileName, fileMime) {
  if (!fileDataBase64) return null;
  const ext = path.extname(fileName || '').toLowerCase() || '.pdf';
  const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx'];
  if (!allowedExts.includes(ext)) {
    throw new Error('Chỉ hỗ trợ file PDF, ảnh (JPG/PNG/WEBP) hoặc Word (.doc/.docx).');
  }

  const base64Clean = fileDataBase64.includes(',')
    ? fileDataBase64.split(',').pop()
    : fileDataBase64;
  const buffer = Buffer.from(base64Clean, 'base64');
  if (!buffer || buffer.length === 0) {
    throw new Error('Dữ liệu file tải lên trống hoặc không hợp lệ.');
  }
  if (buffer.length > 10 * 1024 * 1024) {
    throw new Error('Dung lượng file vượt quá giới hạn 10MB.');
  }

  const { dir, safeId } = ensureUploadDir(candidateId);
  const safeDoc = (docTypeId || 'doc').replace(/[^a-zA-Z0-9_-]/g, '_');
  const diskName = `${safeDoc}_${Date.now()}${ext}`;
  const fullPath = path.resolve(dir, diskName);
  if (!fullPath.startsWith(UPLOAD_ROOT)) {
    throw new Error('Đường dẫn lưu file không hợp lệ.');
  }
  fs.writeFileSync(fullPath, buffer);
  return {
    fileName: fileName || diskName,
    filePath: path.join(safeId, diskName).replace(/\\/g, '/'),
    fileMime: fileMime || 'application/octet-stream',
    fileSize: buffer.length,
  };
}

function removeOnboardingFile(relativePath) {
  if (!relativePath) return;
  try {
    const fullPath = path.resolve(UPLOAD_ROOT, relativePath);
    if (fullPath.startsWith(UPLOAD_ROOT) && fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch (err) {
    console.warn('[Onboarding] Không thể xóa file cũ:', err.message);
  }
}

const CANDIDATE_SELECT_FIELDS = `
  id,
  full_name AS "fullName",
  cccd,
  ngay_cap_cccd AS "ngayCapCccd",
  noi_cap_cccd AS "noiCapCccd",
  ngay_sinh AS "ngaySinh",
  gioi_tinh AS "gioiTinh",
  so_dien_thoai AS "soDienThoai",
  email,
  dia_chi_thuong_tru AS "diaChiThuongTru",
  dia_chi_hien_tai AS "diaChiHienTai",
  trinh_do_hoc_van AS "trinhDoHocVan",
  trinh_do_chuyen_mon AS "trinhDoChuyenMon",
  kinh_nghiem_lam_viec AS "kinhNghiemLamViec",
  noi_sinh AS "noiSinh",
  nguyen_quan AS "nguyenQuan",
  dan_toc AS "danToc",
  ton_giao AS "tonGiao",
  tinh_trang_hon_nhan AS "tinhTrangHonNhan",
  so_cmnd_cu AS "soCmndCu",
  photo_url AS "photoUrl",
  vi_tri_mong_muon AS "viTriMongMuon",
  ghi_chu_hr AS "ghiChuHr",
  status,
  TO_CHAR(received_date, 'YYYY-MM-DD') AS "receivedDate",
  TO_CHAR(next_contact_date, 'YYYY-MM-DD') AS "nextContactDate",
  last_called_at AS "lastCalledAt",
  last_call_result AS "lastCallResult",
  last_call_note AS "lastCallNote",
  call_count AS "callCount",
  doc_status AS "docStatus",
  doc_updated_at AS "docUpdatedAt",
  doc_updated_by AS "docUpdatedBy",
  converted_employee_id AS "convertedEmployeeId",
  converted_msnv AS "convertedMsnv",
  converted_at AS "convertedAt",
  converted_by AS "convertedBy",
  extra_data AS "extraData",
  training_plan_id AS "trainingPlanId",
  created_by AS "createdBy",
  updated_by AS "updatedBy",
  owner_id AS "ownerId",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

async function recomputeDocStatus(client, candidateId, actorName) {
  const docsRes = await client.query(
    `SELECT is_required AS "isRequired", is_submitted AS "isSubmitted"
     FROM onboarding_candidate_documents
     WHERE candidate_id = $1`,
    [candidateId]
  );
  const rows = docsRes.rows;
  const requiredDocs = rows.filter((d) => d.isRequired);
  const allRequiredSubmitted =
    requiredDocs.length > 0 && requiredDocs.every((d) => d.isSubmitted);
  const docStatus = allRequiredSubmitted ? 'Đã đủ hồ sơ' : 'Chưa đủ hồ sơ';

  await client.query(
    `UPDATE onboarding_candidates
     SET doc_status = $1,
         doc_updated_at = CURRENT_TIMESTAMP,
         doc_updated_by = $2,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $3`,
    [docStatus, actorName || '', candidateId]
  );

  return docStatus;
}

// =============================================================================
// 1. DANH MỤC GIẤY TỜ CẦN THIẾT
// =============================================================================
router.get('/onboarding/document-types', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, code, name, is_required AS "isRequired", order_index AS "orderIndex", is_active AS "isActive"
       FROM onboarding_document_types
       WHERE is_active = true
       ORDER BY order_index ASC, name ASC`
    );
    return res.json({ success: true, documentTypes: result.rows });
  } catch (err) {
    console.error('[Onboarding] Lỗi tải danh mục giấy tờ:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 2. KIỂM TRA TRÙNG CCCD (CHỈ KIỂM TRA TRÙNG TRONG EMPLOYEES & ONBOARDING)
// =============================================================================
router.get('/onboarding/check-cccd/:cccd', async (req, res) => {
  try {
    const cccd = (req.params.cccd || '').trim();
    const excludeId = (req.query.excludeId || '').toString().trim();

    if (!cccd) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập số CCCD.' });
    }

    // Trường hợp 2: Kiểm tra trong bảng employees chính thức
    const empRes = await pool.query(
      `SELECT id, msnv, full_name AS "fullName", department, phong_ban AS "phongBan",
              chuc_vu AS "chucVu", cong_viec AS "congViec", tinh_trang AS "tinhTrang",
              ngay_vao AS "ngayVao", so_dien_thoai AS "soDienThoai", cccd
       FROM employees
       WHERE LOWER(TRIM(cccd)) = LOWER($1)
       LIMIT 1`,
      [cccd]
    );

    if (empRes.rows.length > 0) {
      const emp = empRes.rows[0];
      return res.json({
        success: true,
        status: 'exists_in_employees',
        exists: true,
        message: `Số CCCD "${cccd}" đã được sử dụng trong hệ thống nhân sự (${emp.fullName} - MSNV: ${emp.msnv}). Không thể tạo hồ sơ trùng CCCD.`,
        employee: emp,
        candidate: null,
        callLogs: [],
      });
    }

    // Trường hợp 3: Kiểm tra trong bảng onboarding_candidates
    const candQuery = excludeId
      ? `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE LOWER(TRIM(cccd)) = LOWER($1) AND id <> $2 LIMIT 1`
      : `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`;
    const candParams = excludeId ? [cccd, excludeId] : [cccd];
    const candRes = await pool.query(candQuery, candParams);

    if (candRes.rows.length > 0) {
      const candidate = candRes.rows[0];
      const logsRes = await pool.query(
        `SELECT id, candidate_id AS "candidateId", called_at AS "calledAt",
                caller_name AS "callerName", call_result AS "callResult",
                note, TO_CHAR(next_contact_date, 'YYYY-MM-DD') AS "nextContactDate"
         FROM onboarding_call_logs
         WHERE candidate_id = $1
         ORDER BY called_at DESC`,
        [candidate.id]
      );
      return res.json({
        success: true,
        status: 'exists_in_onboarding',
        exists: true,
        message: `Ứng viên có CCCD "${cccd}" đã tồn tại trong danh sách chờ hội nhập (${candidate.fullName} - Trạng thái: ${candidate.status}). Không thể tạo hồ sơ trùng.`,
        employee: null,
        candidate,
        callLogs: logsRes.rows,
      });
    }

    // Trường hợp 1: CCCD chưa tồn tại
    return res.json({
      success: true,
      status: 'new',
      exists: false,
      message: 'CCCD chưa tồn tại trong hệ thống. Đây là hồ sơ mới, có thể tiếp tục nhập và lưu.',
      employee: null,
      candidate: null,
      callLogs: [],
    });
  } catch (err) {
    console.error('[Onboarding] Lỗi kiểm tra CCCD:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 3. DANH SÁCH CHỜ HỘI NHẬP + BỘ LỌC + THỐNG KÊ NHẮC LỊCH
// =============================================================================
router.get('/onboarding/candidates', requirePermission('onboarding.view'), async (req, res) => {
  try {
    const {
      search = '',
      status = '',
      docStatus = '',
      viTri = '',
      fromDate = '',
      toDate = '',
      scheduleFilter = '',
      trainingPlanId = '',
      includeConverted = '',
    } = req.query;

    const conditions = [];
    const params = [];

    if (trainingPlanId && trainingPlanId.toString().trim()) {
      if (trainingPlanId === 'unassigned') {
        conditions.push(`oc.training_plan_id IS NULL`);
      } else {
        params.push(trainingPlanId.toString().trim());
        conditions.push(`oc.training_plan_id = $${params.length}`);
      }
    }

    if (search && search.toString().trim()) {
      params.push(`%${search.toString().trim()}%`);
      conditions.push(
        `(full_name ILIKE $${params.length} OR cccd ILIKE $${params.length} OR so_dien_thoai ILIKE $${params.length})`
      );
    }

    if (status && status.toString().trim()) {
      params.push(status.toString().trim());
      conditions.push(`status = $${params.length}`);
    } else if (includeConverted !== '1' && includeConverted !== 'true') {
      conditions.push(`oc.status <> 'Đã nhận việc'`);
    }

    if (docStatus && docStatus.toString().trim()) {
      params.push(docStatus.toString().trim());
      conditions.push(`doc_status = $${params.length}`);
    }

    if (viTri && viTri.toString().trim()) {
      params.push(`%${viTri.toString().trim()}%`);
      conditions.push(`vi_tri_mong_muon ILIKE $${params.length}`);
    }

    if (fromDate && fromDate.toString().trim()) {
      params.push(fromDate.toString().trim());
      conditions.push(`received_date >= $${params.length}::date`);
    }

    if (toDate && toDate.toString().trim()) {
      params.push(toDate.toString().trim());
      conditions.push(`received_date <= $${params.length}::date`);
    }

    if (scheduleFilter === 'due_today') {
      conditions.push(`next_contact_date = CURRENT_DATE AND status <> 'Đã nhận việc'`);
    } else if (scheduleFilter === 'overdue') {
      conditions.push(`next_contact_date < CURRENT_DATE AND status <> 'Đã nhận việc'`);
    } else if (scheduleFilter === 'due_or_overdue') {
      conditions.push(`next_contact_date <= CURRENT_DATE AND status <> 'Đã nhận việc'`);
    } else if (scheduleFilter === 'unscheduled') {
      conditions.push(`next_contact_date IS NULL AND status <> 'Đã nhận việc'`);
    } else if (scheduleFilter === 'upcoming') {
      conditions.push(`next_contact_date > CURRENT_DATE AND status <> 'Đã nhận việc'`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const candidatesRes = await pool.query(
      `SELECT
         oc.id,
         oc.full_name AS "fullName",
         oc.cccd,
         oc.ngay_cap_cccd AS "ngayCapCccd",
         oc.noi_cap_cccd AS "noiCapCccd",
         oc.ngay_sinh AS "ngaySinh",
         oc.gioi_tinh AS "gioiTinh",
         oc.so_dien_thoai AS "soDienThoai",
         oc.email,
         oc.dia_chi_thuong_tru AS "diaChiThuongTru",
         oc.dia_chi_hien_tai AS "diaChiHienTai",
         oc.trinh_do_hoc_van AS "trinhDoHocVan",
         oc.trinh_do_chuyen_mon AS "trinhDoChuyenMon",
         oc.kinh_nghiem_lam_viec AS "kinhNghiemLamViec",
         oc.noi_sinh AS "noiSinh",
         oc.nguyen_quan AS "nguyenQuan",
         oc.dan_toc AS "danToc",
         oc.ton_giao AS "tonGiao",
         oc.tinh_trang_hon_nhan AS "tinhTrangHonNhan",
         oc.so_cmnd_cu AS "soCmndCu",
         oc.photo_url AS "photoUrl",
         oc.vi_tri_mong_muon AS "viTriMongMuon",
         oc.ghi_chu_hr AS "ghiChuHr",
         oc.status,
         TO_CHAR(oc.received_date, 'YYYY-MM-DD') AS "receivedDate",
         TO_CHAR(oc.next_contact_date, 'YYYY-MM-DD') AS "nextContactDate",
         oc.last_called_at AS "lastCalledAt",
         oc.last_call_result AS "lastCallResult",
         oc.last_call_note AS "lastCallNote",
         oc.call_count AS "callCount",
         oc.doc_status AS "docStatus",
         oc.doc_updated_at AS "docUpdatedAt",
         oc.doc_updated_by AS "docUpdatedBy",
         oc.converted_employee_id AS "convertedEmployeeId",
         oc.converted_msnv AS "convertedMsnv",
         oc.converted_at AS "convertedAt",
         oc.converted_by AS "convertedBy",
         oc.extra_data AS "extraData",
         oc.training_plan_id AS "trainingPlanId",
         COALESCE(tp.name, '') AS "trainingPlanName",
         COALESCE(tp.code, '') AS "trainingPlanCode",
         oc.created_by AS "createdBy",
         oc.updated_by AS "updatedBy",
         oc.owner_id AS "ownerId",
         oc.created_at AS "createdAt",
         oc.updated_at AS "updatedAt"
       FROM onboarding_candidates oc
       LEFT JOIN training_plans tp ON tp.id = oc.training_plan_id
       ${whereClause}
       ORDER BY
         CASE
           WHEN oc.next_contact_date IS NOT NULL AND oc.next_contact_date < CURRENT_DATE AND oc.status <> 'Đã nhận việc' THEN 0
           WHEN oc.next_contact_date = CURRENT_DATE AND oc.status <> 'Đã nhận việc' THEN 1
           ELSE 2
         END,
         oc.created_at DESC`,
      params
    );

    const candIds = candidatesRes.rows.map((c) => c.id);
    let docsByCandidate = {};
    if (candIds.length > 0) {
      const docsRes = await pool.query(
        `SELECT id, candidate_id AS "candidateId", doc_type_id AS "docTypeId",
                doc_name AS "docName", is_required AS "isRequired",
                is_submitted AS "isSubmitted", submitted_at AS "submittedAt",
                file_name AS "fileName", file_path AS "filePath",
                file_mime AS "fileMime", file_size AS "fileSize",
                note, updated_by AS "updatedBy", updated_at AS "updatedAt"
         FROM onboarding_candidate_documents
         WHERE candidate_id = ANY($1)
         ORDER BY id ASC`,
        [candIds]
      );
      for (const doc of docsRes.rows) {
        if (!docsByCandidate[doc.candidateId]) docsByCandidate[doc.candidateId] = [];
        docsByCandidate[doc.candidateId].push(doc);
      }
    }

    const candidates = candidatesRes.rows.map((c) => {
      const docs = docsByCandidate[c.id] || [];
      const missingDocs = docs.filter((d) => d.isRequired && !d.isSubmitted).map((d) => d.docName);
      const submittedCount = docs.filter((d) => d.isSubmitted).length;
      return {
        ...c,
        documents: docs,
        missingDocs,
        submittedCount,
        totalDocsCount: docs.length,
      };
    });

    // Thống kê tổng quan (không bị ảnh hưởng bởi filter)
    const statsRes = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status <> 'Đã nhận việc') AS waiting_count,
        COUNT(*) FILTER (WHERE status = 'Đã nhận việc') AS converted_count,
        COUNT(*) FILTER (WHERE next_contact_date = CURRENT_DATE AND status NOT IN ('Đã nhận việc', 'Không còn nhu cầu', 'Không phù hợp')) AS due_today_count,
        COUNT(*) FILTER (WHERE next_contact_date < CURRENT_DATE AND status NOT IN ('Đã nhận việc', 'Không còn nhu cầu', 'Không phù hợp')) AS overdue_count,
        COUNT(*) FILTER (WHERE doc_status = 'Chưa đủ hồ sơ' AND status <> 'Đã nhận việc') AS missing_docs_count,
        COUNT(*) AS total_count
      FROM onboarding_candidates
    `);

    const s = statsRes.rows[0] || {};
    return res.json({
      success: true,
      candidates,
      summary: {
        totalCount: parseInt(s.total_count, 10) || 0,
        waitingCount: parseInt(s.waiting_count, 10) || 0,
        convertedCount: parseInt(s.converted_count, 10) || 0,
        dueTodayCount: parseInt(s.due_today_count, 10) || 0,
        overdueCount: parseInt(s.overdue_count, 10) || 0,
        missingDocsCount: parseInt(s.missing_docs_count, 10) || 0,
      },
    });
  } catch (err) {
    console.error('[Onboarding] Lỗi tải danh sách chờ hội nhập:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 4. CHI TIẾT HỒ SƠ ỨNG VIÊN (BAO GỒM GIẤY TỜ, LỊCH SỬ GỌI, LỊCH SỬ TRẠNG THÁI)
// =============================================================================
router.get('/onboarding/candidates/:id', requirePermission('onboarding.view'), async (req, res) => {
  try {
    const { id } = req.params;
    const candRes = await pool.query(
      `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`,
      [id]
    );
    if (candRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }

    const [docsRes, callsRes, statusLogsRes] = await Promise.all([
      pool.query(
        `SELECT d.id, d.candidate_id AS "candidateId", d.doc_type_id AS "docTypeId",
                d.doc_name AS "docName", d.is_required AS "isRequired",
                d.is_submitted AS "isSubmitted", d.submitted_at AS "submittedAt",
                d.file_name AS "fileName", d.file_path AS "filePath",
                d.file_mime AS "fileMime", d.file_size AS "fileSize",
                d.note, d.updated_by AS "updatedBy", d.updated_at AS "updatedAt"
         FROM onboarding_candidate_documents d
         LEFT JOIN onboarding_document_types t ON t.id = d.doc_type_id
         WHERE d.candidate_id = $1
         ORDER BY COALESCE(t.order_index, 999) ASC, d.doc_name ASC`,
        [id]
      ),
      pool.query(
        `SELECT id, candidate_id AS "candidateId", called_at AS "calledAt",
                caller_name AS "callerName", call_result AS "callResult",
                note, TO_CHAR(next_contact_date, 'YYYY-MM-DD') AS "nextContactDate",
                created_by AS "createdBy", created_at AS "createdAt"
         FROM onboarding_call_logs
         WHERE candidate_id = $1
         ORDER BY called_at DESC, created_at DESC`,
        [id]
      ),
      pool.query(
        `SELECT id, candidate_id AS "candidateId", old_status AS "oldStatus",
                new_status AS "newStatus", changed_by AS "changedBy",
                changed_at AS "changedAt", reason, action_type AS "actionType"
         FROM onboarding_status_logs
         WHERE candidate_id = $1
         ORDER BY changed_at DESC`,
        [id]
      ),
    ]);

    return res.json({
      success: true,
      candidate: candRes.rows[0],
      documents: docsRes.rows,
      callLogs: callsRes.rows,
      statusLogs: statusLogsRes.rows,
    });
  } catch (err) {
    console.error('[Onboarding] Lỗi tải chi tiết ứng viên:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 5. THÊM HỒ SƠ CHỜ HỘI NHẬP MỚI
// =============================================================================
router.post('/onboarding/candidates', requireHrOrAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const body = req.body || {};
    const fullName = cleanVietnameseDiacritics((body.fullName || '').trim()).replace(/\s+/g, ' ');
    const cccd = (body.cccd || '').trim();
    const actorName = getActorName(req, body.createdBy);

    if (!fullName) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập họ và tên ứng viên.' });
    }
    if (!cccd) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập số CCCD.' });
    }

    await client.query('BEGIN');

    // Kiểm tra trùng CCCD trong bảng employees
    const empDup = await client.query(
      `SELECT id, msnv, full_name AS "fullName", department FROM employees WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`,
      [cccd]
    );
    if (empDup.rows.length > 0) {
      await client.query('ROLLBACK');
      const emp = empDup.rows[0];
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_EMPLOYEE_CCCD',
        error: `Số CCCD "${cccd}" đã tồn tại trong hồ sơ nhân viên (${emp.fullName} - MSNV: ${emp.msnv}). Không thể tạo hồ sơ trùng!`,
      });
    }

    // Kiểm tra trùng CCCD trong bảng onboarding_candidates
    const candDup = await client.query(
      `SELECT id, full_name AS "fullName", status FROM onboarding_candidates WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`,
      [cccd]
    );
    if (candDup.rows.length > 0) {
      await client.query('ROLLBACK');
      const dup = candDup.rows[0];
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_ONBOARDING_CCCD',
        error: `Số CCCD "${cccd}" đã tồn tại trong danh sách chờ hội nhập (${dup.fullName} - Trạng thái: ${dup.status}). Không thể tạo hồ sơ trùng!`,
      });
    }

    const candidateId = `onb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const initialStatus = ALLOWED_STATUSES.includes(body.status) ? body.status : 'Mới tiếp nhận';
    const nextContactDate = body.nextContactDate && body.nextContactDate.trim() ? body.nextContactDate.trim() : null;
    const receivedDate = body.receivedDate && body.receivedDate.trim() ? body.receivedDate.trim() : null;

    const trainingPlanId = body.trainingPlanId && body.trainingPlanId.trim() ? body.trainingPlanId.trim() : null;

    await client.query(
      `INSERT INTO onboarding_candidates (
        id, full_name, cccd, ngay_cap_cccd, noi_cap_cccd, ngay_sinh, gioi_tinh,
        so_dien_thoai, email, dia_chi_thuong_tru, dia_chi_hien_tai,
        trinh_do_hoc_van, trinh_do_chuyen_mon, kinh_nghiem_lam_viec,
        noi_sinh, nguyen_quan, dan_toc, ton_giao, tinh_trang_hon_nhan, so_cmnd_cu,
        photo_url, vi_tri_mong_muon, ghi_chu_hr, status, received_date, next_contact_date,
        training_plan_id, created_by, updated_by, owner_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11,
        $12, $13, $14,
        $15, $16, $17, $18, $19, $20,
        $21, $22, $23, $24, COALESCE($25::date, CURRENT_DATE), $26::date,
        $27, $28, $28, $29
      )`,
      [
        candidateId,
        fullName,
        cccd,
        body.ngayCapCccd || '',
        body.noiCapCccd || '',
        body.ngaySinh || '',
        body.gioiTinh || '',
        body.soDienThoai || '',
        body.email || '',
        body.diaChiThuongTru || '',
        body.diaChiHienTai || '',
        body.trinhDoHocVan || '',
        body.trinhDoChuyenMon || '',
        body.kinhNghiemLamViec || '',
        body.noiSinh || '',
        body.nguyenQuan || '',
        body.danToc || 'Kinh',
        body.tonGiao || 'Không',
        body.tinhTrangHonNhan || '',
        body.soCmndCu || '',
        body.photoUrl || '',
        body.viTriMongMuon || '',
        body.ghiChuHr || '',
        initialStatus,
        receivedDate,
        nextContactDate,
        trainingPlanId,
        actorName,
        WORKSPACE_ID,
      ]
    );

    // Khởi tạo danh mục giấy tờ cho ứng viên
    const docTypesRes = await client.query(
      `SELECT id, name, is_required AS "isRequired" FROM onboarding_document_types WHERE is_active = true ORDER BY order_index ASC`
    );
    const submittedMap = new Map();
    if (Array.isArray(body.documents)) {
      for (const d of body.documents) {
        if (d && d.docTypeId) submittedMap.set(d.docTypeId, d);
      }
    }

    for (const dt of docTypesRes.rows) {
      const incoming = submittedMap.get(dt.id);
      const isSubmitted = Boolean(incoming?.isSubmitted);
      const docRowId = `ondoc_${candidateId}_${dt.id}`;
      await client.query(
        `INSERT INTO onboarding_candidate_documents (
          id, candidate_id, doc_type_id, doc_name, is_required, is_submitted,
          submitted_at, note, updated_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          docRowId,
          candidateId,
          dt.id,
          dt.name,
          dt.isRequired,
          isSubmitted,
          isSubmitted ? new Date() : null,
          incoming?.note || '',
          actorName,
        ]
      );
    }

    await recomputeDocStatus(client, candidateId, actorName);

    // Log tạo mới
    await client.query(
      `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
       VALUES ($1, $2, '', $3, $4, $5, 'created')`,
      [
        `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        candidateId,
        initialStatus,
        actorName,
        body.ghiChuHr ? `Tiếp nhận hồ sơ mới: ${body.ghiChuHr}` : 'Tiếp nhận hồ sơ ứng viên chờ hội nhập',
      ]
    );

    await client.query('COMMIT');

    const createdRes = await pool.query(
      `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`,
      [candidateId]
    );

    return res.status(201).json({
      success: true,
      candidate: createdRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        error: 'Số CCCD này đã tồn tại trong danh sách chờ hội nhập (xung đột đồng thời).',
      });
    }
    console.error('[Onboarding] Lỗi tạo hồ sơ ứng viên:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 6. CẬP NHẬT THÔNG TIN ỨNG VIÊN
// =============================================================================
router.put('/onboarding/candidates/:id', requireHrOrAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.updatedBy);

    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT * FROM onboarding_candidates WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    const existing = existingRes.rows[0];

    const fullName = cleanVietnameseDiacritics((body.fullName || existing.full_name).trim()).replace(/\s+/g, ' ');
    const cccd = (body.cccd !== undefined ? body.cccd : existing.cccd).trim();
    if (!fullName || !cccd) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Họ tên và số CCCD không được để trống.' });
    }

    if (cccd.toLowerCase() !== (existing.cccd || '').trim().toLowerCase()) {
      const empDup = await client.query(
        `SELECT id, msnv, full_name AS "fullName" FROM employees WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`,
        [cccd]
      );
      if (empDup.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          error: `Số CCCD "${cccd}" đã thuộc về nhân viên ${empDup.rows[0].fullName} (MSNV: ${empDup.rows[0].msnv}).`,
        });
      }
      const candDup = await client.query(
        `SELECT id, full_name AS "fullName" FROM onboarding_candidates WHERE LOWER(TRIM(cccd)) = LOWER($1) AND id <> $2 LIMIT 1`,
        [cccd, id]
      );
      if (candDup.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          error: `Số CCCD "${cccd}" đã tồn tại trong danh sách chờ hội nhập (${candDup.rows[0].fullName}).`,
        });
      }
    }

    const nextStatus =
      body.status && ALLOWED_STATUSES.includes(body.status) ? body.status : existing.status;
    const nextContactDate =
      body.nextContactDate !== undefined
        ? body.nextContactDate && body.nextContactDate.trim()
          ? body.nextContactDate.trim()
          : null
        : existing.next_contact_date;

    const nextTrainingPlanId =
      body.trainingPlanId !== undefined
        ? body.trainingPlanId && body.trainingPlanId.trim()
          ? body.trainingPlanId.trim()
          : null
        : existing.training_plan_id;

    await client.query(
      `UPDATE onboarding_candidates
       SET full_name = $1,
           cccd = $2,
           ngay_cap_cccd = $3,
           noi_cap_cccd = $4,
           ngay_sinh = $5,
           gioi_tinh = $6,
           so_dien_thoai = $7,
           email = $8,
           dia_chi_thuong_tru = $9,
           dia_chi_hien_tai = $10,
           trinh_do_hoc_van = $11,
           trinh_do_chuyen_mon = $12,
           kinh_nghiem_lam_viec = $13,
           noi_sinh = $14,
           nguyen_quan = $15,
           dan_toc = $16,
           ton_giao = $17,
           tinh_trang_hon_nhan = $18,
           so_cmnd_cu = $19,
           photo_url = $20,
           vi_tri_mong_muon = $21,
           ghi_chu_hr = $22,
           status = $23,
           next_contact_date = $24::date,
           training_plan_id = $25,
           updated_by = $26,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $27`,
      [
        fullName,
        cccd,
        body.ngayCapCccd ?? existing.ngay_cap_cccd,
        body.noiCapCccd ?? existing.noi_cap_cccd,
        body.ngaySinh ?? existing.ngay_sinh,
        body.gioiTinh ?? existing.gioi_tinh,
        body.soDienThoai ?? existing.so_dien_thoai,
        body.email ?? existing.email,
        body.diaChiThuongTru ?? existing.dia_chi_thuong_tru,
        body.diaChiHienTai ?? existing.dia_chi_hien_tai,
        body.trinhDoHocVan ?? existing.trinh_do_hoc_van,
        body.trinhDoChuyenMon ?? existing.trinh_do_chuyen_mon,
        body.kinhNghiemLamViec ?? existing.kinh_nghiem_lam_viec,
        body.noiSinh ?? existing.noi_sinh,
        body.nguyenQuan ?? existing.nguyen_quan,
        body.danToc ?? existing.dan_toc,
        body.tonGiao ?? existing.ton_giao,
        body.tinhTrangHonNhan ?? existing.tinh_trang_hon_nhan,
        body.soCmndCu ?? existing.so_cmnd_cu,
        body.photoUrl ?? existing.photo_url,
        body.viTriMongMuon ?? existing.vi_tri_mong_muon,
        body.ghiChuHr ?? existing.ghi_chu_hr,
        nextStatus,
        nextContactDate,
        nextTrainingPlanId,
        actorName,
        id,
      ]
    );

    if (nextStatus !== existing.status) {
      await client.query(
        `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
         VALUES ($1, $2, $3, $4, $5, $6, 'status_change')`,
        [
          `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          id,
          existing.status,
          nextStatus,
          actorName,
          body.statusReason || 'Cập nhật thông tin hồ sơ',
        ]
      );
    }

    await client.query('COMMIT');

    const updatedRes = await pool.query(
      `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`,
      [id]
    );

    return res.json({ success: true, candidate: updatedRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Onboarding] Lỗi cập nhật ứng viên:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 7. XÓA HỒ SƠ CHỜ HỘI NHẬP
// =============================================================================
router.delete('/onboarding/candidates/:id', requirePermission('onboarding.delete'), async (req, res) => {
  try {
    const { id } = req.params;
    const existingRes = await pool.query(
      `SELECT id, converted_employee_id AS "convertedEmployeeId" FROM onboarding_candidates WHERE id = $1`,
      [id]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    if (existingRes.rows[0].convertedEmployeeId) {
      return res.status(400).json({
        success: false,
        error: 'Hồ sơ này đã được chuyển thành nhân viên chính thức, không thể xóa để đảm bảo lịch sử lưu vết.',
      });
    }

    const docsRes = await pool.query(
      `SELECT file_path AS "filePath" FROM onboarding_candidate_documents WHERE candidate_id = $1`,
      [id]
    );
    for (const d of docsRes.rows) {
      removeOnboardingFile(d.filePath);
    }

    await pool.query(`DELETE FROM onboarding_candidates WHERE id = $1`, [id]);
    return res.json({ success: true });
  } catch (err) {
    console.error('[Onboarding] Lỗi xóa ứng viên:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 8. BỔ SUNG / CẬP NHẬT GIẤY TỜ HỒ SƠ ỨNG VIÊN
// =============================================================================
router.put('/onboarding/candidates/:id/documents', requireHrOrAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.updatedBy);
    const items = Array.isArray(body.documents) ? body.documents : [];

    await client.query('BEGIN');

    const candRes = await client.query(
      `SELECT id, doc_status AS "docStatus" FROM onboarding_candidates WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (candRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }

    for (const item of items) {
      if (!item || !item.docTypeId) continue;

      const existingDocRes = await client.query(
        `SELECT * FROM onboarding_candidate_documents WHERE candidate_id = $1 AND doc_type_id = $2`,
        [id, item.docTypeId]
      );

      let savedFile = null;
      if (item.fileDataBase64) {
        savedFile = saveOnboardingDocFile(
          id,
          item.docTypeId,
          item.fileDataBase64,
          item.fileName,
          item.fileMime
        );
      }

      const isSubmitted = savedFile ? true : Boolean(item.isSubmitted);

      if (existingDocRes.rows.length > 0) {
        const prev = existingDocRes.rows[0];
        if (savedFile && prev.file_path) {
          removeOnboardingFile(prev.file_path);
        }
        if (item.removeFile && prev.file_path) {
          removeOnboardingFile(prev.file_path);
        }

        const nextFileName = item.removeFile
          ? ''
          : savedFile
            ? savedFile.fileName
            : prev.file_name;
        const nextFilePath = item.removeFile
          ? ''
          : savedFile
            ? savedFile.filePath
            : prev.file_path;
        const nextFileMime = item.removeFile
          ? ''
          : savedFile
            ? savedFile.fileMime
            : prev.file_mime;
        const nextFileSize = item.removeFile
          ? 0
          : savedFile
            ? savedFile.fileSize
            : prev.file_size;

        await client.query(
          `UPDATE onboarding_candidate_documents
           SET is_submitted = $1,
               submitted_at = CASE WHEN $1 = true THEN COALESCE(submitted_at, CURRENT_TIMESTAMP) ELSE NULL END,
               file_name = $2,
               file_path = $3,
               file_mime = $4,
               file_size = $5,
               note = $6,
               updated_by = $7,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $8`,
          [
            isSubmitted,
            nextFileName,
            nextFilePath,
            nextFileMime,
            nextFileSize,
            item.note !== undefined ? item.note : prev.note,
            actorName,
            prev.id,
          ]
        );
      } else {
        const dtRes = await client.query(
          `SELECT name, is_required AS "isRequired" FROM onboarding_document_types WHERE id = $1`,
          [item.docTypeId]
        );
        const dt = dtRes.rows[0] || { name: item.docName || item.docTypeId, isRequired: true };
        await client.query(
          `INSERT INTO onboarding_candidate_documents (
            id, candidate_id, doc_type_id, doc_name, is_required, is_submitted,
            submitted_at, file_name, file_path, file_mime, file_size, note, updated_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            `ondoc_${id}_${item.docTypeId}`,
            id,
            item.docTypeId,
            dt.name,
            dt.isRequired,
            isSubmitted,
            isSubmitted ? new Date() : null,
            savedFile ? savedFile.fileName : '',
            savedFile ? savedFile.filePath : '',
            savedFile ? savedFile.fileMime : '',
            savedFile ? savedFile.fileSize : 0,
            item.note || '',
            actorName,
          ]
        );
      }
    }

    const newDocStatus = await recomputeDocStatus(client, id, actorName);

    await client.query(
      `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
       VALUES ($1, $2, $3, $4, $5, $6, 'document_update')`,
      [
        `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        id,
        candRes.rows[0].docStatus || '',
        newDocStatus,
        actorName,
        `Cập nhật giấy tờ hồ sơ (${newDocStatus})`,
      ]
    );

    await client.query('COMMIT');

    const docsRes = await pool.query(
      `SELECT d.id, d.candidate_id AS "candidateId", d.doc_type_id AS "docTypeId",
              d.doc_name AS "docName", d.is_required AS "isRequired",
              d.is_submitted AS "isSubmitted", d.submitted_at AS "submittedAt",
              d.file_name AS "fileName", d.file_path AS "filePath",
              d.file_mime AS "fileMime", d.file_size AS "fileSize",
              d.note, d.updated_by AS "updatedBy", d.updated_at AS "updatedAt"
       FROM onboarding_candidate_documents d
       LEFT JOIN onboarding_document_types t ON t.id = d.doc_type_id
       WHERE d.candidate_id = $1
       ORDER BY COALESCE(t.order_index, 999) ASC, d.doc_name ASC`,
      [id]
    );

    return res.json({
      success: true,
      docStatus: newDocStatus,
      documents: docsRes.rows,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Onboarding] Lỗi cập nhật giấy tờ:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// Tải / xem file giấy tờ đã upload
router.get('/onboarding/documents/:docId/file', async (req, res) => {
  try {
    const { docId } = req.params;
    const docRes = await pool.query(
      `SELECT file_name, file_path, file_mime FROM onboarding_candidate_documents WHERE id = $1`,
      [docId]
    );
    if (docRes.rows.length === 0 || !docRes.rows[0].file_path) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy file đính kèm.' });
    }
    const row = docRes.rows[0];
    const fullPath = path.resolve(UPLOAD_ROOT, row.file_path);
    if (!fullPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, error: 'File không tồn tại trên hệ thống.' });
    }
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', row.file_mime || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(row.file_name || 'document')}`
    );
    return res.sendFile(fullPath);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 9. GHI NHẬN LỊCH SỬ CUỘC GỌI (NÚT CHECK ĐÃ GỌI - APPEND-ONLY)
// =============================================================================
router.post('/onboarding/candidates/:id/call-logs', requireHrOrAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const callerName = getActorName(req, body.callerName);
    const callResult = (body.callResult || '').trim();
    const note = (body.note || '').trim();
    const calledAt = body.calledAt ? new Date(body.calledAt) : new Date();
    const nextContactDate =
      body.nextContactDate && body.nextContactDate.trim() ? body.nextContactDate.trim() : null;
    const newStatus =
      body.newStatus && ALLOWED_STATUSES.includes(body.newStatus) ? body.newStatus : null;

    if (!callResult || !ALLOWED_CALL_RESULTS.includes(callResult)) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng chọn kết quả cuộc gọi hợp lệ.',
      });
    }

    await client.query('BEGIN');

    const candRes = await client.query(
      `SELECT id, status FROM onboarding_candidates WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (candRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    const currentStatus = candRes.rows[0].status;

    const callLogId = `ocall_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await client.query(
      `INSERT INTO onboarding_call_logs (
        id, candidate_id, called_at, caller_name, call_result, note, next_contact_date, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)`,
      [callLogId, id, calledAt, callerName, callResult, note, nextContactDate, callerName]
    );

    const statusToSave = newStatus || currentStatus;
    const shouldUpdateNextContact = body.updateNextContactDate !== false;

    await client.query(
      `UPDATE onboarding_candidates
       SET last_called_at = $1,
           last_call_result = $2,
           last_call_note = $3,
           call_count = COALESCE(call_count, 0) + 1,
           next_contact_date = CASE WHEN $4 THEN $5::date ELSE next_contact_date END,
           status = $6,
           updated_by = $7,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8`,
      [
        calledAt,
        callResult,
        note,
        shouldUpdateNextContact,
        nextContactDate,
        statusToSave,
        callerName,
        id,
      ]
    );

    if (newStatus && newStatus !== currentStatus) {
      await client.query(
        `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
         VALUES ($1, $2, $3, $4, $5, $6, 'status_change')`,
        [
          `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          id,
          currentStatus,
          newStatus,
          callerName,
          `Sau cuộc gọi (${callResult})${note ? ': ' + note : ''}`,
        ]
      );
    }

    await client.query('COMMIT');

    const [updatedCand, callLogsRes] = await Promise.all([
      pool.query(`SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`, [id]),
      pool.query(
        `SELECT id, candidate_id AS "candidateId", called_at AS "calledAt",
                caller_name AS "callerName", call_result AS "callResult",
                note, TO_CHAR(next_contact_date, 'YYYY-MM-DD') AS "nextContactDate",
                created_by AS "createdBy", created_at AS "createdAt"
         FROM onboarding_call_logs
         WHERE candidate_id = $1
         ORDER BY called_at DESC, created_at DESC`,
        [id]
      ),
    ]);

    return res.status(201).json({
      success: true,
      candidate: updatedCand.rows[0],
      callLogs: callLogsRes.rows,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Onboarding] Lỗi lưu lịch sử cuộc gọi:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 10. ĐẶT LỊCH LIÊN HỆ TIẾP THEO
// =============================================================================
router.put('/onboarding/candidates/:id/schedule', requireHrOrAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.updatedBy);
    const nextContactDate =
      body.nextContactDate && body.nextContactDate.trim() ? body.nextContactDate.trim() : null;

    const result = await pool.query(
      `UPDATE onboarding_candidates
       SET next_contact_date = $1::date,
           updated_by = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING ${CANDIDATE_SELECT_FIELDS}`,
      [nextContactDate, actorName, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    return res.json({ success: true, candidate: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 11. CẬP NHẬT TRẠNG THÁI ỨNG VIÊN (CÓ LƯU LỊCH SỬ)
// =============================================================================
router.put('/onboarding/candidates/:id/status', requireHrOrAdmin, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const newStatus = (body.status || '').trim();
    const reason = (body.reason || '').trim();
    const actorName = getActorName(req, body.changedBy);

    if (!ALLOWED_STATUSES.includes(newStatus)) {
      return res.status(400).json({ success: false, error: 'Trạng thái không hợp lệ.' });
    }
    if (newStatus === 'Đã nhận việc') {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng sử dụng chức năng "TIẾP NHẬN NHÂN SỰ" để chuyển ứng viên thành nhân viên chính thức.',
      });
    }

    await client.query('BEGIN');

    const candRes = await client.query(
      `SELECT id, status, converted_employee_id AS "convertedEmployeeId" FROM onboarding_candidates WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (candRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    const existing = candRes.rows[0];
    if (existing.convertedEmployeeId) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: 'Ứng viên đã chuyển thành nhân viên chính thức, không thể thay đổi trạng thái.',
      });
    }

    await client.query(
      `UPDATE onboarding_candidates
       SET status = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [newStatus, actorName, id]
    );

    if (newStatus !== existing.status) {
      await client.query(
        `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
         VALUES ($1, $2, $3, $4, $5, $6, 'status_change')`,
        [
          `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          id,
          existing.status,
          newStatus,
          actorName,
          reason || 'Cập nhật trạng thái ứng viên',
        ]
      );
    }

    await client.query('COMMIT');

    const updatedRes = await pool.query(
      `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`,
      [id]
    );
    return res.json({ success: true, candidate: updatedRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 12. GỢI Ý MÃ NHÂN VIÊN TIẾP THEO & KIỂM TRA BIÊN CHẾ PHÒNG BAN
// =============================================================================
router.get('/onboarding/next-msnv', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT MAX(CAST(msnv AS BIGINT)) AS max_msnv
      FROM employees
      WHERE msnv ~ '^[0-9]{4,6}$'
    `);
    const maxVal = parseInt(r.rows[0]?.max_msnv, 10);
    const nextNum = Number.isFinite(maxVal) && maxVal > 0 ? maxVal + 1 : 91001;
    return res.json({ success: true, nextMsnv: String(nextNum) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/onboarding/headcount-summary', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT
        COALESCE(NULLIF(phong_ban, ''), department) AS department,
        COUNT(*) FILTER (WHERE COALESCE(tinh_trang, 'LV') <> 'Đã nghỉ việc') AS "activeCount"
      FROM employees
      GROUP BY COALESCE(NULLIF(phong_ban, ''), department)
      ORDER BY "activeCount" DESC
    `);
    return res.json({ success: true, headcount: r.rows });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 13. TIẾP NHẬN NHÂN SỰ: CHUYỂN ỨNG VIÊN THÀNH NHÂN VIÊN CHÍNH THỨC (TRANSACTION)
// =============================================================================
router.post('/onboarding/candidates/:id/convert', requirePermission('onboarding.manage'), async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.convertedBy);

    const msnv = (body.msnv || '').trim();
    const department = (body.department || body.phongBanCon || body.phongBan || '').trim();
    const phongBan = (body.phongBan || department).trim();
    const phongBanCon = (body.phongBanCon || body.boPhan || department).trim();
    const chucVu = (body.chucVu || '').trim();
    const congViec = (body.congViec || '').trim();
    const joinDate = (body.joinDate || body.ngayVao || '').trim();

    if (!msnv) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập Mã nhân viên (MSNV).' });
    }
    if (!phongBan || !department) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn Phòng ban / Bộ phận chính thức.' });
    }
    if (!chucVu || !congViec) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn Chức danh và Vị trí công việc thực tế.' });
    }
    if (!joinDate) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn Ngày bắt đầu làm việc.' });
    }

    await client.query('BEGIN');

    // Khóa bản ghi ứng viên để tránh chuyển đổi đồng thời
    const candRes = await client.query(
      `SELECT * FROM onboarding_candidates WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (candRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy hồ sơ ứng viên.' });
    }
    const cand = candRes.rows[0];

    if (cand.converted_employee_id || cand.status === 'Đã nhận việc') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        error: `Ứng viên này đã được tiếp nhận thành nhân viên (MSNV: ${cand.converted_msnv || 'N/A'}). Không thể tạo hồ sơ trùng lặp!`,
      });
    }

    // Kiểm tra trùng MSNV
    const msnvDup = await client.query(
      `SELECT id, full_name AS "fullName" FROM employees WHERE LOWER(TRIM(msnv)) = LOWER($1) LIMIT 1`,
      [msnv]
    );
    if (msnvDup.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        error: `Mã nhân viên (MSNV) "${msnv}" đã được sử dụng cho ${msnvDup.rows[0].fullName}. Vui lòng chọn MSNV khác.`,
      });
    }

    // Kiểm tra trùng CCCD trong bảng employees
    if (cand.cccd && cand.cccd.trim()) {
      const cccdDup = await client.query(
        `SELECT id, msnv, full_name AS "fullName" FROM employees WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`,
        [cand.cccd.trim()]
      );
      if (cccdDup.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          error: `Số CCCD "${cand.cccd}" đã tồn tại trong danh sách nhân viên (${cccdDup.rows[0].fullName} - MSNV: ${cccdDup.rows[0].msnv}).`,
        });
      }
    }

    // Lấy toàn bộ giấy tờ đã nộp của ứng viên để kế thừa vào extra_data
    const docsRes = await client.query(
      `SELECT id, doc_type_id AS "docTypeId", doc_name AS "docName",
              is_submitted AS "isSubmitted", submitted_at AS "submittedAt",
              file_name AS "fileName", file_path AS "filePath", note
       FROM onboarding_candidate_documents
       WHERE candidate_id = $1`,
      [id]
    );

    const { ho, ten, fullName } = splitFullName(cand.full_name);
    const empId = `emp_${msnv}_${Date.now()}`;
    const extraData = {
      ...(cand.extra_data || {}),
      email: cand.email || '',
      diaChiHienTai: cand.dia_chi_hien_tai || '',
      kinhNghiemLamViec: cand.kinh_nghiem_lam_viec || '',
      viTriMongMuonBanDau: cand.vi_tri_mong_muon || '',
      onboardingCandidateId: cand.id,
      onboardingConvertedAt: new Date().toISOString(),
      onboardingConvertedBy: actorName,
      onboardingDocuments: docsRes.rows,
    };

    const loaiHd = (body.loaiHd || 'HĐXĐTH').trim();
    const defaultSoHd = (() => {
      const clean = String(msnv || '').trim();
      if (!clean) return '';
      return clean.length >= 4 ? clean.slice(-4) : clean.padStart(4, '0');
    })();
    const contractTypeNames = {
      'HĐTV': 'Hợp đồng thử việc',
      'HĐĐT': 'Hợp đồng đào tạo',
      'HĐXĐTH': 'HĐLĐ xác định thời hạn',
      'HĐKXĐ': 'HĐLĐ không xác định thời hạn',
    };
    const contractTypeName = contractTypeNames[loaiHd] || 'Hợp đồng lao động';

    const empInsertRes = await client.query(
      `INSERT INTO employees (
        id, msnv, full_name, department, join_date, photo_url, print_count, last_printed_at, owner_id,
        don_vi, tinh_trang, khoi, ky_hieu_pb, phong_ban, phong_ban_con, bo_phan,
        ho, ten, cong_viec, chuc_vu, ngay_vao, tu_ngay, ngay_sinh, noi_sinh, nguyen_quan,
        gioi_tinh, dan_toc, ton_giao, dia_chi_thuong_tru,
        cccd, ngay_cap_cccd, noi_cap_cccd, so_cmnd_cu,
        trinh_do_van_hoa, trinh_do_chuyen_mon, so_dien_thoai, tinh_trang_hon_nhan,
        loai_hd, so_hd, trang_thai_hop_dong, division_id, department_id, sub_department_id, extra_data
      ) VALUES (
        $1, $2, $3, $4, $5, $6, 1, $5, $7,
        $8, $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $5, $5, $19, $20, $21,
        $22, $23, $24, $25,
        $26, $27, $28, $29,
        $30, $31, $32, $33,
        $34, $35, 'Hiệu lực', $36, $37, $38, $39
      )
      RETURNING id, msnv, full_name AS "fullName", department, join_date AS "joinDate"`,
      [
        empId,
        msnv,
        fullName,
        department,
        joinDate,
        cand.photo_url || '',
        WORKSPACE_ID,
        body.donVi || 'XMAY 03',
        body.tinhTrang || 'LV',
        body.khoi || '',
        body.kyHieuPb || '',
        phongBan,
        phongBanCon,
        phongBanCon,
        ho,
        ten,
        congViec,
        chucVu,
        cand.ngay_sinh || '',
        cand.noi_sinh || '',
        cand.nguyen_quan || '',
        cand.gioi_tinh || '',
        cand.dan_toc || 'Kinh',
        cand.ton_giao || 'Không',
        cand.dia_chi_thuong_tru || '',
        cand.cccd || '',
        cand.ngay_cap_cccd || '',
        cand.noi_cap_cccd || '',
        cand.so_cmnd_cu || '',
        cand.trinh_do_hoc_van || '',
        cand.trinh_do_chuyen_mon || '',
        cand.so_dien_thoai || '',
        cand.tinh_trang_hon_nhan || '',
        loaiHd,
        defaultSoHd,
        body.divisionId || '',
        body.departmentId || '',
        body.subDepartmentId || '',
        JSON.stringify(extraData),
      ]
    );

    const newEmployee = empInsertRes.rows[0];

    // Tự động tạo bản ghi hợp đồng ban đầu trong bảng contracts để hiển thị ngay ở phân hệ HĐTV / HĐĐT / Hợp đồng
    const contractId = `ctr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await client.query(
      `INSERT INTO contracts (
        id, employee_id, msnv, full_name, contract_number, contract_type, contract_type_name,
        duration, start_date, end_date, status, note, department, position, owner_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, '', $8, '', 'Hiệu lực', $9, $10, $11, $12)`,
      [
        contractId,
        newEmployee.id,
        msnv,
        fullName,
        defaultSoHd,
        loaiHd,
        contractTypeName,
        joinDate,
        `Hợp đồng khởi tạo khi tiếp nhận nhân sự từ Hội nhập`,
        department,
        chucVu,
        WORKSPACE_ID,
      ]
    );

    await client.query(
      `UPDATE onboarding_candidates
       SET status = 'Đã nhận việc',
           converted_employee_id = $1,
           converted_msnv = $2,
           converted_at = CURRENT_TIMESTAMP,
           converted_by = $3,
           updated_by = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [newEmployee.id, msnv, actorName, id]
    );

    await client.query(
      `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
       VALUES ($1, $2, $3, 'Đã nhận việc', $4, $5, 'converted')`,
      [
        `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        id,
        cand.status,
        actorName,
        `Tiếp nhận nhân sự chính thức: MSNV ${msnv} - ${phongBan} - ${chucVu} (${congViec}) - Ngày nhận việc: ${joinDate}`,
      ]
    );

    await client.query('COMMIT');

    const updatedCandRes = await pool.query(
      `SELECT ${CANDIDATE_SELECT_FIELDS} FROM onboarding_candidates WHERE id = $1`,
      [id]
    );

    return res.status(201).json({
      success: true,
      candidate: updatedCandRes.rows[0],
      employee: newEmployee,
      message: `Đã tiếp nhận ${fullName} thành nhân viên chính thức với MSNV ${msnv}.`,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Onboarding] Lỗi chuyển đổi ứng viên thành nhân viên:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

export default router;
