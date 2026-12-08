import express from 'express';
import { pool } from './db.js';
import { cleanVietnameseDiacritics } from './routes.js';
import { hasPermission, requirePermission } from './rbacMiddleware.js';

const router = express.Router();
const WORKSPACE_ID = 'workspace_vietsun_dong_nai_v1';

const EXCLUDED_ONBOARDING_STATUSES = ['Không còn nhu cầu', 'Không phù hợp', 'Đã hủy'];

function getActorName(req, bodyActor) {
  if (req.user?.fullName) return req.user.fullName;
  if (req.user?.username) return req.user.username;
  const fromBody = (bodyActor || '').toString().trim();
  if (fromBody) return fromBody;
  return 'Người dùng';
}

function requireHrOrAdmin(req, res, next) {
  if (!hasPermission(req.user, ['training_plan.create', 'training_plan.update', 'training_plan.delete', 'training_plan.manage'])) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền quản lý kế hoạch đào tạo.',
    });
  }
  next();
}

const PLAN_STATS_SELECT = `
  tp.id,
  tp.code,
  tp.name,
  tp.division_id AS "divisionId",
  tp.division_name AS "divisionName",
  tp.department_id AS "departmentId",
  tp.department_name AS "departmentName",
  tp.sub_department_id AS "subDepartmentId",
  tp.sub_department_name AS "subDepartmentName",
  tp.title_name AS "titleName",
  tp.position_name AS "positionName",
  tp.target_quantity AS "targetQuantity",
  TO_CHAR(tp.start_date, 'YYYY-MM-DD') AS "startDate",
  TO_CHAR(tp.end_date, 'YYYY-MM-DD') AS "endDate",
  tp.status,
  tp.note,
  tp.created_by AS "createdBy",
  tp.updated_by AS "updatedBy",
  tp.created_at AS "createdAt",
  tp.updated_at AS "updatedAt",
  COUNT(DISTINCT CASE
    WHEN oc.status NOT IN ('Không còn nhu cầu', 'Không phù hợp', 'Đã hủy')
    THEN oc.id
  END)::int AS "recruitedCount",
  GREATEST(
    tp.target_quantity - COUNT(DISTINCT CASE
      WHEN oc.status NOT IN ('Không còn nhu cầu', 'Không phù hợp', 'Đã hủy')
      THEN oc.id
    END)::int,
    0
  )::int AS "shortageCount",
  COUNT(DISTINCT CASE
    WHEN oc.status NOT IN ('Không còn nhu cầu', 'Không phù hợp', 'Đã hủy', 'Đã nhận việc')
    THEN oc.id
  END)::int AS "waitingCount",
  COUNT(DISTINCT CASE
    WHEN oc.status = 'Đã nhận việc'
    THEN oc.id
  END)::int AS "convertedCount",
  COUNT(DISTINCT CASE
    WHEN oc.status IN ('Không còn nhu cầu', 'Không phù hợp', 'Đã hủy')
    THEN oc.id
  END)::int AS "excludedCount"
`;

