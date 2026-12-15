import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pool } from './db.js';
import { hasPermission, requirePermission } from './rbacMiddleware.js';

const router = express.Router();
const WORKSPACE_ID = 'workspace_vietsun_dong_nai_v1';

// Thư mục lưu file đính kèm quyết định trên server
const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'decisions');
if (!fs.existsSync(UPLOAD_ROOT)) {
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream',
]);
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15MB

const VALID_MOVEMENT_TYPES = new Set(['thuyen_chuyen', 'bo_nhiem', 'mien_nhiem', 'dieu_dong']);

// =============================================================================
// PHÂN QUYỀN (Kiểm tra theo RBAC)
// =============================================================================
function requireCreateEditPermission(req, res, next) {
  if (!hasPermission(req.user, ['appointment.create', 'appointment.update'])) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền thêm hoặc chỉnh sửa biến động nhân sự.',
    });
  }
  next();
}

function requireApprovePermission(req, res, next) {
  if (!hasPermission(req.user, 'appointment.approve')) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền phê duyệt hoặc hủy quyết định biến động nhân sự.',
    });
  }
  next();
}

function requireDeletePermission(req, res, next) {
  if (!hasPermission(req.user, 'appointment.delete')) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền xóa quyết định biến động nhân sự.',
    });
  }
  next();
}

function getUserRole(req) {
  return req.user?.username || req.user?.roles?.[0]?.code || 'admin';
}