// =============================================================================
// 1. DANH SÁCH KẾ HOẠCH ĐÀO TẠO (THỐNG KÊ TRỰC TIẾP TỪ HỘI NHẬP NHÂN SỰ)
// =============================================================================
router.get('/training-plans', requirePermission('training_plan.view'), async (req, res) => {
  try {
    const { search = '', status = '' } = req.query;
    const conditions = [];
    const params = [];

    if (search && search.toString().trim()) {
      params.push(`%${search.toString().trim()}%`);
      conditions.push(
        `(tp.code ILIKE $${params.length} OR tp.name ILIKE $${params.length} OR tp.position_name ILIKE $${params.length} OR tp.title_name ILIKE $${params.length} OR tp.department_name ILIKE $${params.length} OR tp.sub_department_name ILIKE $${params.length} OR tp.division_name ILIKE $${params.length})`
      );
    }

    if (status && status.toString().trim()) {
      params.push(status.toString().trim());
      conditions.push(`tp.status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       ${whereClause}
       GROUP BY tp.id
       ORDER BY tp.created_at DESC`,
      params
    );

    const plans = result.rows;
    const summary = plans.reduce(
      (acc, p) => {
        acc.totalPlans += 1;
        acc.totalTarget += p.targetQuantity || 0;
        acc.totalRecruited += p.recruitedCount || 0;
        acc.totalShortage += p.shortageCount || 0;
        return acc;
      },
      { totalPlans: 0, totalTarget: 0, totalRecruited: 0, totalShortage: 0 }
    );

    return res.json({ success: true, plans, summary });
  } catch (err) {
    console.error('[TrainingPlans] Lỗi tải danh sách kế hoạch đào tạo:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 2. CHI TIẾT KẾ HOẠCH ĐÀO TẠO + DANH SÁCH ỨNG VIÊN THUỘC KẾ HOẠCH
// =============================================================================
router.get('/training-plans/:id', requirePermission('training_plan.view'), async (req, res) => {
  try {
    const { id } = req.params;
    const planRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    if (planRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy kế hoạch đào tạo.' });
    }

    const candsRes = await pool.query(
      `SELECT
         id,
         full_name AS "fullName",
         cccd,
         so_dien_thoai AS "soDienThoai",
         vi_tri_mong_muon AS "viTriMongMuon",
         status,
         doc_status AS "docStatus",
         TO_CHAR(received_date, 'YYYY-MM-DD') AS "receivedDate",
         converted_employee_id AS "convertedEmployeeId",
         converted_msnv AS "convertedMsnv",
         CASE
           WHEN status NOT IN ('Không còn nhu cầu', 'Không phù hợp', 'Đã hủy') THEN true
           ELSE false
         END AS "isCounted"
       FROM onboarding_candidates
       WHERE training_plan_id = $1
       ORDER BY created_at DESC`,
      [id]
    );

    return res.json({
      success: true,
      plan: planRes.rows[0],
      candidates: candsRes.rows,
      excludedStatuses: EXCLUDED_ONBOARDING_STATUSES,
    });
  } catch (err) {
    console.error('[TrainingPlans] Lỗi tải chi tiết kế hoạch:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 3. TẠO MỚI KẾ HOẠCH ĐÀO TẠO
// =============================================================================
router.post('/training-plans', requirePermission('training_plan.create'), async (req, res) => {
  try {
    const body = req.body || {};
    const name = cleanVietnameseDiacritics((body.name || '').trim()).replace(/\s+/g, ' ');
    const code = (body.code || '').trim() || `KHDT-${Date.now().toString().slice(-6)}`;
    const targetQuantity = parseInt(body.targetQuantity, 10);
    const actorName = getActorName(req, body.createdBy);

    if (!name) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập tên kế hoạch đào tạo.' });
    }
    if (Number.isNaN(targetQuantity) || targetQuantity < 0) {
      return res.status(400).json({ success: false, error: 'Số lượng cần tuyển phải là số nguyên >= 0.' });
    }

    const id = `tp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await pool.query(
      `INSERT INTO training_plans (
        id, code, name, division_id, division_name, department_id, department_name,
        sub_department_id, sub_department_name, title_name, position_name,
        target_quantity, start_date, end_date, status, note,
        created_by, updated_by, owner_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11,
        $12, $13::date, $14::date, $15, $16,
        $17, $17, $18
      )`,
      [
        id,
        code,
        name,
        body.divisionId || '',
        body.divisionName || '',
        body.departmentId || '',
        body.departmentName || '',
        body.subDepartmentId || '',
        body.subDepartmentName || '',
        body.titleName || '',
        body.positionName || '',
        targetQuantity,
        body.startDate && body.startDate.trim() ? body.startDate.trim() : null,
        body.endDate && body.endDate.trim() ? body.endDate.trim() : null,
        body.status || 'Đang triển khai',
        body.note || '',
        actorName,
        WORKSPACE_ID,
      ]
    );

    const createdRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    return res.status(201).json({ success: true, plan: createdRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ success: false, error: 'Mã kế hoạch đào tạo đã tồn tại.' });
    }
    console.error('[TrainingPlans] Lỗi tạo kế hoạch:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 4. CẬP NHẬT KẾ HOẠCH ĐÀO TẠO
// =============================================================================
router.put('/training-plans/:id', requirePermission('training_plan.update'), async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.updatedBy);

    const existingRes = await pool.query(`SELECT * FROM training_plans WHERE id = $1`, [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy kế hoạch đào tạo.' });
    }
    const existing = existingRes.rows[0];

    const name =
      body.name !== undefined
        ? cleanVietnameseDiacritics(body.name.trim()).replace(/\s+/g, ' ')
        : existing.name;
    const code = body.code !== undefined ? body.code.trim() : existing.code;
    const targetQuantity =
      body.targetQuantity !== undefined
        ? parseInt(body.targetQuantity, 10)
        : existing.target_quantity;

    if (!name || !code) {
      return res.status(400).json({ success: false, error: 'Mã và tên kế hoạch không được để trống.' });
    }
    if (Number.isNaN(targetQuantity) || targetQuantity < 0) {
      return res.status(400).json({ success: false, error: 'Số lượng cần tuyển phải là số nguyên >= 0.' });
    }

    await pool.query(
      `UPDATE training_plans
       SET code = $1,
           name = $2,
           division_id = $3,
           division_name = $4,
           department_id = $5,
           department_name = $6,
           sub_department_id = $7,
           sub_department_name = $8,
           title_name = $9,
           position_name = $10,
           target_quantity = $11,
           start_date = $12::date,
           end_date = $13::date,
           status = $14,
           note = $15,
           updated_by = $16,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $17`,
      [
        code,
        name,
        body.divisionId ?? existing.division_id ?? '',
        body.divisionName ?? existing.division_name ?? '',
        body.departmentId ?? existing.department_id,
        body.departmentName ?? existing.department_name,
        body.subDepartmentId ?? existing.sub_department_id ?? '',
        body.subDepartmentName ?? existing.sub_department_name ?? '',
        body.titleName ?? existing.title_name ?? '',
        body.positionName ?? existing.position_name,
        targetQuantity,
        body.startDate !== undefined
          ? body.startDate && body.startDate.trim()
            ? body.startDate.trim()
            : null
          : existing.start_date,
        body.endDate !== undefined
          ? body.endDate && body.endDate.trim()
            ? body.endDate.trim()
            : null
          : existing.end_date,
        body.status ?? existing.status,
        body.note ?? existing.note,
        actorName,
        id,
      ]
    );

    const updatedRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    return res.json({ success: true, plan: updatedRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ success: false, error: 'Mã kế hoạch đào tạo đã tồn tại.' });
    }
    console.error('[TrainingPlans] Lỗi cập nhật kế hoạch:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 5. XÓA KẾ HOẠCH ĐÀO TẠO
// =============================================================================
router.delete('/training-plans/:id', requirePermission('training_plan.delete'), async (req, res) => {
  try {
    const { id } = req.params;
    const delRes = await pool.query(`DELETE FROM training_plans WHERE id = $1 RETURNING id`, [id]);
    if (delRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy kế hoạch đào tạo.' });
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 6. GÁN / LOẠI BỎ ỨNG VIÊN HỘI NHẬP VÀO KẾ HOẠCH ĐÀO TẠO
// =============================================================================
router.post('/training-plans/:id/assign-candidates', requirePermission('training_plan.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const candidateIds = Array.isArray(req.body?.candidateIds) ? req.body.candidateIds : [];
    const actorName = getActorName(req, req.body?.updatedBy);

    const planCheck = await pool.query(`SELECT id FROM training_plans WHERE id = $1`, [id]);
    if (planCheck.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy kế hoạch đào tạo.' });
    }

    if (candidateIds.length > 0) {
      await pool.query(
        `UPDATE onboarding_candidates
         SET training_plan_id = $1,
             updated_by = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ANY($3)`,
        [id, actorName, candidateIds]
      );
    }

    const updatedRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    return res.json({ success: true, plan: updatedRes.rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/training-plans/:id/remove-candidate', requirePermission('training_plan.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const candidateId = (req.body?.candidateId || '').toString().trim();
    const actorName = getActorName(req, req.body?.updatedBy);

    if (!candidateId) {
      return res.status(400).json({ success: false, error: 'Thiếu ID ứng viên.' });
    }

    await pool.query(
      `UPDATE onboarding_candidates
       SET training_plan_id = NULL,
           updated_by = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND training_plan_id = $3`,
      [actorName, candidateId, id]
    );

    const updatedRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    return res.json({ success: true, plan: updatedRes.rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 7. TRIỂN KHAI KẾ HOẠCH HỘI NHẬP -> CHUYỂN TOÀN BỘ ỨNG VIÊN CHỜ THÀNH NHÂN VIÊN
// =============================================================================
router.post('/training-plans/:id/deploy', requirePermission('training_plan.manage'), async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const body = req.body || {};
    const actorName = getActorName(req, body.deployedBy);
    const loaiHd = (body.loaiHd || 'HĐTV').trim();
    const joinDate = (body.joinDate || '').trim();
    const donVi = (body.donVi || 'XMAY 03').trim();

    if (!joinDate) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập ngày bắt đầu làm việc.' });
    }

    const contractTypeNames = {
      'HĐTV': 'Hợp đồng thử việc',
      'HĐĐT': 'Hợp đồng đào tạo',
      'HĐXĐTH': 'HĐLĐ xác định thời hạn',
      'HĐKXĐ': 'HĐLĐ không xác định thời hạn',
    };
    const contractTypeName = contractTypeNames[loaiHd] || 'Hợp đồng lao động';

    await client.query('BEGIN');

    const planRes = await client.query(`SELECT * FROM training_plans WHERE id = $1 FOR UPDATE`, [id]);
    if (planRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy kế hoạch hội nhập.' });
    }
    const plan = planRes.rows[0];

    const divisionId = (body.divisionId ?? plan.division_id ?? '').trim();
    const khoi = (body.khoi ?? plan.division_name ?? '').trim();
    const departmentId = (body.departmentId ?? plan.department_id ?? '').trim();
    const phongBan = (body.phongBan ?? plan.department_name ?? '').trim();
    const subDepartmentId = (body.subDepartmentId ?? plan.sub_department_id ?? '').trim();
    const phongBanCon = (body.phongBanCon ?? plan.sub_department_name ?? '').trim();
    const chucVu = (body.chucVu ?? plan.title_name ?? '').trim() || 'Công nhân';
    const congViecPlan = (body.congViec ?? plan.position_name ?? '').trim();
    const department = phongBanCon || phongBan;

    if (!department) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: 'Kế hoạch chưa có thông tin Phòng ban / Bộ phận. Vui lòng chọn phòng ban trước khi triển khai.',
      });
    }

    let kyHieuPb = '';
    if (departmentId) {
      const deptCodeRes = await client.query(`SELECT code FROM departments WHERE id = $1`, [departmentId]);
      kyHieuPb = deptCodeRes.rows[0]?.code || '';
    }

    // Lấy các ứng viên đang chờ hội nhập thuộc kế hoạch (chưa chuyển đổi và không bị loại)
    const candsRes = await client.query(
      `SELECT *
       FROM onboarding_candidates
       WHERE training_plan_id = $1
         AND converted_employee_id IS NULL
         AND status NOT IN ('Đã nhận việc', 'Không còn nhu cầu', 'Không phù hợp', 'Đã hủy')
       ORDER BY created_at ASC
       FOR UPDATE`,
      [id]
    );

    if (candsRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: 'Không có ứng viên chờ hội nhập nào khả dụng để triển khai trong kế hoạch này.',
      });
    }

    // Lấy MSNV lớn nhất hiện tại để cấp tuần tự
    const maxMsnvRes = await client.query(`
      SELECT COALESCE(MAX(CAST(msnv AS BIGINT)), 91000) AS max_msnv
      FROM employees
      WHERE msnv ~ '^[0-9]{4,6}$'
    `);
    let nextMsnvNum = parseInt(maxMsnvRes.rows[0]?.max_msnv, 10) || 91000;

    const deployedEmployees = [];
    const skippedCandidates = [];

    for (const cand of candsRes.rows) {
      // Kiểm tra trùng CCCD trong bảng employees
      if (cand.cccd && cand.cccd.trim()) {
        const cccdDup = await client.query(
          `SELECT id, msnv FROM employees WHERE LOWER(TRIM(cccd)) = LOWER($1) LIMIT 1`,
          [cand.cccd.trim()]
        );
        if (cccdDup.rows.length > 0) {
          skippedCandidates.push({
            id: cand.id,
            fullName: cand.full_name,
            reason: `Trùng CCCD với nhân viên MSNV ${cccdDup.rows[0].msnv}`,
          });
          continue;
        }
      }

      // Tìm MSNV chưa tồn tại
      nextMsnvNum += 1;
      let msnv = String(nextMsnvNum);
      while (true) {
        const mCheck = await client.query(`SELECT 1 FROM employees WHERE msnv = $1 LIMIT 1`, [msnv]);
        if (mCheck.rows.length === 0) break;
        nextMsnvNum += 1;
        msnv = String(nextMsnvNum);
      }

      const cleanFull = cleanVietnameseDiacritics((cand.full_name || '').trim()).replace(/\s+/g, ' ');
      const parts = cleanFull.split(' ');
      const ten = parts.length > 1 ? parts[parts.length - 1] : cleanFull;
      const ho = parts.length > 1 ? parts.slice(0, -1).join(' ') : '';

      const docsRes = await client.query(
        `SELECT id, doc_type_id AS "docTypeId", doc_name AS "docName",
                is_submitted AS "isSubmitted", submitted_at AS "submittedAt",
                file_name AS "fileName", file_path AS "filePath", note
         FROM onboarding_candidate_documents
         WHERE candidate_id = $1`,
        [cand.id]
      );

      const empId = `emp_${msnv}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const congViec = congViecPlan || cand.vi_tri_mong_muon || chucVu;
      const extraData = {
        ...(cand.extra_data || {}),
        email: cand.email || '',
        diaChiHienTai: cand.dia_chi_hien_tai || '',
        kinhNghiemLamViec: cand.kinh_nghiem_lam_viec || '',
        viTriMongMuonBanDau: cand.vi_tri_mong_muon || '',
        onboardingCandidateId: cand.id,
        trainingPlanId: plan.id,
        trainingPlanCode: plan.code,
        trainingPlanName: plan.name,
        onboardingConvertedAt: new Date().toISOString(),
        onboardingConvertedBy: actorName,
        onboardingDocuments: docsRes.rows,
      };

      const defaultSoHd = (() => {
        const clean = String(msnv || '').trim();
        if (!clean) return '';
        return clean.length >= 4 ? clean.slice(-4) : clean.padStart(4, '0');
      })();

      const empInsert = await client.query(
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
          $8, 'LV', $9, $10, $11, $12, $12,
          $13, $14, $15, $16, $5, $5, $17, $18, $19,
          $20, $21, $22, $23,
          $24, $25, $26, $27,
          $28, $29, $30, $31,
          $32, $33, 'Hiệu lực', $34, $35, $36, $37
        )
        RETURNING id, msnv, full_name AS "fullName", department, join_date AS "joinDate"`,
        [
          empId,
          msnv,
          cleanFull,
          department,
          joinDate,
          cand.photo_url || '',
          WORKSPACE_ID,
          donVi,
          khoi,
          kyHieuPb,
          phongBan || department,
          phongBanCon || department,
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
          divisionId,
          departmentId,
          subDepartmentId,
          JSON.stringify(extraData),
        ]
      );

      const newEmp = empInsert.rows[0];
      deployedEmployees.push(newEmp);

      // Tạo bản ghi hợp đồng ban đầu
      const contractId = `ctr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await client.query(
        `INSERT INTO contracts (
          id, employee_id, msnv, full_name, contract_number, contract_type, contract_type_name,
          duration, start_date, end_date, status, note, department, position, owner_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, '', $8, '', 'Hiệu lực', $9, $10, $11, $12)`,
        [
          contractId,
          newEmp.id,
          msnv,
          cleanFull,
          defaultSoHd,
          loaiHd,
          contractTypeName,
          joinDate,
          `Hợp đồng khởi tạo khi triển khai Kế hoạch hội nhập ${plan.code}`,
          department,
          chucVu,
          WORKSPACE_ID,
        ]
      );

      // Cập nhật trạng thái ứng viên thành Đã nhận việc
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
        [newEmp.id, msnv, actorName, cand.id]
      );

      await client.query(
        `INSERT INTO onboarding_status_logs (id, candidate_id, old_status, new_status, changed_by, reason, action_type)
         VALUES ($1, $2, $3, 'Đã nhận việc', $4, $5, 'converted')`,
        [
          `oslog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          cand.id,
          cand.status,
          actorName,
          `Triển khai Kế hoạch hội nhập ${plan.code}: MSNV ${msnv} - ${loaiHd}`,
        ]
      );
    }

    if (deployedEmployees.length > 0) {
      await client.query(
        `UPDATE training_plans
         SET status = 'Hoàn thành',
             updated_by = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [actorName, id]
      );
    }

    await client.query('COMMIT');

    const updatedPlanRes = await pool.query(
      `SELECT ${PLAN_STATS_SELECT}
       FROM training_plans tp
       LEFT JOIN onboarding_candidates oc ON oc.training_plan_id = tp.id
       WHERE tp.id = $1
       GROUP BY tp.id`,
      [id]
    );

    return res.json({
      success: true,
      plan: updatedPlanRes.rows[0],
      deployedCount: deployedEmployees.length,
      deployedEmployees,
      skippedCandidates,
      message: `Đã triển khai thành công ${deployedEmployees.length} nhân sự vào danh sách nhân viên chính thức (${loaiHd}).`,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[TrainingPlans] Lỗi triển khai kế hoạch hội nhập:', err);
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

export default router;