async function validateMovementOrgAndPosition(client, {
  decisionType,
  positionTitle,
  jobTitle,
  divisionId,
  divisionName,
  departmentId,
  departmentName,
  subDepartmentId,
  subDepartmentName,
}) {
  const cleanPos = String(positionTitle || '').trim();
  const cleanJob = String(jobTitle || '').trim();
  const cleanDivId = String(divisionId || '').trim();
  const cleanDivName = String(divisionName || '').trim();
  const cleanDeptId = String(departmentId || '').trim();
  const cleanDeptName = String(departmentName || '').trim();
  const cleanSubId = String(subDepartmentId || '').trim();
  const cleanSubName = String(subDepartmentName || '').trim();

  if (decisionType === 'mien_nhiem') {
    if (!cleanPos) {
      return 'Vui lòng nhập chức vụ bị miễn nhiệm.';
    }
    return null;
  }

  // Với Bổ nhiệm, Thuyên chuyển, Điều động: khi chọn/cập nhật chức vụ mới phải có đủ 3 cấp + Công việc + Chức vụ
  const isAppointingOrSettingPosition = decisionType === 'bo_nhiem' || Boolean(cleanPos) || Boolean(cleanJob);
  if (isAppointingOrSettingPosition) {
    if (!cleanPos) {
      return decisionType === 'bo_nhiem'
        ? 'Vui lòng nhập chức vụ được bổ nhiệm.'
        : 'Vui lòng nhập chức vụ mới.';
    }
    if (!cleanJob) {
      return 'Vui lòng nhập công việc mới (đủ Công việc và Chức vụ).';
    }
    if (!cleanDivId && !cleanDivName) {
      return 'Vui lòng chọn đầy đủ Cấp 1 (Khối).';
    }
    if (!cleanDeptId && !cleanDeptName) {
      return 'Vui lòng chọn đầy đủ Cấp 2 (Phòng ban).';
    }
    let hasSubDepts = true;
    if (cleanDeptId) {
      const subCnt = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM sub_departments WHERE department_id = $1`,
        [cleanDeptId]
      );
      hasSubDepts = (subCnt.rows[0]?.cnt || 0) > 0;
    }
    if (hasSubDepts && !cleanSubId && !cleanSubName) {
      return 'Vui lòng chọn đầy đủ Cấp 3 (Phòng ban con / Bộ phận con).';
    }
  }
  return null;
}

// =============================================================================
// TIỆN ÍCH NGÀY THÁNG, LOG & LƯU FILE AN TOÀN
// =============================================================================
function normalizeIsoDate(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ddmmyyyy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function saveBase64Attachment(base64Data, originalName, mimeType) {
  if (!base64Data || !originalName) return null;

  const cleanName = path.basename(String(originalName).trim()).replace(/[^\w.\-\u00C0-\u1EF9\s]/g, '_');
  const ext = path.extname(cleanName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Chỉ hỗ trợ tải lên file quyết định định dạng PDF hoặc Word (.pdf, .doc, .docx).');
  }

  const normalizedMime = (mimeType || '').toLowerCase();
  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Định dạng MIME của file đính kèm không hợp lệ.');
  }

  const base64Clean = String(base64Data).includes(',')
    ? String(base64Data).split(',')[1]
    : String(base64Data);
  const buffer = Buffer.from(base64Clean, 'base64');

  if (!buffer.length) {
    throw new Error('File đính kèm trống hoặc không hợp lệ.');
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new Error('Dung lượng file đính kèm vượt quá giới hạn 15MB.');
  }

  const uniqueName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.resolve(UPLOAD_ROOT, uniqueName);
  if (!fullPath.startsWith(UPLOAD_ROOT)) {
    throw new Error('Đường dẫn lưu file không hợp lệ.');
  }

  fs.writeFileSync(fullPath, buffer);
  return {
    attachmentName: cleanName,
    attachmentPath: uniqueName,
    attachmentMime:
      normalizedMime && normalizedMime !== 'application/octet-stream'
        ? normalizedMime
        : ext === '.pdf'
          ? 'application/pdf'
          : ext === '.docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/msword',
    attachmentSize: buffer.length,
  };
}

function removeAttachmentFile(relativePath) {
  if (!relativePath) return;
  try {
    const safeBase = path.basename(relativePath);
    const fullPath = path.resolve(UPLOAD_ROOT, safeBase);
    if (fullPath.startsWith(UPLOAD_ROOT) && fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch (err) {
    console.warn('[Movements] Không thể xóa file đính kèm cũ:', err.message);
  }
}

async function writeMovementLog(client, { movementId, employeeId, action, actorRole, note = '', oldStatus = '', newStatus = '' }) {
  await client.query(
    `INSERT INTO personnel_movement_logs (id, movement_id, employee_id, action, actor_role, note, old_status, new_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      `mlog_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      movementId,
      employeeId,
      action,
      actorRole || 'admin',
      note,
      oldStatus,
      newStatus,
    ]
  );
}

// =============================================================================
// ĐỒNG BỘ BIẾN ĐỘNG ĐÃ PHÊ DUYỆT & ĐẾN NGÀY HIỆU LỰC (CHẠY TRONG TRANSACTION)
// =============================================================================
async function applyMovementToEmployee(client, decisionRow, actorRole = 'system') {
  const empId = decisionRow.employee_id;
  const effDate = decisionRow.effective_date;
  const type = decisionRow.decision_type;

  // Lấy dữ liệu hiện tại của nhân viên để bảo toàn thông tin khi một phần không thay đổi
  const empRes = await client.query(
    `SELECT id, msnv, full_name, department, don_vi, khoi, ky_hieu_pb, phong_ban, phong_ban_con, bo_phan,
            chuc_vu, cong_viec, division_id, department_id, sub_department_id
     FROM employees WHERE id = $1`,
    [empId]
  );
  if (empRes.rowCount === 0) return;
  const emp = empRes.rows[0];

  const currentPos = decisionRow.previous_position || emp.chuc_vu || emp.cong_viec || '';
  const currentJob = decisionRow.previous_job_title || emp.cong_viec || emp.chuc_vu || '';
  const currentDiv = decisionRow.previous_division_name || emp.khoi || '';
  const currentDept = decisionRow.previous_department || emp.phong_ban || emp.department || '';
  const currentSubDept = decisionRow.previous_sub_department || emp.phong_ban_con || emp.bo_phan || emp.department || '';
  const currentBranch = decisionRow.previous_branch || emp.don_vi || '';

  if (type === 'bo_nhiem' || type === 'thuyen_chuyen' || type === 'dieu_dong') {
    const nextPos = (decisionRow.position_title || '').trim() || currentPos;
    const nextJob = (decisionRow.job_title || '').trim() || currentJob || nextPos;
    const nextDept = (decisionRow.department_name || '').trim() || currentDept;
    const nextBranch = (decisionRow.new_branch || '').trim() || currentBranch;
    const nextDivName = (decisionRow.division_name || '').trim() || currentDiv;
    const nextSubDeptName = (decisionRow.new_sub_department || decisionRow.sub_department_name || '').trim() || currentSubDept;

    let nextDeptCode = '';
    if (decisionRow.department_id) {
      const dCodeRes = await client.query(`SELECT code FROM departments WHERE id = $1 LIMIT 1`, [decisionRow.department_id]);
      nextDeptCode = dCodeRes.rows[0]?.code || '';
    } else if (nextDept) {
      const dCodeRes = await client.query(
        `SELECT code FROM departments WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1`,
        [nextDept]
      );
      nextDeptCode = dCodeRes.rows[0]?.code || '';
    }

    // 1. Kết thúc bản ghi lịch sử hiện tại (không làm mất lịch sử cũ)
    await client.query(
      `UPDATE employee_position_histories
       SET is_current = false,
           status = 'replaced',
           end_date = COALESCE(end_date, $2::date),
           updated_at = CURRENT_TIMESTAMP
       WHERE employee_id = $1
         AND is_current = true
         AND (appointment_decision_id IS NULL OR appointment_decision_id <> $3)`,
      [empId, effDate, decisionRow.id]
    );

    // 2. Tạo hoặc cập nhật bản ghi lịch sử mới
    const histRes = await client.query(
      `UPDATE employee_position_histories
       SET is_current = true,
           status = 'active',
           movement_type = $2,
           position_title = $3,
           job_title = $18,
           previous_position = $4,
           previous_job_title = $19,
           previous_division_name = $20,
           previous_department = $5,
           previous_branch = $6,
           new_branch = $7,
           division_name = $8,
           department_name = $9,
           sub_department_name = $10,
           appointment_number = $11,
           decision_number = $11,
           approver_name = $12,
           reason = $13,
           decision_status = 'executed',
           start_date = $14::date,
           term_end_date = $15::date,
           dispatch_end_date = $16::date,
           duration_text = $17,
           end_date = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE appointment_decision_id = $1
       RETURNING id`,
      [
        decisionRow.id,
        type,
        nextPos,
        currentPos,
        currentDept,
        currentBranch,
        nextBranch,
        nextDivName,
        nextDept,
        nextSubDeptName,
        decisionRow.decision_number || '',
        decisionRow.approver_name || decisionRow.signer_name || '',
        decisionRow.reason || '',
        effDate,
        decisionRow.end_date || null,
        decisionRow.dispatch_end_date || null,
        decisionRow.duration_text || '',
        nextJob,
        currentJob,
        currentDiv,
      ]
    );

    if (histRes.rowCount === 0) {
      await client.query(
        `INSERT INTO employee_position_histories (
           id, employee_id, msnv, full_name, movement_type,
           position_title, job_title, previous_position, previous_job_title, previous_division_name,
           previous_department, previous_branch, new_branch,
           division_name, department_name, sub_department_name,
           appointment_decision_id, appointment_number, decision_number,
           approver_name, reason, decision_status,
           start_date, term_end_date, dispatch_end_date, duration_text,
           is_current, status, note, owner_id
         ) VALUES (
           $1,$2,$3,$4,$5,
           $6,$24,$7,$25,$26,
           $8,$9,$10,
           $11,$12,$13,
           $14,$15,$15,
           $16,$17,'executed',
           $18::date,$19::date,$20::date,$21,
           true,'active',$22,$23
         )`,
        [
          `pos_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          empId,
          emp.msnv || decisionRow.msnv || '',
          emp.full_name || decisionRow.full_name || '',
          type,
          nextPos,
          currentPos,
          currentDept,
          currentBranch,
          nextBranch,
          nextDivName,
          nextDept,
          nextSubDeptName,
          decisionRow.id,
          decisionRow.decision_number || '',
          decisionRow.approver_name || decisionRow.signer_name || '',
          decisionRow.reason || '',
          effDate,
          decisionRow.end_date || null,
          decisionRow.dispatch_end_date || null,
          decisionRow.duration_text || '',
          decisionRow.notes || '',
          decisionRow.owner_id || WORKSPACE_ID,
          nextJob,
          currentJob,
          currentDiv,
        ]
      );
    }

    // 3. Tự động cập nhật hồ sơ nhân viên (chức vụ, công việc, 3 cấp đơn vị, chi nhánh)
    await client.query(
      `UPDATE employees
       SET chuc_vu = $2,
           cong_viec = $3,
           don_vi = CASE WHEN $4 <> '' THEN $4 ELSE don_vi END,
           khoi = CASE WHEN $5 <> '' THEN $5 ELSE khoi END,
           phong_ban = CASE WHEN $6 <> '' THEN $6 ELSE phong_ban END,
           ky_hieu_pb = CASE WHEN $7 <> '' THEN $7 ELSE ky_hieu_pb END,
           phong_ban_con = CASE WHEN $8 <> '' THEN $8 ELSE phong_ban_con END,
           bo_phan = CASE WHEN $8 <> '' THEN $8 ELSE bo_phan END,
           department = CASE WHEN $8 <> '' THEN $8 WHEN $6 <> '' THEN $6 ELSE department END,
           division_id = CASE WHEN $9 <> '' THEN $9 ELSE division_id END,
           department_id = CASE WHEN $10 <> '' THEN $10 ELSE department_id END,
           sub_department_id = CASE WHEN $11 <> '' THEN $11 ELSE sub_department_id END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [
        empId,
        nextPos,
        nextJob,
        (decisionRow.new_branch || '').trim(),
        (decisionRow.division_name || '').trim(),
        (decisionRow.department_name || '').trim(),
        nextDeptCode,
        (decisionRow.new_sub_department || decisionRow.sub_department_name || '').trim(),
        decisionRow.division_id || '',
        decisionRow.department_id || '',
        decisionRow.sub_department_id || '',
      ]
    );
  } else if (type === 'mien_nhiem') {
    const dismissedPos = (decisionRow.position_title || '').trim() || currentPos;
    const nextJobAfterDismiss = (decisionRow.job_title || '').trim();
    const activeHist = await client.query(
      `SELECT id
       FROM employee_position_histories
       WHERE employee_id = $1 AND is_current = true
       ORDER BY start_date DESC, created_at DESC
       LIMIT 1`,
      [empId]
    );

    if (activeHist.rowCount > 0) {
      await client.query(
        `UPDATE employee_position_histories
         SET is_current = false,
             status = 'dismissed',
             end_date = $2::date,
             dismissal_decision_id = $3,
             dismissal_number = $4,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [activeHist.rows[0].id, effDate, decisionRow.id, decisionRow.decision_number || '']
      );
    }

    // Ghi nhận dòng lịch sử miễn nhiệm để Timeline hiển thị đầy đủ
    await client.query(
      `INSERT INTO employee_position_histories (
         id, employee_id, msnv, full_name, movement_type,
         position_title, job_title, previous_position, previous_job_title, previous_division_name,
         previous_department, previous_branch, new_branch,
         division_name, department_name, sub_department_name,
         dismissal_decision_id, dismissal_number, decision_number,
         approver_name, reason, decision_status,
         start_date, end_date, is_current, status, note, owner_id
       ) VALUES (
         $1,$2,$3,$4,'mien_nhiem',
         $5,$19,$6,$20,$21,
         $7,$8,$8,
         $9,$10,$11,
         $12,$13,$13,
         $14,$15,'executed',
         $16::date,$16::date,false,'dismissed',$17,$18
       )`,
      [
        `pos_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        empId,
        emp.msnv || decisionRow.msnv || '',
        emp.full_name || decisionRow.full_name || '',
        dismissedPos,
        dismissedPos,
        currentDept,
        currentBranch,
        decisionRow.division_name || emp.khoi || '',
        decisionRow.department_name || currentDept,
        decisionRow.sub_department_name || currentSubDept,
        decisionRow.id,
        decisionRow.decision_number || '',
        decisionRow.approver_name || decisionRow.signer_name || '',
        decisionRow.reason || '',
        effDate,
        decisionRow.notes || '',
        decisionRow.owner_id || WORKSPACE_ID,
        nextJobAfterDismiss,
        currentJob,
        currentDiv,
      ]
    );

    // Xóa chức vụ quản lý / chức vụ bị miễn nhiệm trên hồ sơ nhân viên
    await client.query(
      `UPDATE employees
       SET chuc_vu = '',
           cong_viec = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [empId, nextJobAfterDismiss]
    );
  }

  // Đánh dấu quyết định đã thực hiện
  await client.query(
    `UPDATE appointment_decisions
     SET applied_to_employee = true,
         status = 'executed',
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [decisionRow.id]
  );

  await writeMovementLog(client, {
    movementId: decisionRow.id,
    employeeId: empId,
    action: 'EXECUTE',
    actorRole,
    note: `Đã thực hiện biến động (${type}) và cập nhật hồ sơ nhân viên.`,
    oldStatus: decisionRow.status,
    newStatus: 'executed',
  });
}

export async function syncDueAppointmentDecisions(externalClient = null) {
  const client = externalClient || (await pool.connect());
  const manageTx = !externalClient;
  try {
    if (manageTx) await client.query('BEGIN');

    // Chỉ thực hiện các quyết định ĐÃ PHÊ DUYỆT ('approved') và đến ngày hiệu lực
    // Tuyệt đối không thực hiện các quyết định ở trạng thái 'draft' hoặc 'pending_approval'
    const dueRes = await client.query(
      `SELECT *
       FROM appointment_decisions
       WHERE applied_to_employee = false
         AND status = 'approved'
         AND effective_date <= CURRENT_DATE
       ORDER BY effective_date ASC, created_at ASC`
    );

    for (const row of dueRes.rows) {
      await applyMovementToEmployee(client, row, 'system_auto');
    }

    if (manageTx) await client.query('COMMIT');
  } catch (err) {
    if (manageTx) {
      try {
        await client.query('ROLLBACK');
      } catch {}
    }
    console.error('[Movements] Lỗi đồng bộ biến động đến hạn hiệu lực:', err);
  } finally {
    if (manageTx) client.release();
  }
}

function mapDecisionRow(r) {
  const dispatchEnd = r.dispatch_end_date ? new Date(r.dispatch_end_date).toISOString().slice(0, 10) : '';
  const isDispatchExpired =
    r.decision_type === 'dieu_dong' &&
    r.status === 'executed' &&
    Boolean(dispatchEnd) &&
    dispatchEnd < todayIsoDate();

  return {
    id: r.id,
    decisionType: r.decision_type,
    employeeId: r.employee_id,
    msnv: r.msnv,
    fullName: r.full_name,
    positionTitle: r.position_title || '',
    jobTitle: r.job_title || '',
    divisionId: r.division_id || '',
    divisionName: r.division_name || '',
    departmentId: r.department_id || '',
    departmentName: r.department_name || '',
    subDepartmentId: r.sub_department_id || '',
    subDepartmentName: r.sub_department_name || '',
    previousPosition: r.previous_position || '',
    previousJobTitle: r.previous_job_title || '',
    previousDivisionName: r.previous_division_name || '',
    previousDepartment: r.previous_department || '',
    previousBranch: r.previous_branch || '',
    newBranch: r.new_branch || '',
    previousSubDepartment: r.previous_sub_department || '',
    newSubDepartment: r.new_sub_department || '',
    decisionNumber: r.decision_number || '',
    signDate: r.sign_date ? new Date(r.sign_date).toISOString().slice(0, 10) : '',
    effectiveDate: r.effective_date ? new Date(r.effective_date).toISOString().slice(0, 10) : '',
    endDate: r.end_date ? new Date(r.end_date).toISOString().slice(0, 10) : '',
    dispatchEndDate: dispatchEnd,
    durationText: r.duration_text || '',
    isDispatchExpired,
    signerName: r.signer_name || '',
    approverName: r.approver_name || r.signer_name || '',
    approvedBy: r.approved_by || '',
    approvedAt: r.approved_at || null,
    cancelledBy: r.cancelled_by || '',
    cancelledAt: r.cancelled_at || null,
    cancelReason: r.cancel_reason || '',
    reason: r.reason || '',
    notes: r.notes || '',
    attachmentName: r.attachment_name || '',
    attachmentPath: r.attachment_path || '',
    attachmentMime: r.attachment_mime || '',
    attachmentSize: r.attachment_size || 0,
    status: r.status,
    appliedToEmployee: Boolean(r.applied_to_employee),
    createdBy: r.created_by || '',
    updatedBy: r.updated_by || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapPositionHistoryRow(r) {
  return {
    id: r.id,
    employeeId: r.employee_id,
    msnv: r.msnv,
    fullName: r.full_name,
    movementType: r.movement_type || 'bo_nhiem',
    positionTitle: r.position_title || '',
    jobTitle: r.job_title || '',
    previousPosition: r.previous_position || '',
    previousJobTitle: r.previous_job_title || '',
    previousDivisionName: r.previous_division_name || '',
    previousDepartment: r.previous_department || '',
    previousBranch: r.previous_branch || '',
    newBranch: r.new_branch || '',
    divisionName: r.division_name || '',
    departmentName: r.department_name || '',
    subDepartmentName: r.sub_department_name || '',
    appointmentDecisionId: r.appointment_decision_id || null,
    dismissalDecisionId: r.dismissal_decision_id || null,
    appointmentNumber: r.appointment_number || '',
    dismissalNumber: r.dismissal_number || '',
    decisionNumber: r.decision_number || r.appointment_number || r.dismissal_number || '',
    approverName: r.approver_name || '',
    reason: r.reason || '',
    decisionStatus: r.decision_status || 'executed',
    startDate: r.start_date ? new Date(r.start_date).toISOString().slice(0, 10) : '',
    endDate: r.end_date ? new Date(r.end_date).toISOString().slice(0, 10) : '',
    termEndDate: r.term_end_date ? new Date(r.term_end_date).toISOString().slice(0, 10) : '',
    dispatchEndDate: r.dispatch_end_date ? new Date(r.dispatch_end_date).toISOString().slice(0, 10) : '',
    durationText: r.duration_text || '',
    isCurrent: Boolean(r.is_current),
    status: r.status,
    note: r.note || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// =============================================================================
// 1. DANH SÁCH BIẾN ĐỘNG NHÂN SỰ (4 LOẠI, LỌC ĐA TIÊU CHÍ + CẢNH BÁO ĐIỀU ĐỘNG)
// =============================================================================
router.get('/appointments', requirePermission('appointment.view'), async (req, res) => {
  try {
    await syncDueAppointmentDecisions();

    const { type, search, position, department, branch, status, fromDate, toDate } = req.query;
    const conditions = [];
    const params = [];

    if (type && VALID_MOVEMENT_TYPES.has(String(type))) {
      params.push(String(type));
      conditions.push(`d.decision_type = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(
        `(d.full_name ILIKE $${params.length} OR d.msnv ILIKE $${params.length} OR d.decision_number ILIKE $${params.length} OR d.position_title ILIKE $${params.length} OR d.job_title ILIKE $${params.length})`
      );
    }
    if (position && String(position).trim()) {
      params.push(`%${String(position).trim()}%`);
      conditions.push(`d.position_title ILIKE $${params.length}`);
    }
    if (department && String(department).trim()) {
      params.push(String(department).trim());
      conditions.push(`(d.department_name = $${params.length} OR d.previous_department = $${params.length})`);
    }
    if (branch && String(branch).trim()) {
      params.push(`%${String(branch).trim()}%`);
      conditions.push(`(d.new_branch ILIKE $${params.length} OR d.previous_branch ILIKE $${params.length})`);
    }
    if (status && String(status).trim()) {
      params.push(String(status).trim());
      conditions.push(`d.status = $${params.length}`);
    }
    if (fromDate && normalizeIsoDate(fromDate)) {
      params.push(normalizeIsoDate(fromDate));
      conditions.push(`d.effective_date >= $${params.length}::date`);
    }
    if (toDate && normalizeIsoDate(toDate)) {
      params.push(normalizeIsoDate(toDate));
      conditions.push(`d.effective_date <= $${params.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT d.*
       FROM appointment_decisions d
       ${whereClause}
       ORDER BY d.effective_date DESC, d.created_at DESC`,
      params
    );

    const decisions = result.rows.map(mapDecisionRow);

    // Tìm các quyết định Điều động đã hết thời hạn (chỉ báo cho nhân sự, không tự hoàn trả)
    const expiredDispatchesRes = await pool.query(
      `SELECT id, msnv, full_name AS "fullName", department_name AS "departmentName",
              new_branch AS "newBranch", position_title AS "positionTitle",
              dispatch_end_date AS "dispatchEndDate"
       FROM appointment_decisions
       WHERE decision_type = 'dieu_dong'
         AND status = 'executed'
         AND dispatch_end_date IS NOT NULL
         AND dispatch_end_date < CURRENT_DATE
       ORDER BY dispatch_end_date DESC`
    );

    return res.json({
      success: true,
      decisions,
      expiredDispatches: expiredDispatchesRes.rows.map((r) => ({
        ...r,
        dispatchEndDate: r.dispatchEndDate ? new Date(r.dispatchEndDate).toISOString().slice(0, 10) : '',
      })),
    });
  } catch (err) {
    console.error('[GET /appointments] Lỗi:', err);
    return res.status(500).json({ success: false, error: 'Không thể tải danh sách biến động nhân sự: ' + err.message });
  }
});

// =============================================================================
// 2. LỊCH SỬ BIẾN ĐỘNG & NHẬT KÝ THAO TÁC
// =============================================================================
router.get('/appointments/position-histories', requirePermission('appointment.view'), async (req, res) => {
  try {
    await syncDueAppointmentDecisions();
    const { employeeId, search, movementType } = req.query;

    const conditions = [];
    const params = [];
    if (employeeId && String(employeeId).trim()) {
      params.push(String(employeeId).trim());
      conditions.push(`h.employee_id = $${params.length}`);
    }
    if (movementType && VALID_MOVEMENT_TYPES.has(String(movementType))) {
      params.push(String(movementType));
      conditions.push(`COALESCE(h.movement_type, ad.decision_type, md.decision_type, 'bo_nhiem') = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(
        `(h.full_name ILIKE $${params.length} OR h.msnv ILIKE $${params.length} OR h.position_title ILIKE $${params.length} OR h.job_title ILIKE $${params.length} OR h.department_name ILIKE $${params.length} OR h.sub_department_name ILIKE $${params.length} OR h.new_branch ILIKE $${params.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT h.*,
              COALESCE(NULLIF(h.movement_type, ''), ad.decision_type, md.decision_type, 'bo_nhiem') AS movement_type,
              COALESCE(NULLIF(h.job_title, ''), ad.job_title, md.job_title, '') AS job_title,
              COALESCE(NULLIF(h.previous_position, ''), ad.previous_position, md.previous_position, '') AS previous_position,
              COALESCE(NULLIF(h.previous_job_title, ''), ad.previous_job_title, md.previous_job_title, '') AS previous_job_title,
              COALESCE(NULLIF(h.previous_division_name, ''), ad.previous_division_name, md.previous_division_name, '') AS previous_division_name,
              COALESCE(NULLIF(h.previous_department, ''), ad.previous_department, md.previous_department, '') AS previous_department,
              COALESCE(NULLIF(h.previous_branch, ''), ad.previous_branch, md.previous_branch, '') AS previous_branch,
              COALESCE(NULLIF(h.new_branch, ''), ad.new_branch, md.new_branch, '') AS new_branch,
              COALESCE(NULLIF(h.approver_name, ''), ad.approver_name, ad.signer_name, md.approver_name, md.signer_name, '') AS approver_name,
              COALESCE(NULLIF(h.reason, ''), ad.reason, md.reason, '') AS reason,
              COALESCE(NULLIF(h.decision_number, ''), h.appointment_number, h.dismissal_number, '') AS decision_number
       FROM employee_position_histories h
       LEFT JOIN appointment_decisions ad ON ad.id = h.appointment_decision_id
       LEFT JOIN appointment_decisions md ON md.id = h.dismissal_decision_id
       ${whereClause}
       ORDER BY h.start_date DESC, h.created_at DESC`,
      params
    );

    return res.json({
      success: true,
      histories: result.rows.map(mapPositionHistoryRow),
    });
  } catch (err) {
    console.error('[GET /appointments/position-histories] Lỗi:', err);
    return res.status(500).json({ success: false, error: 'Không thể tải lịch sử biến động: ' + err.message });
  }
});

router.get('/appointments/by-employee/:employeeId', requirePermission(['appointment.view', 'employee.view_detail']), async (req, res) => {
  try {
    await syncDueAppointmentDecisions();
    const { employeeId } = req.params;

    const [empRes, histRes, decRes, logRes] = await Promise.all([
      pool.query(
        `SELECT id, msnv, full_name AS "fullName", department, don_vi AS "donVi",
                chuc_vu AS "chucVu", cong_viec AS "congViec", ngay_vao AS "ngayVao"
         FROM employees WHERE id = $1`,
        [employeeId]
      ),
      pool.query(
        `SELECT h.*,
                COALESCE(NULLIF(h.movement_type, ''), ad.decision_type, md.decision_type, 'bo_nhiem') AS movement_type,
                COALESCE(NULLIF(h.job_title, ''), ad.job_title, md.job_title, '') AS job_title,
                COALESCE(NULLIF(h.previous_position, ''), ad.previous_position, md.previous_position, '') AS previous_position,
                COALESCE(NULLIF(h.previous_job_title, ''), ad.previous_job_title, md.previous_job_title, '') AS previous_job_title,
                COALESCE(NULLIF(h.previous_division_name, ''), ad.previous_division_name, md.previous_division_name, '') AS previous_division_name,
                COALESCE(NULLIF(h.previous_department, ''), ad.previous_department, md.previous_department, '') AS previous_department,
                COALESCE(NULLIF(h.previous_branch, ''), ad.previous_branch, md.previous_branch, '') AS previous_branch,
                COALESCE(NULLIF(h.new_branch, ''), ad.new_branch, md.new_branch, '') AS new_branch,
                COALESCE(NULLIF(h.approver_name, ''), ad.approver_name, ad.signer_name, md.approver_name, md.signer_name, '') AS approver_name,
                COALESCE(NULLIF(h.reason, ''), ad.reason, md.reason, '') AS reason,
                COALESCE(NULLIF(h.decision_number, ''), h.appointment_number, h.dismissal_number, '') AS decision_number
         FROM employee_position_histories h
         LEFT JOIN appointment_decisions ad ON ad.id = h.appointment_decision_id
         LEFT JOIN appointment_decisions md ON md.id = h.dismissal_decision_id
         WHERE h.employee_id = $1
         ORDER BY h.start_date DESC, h.created_at DESC`,
        [employeeId]
      ),
      pool.query(
        `SELECT * FROM appointment_decisions
         WHERE employee_id = $1
         ORDER BY effective_date DESC, created_at DESC`,
        [employeeId]
      ),
      pool.query(
        `SELECT * FROM personnel_movement_logs
         WHERE employee_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [employeeId]
      ),
    ]);

    if (empRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhân sự.' });
    }

    return res.json({
      success: true,
      employee: empRes.rows[0],
      histories: histRes.rows.map(mapPositionHistoryRow),
      decisions: decRes.rows.map(mapDecisionRow),
      logs: logRes.rows,
    });
  } catch (err) {
    console.error('[GET /appointments/by-employee/:employeeId] Lỗi:', err);
    return res.status(500).json({ success: false, error: 'Lỗi tải lịch sử biến động: ' + err.message });
  }
});

router.get('/appointments/:id/logs', requirePermission('appointment.view_detail'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM personnel_movement_logs WHERE movement_id = $1 ORDER BY created_at DESC`,
      [req.params.id]
    );
    return res.json({ success: true, logs: result.rows });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 3. XEM CHI TIẾT & TẢI FILE ĐÍNH KÈM
// =============================================================================
router.get('/appointments/:id', requirePermission('appointment.view_detail'), async (req, res) => {
  try {
    await syncDueAppointmentDecisions();
    const result = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [req.params.id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy quyết định biến động.' });
    }
    return res.json({ success: true, decision: mapDecisionRow(result.rows[0]) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/appointments/:id/attachment', requirePermission('appointment.view_detail'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT attachment_name, attachment_path, attachment_mime FROM appointment_decisions WHERE id = $1`,
      [req.params.id]
    );
    if (result.rowCount === 0 || !result.rows[0].attachment_path) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy file đính kèm.' });
    }

    const row = result.rows[0];
    const safeBase = path.basename(row.attachment_path);
    const fullPath = path.resolve(UPLOAD_ROOT, safeBase);
    if (!fullPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, error: 'File đính kèm không tồn tại trên máy chủ.' });
    }

    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(row.attachment_name || safeBase)}`
    );
    return res.sendFile(fullPath);
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Lỗi tải file đính kèm: ' + err.message });
  }
});

// =============================================================================
// 4. TẠO MỚI BIẾN ĐỘNG NHÂN SỰ (4 LOẠI, QUY TRÌNH TRẠNG THÁI & TRANSACTION)
// =============================================================================
router.post('/appointments', requireCreateEditPermission, async (req, res) => {
  const client = await pool.connect();
  let savedAttachment = null;

  try {
    const {
      decisionType,
      employeeId,
      positionTitle = '',
      jobTitle = '',
      divisionId = '',
      divisionName = '',
      departmentId = '',
      departmentName = '',
      subDepartmentId = '',
      subDepartmentName = '',
      newBranch = '',
      decisionNumber = '',
      signDate,
      effectiveDate,
      endDate = null,
      dispatchEndDate = null,
      durationText = '',
      signerName = '',
      approverName = '',
      reason = '',
      notes = '',
      initialStatus = 'pending_approval', // 'draft' | 'pending_approval' | 'approved'
      attachmentBase64,
      attachmentName,
      attachmentMime,
    } = req.body || {};

    if (!VALID_MOVEMENT_TYPES.has(decisionType)) {
      return res.status(400).json({ success: false, error: 'Loại biến động nhân sự không hợp lệ.' });
    }
    if (!employeeId) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn nhân viên.' });
    }
    const validationErr = await validateMovementOrgAndPosition(client, {
      decisionType,
      positionTitle,
      jobTitle,
      divisionId,
      divisionName,
      departmentId,
      departmentName,
      subDepartmentId,
      subDepartmentName,
    });
    if (validationErr) {
      return res.status(400).json({ success: false, error: validationErr });
    }
    if (decisionType === 'mien_nhiem' && !String(reason).trim()) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập lý do miễn nhiệm.' });
    }
    if (decisionType === 'dieu_dong' && !String(reason).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng nhập lý do điều động.',
      });
    }

    const isoSignDate = normalizeIsoDate(signDate);
    const isoEffectiveDate = normalizeIsoDate(effectiveDate);
    const isoEndDate = endDate ? normalizeIsoDate(endDate) : null;
    const isoDispatchEndDate = dispatchEndDate ? normalizeIsoDate(dispatchEndDate) : null;

    if (!isoSignDate || !isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày quyết định và ngày hiệu lực không hợp lệ.' });
    }
    if (isoEndDate && isoEndDate < isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày kết thúc nhiệm kỳ phải >= ngày hiệu lực.' });
    }
    if (isoDispatchEndDate && isoDispatchEndDate < isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày kết thúc điều động phải >= ngày bắt đầu hiệu lực.' });
    }

    const allowedInitial = new Set(['draft', 'pending_approval', 'approved']);
    const targetStatus = allowedInitial.has(initialStatus) ? initialStatus : 'pending_approval';

    if (attachmentBase64 && attachmentName) {
      savedAttachment = saveBase64Attachment(attachmentBase64, attachmentName, attachmentMime);
    }

    await client.query('BEGIN');

    // Kiểm tra trùng số quyết định CHỈ KHI người dùng có nhập số quyết định
    const cleanDecisionNumber = String(decisionNumber || '').trim();
    if (cleanDecisionNumber !== '') {
      const dupCheck = await client.query(
        `SELECT id FROM appointment_decisions WHERE LOWER(TRIM(decision_number)) = LOWER(TRIM($1)) LIMIT 1`,
        [cleanDecisionNumber]
      );
      if (dupCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        if (savedAttachment) removeAttachmentFile(savedAttachment.attachmentPath);
        return res.status(409).json({
          success: false,
          error: `Số quyết định "${cleanDecisionNumber}" đã tồn tại trong hệ thống.`,
        });
      }
    }

    const empRes = await client.query(
      `SELECT id, msnv, full_name, department, don_vi, khoi, phong_ban, phong_ban_con, bo_phan, chuc_vu, cong_viec
       FROM employees WHERE id = $1`,
      [employeeId]
    );
    if (empRes.rowCount === 0) {
      await client.query('ROLLBACK');
      if (savedAttachment) removeAttachmentFile(savedAttachment.attachmentPath);
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhân viên được chọn.' });
    }
    const emp = empRes.rows[0];

    // Kiểm tra xung đột thời gian hiệu lực chồng chéo (khi không phải bản nháp)
    if (targetStatus !== 'draft') {
      const conflictRes = await client.query(
        `SELECT id, decision_type, effective_date
         FROM appointment_decisions
         WHERE employee_id = $1
           AND status IN ('pending_approval', 'approved')
           AND effective_date = $2::date
         LIMIT 1`,
        [emp.id, isoEffectiveDate]
      );
      if (conflictRes.rowCount > 0) {
        await client.query('ROLLBACK');
        if (savedAttachment) removeAttachmentFile(savedAttachment.attachmentPath);
        return res.status(409).json({
          success: false,
          error: `Nhân viên này đã có một quyết định biến động khác chờ duyệt/đã duyệt trùng ngày hiệu lực (${isoEffectiveDate}).`,
        });
      }
    }

    const prevPos = emp.chuc_vu || emp.cong_viec || '';
    const prevJob = emp.cong_viec || emp.chuc_vu || '';
    const prevDiv = emp.khoi || '';
    const prevDept = emp.phong_ban || emp.department || '';
    const prevBranch = emp.don_vi || '';
    const prevSubDept = emp.phong_ban_con || emp.bo_phan || emp.department || '';

    const finalDivName = String(divisionName || prevDiv || '').trim();
    const finalDeptName = String(departmentName || prevDept || '').trim();
    const finalSubDeptName = String(subDepartmentName || (departmentId ? '' : prevSubDept) || '').trim();
    const finalPosTitle =
      decisionType === 'thuyen_chuyen' || decisionType === 'dieu_dong'
        ? String(positionTitle || prevPos || '').trim()
        : String(positionTitle || '').trim();
    const finalJobTitle =
      decisionType === 'mien_nhiem'
        ? String(jobTitle || '').trim()
        : String(jobTitle || prevJob || finalPosTitle).trim();
    const finalApprover = String(approverName || signerName || '').trim();
    const userRole = getUserRole(req);
    const newId = `mov_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const insertRes = await client.query(
      `INSERT INTO appointment_decisions (
         id, decision_type, employee_id, msnv, full_name,
         position_title, job_title, division_id, division_name, department_id, department_name,
         sub_department_id, sub_department_name,
         previous_position, previous_job_title, previous_division_name, previous_department, previous_branch, new_branch,
         previous_sub_department, new_sub_department,
         decision_number, sign_date, effective_date, end_date, dispatch_end_date, duration_text,
         signer_name, approver_name, approved_by, approved_at,
         reason, notes,
         attachment_name, attachment_path, attachment_mime, attachment_size,
         status, applied_to_employee, created_by, updated_by, owner_id
       ) VALUES (
         $1,$2,$3,$4,$5,
         $6,$38,$7,$8,$9,$10,
         $11,$12,
         $13,$39,$40,$14,$15,$16,
         $17,$18,
         $19,$20::date,$21::date,$22::date,$23::date,$24,
         $25,$26,$27,$28,
         $29,$30,
         $31,$32,$33,$34,
         $35,false,$36,$36,$37
       )
       RETURNING *`,
      [
        newId,
        decisionType,
        emp.id,
        emp.msnv || '',
        emp.full_name || '',
        finalPosTitle,
        divisionId,
        finalDivName,
        departmentId,
        finalDeptName,
        subDepartmentId,
        finalSubDeptName,
        prevPos,
        prevDept,
        prevBranch,
        String(newBranch || '').trim(),
        prevSubDept,
        finalSubDeptName,
        cleanDecisionNumber,
        isoSignDate,
        isoEffectiveDate,
        decisionType === 'bo_nhiem' ? isoEndDate : null,
        decisionType === 'dieu_dong' ? isoDispatchEndDate : null,
        decisionType === 'dieu_dong' ? String(durationText || '').trim() : '',
        finalApprover,
        finalApprover,
        targetStatus === 'approved' ? userRole : '',
        targetStatus === 'approved' ? new Date() : null,
        String(reason || '').trim(),
        String(notes || '').trim(),
        savedAttachment?.attachmentName || '',
        savedAttachment?.attachmentPath || '',
        savedAttachment?.attachmentMime || '',
        savedAttachment?.attachmentSize || 0,
        targetStatus,
        userRole,
        WORKSPACE_ID,
        finalJobTitle,
        prevJob,
        prevDiv,
      ]
    );

    const createdRow = insertRes.rows[0];
    await writeMovementLog(client, {
      movementId: newId,
      employeeId: emp.id,
      action: 'CREATE',
      actorRole: userRole,
      note: `Tạo biến động ${decisionType} ở trạng thái ${targetStatus}.`,
      oldStatus: '',
      newStatus: targetStatus,
    });

    let message = 'Đã lưu biến động nhân sự thành công.';
    if (targetStatus === 'draft') {
      message = 'Đã lưu biến động ở trạng thái Bản nháp (chưa cập nhật hồ sơ nhân viên).';
    } else if (targetStatus === 'pending_approval') {
      message = 'Đã gửi biến động sang trạng thái Chờ phê duyệt (chưa cập nhật hồ sơ nhân viên).';
    } else if (targetStatus === 'approved') {
      if (isoEffectiveDate <= todayIsoDate()) {
        await applyMovementToEmployee(client, createdRow, userRole);
        message = 'Đã phê duyệt và tự động cập nhật hồ sơ nhân viên thành công.';
      } else {
        message = `Đã phê duyệt biến động. Hệ thống sẽ tự động cập nhật hồ sơ nhân viên vào ngày ${isoEffectiveDate}.`;
      }
    }

    await client.query('COMMIT');
    const finalRes = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [newId]);
    return res.status(201).json({
      success: true,
      decision: mapDecisionRow(finalRes.rows[0]),
      message,
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    if (savedAttachment) removeAttachmentFile(savedAttachment.attachmentPath);
    console.error('[POST /appointments] Lỗi:', err);
    return res.status(400).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 5. CẬP NHẬT BIẾN ĐỘNG NHÂN SỰ (CHỈ KHI CHƯA HỦY / CHƯA THỰC HIỆN HOẶC SỬA GHI CHÚ)
// =============================================================================
router.put('/appointments/:id', requireCreateEditPermission, async (req, res) => {
  const client = await pool.connect();
  let newSavedAttachment = null;

  try {
    const { id } = req.params;
    const {
      positionTitle = '',
      jobTitle = '',
      divisionId = '',
      divisionName = '',
      departmentId = '',
      departmentName = '',
      subDepartmentId = '',
      subDepartmentName = '',
      newBranch = '',
      decisionNumber = '',
      signDate,
      effectiveDate,
      endDate = null,
      dispatchEndDate = null,
      durationText = '',
      signerName = '',
      approverName = '',
      reason = '',
      notes = '',
      attachmentBase64,
      attachmentName,
      attachmentMime,
      removeAttachment = false,
    } = req.body || {};

    const existingRes = await client.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy biến động cần sửa.' });
    }
    const existing = existingRes.rows[0];

    if (existing.status === 'cancelled') {
      return res.status(400).json({ success: false, error: 'Không thể chỉnh sửa quyết định đã hủy.' });
    }

    const validationErr = await validateMovementOrgAndPosition(client, {
      decisionType: existing.decision_type,
      positionTitle: positionTitle || existing.position_title,
      jobTitle: jobTitle || existing.job_title,
      divisionId: divisionId || existing.division_id,
      divisionName: divisionName || existing.division_name,
      departmentId: departmentId || existing.department_id,
      departmentName: departmentName || existing.department_name,
      subDepartmentId: subDepartmentId || existing.sub_department_id,
      subDepartmentName: subDepartmentName || existing.sub_department_name,
    });
    if (validationErr) {
      return res.status(400).json({ success: false, error: validationErr });
    }

    const isoSignDate = normalizeIsoDate(signDate);
    const isoEffectiveDate = normalizeIsoDate(effectiveDate);
    const isoEndDate = endDate ? normalizeIsoDate(endDate) : null;
    const isoDispatchEndDate = dispatchEndDate ? normalizeIsoDate(dispatchEndDate) : null;

    if (!isoSignDate || !isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày quyết định và ngày hiệu lực không hợp lệ.' });
    }
    if (isoEndDate && isoEndDate < isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày kết thúc nhiệm kỳ phải >= ngày hiệu lực.' });
    }
    if (isoDispatchEndDate && isoDispatchEndDate < isoEffectiveDate) {
      return res.status(400).json({ success: false, error: 'Ngày kết thúc điều động phải >= ngày bắt đầu hiệu lực.' });
    }

    if (attachmentBase64 && attachmentName) {
      newSavedAttachment = saveBase64Attachment(attachmentBase64, attachmentName, attachmentMime);
    }

    await client.query('BEGIN');

    const cleanDecisionNumber = String(decisionNumber || '').trim();
    if (cleanDecisionNumber !== '') {
      const dupCheck = await client.query(
        `SELECT id FROM appointment_decisions
         WHERE LOWER(TRIM(decision_number)) = LOWER(TRIM($1)) AND id <> $2
         LIMIT 1`,
        [cleanDecisionNumber, id]
      );
      if (dupCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        if (newSavedAttachment) removeAttachmentFile(newSavedAttachment.attachmentPath);
        return res.status(409).json({
          success: false,
          error: `Số quyết định "${cleanDecisionNumber}" đã được sử dụng cho quyết định khác.`,
        });
      }
    }

    const nextAttachName = newSavedAttachment
      ? newSavedAttachment.attachmentName
      : removeAttachment
        ? ''
        : existing.attachment_name;
    const nextAttachPath = newSavedAttachment
      ? newSavedAttachment.attachmentPath
      : removeAttachment
        ? ''
        : existing.attachment_path;
    const nextAttachMime = newSavedAttachment
      ? newSavedAttachment.attachmentMime
      : removeAttachment
        ? ''
        : existing.attachment_mime;
    const nextAttachSize = newSavedAttachment
      ? newSavedAttachment.attachmentSize
      : removeAttachment
        ? 0
        : existing.attachment_size;

    const finalApprover = String(approverName || signerName || '').trim();
    const userRole = getUserRole(req);

    const updatedRes = await client.query(
      `UPDATE appointment_decisions
       SET position_title = $2,
           job_title = $24,
           division_id = $3,
           division_name = $4,
           department_id = $5,
           department_name = $6,
           sub_department_id = $7,
           sub_department_name = $8,
           new_sub_department = $8,
           new_branch = $9,
           decision_number = $10,
           sign_date = $11::date,
           effective_date = $12::date,
           end_date = $13::date,
           dispatch_end_date = $14::date,
           duration_text = $15,
           signer_name = $16,
           approver_name = $16,
           reason = $17,
           notes = $18,
           attachment_name = $19,
           attachment_path = $20,
           attachment_mime = $21,
           attachment_size = $22,
           updated_by = $23,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [
        id,
        String(positionTitle || existing.position_title || '').trim(),
        divisionId,
        divisionName,
        departmentId,
        String(departmentName || existing.department_name || '').trim(),
        subDepartmentId,
        subDepartmentName,
        String(newBranch || '').trim(),
        cleanDecisionNumber,
        isoSignDate,
        isoEffectiveDate,
        existing.decision_type === 'bo_nhiem' ? isoEndDate : null,
        existing.decision_type === 'dieu_dong' ? isoDispatchEndDate : null,
        existing.decision_type === 'dieu_dong' ? String(durationText || '').trim() : '',
        finalApprover,
        String(reason || '').trim(),
        String(notes || '').trim(),
        nextAttachName,
        nextAttachPath,
        nextAttachMime,
        nextAttachSize,
        userRole,
        String(jobTitle || existing.job_title || '').trim(),
      ]
    );

    const updatedRow = updatedRes.rows[0];

    // Nếu quyết định đã thực hiện trước đó, đồng bộ lại thông tin mới lên hồ sơ nhân viên & lịch sử
    if (updatedRow.status === 'executed' && updatedRow.applied_to_employee) {
      await applyMovementToEmployee(client, updatedRow, userRole);
    } else if (updatedRow.status === 'approved' && isoEffectiveDate <= todayIsoDate()) {
      await applyMovementToEmployee(client, updatedRow, userRole);
    }

    await writeMovementLog(client, {
      movementId: id,
      employeeId: updatedRow.employee_id,
      action: 'UPDATE',
      actorRole: userRole,
      note: 'Cập nhật thông tin quyết định biến động.',
      oldStatus: existing.status,
      newStatus: updatedRow.status,
    });

    await client.query('COMMIT');

    if ((newSavedAttachment || removeAttachment) && existing.attachment_path) {
      removeAttachmentFile(existing.attachment_path);
    }

    const finalRes = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    return res.json({
      success: true,
      decision: mapDecisionRow(finalRes.rows[0]),
      message: 'Đã cập nhật thông tin biến động nhân sự.',
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    if (newSavedAttachment) removeAttachmentFile(newSavedAttachment.attachmentPath);
    console.error('[PUT /appointments/:id] Lỗi:', err);
    return res.status(400).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 6. QUY TRÌNH TRẠNG THÁI: GỬI DUYỆT / PHÊ DUYỆT / HỦY QUYẾT ĐỊNH
// =============================================================================
router.post('/appointments/:id/submit', requireCreateEditPermission, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    const existingRes = await client.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy quyết định.' });
    }
    const existing = existingRes.rows[0];
    if (existing.status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Chỉ có thể gửi duyệt quyết định đang ở trạng thái Bản nháp.' });
    }

    await client.query(
      `UPDATE appointment_decisions SET status = 'pending_approval', updated_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [id, getUserRole(req)]
    );
    await writeMovementLog(client, {
      movementId: id,
      employeeId: existing.employee_id,
      action: 'SUBMIT',
      actorRole: getUserRole(req),
      note: 'Gửi quyết định chờ phê duyệt.',
      oldStatus: existing.status,
      newStatus: 'pending_approval',
    });
    await client.query('COMMIT');

    const finalRes = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    return res.json({ success: true, decision: mapDecisionRow(finalRes.rows[0]), message: 'Đã gửi quyết định sang Chờ phê duyệt.' });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/appointments/:id/approve', requireApprovePermission, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { approverName } = req.body || {};
    const userRole = getUserRole(req);

    await client.query('BEGIN');
    const existingRes = await client.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy quyết định.' });
    }
    const existing = existingRes.rows[0];
    if (!['draft', 'pending_approval'].includes(existing.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Chỉ có thể phê duyệt quyết định đang ở trạng thái Bản nháp hoặc Chờ phê duyệt.' });
    }

    const updatedRes = await client.query(
      `UPDATE appointment_decisions
       SET status = 'approved',
           approver_name = COALESCE(NULLIF($2, ''), approver_name, signer_name),
           approved_by = $3,
           approved_at = CURRENT_TIMESTAMP,
           updated_by = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [id, String(approverName || '').trim(), userRole]
    );

    const approvedRow = updatedRes.rows[0];
    await writeMovementLog(client, {
      movementId: id,
      employeeId: existing.employee_id,
      action: 'APPROVE',
      actorRole: userRole,
      note: 'Phê duyệt quyết định biến động nhân sự.',
      oldStatus: existing.status,
      newStatus: 'approved',
    });

    const effIso = new Date(approvedRow.effective_date).toISOString().slice(0, 10);
    let message = `Đã phê duyệt quyết định. Hệ thống sẽ tự động cập nhật hồ sơ vào ngày hiệu lực (${effIso}).`;
    if (effIso <= todayIsoDate()) {
      await applyMovementToEmployee(client, approvedRow, userRole);
      message = 'Đã phê duyệt và thực hiện cập nhật hồ sơ nhân viên thành công.';
    }

    await client.query('COMMIT');
    const finalRes = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    return res.json({ success: true, decision: mapDecisionRow(finalRes.rows[0]), message });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/appointments/:id/cancel', requireApprovePermission, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { cancelReason = '' } = req.body || {};
    const userRole = getUserRole(req);

    await client.query('BEGIN');
    const existingRes = await client.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy quyết định.' });
    }
    const existing = existingRes.rows[0];
    if (existing.status === 'executed') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Quyết định đã thực hiện không thể hủy (chỉ có thể tạo quyết định mới hoặc Admin xóa nếu nhập nhầm).' });
    }
    if (existing.status === 'cancelled') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Quyết định này đã bị hủy trước đó.' });
    }

    await client.query(
      `UPDATE appointment_decisions
       SET status = 'cancelled',
           cancelled_by = $2,
           cancelled_at = CURRENT_TIMESTAMP,
           cancel_reason = $3,
           updated_by = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [id, userRole, String(cancelReason || '').trim()]
    );

    await writeMovementLog(client, {
      movementId: id,
      employeeId: existing.employee_id,
      action: 'CANCEL',
      actorRole: userRole,
      note: cancelReason ? `Hủy quyết định: ${cancelReason}` : 'Hủy quyết định biến động.',
      oldStatus: existing.status,
      newStatus: 'cancelled',
    });

    await client.query('COMMIT');
    const finalRes = await pool.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    return res.json({ success: true, decision: mapDecisionRow(finalRes.rows[0]), message: 'Đã hủy quyết định biến động.' });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 7. XÓA QUYẾT ĐỊNH (CHỈ ADMIN - TRANSACTION)
// =============================================================================
router.delete('/appointments/:id', requireDeletePermission, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const userRole = getUserRole(req);
    await client.query('BEGIN');

    const existingRes = await client.query(`SELECT * FROM appointment_decisions WHERE id = $1`, [id]);
    if (existingRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy quyết định cần xóa.' });
    }
    const dec = existingRes.rows[0];

    if (dec.applied_to_employee && dec.status === 'executed') {
      if (dec.decision_type === 'mien_nhiem') {
        await client.query(
          `UPDATE employees
           SET chuc_vu = $2,
               cong_viec = $3,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [
            dec.employee_id,
            dec.previous_position || dec.position_title || '',
            dec.previous_job_title || dec.previous_position || dec.position_title || '',
          ]
        );
        await client.query(`DELETE FROM employee_position_histories WHERE dismissal_decision_id = $1 AND movement_type = 'mien_nhiem'`, [id]);
      } else {
        await client.query(
          `UPDATE employees
           SET chuc_vu = $2,
               cong_viec = $3,
               khoi = CASE WHEN $4 <> '' THEN $4 ELSE khoi END,
               phong_ban = CASE WHEN $5 <> '' THEN $5 ELSE phong_ban END,
               phong_ban_con = CASE WHEN $6 <> '' THEN $6 ELSE phong_ban_con END,
               bo_phan = CASE WHEN $6 <> '' THEN $6 ELSE bo_phan END,
               department = CASE WHEN $6 <> '' THEN $6 WHEN $5 <> '' THEN $5 ELSE department END,
               don_vi = CASE WHEN $7 <> '' THEN $7 ELSE don_vi END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [
            dec.employee_id,
            dec.previous_position || '',
            dec.previous_job_title || dec.previous_position || '',
            dec.previous_division_name || '',
            dec.previous_department || '',
            dec.previous_sub_department || '',
            dec.previous_branch || '',
          ]
        );
        await client.query(`DELETE FROM employee_position_histories WHERE appointment_decision_id = $1`, [id]);
      }
    }

    await writeMovementLog(client, {
      movementId: id,
      employeeId: dec.employee_id,
      action: 'DELETE',
      actorRole: userRole,
      note: `Xóa quyết định biến động (${dec.decision_type}).`,
      oldStatus: dec.status,
      newStatus: 'deleted',
    });

    await client.query(`DELETE FROM appointment_decisions WHERE id = $1`, [id]);
    await client.query('COMMIT');

    if (dec.attachment_path) {
      removeAttachmentFile(dec.attachment_path);
    }

    return res.json({ success: true, message: 'Đã xóa quyết định và đồng bộ lại hồ sơ nhân sự.' });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    console.error('[DELETE /appointments/:id] Lỗi:', err);
    return res.status(500).json({ success: false, error: 'Lỗi khi xóa quyết định: ' + err.message });
  } finally {
    client.release();
  }
});

export default router;
