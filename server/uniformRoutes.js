import express from 'express';
import { pool } from './db.js';
import { hasPermission } from './rbacMiddleware.js';

const router = express.Router();
const WORKSPACE_ID = 'workspace_vietsun_dong_nai_v1';

function genId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getActorName(req, bodyActor) {
  if (req.user?.fullName) return req.user.fullName;
  if (req.user?.username) return req.user.username;
  const fromBody = (bodyActor || '').toString().trim();
  if (fromBody) return fromBody;
  return 'Nhân sự (HR)';
}

// Kiểm soát quyền RBAC tập trung cho toàn bộ module Đồng phục
router.use('/uniforms', (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Chưa xác thực người dùng.' });
  }
  if (req.user.isSuperAdmin) return next();

  const p = req.path || '';
  const m = req.method.toUpperCase();
  const isRead = m === 'GET';

  let required = [];
  if (p.startsWith('/dashboard')) {
    required = ['uniform.dashboard.view'];
  } else if (p.startsWith('/reports') || p.startsWith('/audit-logs')) {
    required = ['uniform.report.view'];
  } else if (p.startsWith('/categories') || p.startsWith('/items')) {
    required = isRead ? ['uniform.item.view', 'uniform.norm.view', 'uniform.campaign.view'] : ['uniform.item.manage'];
  } else if (p.startsWith('/sizes') || p.startsWith('/employee-sizes')) {
    required = isRead ? ['uniform.size.view', 'uniform.campaign.view'] : ['uniform.size.manage'];
  } else if (p.startsWith('/norms')) {
    required = isRead ? ['uniform.norm.view'] : ['uniform.norm.manage'];
  } else if (p.startsWith('/campaigns') || p.startsWith('/allocations')) {
    if (isRead) {
      required = ['uniform.campaign.view'];
    } else if (m === 'DELETE' && /^\/campaigns\/[^/]+$/.test(p)) {
      required = ['uniform.campaign.delete'];
    } else if (m === 'POST' && (p === '/campaigns' || p === '/campaigns/preview')) {
      required = ['uniform.campaign.create'];
    } else {
      required = ['uniform.campaign.update'];
    }
  } else if (p.startsWith('/issuances') || p.startsWith('/adjustments') || p.startsWith('/employees')) {
    required = isRead ? ['uniform.campaign.view', 'uniform.report.view'] : ['uniform.issuance.create'];
  }

  if (required.length > 0 && !hasPermission(req.user, required)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      error: 'Bạn không có quyền thực hiện thao tác này trong module Quản lý đồng phục.',
      requiredPermission: required,
    });
  }
  next();
});

function normalizeStr(val) {
  return (val || '').toString().trim().toLowerCase();
}

function getNormSubDepts(norm) {
  const ids = Array.isArray(norm?.subDepartmentIds) && norm.subDepartmentIds.length > 0
    ? norm.subDepartmentIds.map((v) => String(v || '').trim()).filter(Boolean)
    : norm?.subDepartmentId
      ? String(norm.subDepartmentId).split(',').map((v) => v.trim()).filter(Boolean)
      : [];
  const names = Array.isArray(norm?.subDepartmentNames) && norm.subDepartmentNames.length > 0
    ? norm.subDepartmentNames.map((v) => String(v || '').trim()).filter(Boolean)
    : norm?.subDepartmentName
      ? [String(norm.subDepartmentName).trim()].filter(Boolean)
      : [];
  return { ids, names };
}

function normalizeSubDeptPayload(body = {}) {
  const rawIds = Array.isArray(body.subDepartmentIds)
    ? body.subDepartmentIds
    : body.subDepartmentId
      ? String(body.subDepartmentId).split(',')
      : [];
  const rawNames = Array.isArray(body.subDepartmentNames)
    ? body.subDepartmentNames
    : body.subDepartmentName
      ? [body.subDepartmentName]
      : [];
  const subDepartmentIds = [...new Set(rawIds.map((v) => String(v || '').trim()).filter(Boolean))];
  const subDepartmentNames = [...new Set(rawNames.map((v) => String(v || '').trim()).filter(Boolean))];
  return {
    subDepartmentIds,
    subDepartmentNames,
    subDepartmentId: subDepartmentIds.join(','),
    subDepartmentName: subDepartmentNames.join(', '),
  };
}

function formatLocalDate(val) {
  if (!val) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 10);
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return formatLocalDate(null);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDateFlexible(str) {
  if (!str) return null;
  const s = str.toString().trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

async function logUniformAudit(client, { entityType, entityId, action, actorName, summary, beforeData = null, afterData = null }) {
  await client.query(
    `INSERT INTO uniform_audit_logs (id, entity_type, entity_id, action, actor_name, summary, before_data, after_data, owner_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      genId('ual'),
      entityType,
      entityId,
      action,
      actorName || 'HR',
      summary || '',
      beforeData ? JSON.stringify(beforeData) : null,
      afterData ? JSON.stringify(afterData) : null,
      WORKSPACE_ID,
    ]
  );
}

/**
 * Tính toán độ khớp định mức cho 1 nhân viên tại ngày tham chiếu
 */
function matchEmployeeNorms(emp, activeNorms, refDateStr, campaignType = 'periodic') {
  const refDate = parseDateFlexible(refDateStr) || new Date();
  const joinDate = parseDateFlexible(emp.ngayVao || emp.joinDate);
  const daysSinceJoin = joinDate ? Math.floor((refDate - joinDate) / (1000 * 60 * 60 * 24)) : 9999;
  const isNewHire = daysSinceJoin >= 0 && daysSinceJoin <= 90;

  const empKhoi = normalizeStr(emp.khoi);
  const isOffice = empKhoi.includes('văn phòng') || empKhoi.includes('van phong') || empKhoi === 'vp';
  const isProduction = empKhoi.includes('sản xuất') || empKhoi.includes('san xuat') || empKhoi.includes('ttsx') || empKhoi.includes('gtsx');

  const candidates = [];
  for (const norm of activeNorms) {
    if (norm.status !== 'active') continue;
    const effFrom = parseDateFlexible(norm.effectiveFrom);
    const effTo = parseDateFlexible(norm.effectiveTo);
    if (effFrom && refDate < effFrom) continue;
    if (effTo && refDate > effTo) continue;

    let specificity = 0;
    if (norm.companyName) {
      if (normalizeStr(emp.donVi) !== normalizeStr(norm.companyName)) continue;
      specificity += 1;
    }
    if (norm.divisionId || norm.divisionName) {
      const matchDiv =
        (norm.divisionId && emp.divisionId === norm.divisionId) ||
        (norm.divisionName && normalizeStr(emp.khoi) === normalizeStr(norm.divisionName));
      if (!matchDiv) continue;
      specificity += 2;
    }
    if (norm.departmentId || norm.departmentName) {
      const matchDept =
        (norm.departmentId && emp.departmentId === norm.departmentId) ||
        (norm.departmentName &&
          (normalizeStr(emp.phongBan) === normalizeStr(norm.departmentName) ||
            normalizeStr(emp.department) === normalizeStr(norm.departmentName)));
      if (!matchDept) continue;
      specificity += 4;
    }
    const { ids: normSubIds, names: normSubNames } = getNormSubDepts(norm);
    if (normSubIds.length > 0 || normSubNames.length > 0) {
      const matchSub =
        (emp.subDepartmentId && normSubIds.includes(emp.subDepartmentId)) ||
        (emp.phongBanCon && normSubNames.some((name) => normalizeStr(emp.phongBanCon) === normalizeStr(name)));
      if (!matchSub) continue;
      specificity += 8;
    }
    if (norm.jobTitle) {
      const targetTitle = normalizeStr(norm.jobTitle);
      const matchTitle =
        normalizeStr(emp.chucVu).includes(targetTitle) ||
        normalizeStr(emp.congViec).includes(targetTitle);
      if (!matchTitle) continue;
      specificity += 6;
    }
    const grp = normalizeStr(norm.employeeGroup || 'all');
    if (grp && grp !== 'all' && grp !== 'tất cả') {
      if (grp === 'new_hire' || grp === 'nhân viên mới') {
        if (!isNewHire && campaignType !== 'new_hire') continue;
      } else if (grp === 'office' || grp === 'văn phòng') {
        if (!isOffice) continue;
      } else if (grp === 'production' || grp === 'sản xuất') {
        if (!isProduction) continue;
      } else if (!empTitleOrGroupMatch(emp, grp)) {
        continue;
      }
      specificity += 3;
    }
    // Nếu đợt là new_hire, ưu tiên định mức cycle_type = onboarding
    const cycleBonus = campaignType === 'new_hire' && norm.cycleType === 'onboarding' ? 50 : 0;

    candidates.push({
      norm,
      score: Number(norm.priority || 10) * 100 + specificity + cycleBonus,
      specificity,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length === 0) return { bestNorm: null, conflicts: [] };
  const topScore = candidates[0].score;
  const tied = candidates.filter((c) => c.score === topScore).map((c) => c.norm);
  return {
    bestNorm: candidates[0].norm,
    conflicts: tied.length > 1 ? tied : [],
  };
}

function empTitleOrGroupMatch(emp, grp) {
  return (
    normalizeStr(emp.chucVu).includes(grp) ||
    normalizeStr(emp.congViec).includes(grp) ||
    normalizeStr(emp.khoi).includes(grp) ||
    normalizeStr(emp.phanLoai).includes(grp)
  );
}

/**
 * Tính lại trạng thái & số lượng đã cấp của 1 dòng phân bổ từ giao dịch thực tế + điều chỉnh
 */
async function recalculateAllocation(client, allocationId) {
  if (!allocationId) return null;
  const allocRes = await client.query('SELECT * FROM uniform_allocations WHERE id = $1', [allocationId]);
  if (allocRes.rowCount === 0) return null;
  const alloc = allocRes.rows[0];

  const sumRes = await client.query(
    `SELECT
       COALESCE((SELECT SUM(issued_qty) FROM uniform_issuances WHERE allocation_id = $1), 0)::int AS issued_sum,
       COALESCE((SELECT SUM(quantity_delta) FROM uniform_adjustments WHERE allocation_id = $1), 0)::int AS adj_sum`,
    [allocationId]
  );

  const netIssued = Math.max(0, sumRes.rows[0].issued_sum + sumRes.rows[0].adj_sum);
  const planned = Number(alloc.planned_qty || 0);
  const shortage = Math.max(0, planned - netIssued);

  let status = alloc.status;
  if (status !== 'declined') {
    if (netIssued <= 0) status = 'not_issued';
    else if (netIssued < planned) status = 'partial';
    else status = 'completed';
  }

  const upd = await client.query(
    `UPDATE uniform_allocations
     SET issued_qty = $1, shortage_qty = $2, status = $3, updated_at = CURRENT_TIMESTAMP
     WHERE id = $4
     RETURNING *`,
    [netIssued, shortage, status, allocationId]
  );
  return upd.rows[0];
}

// ============================================================================
// 1. NHÓM ĐỒNG PHỤC (CATEGORIES)
// ============================================================================
router.get('/uniforms/categories', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, code, name, description, order_index AS "orderIndex", status,
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM uniform_categories
       ORDER BY order_index ASC, name ASC`
    );
    res.json({ success: true, categories: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/categories', async (req, res) => {
  try {
    const { code, name, description = '', orderIndex = 0 } = req.body;
    if (!code?.trim() || !name?.trim()) {
      return res.status(400).json({ success: false, error: 'Mã nhóm và tên nhóm đồng phục không được để trống.' });
    }
    const id = genId('ucat');
    const result = await pool.query(
      `INSERT INTO uniform_categories (id, code, name, description, order_index, status, owner_id)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)
       RETURNING id, code, name, description, order_index AS "orderIndex", status`,
      [id, code.trim().toUpperCase(), name.trim(), description.trim(), Number(orderIndex) || 0, WORKSPACE_ID]
    );
    res.json({ success: true, category: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Mã nhóm hoặc tên nhóm đồng phục đã tồn tại.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================================
// 2. DANH MỤC ĐỒNG PHỤC (UNIFORM ITEMS)
// ============================================================================
router.get('/uniforms/items', async (req, res) => {
  try {
    const { search = '', categoryId = '', status = '' } = req.query;
    const conditions = [];
    const params = [];
    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(ui.code ILIKE $${params.length} OR ui.name ILIKE $${params.length})`);
    }
    if (categoryId) {
      params.push(categoryId);
      conditions.push(`ui.category_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`ui.status = $${params.length}`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT ui.id, ui.code, ui.name, ui.category_id AS "categoryId",
              COALESCE(uc.name, ui.category_name) AS "categoryName",
              ui.item_type AS "itemType", ui.unit, ui.description, ui.image_url AS "imageUrl",
              ui.status, ui.note, ui.created_at AS "createdAt", ui.updated_at AS "updatedAt",
              (
                (SELECT COUNT(*) FROM uniform_allocations ua WHERE ua.item_id = ui.id) +
                (SELECT COUNT(*) FROM uniform_issuances uis WHERE uis.item_id = ui.id) +
                (SELECT COUNT(*) FROM uniform_norm_details und WHERE und.item_id = ui.id)
              )::int AS "usageCount"
       FROM uniform_items ui
       LEFT JOIN uniform_categories uc ON uc.id = ui.category_id
       ${whereClause}
       ORDER BY ui.created_at DESC, ui.code ASC`,
      params
    );
    res.json({ success: true, items: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/items', async (req, res) => {
  const client = await pool.connect();
  try {
    const { code, name, categoryId, itemType, unit = 'Chiếc', description = '', imageUrl = '', status = 'active', note = '' } = req.body;
    if (!code?.trim() || !name?.trim() || !itemType?.trim()) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập đầy đủ Mã, Tên và Loại đồng phục.' });
    }
    await client.query('BEGIN');
    let categoryName = '';
    if (categoryId) {
      const cat = await client.query('SELECT name FROM uniform_categories WHERE id = $1', [categoryId]);
      categoryName = cat.rows[0]?.name || '';
    }
    const id = genId('uitem');
    const result = await client.query(
      `INSERT INTO uniform_items (id, code, name, category_id, category_name, item_type, unit, description, image_url, status, note, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, code, name, category_id AS "categoryId", category_name AS "categoryName",
                 item_type AS "itemType", unit, description, image_url AS "imageUrl", status, note,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [id, code.trim().toUpperCase(), name.trim(), categoryId || null, categoryName, itemType.trim(), unit.trim(), description.trim(), imageUrl, status, note.trim(), WORKSPACE_ID]
    );
    await logUniformAudit(client, {
      entityType: 'uniform_item',
      entityId: id,
      action: 'create',
      actorName: getActorName(req, req.body.actorName),
      summary: `Thêm mới đồng phục ${result.rows[0].code} - ${result.rows[0].name}`,
      afterData: result.rows[0],
    });
    await client.query('COMMIT');
    res.json({ success: true, item: { ...result.rows[0], usageCount: 0 } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Mã đồng phục đã tồn tại trong hệ thống.' });
    }
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.put('/uniforms/items/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { code, name, categoryId, itemType, unit, description = '', imageUrl = '', status = 'active', note = '' } = req.body;
    if (!code?.trim() || !name?.trim() || !itemType?.trim()) {
      return res.status(400).json({ success: false, error: 'Mã, Tên và Loại đồng phục không được để trống.' });
    }
    await client.query('BEGIN');
    const before = await client.query('SELECT * FROM uniform_items WHERE id = $1', [id]);
    if (before.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy đồng phục.' });
    }
    let categoryName = '';
    if (categoryId) {
      const cat = await client.query('SELECT name FROM uniform_categories WHERE id = $1', [categoryId]);
      categoryName = cat.rows[0]?.name || '';
    }
    const result = await client.query(
      `UPDATE uniform_items
       SET code = $1, name = $2, category_id = $3, category_name = $4, item_type = $5,
           unit = $6, description = $7, image_url = $8, status = $9, note = $10, updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING id, code, name, category_id AS "categoryId", category_name AS "categoryName",
                 item_type AS "itemType", unit, description, image_url AS "imageUrl", status, note,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [code.trim().toUpperCase(), name.trim(), categoryId || null, categoryName, itemType.trim(), unit?.trim() || 'Chiếc', description.trim(), imageUrl, status, note.trim(), id]
    );
    await logUniformAudit(client, {
      entityType: 'uniform_item',
      entityId: id,
      action: 'update',
      actorName: getActorName(req, req.body.actorName),
      summary: `Cập nhật đồng phục ${result.rows[0].code} - ${result.rows[0].name}`,
      beforeData: before.rows[0],
      afterData: result.rows[0],
    });
    await client.query('COMMIT');
    res.json({ success: true, item: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Mã đồng phục đã bị trùng.' });
    }
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/uniforms/items/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const nextStatus = status === 'inactive' ? 'inactive' : 'active';
    const result = await pool.query(
      `UPDATE uniform_items SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2
       RETURNING id, code, name, status`,
      [nextStatus, id]
    );
    if (result.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đồng phục.' });
    res.json({ success: true, item: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/uniforms/items/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const usage = await pool.query(
      `SELECT (
        (SELECT COUNT(*) FROM uniform_allocations WHERE item_id = $1) +
        (SELECT COUNT(*) FROM uniform_issuances WHERE item_id = $1) +
        (SELECT COUNT(*) FROM uniform_norm_details WHERE item_id = $1)
      )::int AS cnt`,
      [id]
    );
    if (usage.rows[0].cnt > 0) {
      return res.status(400).json({
        success: false,
        error: 'Không thể xóa đồng phục đã phát sinh định mức hoặc giao dịch cấp phát. Vui lòng chuyển sang trạng thái Ngừng sử dụng.',
      });
    }
    const del = await pool.query('DELETE FROM uniform_items WHERE id = $1 RETURNING id', [id]);
    if (del.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đồng phục.' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/items/import', async (req, res) => {
  const client = await pool.connect();
  try {
    const { items = [] } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Không có dữ liệu import.' });
    }
    await client.query('BEGIN');
    const catsRes = await client.query('SELECT id, name, code FROM uniform_categories');
    const cats = catsRes.rows;
    let inserted = 0;
    let updated = 0;
    const errors = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const code = (row.code || '').toString().trim().toUpperCase();
      const name = (row.name || '').toString().trim();
      const itemType = (row.itemType || row.item_type || 'Áo').toString().trim();
      const unit = (row.unit || 'Chiếc').toString().trim();
      if (!code || !name) {
        errors.push(`Dòng ${i + 1}: Thiếu mã hoặc tên đồng phục`);
        continue;
      }
      const catMatch = cats.find(
        (c) => normalizeStr(c.name) === normalizeStr(row.categoryName) || normalizeStr(c.code) === normalizeStr(row.categoryName)
      );
      const existing = await client.query('SELECT id FROM uniform_items WHERE LOWER(code) = LOWER($1)', [code]);
      if (existing.rowCount > 0) {
        await client.query(
          `UPDATE uniform_items
           SET name = $1, category_id = COALESCE($2, category_id), category_name = COALESCE($3, category_name),
               item_type = $4, unit = $5, description = $6, note = $7, updated_at = CURRENT_TIMESTAMP
           WHERE id = $8`,
          [name, catMatch?.id || null, catMatch?.name || row.categoryName || '', itemType, unit, row.description || '', row.note || '', existing.rows[0].id]
        );
        updated++;
      } else {
        await client.query(
          `INSERT INTO uniform_items (id, code, name, category_id, category_name, item_type, unit, description, status, note, owner_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9, $10)`,
          [genId('uitem'), code, name, catMatch?.id || null, catMatch?.name || row.categoryName || '', itemType, unit, row.description || '', row.note || '', WORKSPACE_ID]
        );
        inserted++;
      }
    }
    await client.query('COMMIT');
    res.json({ success: true, inserted, updated, errors });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 3. DANH MỤC SIZE (SIZES) & QUẢN LÝ SỐ LƯỢNG TỪNG SIZE
// ============================================================================
async function resolveSizeRefs(itemId, categoryId) {
  let resolvedItemId = itemId || null;
  let itemName = '';
  let resolvedCategoryId = categoryId || null;
  let categoryName = '';

  if (resolvedItemId) {
    const itm = await pool.query('SELECT name, category_id, category_name FROM uniform_items WHERE id = $1', [resolvedItemId]);
    if (itm.rowCount > 0) {
      itemName = itm.rows[0].name || '';
      if (!resolvedCategoryId && itm.rows[0].category_id) {
        resolvedCategoryId = itm.rows[0].category_id;
        categoryName = itm.rows[0].category_name || '';
      }
    }
  }
  if (resolvedCategoryId && !categoryName) {
    const cat = await pool.query('SELECT name FROM uniform_categories WHERE id = $1', [resolvedCategoryId]);
    categoryName = cat.rows[0]?.name || '';
  }
  return { resolvedItemId, itemName, resolvedCategoryId, categoryName };
}

router.get('/uniforms/sizes', async (req, res) => {
  try {
    const { itemId = '', categoryId = '', status = '', search = '' } = req.query;
    const conditions = [];
    const params = [];
    if (itemId) {
      params.push(itemId);
      conditions.push(`us.item_id = $${params.length}`);
    }
    if (categoryId) {
      params.push(categoryId);
      conditions.push(`us.category_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`us.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(us.code ILIKE $${params.length} OR us.name ILIKE $${params.length} OR COALESCE(ui.name, us.item_name) ILIKE $${params.length})`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT us.id, us.code, us.name,
              us.item_id AS "itemId",
              COALESCE(ui.name, us.item_name, '') AS "itemName",
              ui.code AS "itemCode",
              COALESCE(ui.unit, '') AS unit,
              us.category_id AS "categoryId",
              COALESCE(uc.name, us.category_name, '') AS "categoryName",
              us.stock_qty AS "stockQty",
              COALESCE(iss_agg.issued_qty, 0)::int AS "issuedQty",
              (us.stock_qty - COALESCE(iss_agg.issued_qty, 0))::int AS "remainingQty",
              us.order_index AS "orderIndex", us.description, us.status,
              us.created_at AS "createdAt", us.updated_at AS "updatedAt",
              (
                (SELECT COUNT(*) FROM employee_uniform_sizes eus WHERE eus.size_id = us.id) +
                (SELECT COUNT(*) FROM uniform_allocations ua WHERE ua.size_id = us.id) +
                (SELECT COUNT(*) FROM uniform_issuances uis WHERE uis.size_id = us.id)
              )::int AS "usageCount"
       FROM uniform_sizes us
       LEFT JOIN uniform_items ui ON ui.id = us.item_id
       LEFT JOIN uniform_categories uc ON uc.id = us.category_id
       LEFT JOIN LATERAL (
         SELECT (
           COALESCE((
             SELECT SUM(uis.issued_qty)
             FROM uniform_issuances uis
             WHERE uis.size_id = us.id
                OR (us.item_id IS NOT NULL AND uis.item_id = us.item_id AND LOWER(TRIM(uis.size_name)) = LOWER(TRIM(us.name)))
           ), 0) +
           COALESCE((
             SELECT SUM(uadj.quantity_delta)
             FROM uniform_adjustments uadj
             WHERE us.item_id IS NOT NULL AND uadj.item_id = us.item_id AND LOWER(TRIM(uadj.size_name)) = LOWER(TRIM(us.name))
           ), 0)
         )::int AS issued_qty
       ) iss_agg ON true
       ${whereClause}
       ORDER BY COALESCE(ui.name, 'zzz') ASC, COALESCE(uc.order_index, 99) ASC, us.order_index ASC, us.name ASC`,
      params
    );
    res.json({ success: true, sizes: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/sizes', async (req, res) => {
  try {
    const { code = '', name, itemId = null, categoryId = null, stockQty = 0, orderIndex = 0, description = '', status = 'active' } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập Tên size.' });
    }
    const resolvedCode = (code?.trim() || name.trim()).toUpperCase();
    const { resolvedItemId, itemName, resolvedCategoryId, categoryName } = await resolveSizeRefs(itemId, categoryId);
    const id = genId('usize');
    const safeStock = Math.max(0, Number(stockQty) || 0);
    // Kiểm tra tổng nhập mới không được nhỏ hơn số lượng đã cấp thực tế
    const issuedCheck = await pool.query(
      `SELECT (
        COALESCE((
          SELECT SUM(uis.issued_qty) FROM uniform_issuances uis
          WHERE uis.size_id = $1 OR ($2::varchar IS NOT NULL AND uis.item_id = $2 AND LOWER(TRIM(uis.size_name)) = LOWER(TRIM($3)))
        ), 0) +
        COALESCE((
          SELECT SUM(uadj.quantity_delta) FROM uniform_adjustments uadj
          WHERE $2::varchar IS NOT NULL AND uadj.item_id = $2 AND LOWER(TRIM(uadj.size_name)) = LOWER(TRIM($3))
        ), 0)
      )::int AS issued_qty`,
      [id, resolvedItemId, name.trim()]
    );
    const currentIssued = issuedCheck.rows[0]?.issued_qty || 0;
    if (safeStock < currentIssued) {
      return res.status(400).json({
        success: false,
        error: `Số lượng tồn/nhập (${safeStock}) không thể nhỏ hơn số lượng đã cấp thực tế (${currentIssued}).`,
      });
    }
    const result = await pool.query(
      `INSERT INTO uniform_sizes (id, code, name, item_id, item_name, category_id, category_name, stock_qty, order_index, description, status, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, code, name, item_id AS "itemId", item_name AS "itemName",
                 category_id AS "categoryId", category_name AS "categoryName",
                 stock_qty AS "stockQty", order_index AS "orderIndex", description, status`,
      [id, resolvedCode, name.trim(), resolvedItemId, itemName, resolvedCategoryId, categoryName, safeStock, Number(orderIndex) || 0, description.trim(), status, WORKSPACE_ID]
    );
    res.json({ success: true, size: { ...result.rows[0], issuedQty: 0, remainingQty: safeStock, usageCount: 0 } });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Size này đã tồn tại cho đồng phục / nhóm đã chọn.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/uniforms/sizes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { code = '', name, itemId = null, categoryId = null, stockQty = 0, orderIndex = 0, description = '', status = 'active' } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ success: false, error: 'Tên size không được để trống.' });
    }
    const resolvedCode = (code?.trim() || name.trim()).toUpperCase();
    const { resolvedItemId, itemName, resolvedCategoryId, categoryName } = await resolveSizeRefs(itemId, categoryId);
    const safeStock = Math.max(0, Number(stockQty) || 0);
    // Kiểm tra tổng nhập mới không được nhỏ hơn số lượng đã cấp thực tế
    const issuedCheck = await pool.query(
      `SELECT (
        COALESCE((
          SELECT SUM(uis.issued_qty) FROM uniform_issuances uis
          WHERE uis.size_id = $1 OR ($2::varchar IS NOT NULL AND uis.item_id = $2 AND LOWER(TRIM(uis.size_name)) = LOWER(TRIM($3)))
        ), 0) +
        COALESCE((
          SELECT SUM(uadj.quantity_delta) FROM uniform_adjustments uadj
          WHERE $2::varchar IS NOT NULL AND uadj.item_id = $2 AND LOWER(TRIM(uadj.size_name)) = LOWER(TRIM($3))
        ), 0)
      )::int AS issued_qty`,
      [id, resolvedItemId, name.trim()]
    );
    const currentIssued = issuedCheck.rows[0]?.issued_qty || 0;
    if (safeStock < currentIssued) {
      return res.status(400).json({
        success: false,
        error: `Số lượng tồn/nhập (${safeStock}) không thể nhỏ hơn số lượng đã cấp thực tế (${currentIssued}).`,
      });
    }
    const result = await pool.query(
      `UPDATE uniform_sizes
       SET code = $1, name = $2, item_id = $3, item_name = $4, category_id = $5, category_name = $6,
           stock_qty = $7, order_index = $8, description = $9, status = $10, updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING id, code, name, item_id AS "itemId", item_name AS "itemName",
                 category_id AS "categoryId", category_name AS "categoryName",
                 stock_qty AS "stockQty", order_index AS "orderIndex", description, status`,
      [resolvedCode, name.trim(), resolvedItemId, itemName, resolvedCategoryId, categoryName, safeStock, Number(orderIndex) || 0, description.trim(), status, id]
    );
    if (result.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy size.' });
    res.json({ success: true, size: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Mã size đã bị trùng cho đồng phục / nhóm này.' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch('/uniforms/sizes/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const nextStatus = req.body.status === 'inactive' ? 'inactive' : 'active';
    const result = await pool.query(
      `UPDATE uniform_sizes SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, status`,
      [nextStatus, id]
    );
    if (result.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy size.' });
    res.json({ success: true, size: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/uniforms/sizes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const usage = await pool.query(
      `SELECT (
        (SELECT COUNT(*) FROM employee_uniform_sizes WHERE size_id = $1) +
        (SELECT COUNT(*) FROM uniform_allocations WHERE size_id = $1) +
        (SELECT COUNT(*) FROM uniform_issuances WHERE size_id = $1)
      )::int AS cnt`,
      [id]
    );
    if (usage.rows[0].cnt > 0) {
      return res.status(400).json({
        success: false,
        error: 'Không thể xóa size đã phát sinh dữ liệu. Vui lòng chuyển sang trạng thái Ngừng sử dụng.',
      });
    }
    await pool.query('DELETE FROM uniform_sizes WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/sizes/bulk-delete', async (req, res) => {
  const client = await pool.connect();
  try {
    const { ids = [] } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Chưa chọn size nào để xóa.' });
    }
    await client.query('BEGIN');
    const checkRes = await client.query(
      `SELECT us.id, us.name,
              (
                (SELECT COUNT(*) FROM employee_uniform_sizes eus WHERE eus.size_id = us.id) +
                (SELECT COUNT(*) FROM uniform_allocations ua WHERE ua.size_id = us.id) +
                (SELECT COUNT(*) FROM uniform_issuances uis WHERE uis.size_id = us.id)
              )::int AS usage_count
       FROM uniform_sizes us
       WHERE us.id = ANY($1::varchar[])`,
      [ids]
    );

    const deletableIds = checkRes.rows.filter((r) => r.usage_count === 0).map((r) => r.id);
    const skippedNames = checkRes.rows.filter((r) => r.usage_count > 0).map((r) => r.name);

    let deletedCount = 0;
    if (deletableIds.length > 0) {
      const del = await client.query('DELETE FROM uniform_sizes WHERE id = ANY($1::varchar[])', [deletableIds]);
      deletedCount = del.rowCount || 0;
    }

    await client.query('COMMIT');
    res.json({
      success: true,
      deletedCount,
      skippedCount: skippedNames.length,
      skippedNames,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 4. SIZE CÁ NHÂN CỦA NHÂN VIÊN (EMPLOYEE UNIFORM SIZES)
// ============================================================================
router.get('/uniforms/employee-sizes', async (req, res) => {
  try {
    const { employeeId = '', itemId = '', department = '', search = '' } = req.query;
    const conditions = [];
    const params = [];
    if (employeeId) {
      params.push(employeeId);
      conditions.push(`eus.employee_id = $${params.length}`);
    }
    if (itemId) {
      params.push(itemId);
      conditions.push(`eus.item_id = $${params.length}`);
    }
    if (department) {
      params.push(department);
      conditions.push(`(e.department = $${params.length} OR e.phong_ban = $${params.length})`);
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(e.msnv ILIKE $${params.length} OR e.full_name ILIKE $${params.length})`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT eus.id, eus.employee_id AS "employeeId", e.msnv, e.full_name AS "fullName",
              e.department, e.chuc_vu AS "jobTitle", e.tinh_trang AS "employeeStatus",
              eus.item_id AS "itemId", ui.code AS "itemCode", ui.name AS "itemName",
              ui.category_id AS "categoryId", ui.item_type AS "itemType",
              eus.size_id AS "sizeId", eus.size_name AS "sizeName",
              eus.updated_by AS "updatedBy", eus.note,
              eus.updated_at AS "updatedAt"
       FROM employee_uniform_sizes eus
       JOIN employees e ON e.id = eus.employee_id
       JOIN uniform_items ui ON ui.id = eus.item_id
       ${whereClause}
       ORDER BY e.full_name ASC, ui.name ASC`,
      params
    );
    res.json({ success: true, employeeSizes: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/uniforms/employee-sizes', async (req, res) => {
  const client = await pool.connect();
  try {
    const { employeeId, itemId, sizeId = null, sizeName = '', note = '' } = req.body;
    if (!employeeId || !itemId || (!sizeId && !sizeName?.trim())) {
      return res.status(400).json({ success: false, error: 'Thiếu thông tin nhân viên, loại đồng phục hoặc size.' });
    }
    await client.query('BEGIN');
    const empRes = await client.query('SELECT id, msnv, full_name FROM employees WHERE id = $1', [employeeId]);
    if (empRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhân viên.' });
    }
    let resolvedSizeName = sizeName.trim();
    if (sizeId) {
      const sz = await client.query('SELECT name FROM uniform_sizes WHERE id = $1', [sizeId]);
      if (sz.rowCount > 0) resolvedSizeName = sz.rows[0].name;
    }
    const actor = getActorName(req, req.body.actorName);
    const result = await client.query(
      `INSERT INTO employee_uniform_sizes (id, employee_id, msnv, item_id, size_id, size_name, updated_by, note, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (employee_id, item_id)
       DO UPDATE SET size_id = EXCLUDED.size_id, size_name = EXCLUDED.size_name,
                     updated_by = EXCLUDED.updated_by, note = EXCLUDED.note, updated_at = CURRENT_TIMESTAMP
       RETURNING id, employee_id AS "employeeId", msnv, item_id AS "itemId", size_id AS "sizeId",
                 size_name AS "sizeName", updated_by AS "updatedBy", note, updated_at AS "updatedAt"`,
      [genId('eus'), employeeId, empRes.rows[0].msnv, itemId, sizeId || null, resolvedSizeName, actor, note.trim(), WORKSPACE_ID]
    );
    await client.query('COMMIT');
    res.json({ success: true, employeeSize: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/uniforms/employee-sizes/bulk', async (req, res) => {
  const client = await pool.connect();
  try {
    const { entries = [] } = req.body;
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ success: false, error: 'Danh sách cập nhật size trống.' });
    }
    await client.query('BEGIN');
    const actor = getActorName(req, req.body.actorName);
    let savedCount = 0;
    for (const entry of entries) {
      if (!entry.employeeId || !entry.itemId || (!entry.sizeId && !entry.sizeName)) continue;
      const emp = await client.query('SELECT msnv FROM employees WHERE id = $1', [entry.employeeId]);
      if (emp.rowCount === 0) continue;
      let resolvedSizeName = (entry.sizeName || '').toString().trim();
      if (entry.sizeId) {
        const sz = await client.query('SELECT name FROM uniform_sizes WHERE id = $1', [entry.sizeId]);
        if (sz.rowCount > 0) resolvedSizeName = sz.rows[0].name;
      }
      await client.query(
        `INSERT INTO employee_uniform_sizes (id, employee_id, msnv, item_id, size_id, size_name, updated_by, note, owner_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (employee_id, item_id)
         DO UPDATE SET size_id = EXCLUDED.size_id, size_name = EXCLUDED.size_name,
                       updated_by = EXCLUDED.updated_by, note = EXCLUDED.note, updated_at = CURRENT_TIMESTAMP`,
        [genId('eus'), entry.employeeId, emp.rows[0].msnv, entry.itemId, entry.sizeId || null, resolvedSizeName, actor, (entry.note || '').trim(), WORKSPACE_ID]
      );
      savedCount++;
    }
    await client.query('COMMIT');
    res.json({ success: true, savedCount });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 5. ĐỊNH MỨC CẤP PHÁT (UNIFORM NORMS)
// ============================================================================
async function loadNormsWithDetails(clientOrPool, onlyActive = false) {
  const where = onlyActive ? `WHERE status = 'active'` : '';
  const normsRes = await clientOrPool.query(
    `SELECT id, code, name, company_name AS "companyName",
            division_id AS "divisionId", division_name AS "divisionName",
            department_id AS "departmentId", department_name AS "departmentName",
            sub_department_id AS "subDepartmentId", sub_department_name AS "subDepartmentName",
            sub_department_ids AS "subDepartmentIds", sub_department_names AS "subDepartmentNames",
            job_title AS "jobTitle", employee_group AS "employeeGroup",
            cycle_type AS "cycleType", cycle_months AS "cycleMonths",
            TO_CHAR(effective_from, 'YYYY-MM-DD') AS "effectiveFrom",
            TO_CHAR(effective_to, 'YYYY-MM-DD') AS "effectiveTo",
            priority, condition_note AS "conditionNote",
            is_exception_allowed AS "isExceptionAllowed",
            status, version, created_at AS "createdAt", updated_at AS "updatedAt"
     FROM uniform_norms
     ${where}
     ORDER BY priority DESC, created_at DESC`
  );
  const detailsRes = await clientOrPool.query(
    `SELECT und.id, und.norm_id AS "normId", und.item_id AS "itemId",
            ui.code AS "itemCode", ui.name AS "itemName", ui.unit,
            ui.category_id AS "categoryId", und.quantity, und.note
     FROM uniform_norm_details und
     JOIN uniform_items ui ON ui.id = und.item_id
     ORDER BY ui.code ASC`
  );
  const detailsByNorm = new Map();
  for (const d of detailsRes.rows) {
    if (!detailsByNorm.has(d.normId)) detailsByNorm.set(d.normId, []);
    detailsByNorm.get(d.normId).push(d);
  }
  return normsRes.rows.map((n) => {
    const { ids, names } = getNormSubDepts(n);
    return {
      ...n,
      subDepartmentIds: ids,
      subDepartmentNames: names,
      details: detailsByNorm.get(n.id) || [],
    };
  });
}

router.get('/uniforms/norms', async (_req, res) => {
  try {
    const norms = await loadNormsWithDetails(pool, false);
    // Phát hiện xung đột giữa các định mức đang hoạt động cùng priority & phạm vi
    const active = norms.filter((n) => n.status === 'active');
    const conflictMap = new Map();
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const aSubIds = a.subDepartmentIds || [];
        const bSubIds = b.subDepartmentIds || [];
        const sameSubDept =
          (aSubIds.length === 0 && bSubIds.length === 0) ||
          (aSubIds.length > 0 && bSubIds.length > 0 && aSubIds.some((id) => bSubIds.includes(id)));
        const sameScope =
          normalizeStr(a.companyName) === normalizeStr(b.companyName) &&
          normalizeStr(a.divisionId) === normalizeStr(b.divisionId) &&
          normalizeStr(a.departmentId) === normalizeStr(b.departmentId) &&
          sameSubDept &&
          normalizeStr(a.jobTitle) === normalizeStr(b.jobTitle) &&
          normalizeStr(a.employeeGroup) === normalizeStr(b.employeeGroup) &&
          Number(a.priority) === Number(b.priority);
        if (sameScope) {
          const aStart = a.effectiveFrom;
          const aEnd = a.effectiveTo || '9999-12-31';
          const bStart = b.effectiveFrom;
          const bEnd = b.effectiveTo || '9999-12-31';
          if (aStart <= bEnd && bStart <= aEnd) {
            conflictMap.set(a.id, [...(conflictMap.get(a.id) || []), b.code]);
            conflictMap.set(b.id, [...(conflictMap.get(b.id) || []), a.code]);
          }
        }
      }
    }
    res.json({
      success: true,
      norms: norms.map((n) => ({
        ...n,
        conflictWith: conflictMap.get(n.id) || [],
      })),
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/norms', async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      code, name, companyName = '', divisionId = '', divisionName = '',
      departmentId = '', departmentName = '',
      jobTitle = '', employeeGroup = 'all', cycleType = 'yearly', cycleMonths = 12,
      effectiveFrom, effectiveTo = null, priority = 10, conditionNote = '',
      isExceptionAllowed = true, status = 'active', details = [],
    } = req.body;
    const { subDepartmentId, subDepartmentName, subDepartmentIds, subDepartmentNames } = normalizeSubDeptPayload(req.body);

    if (!code?.trim() || !name?.trim() || !effectiveFrom) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập Mã định mức, Tên định mức và Ngày bắt đầu áp dụng.' });
    }
    if (!Array.isArray(details) || details.length === 0) {
      return res.status(400).json({ success: false, error: 'Bộ định mức phải có ít nhất 1 loại đồng phục.' });
    }

    await client.query('BEGIN');
    const id = genId('unorm');
    await client.query(
      `INSERT INTO uniform_norms (
        id, code, name, company_name, division_id, division_name, department_id, department_name,
        sub_department_id, sub_department_name, sub_department_ids, sub_department_names,
        job_title, employee_group, cycle_type, cycle_months,
        effective_from, effective_to, priority, condition_note, is_exception_allowed, status, version, owner_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,1,$23)`,
      [
        id, code.trim().toUpperCase(), name.trim(), companyName.trim(),
        divisionId, divisionName, departmentId, departmentName,
        subDepartmentId, subDepartmentName, JSON.stringify(subDepartmentIds), JSON.stringify(subDepartmentNames),
        jobTitle.trim(), employeeGroup,
        cycleType, Number(cycleMonths) || 0, effectiveFrom, effectiveTo || null,
        Number(priority) || 10, conditionNote.trim(), Boolean(isExceptionAllowed), status, WORKSPACE_ID,
      ]
    );

    for (const d of details) {
      const itemRes = await client.query('SELECT code, name, unit FROM uniform_items WHERE id = $1', [d.itemId]);
      if (itemRes.rowCount === 0) continue;
      const item = itemRes.rows[0];
      await client.query(
        `INSERT INTO uniform_norm_details (id, norm_id, item_id, item_code, item_name, unit, quantity, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [genId('und'), id, d.itemId, item.code, item.name, item.unit, Math.max(1, Number(d.quantity) || 1), (d.note || '').trim()]
      );
    }

    await logUniformAudit(client, {
      entityType: 'uniform_norm',
      entityId: id,
      action: 'create',
      actorName: getActorName(req, req.body.actorName),
      summary: `Tạo định mức ${code.trim().toUpperCase()} - ${name.trim()}`,
      afterData: req.body,
    });

    await client.query('COMMIT');
    const norms = await loadNormsWithDetails(pool, false);
    res.json({ success: true, norm: norms.find((n) => n.id === id) });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Mã định mức đã tồn tại.' });
    }
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.put('/uniforms/norms/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      code, name, companyName = '', divisionId = '', divisionName = '',
      departmentId = '', departmentName = '',
      jobTitle = '', employeeGroup = 'all', cycleType = 'yearly', cycleMonths = 12,
      effectiveFrom, effectiveTo = null, priority = 10, conditionNote = '',
      isExceptionAllowed = true, status = 'active', details = [],
    } = req.body;
    const { subDepartmentId, subDepartmentName, subDepartmentIds, subDepartmentNames } = normalizeSubDeptPayload(req.body);

    if (!code?.trim() || !name?.trim() || !effectiveFrom) {
      return res.status(400).json({ success: false, error: 'Mã, Tên và Ngày hiệu lực không được để trống.' });
    }

    await client.query('BEGIN');
    const beforeNorm = (await loadNormsWithDetails(client, false)).find((n) => n.id === id);
    if (!beforeNorm) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy định mức.' });
    }

    await client.query(
      `UPDATE uniform_norms
       SET code = $1, name = $2, company_name = $3, division_id = $4, division_name = $5,
           department_id = $6, department_name = $7, sub_department_id = $8, sub_department_name = $9,
           sub_department_ids = $10, sub_department_names = $11,
           job_title = $12, employee_group = $13, cycle_type = $14, cycle_months = $15,
           effective_from = $16, effective_to = $17, priority = $18, condition_note = $19,
           is_exception_allowed = $20, status = $21, version = version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $22`,
      [
        code.trim().toUpperCase(), name.trim(), companyName.trim(),
        divisionId, divisionName, departmentId, departmentName,
        subDepartmentId, subDepartmentName, JSON.stringify(subDepartmentIds), JSON.stringify(subDepartmentNames),
        jobTitle.trim(), employeeGroup,
        cycleType, Number(cycleMonths) || 0, effectiveFrom, effectiveTo || null,
        Number(priority) || 10, conditionNote.trim(), Boolean(isExceptionAllowed), status, id,
      ]
    );

    await client.query('DELETE FROM uniform_norm_details WHERE norm_id = $1', [id]);
    for (const d of details) {
      const itemRes = await client.query('SELECT code, name, unit FROM uniform_items WHERE id = $1', [d.itemId]);
      if (itemRes.rowCount === 0) continue;
      const item = itemRes.rows[0];
      await client.query(
        `INSERT INTO uniform_norm_details (id, norm_id, item_id, item_code, item_name, unit, quantity, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [genId('und'), id, d.itemId, item.code, item.name, item.unit, Math.max(1, Number(d.quantity) || 1), (d.note || '').trim()]
      );
    }

    const afterNorm = (await loadNormsWithDetails(client, false)).find((n) => n.id === id);
    await logUniformAudit(client, {
      entityType: 'uniform_norm',
      entityId: id,
      action: 'update',
      actorName: getActorName(req, req.body.actorName),
      summary: `Điều chỉnh định mức ${code.trim().toUpperCase()} (v${afterNorm.version})`,
      beforeData: beforeNorm,
      afterData: afterNorm,
    });

    await client.query('COMMIT');
    res.json({ success: true, norm: afterNorm });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/uniforms/norms/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const nextStatus = req.body.status === 'inactive' ? 'inactive' : 'active';
    const result = await pool.query(
      `UPDATE uniform_norms SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, status`,
      [nextStatus, id]
    );
    if (result.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy định mức.' });
    res.json({ success: true, norm: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/uniforms/norms/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const used = await pool.query('SELECT COUNT(*)::int AS cnt FROM uniform_campaign_employees WHERE applied_norm_id = $1', [id]);
    if (used.rows[0].cnt > 0) {
      return res.status(400).json({
        success: false,
        error: 'Định mức đã được áp dụng trong đợt cấp phát. Vui lòng chuyển sang Ngừng sử dụng để bảo toàn lịch sử.',
      });
    }
    await pool.query('DELETE FROM uniform_norms WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/uniforms/norms/:id/history', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, action, actor_name AS "actorName", summary,
              before_data AS "beforeData", after_data AS "afterData",
              created_at AS "createdAt"
       FROM uniform_audit_logs
       WHERE entity_type = 'uniform_norm' AND entity_id = $1
       ORDER BY created_at DESC`,
      [req.params.id]
    );
    res.json({ success: true, history: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/norms/preview', async (req, res) => {
  try {
    const { normId = '', refDate = new Date().toISOString().slice(0, 10), includeResigned = false } = req.body;
    const norms = await loadNormsWithDetails(pool, true);
    const empRes = await pool.query(
      `SELECT id, msnv, full_name AS "fullName", department, don_vi AS "donVi",
              tinh_trang AS "tinhTrang", khoi, phong_ban AS "phongBan", phong_ban_con AS "phongBanCon",
              chuc_vu AS "chucVu", cong_viec AS "congViec", ngay_vao AS "ngayVao", join_date AS "joinDate",
              division_id AS "divisionId", department_id AS "departmentId", sub_department_id AS "subDepartmentId",
              phan_loai AS "phanLoai"
       FROM employees
       ORDER BY full_name ASC`
    );

    const preview = [];
    for (const emp of empRes.rows) {
      if (!includeResigned && normalizeStr(emp.tinhTrang) === 'hết hiệu lực') continue;
      const { bestNorm, conflicts } = matchEmployeeNorms(emp, norms, refDate, 'periodic');
      if (!bestNorm) continue;
      if (normId && bestNorm.id !== normId) continue;
      preview.push({
        employeeId: emp.id,
        msnv: emp.msnv,
        fullName: emp.fullName,
        department: emp.phongBan || emp.department,
        jobTitle: emp.chucVu || emp.congViec || '',
        normId: bestNorm.id,
        normCode: bestNorm.code,
        normName: bestNorm.name,
        hasConflict: conflicts.length > 0,
        conflictNorms: conflicts.map((c) => c.code),
        items: bestNorm.details.map((d) => ({
          itemId: d.itemId,
          itemName: d.itemName,
          unit: d.unit,
          quantity: d.quantity,
        })),
      });
    }
    res.json({ success: true, totalMatched: preview.length, preview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================================
// 6. QUẢN LÝ ĐỢT CẤP PHÁT (UNIFORM CAMPAIGNS & ALLOCATIONS)
// ============================================================================
function filterCampaignEligibleEmployees(empRows, scopeType, scopeConfig = {}) {
  const includeResigned = Boolean(scopeConfig.includeResigned);
  const excludedSet = new Set(Array.isArray(scopeConfig.excludedEmployeeIds) ? scopeConfig.excludedEmployeeIds : []);
  const targetJobTitle = normalizeStr(scopeConfig.jobTitle);

  return empRows.filter((emp) => {
    if (excludedSet.has(emp.id)) return false;
    if (!includeResigned && normalizeStr(emp.tinhTrang) === 'hết hiệu lực') return false;
    if (targetJobTitle) {
      const matchTitle =
        normalizeStr(emp.chucVu).includes(targetJobTitle) ||
        normalizeStr(emp.congViec).includes(targetJobTitle);
      if (!matchTitle) return false;
    }

    if (scopeType === 'branch' && scopeConfig.branch) {
      if (normalizeStr(emp.donVi) !== normalizeStr(scopeConfig.branch)) return false;
    } else if (scopeType === 'department') {
      if (scopeConfig.departmentId && emp.departmentId !== scopeConfig.departmentId) {
        if (!scopeConfig.departmentName || normalizeStr(emp.phongBan || emp.department) !== normalizeStr(scopeConfig.departmentName)) {
          return false;
        }
      } else if (scopeConfig.departmentName && normalizeStr(emp.phongBan || emp.department) !== normalizeStr(scopeConfig.departmentName)) {
        return false;
      }

      if (scopeConfig.subDepartmentId || scopeConfig.subDepartmentName) {
        const matchSubId = scopeConfig.subDepartmentId && emp.subDepartmentId === scopeConfig.subDepartmentId;
        const matchSubName =
          scopeConfig.subDepartmentName &&
          (normalizeStr(emp.phongBanCon) === normalizeStr(scopeConfig.subDepartmentName) ||
            normalizeStr(emp.department) === normalizeStr(scopeConfig.subDepartmentName));
        if (!matchSubId && !matchSubName) return false;
      }
    } else if (scopeType === 'group' && scopeConfig.employeeGroup) {
      const grp = normalizeStr(scopeConfig.employeeGroup);
      if (grp === 'office' && !normalizeStr(emp.khoi).includes('văn phòng')) return false;
      if (grp === 'production' && !normalizeStr(emp.khoi).includes('sản xuất') && !normalizeStr(emp.khoi).includes('sx')) return false;
      if (grp === 'new_hire') {
        const jd = parseDateFlexible(emp.ngayVao || emp.joinDate);
        const days = jd ? Math.floor((new Date() - jd) / 86400000) : 9999;
        if (days > 90) return false;
      }
    } else if (scopeType === 'selected' && Array.isArray(scopeConfig.employeeIds)) {
      if (!scopeConfig.employeeIds.includes(emp.id)) return false;
    }
    return true;
  });
}

async function generateAllocationsForCampaign(client, campaign, actorName) {
  const norms = await loadNormsWithDetails(client, true);
  const scopeConfig = campaign.scope_config || {};

  const empRes = await client.query(
    `SELECT id, msnv, full_name AS "fullName", department, don_vi AS "donVi",
            tinh_trang AS "tinhTrang", khoi, phong_ban AS "phongBan", phong_ban_con AS "phongBanCon",
            chuc_vu AS "chucVu", cong_viec AS "congViec", ngay_vao AS "ngayVao", join_date AS "joinDate",
            division_id AS "divisionId", department_id AS "departmentId", sub_department_id AS "subDepartmentId",
            phan_loai AS "phanLoai"
     FROM employees
     ORDER BY full_name ASC`
  );

  // Lọc nhân viên theo phạm vi
  const eligibleEmployees = filterCampaignEligibleEmployees(empRes.rows, campaign.scope_type, scopeConfig);

  // Tải size cá nhân của tất cả nhân viên
  const sizeRows = await client.query('SELECT employee_id, item_id, size_id, size_name FROM employee_uniform_sizes');
  const sizeMap = new Map();
  for (const s of sizeRows.rows) {
    sizeMap.set(`${s.employee_id}__${s.item_id}`, s);
  }

  const refDate = formatLocalDate(campaign.start_date);
  let addedEmployees = 0;
  let addedAllocations = 0;

  // Tải trước danh sách nhân viên và phân bổ đã có trong đợt để tránh N+1 query
  const existingCeRes = await client.query(
    'SELECT id, employee_id, has_size_warning FROM uniform_campaign_employees WHERE campaign_id = $1',
    [campaign.id]
  );
  const existingCeMap = new Map(existingCeRes.rows.map((r) => [r.employee_id, r]));

  const existingAllocRes = await client.query(
    'SELECT id, employee_id, item_id, issued_qty FROM uniform_allocations WHERE campaign_id = $1',
    [campaign.id]
  );
  const existingAllocMap = new Map(
    existingAllocRes.rows.map((r) => [`${r.employee_id}__${r.item_id}`, r])
  );

  // Tải trước lịch sử cấp phát định kỳ/NV mới của toàn bộ nhân viên (ngoài đợt này)
  const priorIssRes = await client.query(
    `SELECT employee_id, item_id, issued_qty, TO_CHAR(issuance_date, 'YYYY-MM-DD') AS issuance_date
     FROM uniform_issuances
     WHERE transaction_type IN ('campaign', 'new_hire')
       AND (campaign_id IS NULL OR campaign_id <> $1)`,
    [campaign.id]
  );
  const priorIssMap = new Map();
  for (const row of priorIssRes.rows) {
    const key = `${row.employee_id}__${row.item_id}`;
    if (!priorIssMap.has(key)) priorIssMap.set(key, []);
    priorIssMap.get(key).push(row);
  }

  const refDateObj = parseDateFlexible(refDate) || new Date();
  const newCeRows = [];
  const newAllocRows = [];
  const ceWarningUpdates = [];

  for (const emp of eligibleEmployees) {
    const { bestNorm } = matchEmployeeNorms(emp, norms, refDate, campaign.campaign_type);
    if (!bestNorm || bestNorm.details.length === 0) continue;

    const existingCe = existingCeMap.get(emp.id);
    let ceId;
    if (!existingCe) {
      ceId = genId('uce');
      newCeRows.push({
        id: ceId,
        employeeId: emp.id,
        msnv: emp.msnv,
        fullName: emp.fullName,
        department: emp.phongBan || emp.department,
        jobTitle: emp.chucVu || emp.congViec || '',
        joinDate: emp.ngayVao || emp.joinDate || '',
        employeeStatus: emp.tinhTrang || '',
        normId: bestNorm.id,
        normName: bestNorm.name,
        hasSizeWarning: false,
      });
      addedEmployees++;
    } else {
      ceId = existingCe.id;
    }

    let missingSize = false;
    const cycleMonths = Number(bestNorm.cycleMonths || 12);
    const cutoffDate = new Date(refDateObj);
    if (cycleMonths > 0) cutoffDate.setMonth(cutoffDate.getMonth() - cycleMonths);

    for (const detail of bestNorm.details) {
      let prevIssued = 0;
      if (cycleMonths > 0) {
        const txs = priorIssMap.get(`${emp.id}__${detail.itemId}`) || [];
        for (const tx of txs) {
          const txDate = parseDateFlexible(tx.issuance_date);
          if (txDate && txDate >= cutoffDate) {
            prevIssued += Number(tx.issued_qty || 0);
          }
        }
      }

      const normQty = Number(detail.quantity || 0);
      const remaining = Math.max(0, normQty - prevIssued);
      const personalSize = sizeMap.get(`${emp.id}__${detail.itemId}`);
      if (!personalSize) missingSize = true;

      const existAlloc = existingAllocMap.get(`${emp.id}__${detail.itemId}`);
      if (!existAlloc) {
        newAllocRows.push({
          id: genId('ua'),
          ceId,
          employeeId: emp.id,
          itemId: detail.itemId,
          itemCode: detail.itemCode,
          itemName: detail.itemName,
          unit: detail.unit,
          sizeId: personalSize?.size_id || null,
          sizeName: personalSize?.size_name || '',
          normQty,
          prevIssued,
          remaining,
        });
        addedAllocations++;
      } else if (Number(existAlloc.issued_qty) === 0) {
        await client.query(
          `UPDATE uniform_allocations
           SET size_id = COALESCE(NULLIF(size_id, ''), $1),
               size_name = CASE WHEN size_name = '' THEN $2 ELSE size_name END,
               norm_quantity = $3, previously_issued_qty = $4, remaining_allowance_qty = $5,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $6`,
          [personalSize?.size_id || null, personalSize?.size_name || '', normQty, prevIssued, remaining, existAlloc.id]
        );
      }
    }

    if (!existingCe) {
      newCeRows[newCeRows.length - 1].hasSizeWarning = missingSize;
    } else if (existingCe.has_size_warning !== missingSize) {
      ceWarningUpdates.push({ id: ceId, missingSize });
    }
  }

  // Batch insert uniform_campaign_employees
  if (newCeRows.length > 0) {
    await client.query(
      `INSERT INTO uniform_campaign_employees (
        id, campaign_id, employee_id, msnv, full_name, department, job_title, join_date,
        employee_status, applied_norm_id, applied_norm_name, has_size_warning, is_manual
      )
      SELECT * FROM UNNEST(
        $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[],
        $6::varchar[], $7::varchar[], $8::varchar[], $9::varchar[], $10::varchar[],
        $11::varchar[], $12::boolean[], $13::boolean[]
      )`,
      [
        newCeRows.map((r) => r.id),
        newCeRows.map(() => campaign.id),
        newCeRows.map((r) => r.employeeId),
        newCeRows.map((r) => r.msnv),
        newCeRows.map((r) => r.fullName),
        newCeRows.map((r) => r.department),
        newCeRows.map((r) => r.jobTitle),
        newCeRows.map((r) => r.joinDate),
        newCeRows.map((r) => r.employeeStatus),
        newCeRows.map((r) => r.normId),
        newCeRows.map((r) => r.normName),
        newCeRows.map((r) => r.hasSizeWarning),
        newCeRows.map(() => false),
      ]
    );
  }

  // Batch insert uniform_allocations
  if (newAllocRows.length > 0) {
    await client.query(
      `INSERT INTO uniform_allocations (
        id, campaign_id, campaign_employee_id, employee_id, item_id, item_code, item_name, unit,
        size_id, size_name, norm_quantity, previously_issued_qty, remaining_allowance_qty,
        planned_qty, issued_qty, shortage_qty, status, is_manual
      )
      SELECT * FROM UNNEST(
        $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[],
        $6::varchar[], $7::varchar[], $8::varchar[], $9::varchar[], $10::varchar[],
        $11::int[], $12::int[], $13::int[], $14::int[], $15::int[], $16::int[],
        $17::varchar[], $18::boolean[]
      )`,
      [
        newAllocRows.map((r) => r.id),
        newAllocRows.map(() => campaign.id),
        newAllocRows.map((r) => r.ceId),
        newAllocRows.map((r) => r.employeeId),
        newAllocRows.map((r) => r.itemId),
        newAllocRows.map((r) => r.itemCode),
        newAllocRows.map((r) => r.itemName),
        newAllocRows.map((r) => r.unit),
        newAllocRows.map((r) => r.sizeId),
        newAllocRows.map((r) => r.sizeName),
        newAllocRows.map((r) => r.normQty),
        newAllocRows.map((r) => r.prevIssued),
        newAllocRows.map((r) => r.remaining),
        newAllocRows.map((r) => r.remaining),
        newAllocRows.map(() => 0),
        newAllocRows.map((r) => r.remaining),
        newAllocRows.map(() => 'not_issued'),
        newAllocRows.map(() => false),
      ]
    );
  }

  for (const upd of ceWarningUpdates) {
    await client.query(
      'UPDATE uniform_campaign_employees SET has_size_warning = $1 WHERE id = $2',
      [upd.missingSize, upd.id]
    );
  }

  await logUniformAudit(client, {
    entityType: 'uniform_campaign',
    entityId: campaign.id,
    action: 'generate_allocations',
    actorName,
    summary: `Tự động tính danh sách đợt ${campaign.code}: +${addedEmployees} NV, +${addedAllocations} dòng phân bổ`,
  });

  return { addedEmployees, addedAllocations };
}

router.post('/uniforms/campaigns/preview', async (req, res) => {
  try {
    const {
      campaignType = 'periodic',
      scopeType = 'company',
      scopeConfig = {},
      startDate = formatLocalDate(null),
    } = req.body;

    const norms = await loadNormsWithDetails(pool, true);
    const empRes = await pool.query(
      `SELECT id, msnv, full_name AS "fullName", department, don_vi AS "donVi",
              tinh_trang AS "tinhTrang", khoi, phong_ban AS "phongBan", phong_ban_con AS "phongBanCon",
              chuc_vu AS "chucVu", cong_viec AS "congViec", ngay_vao AS "ngayVao", join_date AS "joinDate",
              division_id AS "divisionId", department_id AS "departmentId", sub_department_id AS "subDepartmentId",
              phan_loai AS "phanLoai"
       FROM employees
       ORDER BY full_name ASC`
    );

    const refDate = formatLocalDate(startDate);
    // Khi preview, không lọc excludedEmployeeIds để HR có thể tick/bỏ tick lại
    const previewScopeConfig = { ...scopeConfig, excludedEmployeeIds: [] };
    const eligible = filterCampaignEligibleEmployees(empRes.rows, scopeType, previewScopeConfig);

    const preview = [];
    for (const emp of eligible) {
      const { bestNorm } = matchEmployeeNorms(emp, norms, refDate, campaignType);
      if (!bestNorm || bestNorm.details.length === 0) continue;
      preview.push({
        employeeId: emp.id,
        msnv: emp.msnv,
        fullName: emp.fullName,
        department: emp.phongBan || emp.department,
        subDepartment: emp.phongBanCon || '',
        jobTitle: emp.chucVu || emp.congViec || '',
        normCode: bestNorm.code,
        normName: bestNorm.name,
        items: bestNorm.details.map((d) => `${d.itemName} (${d.quantity} ${d.unit})`).join(', '),
      });
    }

    res.json({ success: true, totalMatched: preview.length, employees: preview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/uniforms/campaigns', async (req, res) => {
  try {
    const { year = '', status = '', campaignType = '', search = '' } = req.query;
    const conditions = [];
    const params = [];
    if (year) {
      params.push(Number(year));
      conditions.push(`uc.year = $${params.length}`);
    }
    if (status) {
      params.push(status);
      conditions.push(`uc.status = $${params.length}`);
    }
    if (campaignType) {
      params.push(campaignType);
      conditions.push(`uc.campaign_type = $${params.length}`);
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(uc.code ILIKE $${params.length} OR uc.name ILIKE $${params.length})`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT uc.id, uc.code, uc.name, uc.year, uc.campaign_type AS "campaignType",
              uc.scope_type AS "scopeType", uc.scope_config AS "scopeConfig",
              TO_CHAR(uc.start_date, 'YYYY-MM-DD') AS "startDate",
              TO_CHAR(uc.end_date, 'YYYY-MM-DD') AS "endDate",
              TO_CHAR(uc.expected_date, 'YYYY-MM-DD') AS "expectedDate",
              uc.pic_name AS "picName", uc.note, uc.status,
              uc.created_at AS "createdAt", uc.updated_at AS "updatedAt",
              COALESCE(emp_agg.employee_count, 0)::int AS "employeeCount",
              COALESCE(alloc_agg.total_planned, 0)::int AS "totalPlanned",
              COALESCE(alloc_agg.total_issued, 0)::int AS "totalIssued",
              COALESCE(alloc_agg.total_shortage, 0)::int AS "totalShortage",
              COALESCE(alloc_agg.missing_size_employees, 0)::int AS "missingSizeEmployees"
       FROM uniform_campaigns uc
       LEFT JOIN (
         SELECT campaign_id, COUNT(DISTINCT employee_id)::int AS employee_count
         FROM uniform_campaign_employees
         GROUP BY campaign_id
       ) emp_agg ON emp_agg.campaign_id = uc.id
       LEFT JOIN (
         SELECT campaign_id,
                COALESCE(SUM(CASE WHEN status = 'declined' THEN 0 ELSE planned_qty END), 0)::int AS total_planned,
                COALESCE(SUM(issued_qty), 0)::int AS total_issued,
                COALESCE(SUM(shortage_qty), 0)::int AS total_shortage,
                COUNT(DISTINCT CASE WHEN size_name = '' OR size_name IS NULL THEN employee_id END)::int AS missing_size_employees
         FROM uniform_allocations
         GROUP BY campaign_id
       ) alloc_agg ON alloc_agg.campaign_id = uc.id
       ${whereClause}
       ORDER BY uc.created_at DESC`,
      params
    );
    res.json({ success: true, campaigns: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/campaigns', async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      name, year = new Date().getFullYear(), campaignType = 'periodic',
      scopeType = 'company', scopeConfig = {}, startDate, endDate = null,
      expectedDate = null, picName = '', note = '', status = 'in_progress',
      autoGenerate = true,
    } = req.body;

    if (!name?.trim() || !startDate) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập Tên đợt cấp phát và Ngày bắt đầu.' });
    }

    await client.query('BEGIN');
    const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM uniform_campaigns WHERE year = $1', [Number(year)]);
    const seq = String(countRes.rows[0].cnt + 1).padStart(3, '0');
    const code = `DP-${year}-${seq}`;
    const id = genId('ucamp');
    const safeStatus = ['draft', 'in_progress', 'completed', 'cancelled'].includes(status) ? status : 'in_progress';

    const campRes = await client.query(
      `INSERT INTO uniform_campaigns (
        id, code, name, year, campaign_type, scope_type, scope_config,
        start_date, end_date, expected_date, pic_name, note, status, owner_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        id, code, name.trim(), Number(year), campaignType, scopeType, JSON.stringify(scopeConfig || {}),
        startDate, endDate || null, expectedDate || null, picName.trim(), note.trim(), safeStatus, WORKSPACE_ID,
      ]
    );

    const actor = getActorName(req, req.body.actorName);
    await logUniformAudit(client, {
      entityType: 'uniform_campaign',
      entityId: id,
      action: 'create',
      actorName: actor,
      summary: `Tạo đợt cấp phát ${code} - ${name.trim()}`,
      afterData: campRes.rows[0],
    });

    if (autoGenerate) {
      await generateAllocationsForCampaign(client, campRes.rows[0], actor);
    }

    await client.query('COMMIT');
    res.json({ success: true, campaignId: id, code });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.get('/uniforms/campaigns/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const campRes = await pool.query(
      `SELECT id, code, name, year, campaign_type AS "campaignType",
              scope_type AS "scopeType", scope_config AS "scopeConfig",
              TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
              TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
              TO_CHAR(expected_date, 'YYYY-MM-DD') AS "expectedDate",
              pic_name AS "picName", note, status,
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM uniform_campaigns WHERE id = $1`,
      [id]
    );
    if (campRes.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đợt cấp phát.' });

    const allocRes = await pool.query(
      `SELECT ua.id, ua.campaign_id AS "campaignId", ua.campaign_employee_id AS "campaignEmployeeId",
              ua.employee_id AS "employeeId", uce.msnv, uce.full_name AS "fullName",
              uce.department, uce.job_title AS "jobTitle", uce.join_date AS "joinDate",
              uce.employee_status AS "employeeStatus", uce.applied_norm_name AS "appliedNormName",
              ua.item_id AS "itemId", ua.item_code AS "itemCode", ua.item_name AS "itemName", ua.unit,
              ui.category_id AS "categoryId",
              ua.size_id AS "sizeId", ua.size_name AS "sizeName",
              ua.norm_quantity AS "normQuantity", ua.previously_issued_qty AS "previouslyIssuedQty",
              ua.remaining_allowance_qty AS "remainingAllowanceQty",
              ua.planned_qty AS "plannedQty", ua.issued_qty AS "issuedQty",
              ua.shortage_qty AS "shortageQty", ua.status, ua.is_manual AS "isManual", ua.note
       FROM uniform_allocations ua
       JOIN uniform_campaign_employees uce ON uce.id = ua.campaign_employee_id
       LEFT JOIN uniform_items ui ON ui.id = ua.item_id
       WHERE ua.campaign_id = $1
       ORDER BY uce.full_name ASC, ua.item_name ASC`,
      [id]
    );

    const empRes = await pool.query(
      `SELECT id, employee_id AS "employeeId", msnv, full_name AS "fullName",
              department, job_title AS "jobTitle", join_date AS "joinDate",
              employee_status AS "employeeStatus", applied_norm_id AS "appliedNormId",
              applied_norm_name AS "appliedNormName", has_size_warning AS "hasSizeWarning",
              is_manual AS "isManual", note
       FROM uniform_campaign_employees
       WHERE campaign_id = $1
       ORDER BY full_name ASC`,
      [id]
    );

    const issRes = await pool.query(
      `SELECT id, issuance_code AS "issuanceCode", allocation_id AS "allocationId",
              employee_id AS "employeeId", msnv, full_name AS "fullName", department,
              item_id AS "itemId", item_code AS "itemCode", item_name AS "itemName", unit,
              size_name AS "sizeName", planned_qty AS "plannedQty", issued_qty AS "issuedQty",
              transaction_type AS "transactionType",
              TO_CHAR(issuance_date, 'YYYY-MM-DD') AS "issuanceDate",
              issued_by AS "issuedBy", receiver_name AS "receiverName",
              reason, is_over_norm AS "isOverNorm", note, status, created_at AS "createdAt"
       FROM uniform_issuances
       WHERE campaign_id = $1
       ORDER BY created_at DESC`,
      [id]
    );

    res.json({
      success: true,
      campaign: campRes.rows[0],
      employees: empRes.rows,
      allocations: allocRes.rows,
      issuances: issRes.rows,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch('/uniforms/campaigns/:id/status', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['draft', 'in_progress', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Trạng thái đợt cấp phát không hợp lệ.' });
    }
    await client.query('BEGIN');
    const before = await client.query('SELECT id, code, status FROM uniform_campaigns WHERE id = $1', [id]);
    if (before.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy đợt cấp phát.' });
    }
    const upd = await client.query(
      `UPDATE uniform_campaigns SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, status`,
      [status, id]
    );
    await logUniformAudit(client, {
      entityType: 'uniform_campaign',
      entityId: id,
      action: 'status_change',
      actorName: getActorName(req, req.body.actorName),
      summary: `Chuyển trạng thái đợt ${before.rows[0].code}: ${before.rows[0].status} → ${status}`,
      beforeData: before.rows[0],
      afterData: upd.rows[0],
    });
    await client.query('COMMIT');
    res.json({ success: true, campaign: upd.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.delete('/uniforms/campaigns/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    const campRes = await client.query('SELECT id, code, name, status FROM uniform_campaigns WHERE id = $1', [id]);
    if (campRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy đợt cấp phát.' });
    }
    const camp = campRes.rows[0];

    // Xóa các điều chỉnh và giao dịch cấp phát thuộc đợt này để tự động hoàn trả số lượng về tồn kho từng size
    await client.query(
      `DELETE FROM uniform_adjustments
       WHERE issuance_id IN (SELECT id FROM uniform_issuances WHERE campaign_id = $1)`,
      [id]
    );
    const delIss = await client.query(
      'DELETE FROM uniform_issuances WHERE campaign_id = $1 RETURNING issued_qty',
      [id]
    );
    const returnedQty = delIss.rows.reduce((sum, r) => sum + Number(r.issued_qty || 0), 0);

    await client.query('DELETE FROM uniform_campaigns WHERE id = $1', [id]);
    await logUniformAudit(client, {
      entityType: 'uniform_campaign',
      entityId: id,
      action: 'delete',
      actorName: getActorName(req, req.body?.actorName),
      summary: `Xóa đợt cấp phát ${camp.code} - ${camp.name} (hoàn trả ${returnedQty} sản phẩm về tồn kho)`,
      beforeData: { ...camp, deletedIssuances: delIss.rowCount, returnedQty },
    });

    await client.query('COMMIT');
    res.json({ success: true, returnedQty });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/uniforms/campaigns/:id/generate', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const camp = await client.query('SELECT * FROM uniform_campaigns WHERE id = $1', [req.params.id]);
    if (camp.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy đợt cấp phát.' });
    }
    const stats = await generateAllocationsForCampaign(client, camp.rows[0], getActorName(req, req.body.actorName));
    await client.query('COMMIT');
    res.json({ success: true, ...stats });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/uniforms/campaigns/:id/allocations', async (req, res) => {
  const client = await pool.connect();
  try {
    const campaignId = req.params.id;
    const { employeeId, itemId, sizeId = null, sizeName = '', plannedQty = 1, note = '' } = req.body;
    if (!employeeId || !itemId) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn nhân viên và loại đồng phục.' });
    }
    await client.query('BEGIN');
    const empRes = await client.query(
      `SELECT id, msnv, full_name AS "fullName", COALESCE(NULLIF(phong_ban,''), department) AS department,
              COALESCE(NULLIF(chuc_vu,''), cong_viec, '') AS "jobTitle",
              COALESCE(NULLIF(ngay_vao,''), join_date, '') AS "joinDate", tinh_trang AS "employeeStatus"
       FROM employees WHERE id = $1`,
      [employeeId]
    );
    const itemRes = await client.query('SELECT id, code, name, unit FROM uniform_items WHERE id = $1', [itemId]);
    if (empRes.rowCount === 0 || itemRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhân viên hoặc đồng phục.' });
    }
    const emp = empRes.rows[0];
    const item = itemRes.rows[0];

    // Kiểm tra tồn kho theo size: không cho phép tồn kho âm
    const stockCheck = await getSizeStockAvailability(client, {
      itemId: item.id,
      sizeId: resolvedSizeId,
      sizeName: resolvedSizeName,
    });
    if (stockCheck.hasTrackedSize && qty > stockCheck.remainingQty) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: `Không đủ tồn kho cho "${item.name}" Size "${resolvedSizeName}": trong kho còn ${Math.max(0, stockCheck.remainingQty)}, không thể cấp ${qty}. Vui lòng giữ nguyên Còn thiếu hoặc nhập thêm hàng vào kho.`,
      });
    }

    let ceRes = await client.query(
      'SELECT id FROM uniform_campaign_employees WHERE campaign_id = $1 AND employee_id = $2',
      [campaignId, employeeId]
    );
    let ceId;
    if (ceRes.rowCount === 0) {
      ceId = genId('uce');
      await client.query(
        `INSERT INTO uniform_campaign_employees (id, campaign_id, employee_id, msnv, full_name, department, job_title, join_date, employee_status, applied_norm_name, is_manual)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Phân bổ thủ công',true)`,
        [ceId, campaignId, emp.id, emp.msnv, emp.fullName, emp.department, emp.jobTitle, emp.joinDate, emp.employeeStatus]
      );
    } else {
      ceId = ceRes.rows[0].id;
    }

    let resolvedSizeName = sizeName.trim();
    if (!resolvedSizeName && sizeId) {
      const sz = await client.query('SELECT name FROM uniform_sizes WHERE id = $1', [sizeId]);
      resolvedSizeName = sz.rows[0]?.name || '';
    }
    if (!resolvedSizeName) {
      const ps = await client.query('SELECT size_id, size_name FROM employee_uniform_sizes WHERE employee_id = $1 AND item_id = $2', [employeeId, itemId]);
      if (ps.rowCount > 0) resolvedSizeName = ps.rows[0].size_name;
    }

    const qty = Math.max(1, Number(plannedQty) || 1);
    const allocId = genId('ua');
    await client.query(
      `INSERT INTO uniform_allocations (
        id, campaign_id, campaign_employee_id, employee_id, item_id, item_code, item_name, unit,
        size_id, size_name, norm_quantity, previously_issued_qty, remaining_allowance_qty,
        planned_qty, issued_qty, shortage_qty, status, is_manual, note
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$11,$11,0,$11,'not_issued',true,$12)`,
      [allocId, campaignId, ceId, employeeId, itemId, item.code, item.name, item.unit, sizeId || null, resolvedSizeName, qty, note.trim()]
    );
    await client.query('COMMIT');
    res.json({ success: true, allocationId: allocId });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(400).json({ success: false, error: 'Nhân viên đã có dòng phân bổ cho loại đồng phục này trong đợt.' });
    }
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.put('/uniforms/allocations/:allocId', async (req, res) => {
  try {
    const { allocId } = req.params;
    const { plannedQty, sizeId, sizeName, status, note } = req.body;
    const cur = await pool.query('SELECT * FROM uniform_allocations WHERE id = $1', [allocId]);
    if (cur.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy dòng phân bổ.' });
    const alloc = cur.rows[0];

    const nextPlanned = plannedQty !== undefined ? Math.max(0, Number(plannedQty)) : alloc.planned_qty;
    if (nextPlanned < alloc.issued_qty) {
      return res.status(400).json({
        success: false,
        error: `Số lượng dự kiến (${nextPlanned}) không thể nhỏ hơn số lượng đã cấp thực tế (${alloc.issued_qty}).`,
      });
    }

    let nextSizeName = sizeName !== undefined ? sizeName.trim() : alloc.size_name;
    let nextSizeId = sizeId !== undefined ? sizeId : alloc.size_id;
    if (sizeId && sizeName === undefined) {
      const sz = await pool.query('SELECT name FROM uniform_sizes WHERE id = $1', [sizeId]);
      if (sz.rowCount > 0) nextSizeName = sz.rows[0].name;
    }

    let nextStatus = status === 'declined' && alloc.issued_qty === 0 ? 'declined' : alloc.status;
    if (nextStatus !== 'declined') {
      if (alloc.issued_qty <= 0) nextStatus = 'not_issued';
      else if (alloc.issued_qty < nextPlanned) nextStatus = 'partial';
      else nextStatus = 'completed';
    }
    const nextShortage = nextStatus === 'declined' ? 0 : Math.max(0, nextPlanned - alloc.issued_qty);

    const upd = await pool.query(
      `UPDATE uniform_allocations
       SET planned_qty = $1, size_id = $2, size_name = $3, shortage_qty = $4, status = $5,
           note = COALESCE($6, note), updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *`,
      [nextPlanned, nextSizeId || null, nextSizeName, nextShortage, nextStatus, note !== undefined ? note : null, allocId]
    );
    res.json({ success: true, allocation: upd.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/allocations/bulk-size', async (req, res) => {
  const client = await pool.connect();
  try {
    const { allocationIds = [], sizeName = '' } = req.body;
    const cleanSize = (sizeName || '').toString().trim();
    if (!Array.isArray(allocationIds) || allocationIds.length === 0 || !cleanSize) {
      return res.status(400).json({ success: false, error: 'Vui lòng chọn dòng phân bổ và Size cần cập nhật.' });
    }
    await client.query('BEGIN');
    const actor = getActorName(req, req.body.actorName);
    const allocsRes = await client.query(
      `SELECT ua.id, ua.employee_id, ua.item_id, e.msnv
       FROM uniform_allocations ua
       JOIN employees e ON e.id = ua.employee_id
       WHERE ua.id = ANY($1::varchar[])`,
      [allocationIds]
    );

    let updated = 0;
    for (const alloc of allocsRes.rows) {
      const { finalSizeId } = await syncIssuedSize(client, {
        allocationId: alloc.id,
        employeeId: alloc.employee_id,
        msnv: alloc.msnv,
        itemId: alloc.item_id,
        sizeId: null,
        sizeName: cleanSize,
        actor,
      });
      await client.query(
        `UPDATE uniform_issuances
         SET size_name = $1, size_id = COALESCE(size_id, $2), updated_at = CURRENT_TIMESTAMP
         WHERE allocation_id = $3 AND (size_name IS NULL OR size_name = '')`,
        [cleanSize, finalSizeId, alloc.id]
      );
      updated++;
    }

    await client.query('COMMIT');
    res.json({ success: true, updated });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.delete('/uniforms/allocations/:allocId', async (req, res) => {
  try {
    const cur = await pool.query('SELECT issued_qty FROM uniform_allocations WHERE id = $1', [req.params.allocId]);
    if (cur.rowCount === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy dòng phân bổ.' });
    if (Number(cur.rows[0].issued_qty) > 0) {
      return res.status(400).json({ success: false, error: 'Không thể hủy phân bổ đã phát sinh giao dịch cấp phát thực tế.' });
    }
    await pool.query('DELETE FROM uniform_allocations WHERE id = $1', [req.params.allocId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/uniforms/campaigns/:id/import-allocations', async (req, res) => {
  const client = await pool.connect();
  try {
    const campaignId = req.params.id;
    const { rows = [] } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, error: 'Không có dữ liệu import.' });
    }
    await client.query('BEGIN');
    let imported = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const msnv = (r.msnv || '').toString().trim();
      const itemCode = (r.itemCode || '').toString().trim().toUpperCase();
      const plannedQty = Math.max(0, Number(r.plannedQty) || 0);
      const sizeName = (r.sizeName || '').toString().trim();
      if (!msnv || !itemCode) {
        errors.push(`Dòng ${i + 1}: Thiếu MSNV hoặc Mã đồng phục`);
        continue;
      }
      const empRes = await client.query('SELECT id, msnv, full_name, department, chuc_vu, ngay_vao, tinh_trang FROM employees WHERE msnv = $1', [msnv]);
      const itemRes = await client.query('SELECT id, code, name, unit FROM uniform_items WHERE UPPER(code) = $1', [itemCode]);
      if (empRes.rowCount === 0 || itemRes.rowCount === 0) {
        errors.push(`Dòng ${i + 1}: Không tìm thấy MSNV ${msnv} hoặc Mã đồng phục ${itemCode}`);
        continue;
      }
      const emp = empRes.rows[0];
      const item = itemRes.rows[0];
      let ceRes = await client.query('SELECT id FROM uniform_campaign_employees WHERE campaign_id = $1 AND employee_id = $2', [campaignId, emp.id]);
      let ceId;
      if (ceRes.rowCount === 0) {
        ceId = genId('uce');
        await client.query(
          `INSERT INTO uniform_campaign_employees (id, campaign_id, employee_id, msnv, full_name, department, job_title, join_date, employee_status, applied_norm_name, is_manual)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Import Excel',true)`,
          [ceId, campaignId, emp.id, emp.msnv, emp.full_name, emp.department, emp.chuc_vu || '', emp.ngay_vao || '', emp.tinh_trang || '']
        );
      } else {
        ceId = ceRes.rows[0].id;
      }

      const existAlloc = await client.query(
        'SELECT id, issued_qty FROM uniform_allocations WHERE campaign_id = $1 AND employee_id = $2 AND item_id = $3',
        [campaignId, emp.id, item.id]
      );
      if (existAlloc.rowCount === 0) {
        await client.query(
          `INSERT INTO uniform_allocations (
            id, campaign_id, campaign_employee_id, employee_id, item_id, item_code, item_name, unit,
            size_name, norm_quantity, previously_issued_qty, remaining_allowance_qty,
            planned_qty, issued_qty, shortage_qty, status, is_manual, note
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$10,$10,0,$10,'not_issued',true,$11)`,
          [genId('ua'), campaignId, ceId, emp.id, item.id, item.code, item.name, item.unit, sizeName, plannedQty, (r.note || '').trim()]
        );
        imported++;
      } else if (Number(existAlloc.rows[0].issued_qty) === 0) {
        await client.query(
          `UPDATE uniform_allocations SET planned_qty = $1, shortage_qty = $1, size_name = COALESCE(NULLIF($2,''), size_name), updated_at = CURRENT_TIMESTAMP WHERE id = $3`,
          [plannedQty, sizeName, existAlloc.rows[0].id]
        );
        imported++;
      }
    }
    await client.query('COMMIT');
    res.json({ success: true, imported, errors });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 7. GHI NHẬN CẤP PHÁT THỰC TẾ & BỔ SUNG / THAY THẾ & ĐIỀU CHỈNH
// ============================================================================
async function nextIssuanceCode(client) {
  const year = new Date().getFullYear();
  const cntRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM uniform_issuances`);
  return `CP-${year}-${String(cntRes.rows[0].cnt + 1).padStart(4, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

router.get('/uniforms/issuances', async (req, res) => {
  try {
    const { campaignId = '', employeeId = '', itemId = '', department = '', sizeName = '', transactionType = '', fromDate = '', toDate = '', search = '' } = req.query;
    const conditions = [];
    const params = [];
    if (campaignId) { params.push(campaignId); conditions.push(`ui.campaign_id = $${params.length}`); }
    if (employeeId) { params.push(employeeId); conditions.push(`ui.employee_id = $${params.length}`); }
    if (itemId) { params.push(itemId); conditions.push(`ui.item_id = $${params.length}`); }
    if (department) { params.push(department); conditions.push(`ui.department = $${params.length}`); }
    if (sizeName) { params.push(sizeName); conditions.push(`ui.size_name = $${params.length}`); }
    if (transactionType) { params.push(transactionType); conditions.push(`ui.transaction_type = $${params.length}`); }
    if (fromDate) { params.push(fromDate); conditions.push(`ui.issuance_date >= $${params.length}::date`); }
    if (toDate) { params.push(toDate); conditions.push(`ui.issuance_date <= $${params.length}::date`); }
    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(ui.msnv ILIKE $${params.length} OR ui.full_name ILIKE $${params.length} OR ui.issuance_code ILIKE $${params.length} OR ui.item_name ILIKE $${params.length})`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT ui.id, ui.issuance_code AS "issuanceCode", ui.campaign_id AS "campaignId",
              uc.code AS "campaignCode", uc.name AS "campaignName",
              ui.allocation_id AS "allocationId", ui.employee_id AS "employeeId",
              ui.msnv, ui.full_name AS "fullName", ui.department,
              ui.item_id AS "itemId", ui.item_code AS "itemCode", ui.item_name AS "itemName", ui.unit,
              ui.size_id AS "sizeId", ui.size_name AS "sizeName",
              ui.planned_qty AS "plannedQty", ui.issued_qty AS "issuedQty",
              ui.transaction_type AS "transactionType",
              TO_CHAR(ui.issuance_date, 'YYYY-MM-DD') AS "issuanceDate",
              ui.issued_by AS "issuedBy", ui.receiver_name AS "receiverName",
              ui.reason, ui.is_over_norm AS "isOverNorm", ui.note, ui.status,
              ui.created_at AS "createdAt"
       FROM uniform_issuances ui
       LEFT JOIN uniform_campaigns uc ON uc.id = ui.campaign_id
       ${whereClause}
       ORDER BY ui.issuance_date DESC, ui.created_at DESC
       LIMIT 500`,
      params
    );
    res.json({ success: true, issuances: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

async function syncIssuedSize(client, { allocationId, employeeId, msnv, itemId, sizeId, sizeName, actor }) {
  const cleanSizeName = (sizeName || '').toString().trim();
  if (!cleanSizeName) return { finalSizeId: sizeId || null, cleanSizeName: '' };

  let finalSizeId = sizeId || null;
  if (!finalSizeId) {
    const szLookup = await client.query(
      `SELECT id FROM uniform_sizes
       WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
       ORDER BY CASE WHEN item_id = $2 THEN 0 ELSE 1 END, order_index ASC
       LIMIT 1`,
      [cleanSizeName, itemId]
    );
    finalSizeId = szLookup.rows[0]?.id || null;
  }

  if (allocationId) {
    await client.query(
      `UPDATE uniform_allocations
       SET size_name = $1, size_id = COALESCE($2, size_id), updated_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [cleanSizeName, finalSizeId, allocationId]
    );
  }

  await client.query(
    `INSERT INTO employee_uniform_sizes (id, employee_id, msnv, item_id, size_id, size_name, updated_by, note, owner_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'Tự động lưu khi cấp phát', $8)
     ON CONFLICT (employee_id, item_id) DO NOTHING`,
    [genId('eus'), employeeId, msnv, itemId, finalSizeId, cleanSizeName, actor, WORKSPACE_ID]
  );

  return { finalSizeId, cleanSizeName };
}

async function getSizeStockAvailability(client, { itemId, sizeId, sizeName }) {
  const cleanSize = (sizeName || '').toString().trim();
  if (!cleanSize && !sizeId) {
    return { hasTrackedSize: false, sizeRowId: null, stockQty: 0, issuedQty: 0, remainingQty: 0 };
  }

  let sizeRow = null;
  if (sizeId) {
    const r = await client.query('SELECT id, name, item_id, stock_qty FROM uniform_sizes WHERE id = $1 FOR UPDATE', [sizeId]);
    if (r.rowCount > 0) sizeRow = r.rows[0];
  }
  if (!sizeRow && itemId && cleanSize) {
    const r = await client.query(
      `SELECT id, name, item_id, stock_qty FROM uniform_sizes
       WHERE item_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2))
       LIMIT 1 FOR UPDATE`,
      [itemId, cleanSize]
    );
    if (r.rowCount > 0) sizeRow = r.rows[0];
  }

  if (!sizeRow) {
    return { hasTrackedSize: false, sizeRowId: null, stockQty: 0, issuedQty: 0, remainingQty: 0 };
  }

  const issRes = await client.query(
    `SELECT (
      COALESCE((
        SELECT SUM(uis.issued_qty)
        FROM uniform_issuances uis
        WHERE uis.size_id = $1
           OR ($2::varchar IS NOT NULL AND uis.item_id = $2 AND LOWER(TRIM(uis.size_name)) = LOWER(TRIM($3)))
      ), 0) +
      COALESCE((
        SELECT SUM(uadj.quantity_delta)
        FROM uniform_adjustments uadj
        WHERE $2::varchar IS NOT NULL AND uadj.item_id = $2 AND LOWER(TRIM(uadj.size_name)) = LOWER(TRIM($3))
      ), 0)
    )::int AS issued_qty`,
    [sizeRow.id, sizeRow.item_id || itemId || null, sizeRow.name]
  );

  const stockQty = Number(sizeRow.stock_qty || 0);
  const issuedQty = Number(issRes.rows[0]?.issued_qty || 0);
  return {
    hasTrackedSize: true,
    sizeRowId: sizeRow.id,
    stockQty,
    issuedQty,
    remainingQty: stockQty - issuedQty,
  };
}

router.post('/uniforms/issuances', async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      allocationId = null, campaignId = null, employeeId, itemId,
      sizeId = null, sizeName = '', issuedQty, transactionType = 'campaign',
      issuanceDate = new Date().toISOString().slice(0, 10),
      issuedBy = '', receiverName = '', reason = '', note = '',
    } = req.body;

    const qty = Number(issuedQty);
    if (!qty || qty <= 0) {
      return res.status(400).json({ success: false, error: 'Số lượng thực cấp phải lớn hơn 0.' });
    }

    await client.query('BEGIN');
    let empId = employeeId;
    let itmId = itemId;
    let campId = campaignId;
    let plannedQty = 0;
    let isOverNorm = false;
    let resolvedSizeId = sizeId;
    let resolvedSizeName = (sizeName || '').trim();

    if (allocationId) {
      const allocRes = await client.query('SELECT * FROM uniform_allocations WHERE id = $1', [allocationId]);
      if (allocRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, error: 'Không tìm thấy dòng phân bổ.' });
      }
      const alloc = allocRes.rows[0];
      empId = alloc.employee_id;
      itmId = alloc.item_id;
      campId = alloc.campaign_id;
      plannedQty = Number(alloc.planned_qty || 0);
      resolvedSizeId = resolvedSizeId || alloc.size_id;
      resolvedSizeName = resolvedSizeName || alloc.size_name;
      if (Number(alloc.issued_qty) + qty > plannedQty) {
        isOverNorm = true;
      }
    } else if (transactionType !== 'campaign') {
      isOverNorm = true;
    }

    if ((transactionType !== 'campaign' || isOverNorm) && !reason?.trim()) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: 'Cấp phát bổ sung/thay thế hoặc vượt định mức bắt buộc phải nhập Lý do cấp.',
      });
    }

    const empRes = await client.query(
      'SELECT id, msnv, full_name, COALESCE(NULLIF(phong_ban,\'\'), department) AS department FROM employees WHERE id = $1',
      [empId]
    );
    const itemRes = await client.query('SELECT id, code, name, unit FROM uniform_items WHERE id = $1', [itmId]);
    if (empRes.rowCount === 0 || itemRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy thông tin nhân viên hoặc đồng phục.' });
    }
    const emp = empRes.rows[0];
    const item = itemRes.rows[0];

    // Kiểm tra tồn kho theo size: không cho phép tồn kho âm
    const stockCheck = await getSizeStockAvailability(client, {
      itemId: item.id,
      sizeId: resolvedSizeId,
      sizeName: resolvedSizeName,
    });
    if (stockCheck.hasTrackedSize && qty > stockCheck.remainingQty) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: `Không đủ tồn kho cho "${item.name}" Size "${resolvedSizeName}": trong kho còn ${Math.max(0, stockCheck.remainingQty)}, không thể cấp ${qty}. Vui lòng giữ nguyên Còn thiếu hoặc nhập thêm hàng vào kho.`,
      });
    }

    const id = genId('uiss');
    const issuanceCode = await nextIssuanceCode(client);
    const actor = getActorName(req, issuedBy);

    const ins = await client.query(
      `INSERT INTO uniform_issuances (
        id, issuance_code, campaign_id, allocation_id, employee_id, msnv, full_name, department,
        item_id, item_code, item_name, unit, size_id, size_name, planned_qty, issued_qty,
        transaction_type, issuance_date, issued_by, receiver_name, reason, is_over_norm, note, status, owner_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,'completed',$24)
      RETURNING *`,
      [
        id, issuanceCode, campId || null, allocationId || null,
        emp.id, emp.msnv, emp.full_name, emp.department,
        item.id, item.code, item.name, item.unit,
        resolvedSizeId || null, resolvedSizeName, plannedQty, qty,
        transactionType, issuanceDate, actor, receiverName.trim() || emp.full_name,
        reason.trim(), isOverNorm, note.trim(), WORKSPACE_ID,
      ]
    );

    const updatedAlloc = await recalculateAllocation(client, allocationId);

    // Đồng bộ size đã chọn khi cấp phát ngược lại vào dòng phân bổ (và size cá nhân nếu nhân viên chưa có)
    if (resolvedSizeName) {
      await syncIssuedSize(client, {
        allocationId,
        employeeId: emp.id,
        msnv: emp.msnv,
        itemId: item.id,
        sizeId: resolvedSizeId,
        sizeName: resolvedSizeName,
        actor,
      });
    }

    await logUniformAudit(client, {
      entityType: 'uniform_issuance',
      entityId: id,
      action: 'issue',
      actorName: actor,
      summary: `Cấp phát ${qty} ${item.unit} ${item.name} (Size ${resolvedSizeName || 'N/A'}) cho ${emp.msnv} - ${emp.full_name}`,
      afterData: ins.rows[0],
    });

    await client.query('COMMIT');
    res.json({ success: true, issuance: ins.rows[0], allocation: updatedAlloc });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/uniforms/issuances/batch', async (req, res) => {
  const client = await pool.connect();
  try {
    const { items = [], issuanceDate = new Date().toISOString().slice(0, 10), issuedBy = '', note = '' } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Chưa chọn dòng phân bổ nào để cấp phát hàng loạt.' });
    }
    await client.query('BEGIN');
    const actor = getActorName(req, issuedBy);
    let processed = 0;
    const partialDetails = [];
    const skippedDetails = [];

    for (const entry of items) {
      const allocRes = await client.query('SELECT * FROM uniform_allocations WHERE id = $1', [entry.allocationId]);
      if (allocRes.rowCount === 0) continue;
      const alloc = allocRes.rows[0];
      const requestedQty = entry.qty !== undefined ? Number(entry.qty) : Number(alloc.shortage_qty || 0);
      if (requestedQty <= 0) continue;

      const empRes = await client.query(
        'SELECT msnv, full_name, COALESCE(NULLIF(phong_ban,\'\'), department) AS department FROM employees WHERE id = $1',
        [alloc.employee_id]
      );
      if (empRes.rowCount === 0) continue;
      const emp = empRes.rows[0];

      const targetSizeName = (entry.sizeName || alloc.size_name || '').trim();
      const targetSizeId = entry.sizeId || alloc.size_id || null;

      // Kiểm tra tồn kho theo size: nếu không đủ thì chỉ cấp đúng số lượng tồn, phần còn lại giữ nguyên Còn thiếu
      const stockCheck = await getSizeStockAvailability(client, {
        itemId: alloc.item_id,
        sizeId: targetSizeId,
        sizeName: targetSizeName,
      });

      let qty = requestedQty;
      if (stockCheck.hasTrackedSize) {
        if (stockCheck.remainingQty <= 0) {
          skippedDetails.push(
            `${emp.msnv} - ${emp.full_name} (${alloc.item_name} Size ${targetSizeName}: hết hàng trong kho, còn thiếu ${requestedQty})`
          );
          continue;
        }
        if (requestedQty > stockCheck.remainingQty) {
          qty = stockCheck.remainingQty;
          partialDetails.push(
            `${emp.msnv} - ${emp.full_name} (${alloc.item_name} Size ${targetSizeName}: cấp ${qty}/${requestedQty} theo tồn kho, còn thiếu ${requestedQty - qty})`
          );
        }
      }

      const issuanceCode = await nextIssuanceCode(client);
      const isOverNorm = Number(alloc.issued_qty) + qty > Number(alloc.planned_qty);
      const { finalSizeId, cleanSizeName } = await syncIssuedSize(client, {
        allocationId: alloc.id,
        employeeId: alloc.employee_id,
        msnv: emp.msnv,
        itemId: alloc.item_id,
        sizeId: targetSizeId,
        sizeName: targetSizeName,
        actor,
      });

      await client.query(
        `INSERT INTO uniform_issuances (
          id, issuance_code, campaign_id, allocation_id, employee_id, msnv, full_name, department,
          item_id, item_code, item_name, unit, size_id, size_name, planned_qty, issued_qty,
          transaction_type, issuance_date, issued_by, receiver_name, reason, is_over_norm, note, status, owner_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'campaign',$17,$18,$19,$20,$21,$22,'completed',$23)`,
        [
          genId('uiss'), issuanceCode, alloc.campaign_id, alloc.id,
          alloc.employee_id, emp.msnv, emp.full_name, emp.department,
          alloc.item_id, alloc.item_code, alloc.item_name, alloc.unit,
          finalSizeId, cleanSizeName, alloc.planned_qty, qty,
          issuanceDate, actor, emp.full_name, isOverNorm ? (entry.reason || 'Cấp phát hàng loạt vượt dự kiến') : '',
          isOverNorm, note || '', WORKSPACE_ID,
        ]
      );
      await recalculateAllocation(client, alloc.id);
      processed++;
    }

    await logUniformAudit(client, {
      entityType: 'uniform_issuance',
      entityId: 'batch',
      action: 'batch_issue',
      actorName: actor,
      summary: `Cấp phát hàng loạt thành công ${processed} dòng phân bổ${skippedDetails.length ? `, bỏ qua ${skippedDetails.length} dòng do thiếu tồn kho` : ''}`,
    });

    await client.query('COMMIT');
    res.json({
      success: true,
      processed,
      partialCount: partialDetails.length,
      partialDetails,
      skippedCount: skippedDetails.length,
      skippedDetails,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.post('/uniforms/adjustments', async (req, res) => {
  const client = await pool.connect();
  try {
    const { issuanceId, adjustmentType = 'return', quantityDelta, reason, adjustmentDate = new Date().toISOString().slice(0, 10), note = '' } = req.body;
    const delta = Number(quantityDelta);
    if (!issuanceId || !delta || !reason?.trim()) {
      return res.status(400).json({ success: false, error: 'Vui lòng nhập đầy đủ số lượng điều chỉnh và lý do.' });
    }
    await client.query('BEGIN');
    const issRes = await client.query('SELECT * FROM uniform_issuances WHERE id = $1', [issuanceId]);
    if (issRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy giao dịch cấp phát gốc.' });
    }
    const iss = issRes.rows[0];
    const actor = getActorName(req, req.body.actorName);
    const signedDelta = adjustmentType === 'correction_increase' ? Math.abs(delta) : -Math.abs(delta);

    const adj = await client.query(
      `INSERT INTO uniform_adjustments (
        id, issuance_id, allocation_id, employee_id, item_id, size_name,
        adjustment_type, quantity_delta, reason, adjusted_by, adjustment_date, note, owner_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [genId('uadj'), iss.id, iss.allocation_id, iss.employee_id, iss.item_id, iss.size_name, adjustmentType, signedDelta, reason.trim(), actor, adjustmentDate, note.trim(), WORKSPACE_ID]
    );
    await client.query(`UPDATE uniform_issuances SET status = 'adjusted', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [iss.id]);
    await recalculateAllocation(client, iss.allocation_id);

    await logUniformAudit(client, {
      entityType: 'uniform_adjustment',
      entityId: adj.rows[0].id,
      action: adjustmentType,
      actorName: actor,
      summary: `Điều chỉnh/Hoàn trả giao dịch ${iss.issuance_code}: ${signedDelta} (${reason.trim()})`,
      afterData: adj.rows[0],
    });
    await client.query('COMMIT');
    res.json({ success: true, adjustment: adj.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================================
// 8. LỊCH SỬ ĐỒNG PHỤC CÁ NHÂN (HỒ SƠ NHÂN VIÊN)
// ============================================================================
router.get('/uniforms/employees/:employeeId/history', async (req, res) => {
  try {
    const { employeeId } = req.params;
    const [sizesRes, allocsRes, issuancesRes, adjRes] = await Promise.all([
      pool.query(
        `SELECT eus.id, eus.item_id AS "itemId", ui.code AS "itemCode", ui.name AS "itemName",
                ui.item_type AS "itemType", eus.size_id AS "sizeId", eus.size_name AS "sizeName",
                eus.updated_by AS "updatedBy", eus.note, eus.updated_at AS "updatedAt"
         FROM employee_uniform_sizes eus
         JOIN uniform_items ui ON ui.id = eus.item_id
         WHERE eus.employee_id = $1
         ORDER BY ui.name ASC`,
        [employeeId]
      ),
      pool.query(
        `SELECT ua.id, ua.campaign_id AS "campaignId", uc.code AS "campaignCode", uc.name AS "campaignName",
                ua.item_name AS "itemName", ua.unit, ua.size_name AS "sizeName",
                ua.norm_quantity AS "normQuantity", ua.planned_qty AS "plannedQty",
                ua.issued_qty AS "issuedQty", ua.shortage_qty AS "shortageQty", ua.status
         FROM uniform_allocations ua
         JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
         WHERE ua.employee_id = $1
         ORDER BY uc.start_date DESC`,
        [employeeId]
      ),
      pool.query(
        `SELECT ui.id, ui.issuance_code AS "issuanceCode", ui.campaign_id AS "campaignId",
                uc.code AS "campaignCode", uc.name AS "campaignName",
                ui.item_id AS "itemId", ui.item_code AS "itemCode", ui.item_name AS "itemName", ui.unit,
                ui.size_name AS "sizeName", ui.issued_qty AS "issuedQty",
                ui.transaction_type AS "transactionType",
                TO_CHAR(ui.issuance_date, 'YYYY-MM-DD') AS "issuanceDate",
                ui.issued_by AS "issuedBy", ui.receiver_name AS "receiverName",
                ui.reason, ui.is_over_norm AS "isOverNorm", ui.note, ui.status
         FROM uniform_issuances ui
         LEFT JOIN uniform_campaigns uc ON uc.id = ui.campaign_id
         WHERE ui.employee_id = $1
         ORDER BY ui.issuance_date DESC, ui.created_at DESC`,
        [employeeId]
      ),
      pool.query(
        `SELECT uadj.id, uadj.issuance_id AS "issuanceId", uadj.adjustment_type AS "adjustmentType",
                uadj.quantity_delta AS "quantityDelta", uadj.reason, uadj.adjusted_by AS "adjustedBy",
                TO_CHAR(uadj.adjustment_date, 'YYYY-MM-DD') AS "adjustmentDate", uadj.note
         FROM uniform_adjustments uadj
         WHERE uadj.employee_id = $1
         ORDER BY uadj.adjustment_date DESC`,
        [employeeId]
      ),
    ]);

    res.json({
      success: true,
      sizes: sizesRes.rows,
      allocations: allocsRes.rows,
      issuances: issuancesRes.rows,
      adjustments: adjRes.rows,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================================================
// 9. DASHBOARD TỔNG QUAN & BÁO CÁO TỔNG HỢP & AUDIT LOGS
// ============================================================================
router.get('/uniforms/dashboard', async (_req, res) => {
  try {
    const [kpiCamp, kpiAlloc, kpiEmp, byTime, byItem, byDept, bySize] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::int AS "totalCampaigns",
               COUNT(*) FILTER (WHERE status = 'in_progress')::int AS "activeCampaigns",
               COUNT(*) FILTER (WHERE status = 'completed')::int AS "completedCampaigns"
        FROM uniform_campaigns
      `),
      pool.query(`
        SELECT COALESCE(SUM(planned_qty), 0)::int AS "totalPlanned",
               COALESCE(SUM(issued_qty), 0)::int AS "totalIssued",
               COALESCE(SUM(shortage_qty), 0)::int AS "totalShortage"
        FROM uniform_allocations ua
        JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
        WHERE uc.status <> 'cancelled'
      `),
      pool.query(`
        WITH emp_agg AS (
          SELECT ua.employee_id,
                 SUM(ua.planned_qty)::int AS planned,
                 SUM(ua.issued_qty)::int AS issued
          FROM uniform_allocations ua
          JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
          WHERE uc.status <> 'cancelled'
          GROUP BY ua.employee_id
        )
        SELECT COUNT(*)::int AS "eligibleEmployees",
               COUNT(*) FILTER (WHERE issued >= planned AND planned > 0)::int AS "receivedFullEmployees",
               COUNT(*) FILTER (WHERE issued > 0 AND issued < planned)::int AS "receivedPartialEmployees",
               COUNT(*) FILTER (WHERE issued = 0)::int AS "notReceivedEmployees"
        FROM emp_agg
      `),
      pool.query(`
        SELECT TO_CHAR(issuance_date, 'YYYY-MM') AS month,
               COALESCE(SUM(issued_qty), 0)::int AS "issuedQty",
               COUNT(*)::int AS "txCount"
        FROM uniform_issuances
        GROUP BY TO_CHAR(issuance_date, 'YYYY-MM')
        ORDER BY month ASC
        LIMIT 12
      `),
      pool.query(`
        SELECT ua.item_name AS "itemName",
               COALESCE(SUM(ua.planned_qty), 0)::int AS "plannedQty",
               COALESCE(SUM(ua.issued_qty), 0)::int AS "issuedQty",
               COALESCE(SUM(ua.shortage_qty), 0)::int AS "shortageQty"
        FROM uniform_allocations ua
        JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
        WHERE uc.status <> 'cancelled'
        GROUP BY ua.item_name
        ORDER BY "plannedQty" DESC
        LIMIT 10
      `),
      pool.query(`
        SELECT COALESCE(NULLIF(uce.department, ''), 'Chưa phân loại') AS department,
               COALESCE(SUM(ua.planned_qty), 0)::int AS "plannedQty",
               COALESCE(SUM(ua.issued_qty), 0)::int AS "issuedQty",
               COALESCE(SUM(ua.shortage_qty), 0)::int AS "shortageQty"
        FROM uniform_allocations ua
        JOIN uniform_campaign_employees uce ON uce.id = ua.campaign_employee_id
        JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
        WHERE uc.status <> 'cancelled'
        GROUP BY COALESCE(NULLIF(uce.department, ''), 'Chưa phân loại')
        ORDER BY "plannedQty" DESC
        LIMIT 10
      `),
      pool.query(`
        SELECT COALESCE(NULLIF(size_name, ''), 'Chưa có size') AS "sizeName",
               COALESCE(SUM(issued_qty), 0)::int AS "issuedQty",
               COALESCE(SUM(planned_qty), 0)::int AS "plannedQty"
        FROM uniform_allocations ua
        JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
        WHERE uc.status <> 'cancelled'
        GROUP BY COALESCE(NULLIF(size_name, ''), 'Chưa có size')
        ORDER BY "plannedQty" DESC
        LIMIT 12
      `),
    ]);

    const camp = kpiCamp.rows[0];
    const alloc = kpiAlloc.rows[0];
    const emp = kpiEmp.rows[0];
    const completionRate = alloc.totalPlanned > 0 ? Math.round((alloc.totalIssued / alloc.totalPlanned) * 1000) / 10 : 0;

    res.json({
      success: true,
      kpi: { ...camp, ...alloc, ...emp, completionRate },
      charts: {
        byTime: byTime.rows,
        byItem: byItem.rows,
        byDept: byDept.rows,
        bySize: bySize.rows,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/uniforms/reports', async (req, res) => {
  try {
    const { campaignId = '', department = '', itemId = '', sizeName = '', status = '', fromDate = '', toDate = '' } = req.query;
    const allocConds = [`uc.status <> 'cancelled'`];
    const allocParams = [];
    if (campaignId) { allocParams.push(campaignId); allocConds.push(`ua.campaign_id = $${allocParams.length}`); }
    if (department) { allocParams.push(department); allocConds.push(`uce.department = $${allocParams.length}`); }
    if (itemId) { allocParams.push(itemId); allocConds.push(`ua.item_id = $${allocParams.length}`); }
    if (sizeName) { allocParams.push(sizeName); allocConds.push(`ua.size_name = $${allocParams.length}`); }
    if (status) { allocParams.push(status); allocConds.push(`ua.status = $${allocParams.length}`); }

    const allocWhere = `WHERE ${allocConds.join(' AND ')}`;

    const issConds = [];
    const issParams = [];
    if (campaignId) { issParams.push(campaignId); issConds.push(`ui.campaign_id = $${issParams.length}`); }
    if (department) { issParams.push(department); issConds.push(`ui.department = $${issParams.length}`); }
    if (itemId) { issParams.push(itemId); issConds.push(`ui.item_id = $${issParams.length}`); }
    if (sizeName) { issParams.push(sizeName); issConds.push(`ui.size_name = $${issParams.length}`); }
    if (fromDate) { issParams.push(fromDate); issConds.push(`ui.issuance_date >= $${issParams.length}::date`); }
    if (toDate) { issParams.push(toDate); issConds.push(`ui.issuance_date <= $${issParams.length}::date`); }
    const issWhere = issConds.length > 0 ? `WHERE ${issConds.join(' AND ')}` : '';

    const [byItem, bySize, byUnit, extraIss] = await Promise.all([
      pool.query(
        `SELECT ua.item_id AS "itemId", ua.item_code AS "itemCode", ua.item_name AS "itemName", ua.unit,
                COALESCE(SUM(ua.planned_qty), 0)::int AS "plannedQty",
                COALESCE(SUM(ua.issued_qty), 0)::int AS "issuedQty",
                COALESCE(SUM(ua.shortage_qty), 0)::int AS "shortageQty"
         FROM uniform_allocations ua
         JOIN uniform_campaign_employees uce ON uce.id = ua.campaign_employee_id
         JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
         ${allocWhere}
         GROUP BY ua.item_id, ua.item_code, ua.item_name, ua.unit
         ORDER BY ua.item_name ASC`,
        allocParams
      ),
      pool.query(
        `SELECT ua.item_name AS "itemName", COALESCE(NULLIF(ua.size_name, ''), 'Chưa có size') AS "sizeName",
                COALESCE(SUM(ua.planned_qty), 0)::int AS "plannedQty",
                COALESCE(SUM(ua.issued_qty), 0)::int AS "issuedQty",
                COALESCE(SUM(ua.shortage_qty), 0)::int AS "shortageQty"
         FROM uniform_allocations ua
         JOIN uniform_campaign_employees uce ON uce.id = ua.campaign_employee_id
         JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
         ${allocWhere}
         GROUP BY ua.item_name, COALESCE(NULLIF(ua.size_name, ''), 'Chưa có size')
         ORDER BY ua.item_name ASC, "sizeName" ASC`,
        allocParams
      ),
      pool.query(
        `SELECT COALESCE(NULLIF(e.don_vi, ''), 'Mặc định') AS "donVi",
                COALESCE(NULLIF(e.khoi, ''), 'Khác') AS khoi,
                COALESCE(NULLIF(uce.department, ''), 'Chưa phân loại') AS department,
                COALESCE(NULLIF(uce.job_title, ''), 'Khác') AS "jobTitle",
                COUNT(DISTINCT ua.employee_id)::int AS "employeeCount",
                COALESCE(SUM(ua.planned_qty), 0)::int AS "plannedQty",
                COALESCE(SUM(ua.issued_qty), 0)::int AS "issuedQty",
                COALESCE(SUM(ua.shortage_qty), 0)::int AS "shortageQty"
         FROM uniform_allocations ua
         JOIN uniform_campaign_employees uce ON uce.id = ua.campaign_employee_id
         JOIN uniform_campaigns uc ON uc.id = ua.campaign_id
         JOIN employees e ON e.id = ua.employee_id
         ${allocWhere}
         GROUP BY 1, 2, 3, 4
         ORDER BY 3 ASC, 4 ASC`,
        allocParams
      ),
      pool.query(
        `SELECT ui.item_id AS "itemId",
                COALESCE(SUM(ui.issued_qty) FILTER (WHERE ui.transaction_type IN ('supplement', 'new_hire', 'special')), 0)::int AS "supplementQty",
                COALESCE(SUM(ui.issued_qty) FILTER (WHERE ui.transaction_type IN ('lost', 'damaged', 'size_change')), 0)::int AS "replacementQty"
         FROM uniform_issuances ui
         ${issWhere}
         GROUP BY ui.item_id`,
        issParams
      ),
    ]);

    const extraMap = new Map(extraIss.rows.map((r) => [r.itemId, r]));
    const mergedByItem = byItem.rows.map((row) => ({
      ...row,
      supplementQty: extraMap.get(row.itemId)?.supplementQty || 0,
      replacementQty: extraMap.get(row.itemId)?.replacementQty || 0,
    }));

    res.json({
      success: true,
      byItem: mergedByItem,
      bySize: bySize.rows,
      byUnit: byUnit.rows,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/uniforms/audit-logs', async (req, res) => {
  try {
    const limit = Math.min(200, Number(req.query.limit) || 100);
    const result = await pool.query(
      `SELECT id, entity_type AS "entityType", entity_id AS "entityId", action,
              actor_name AS "actorName", summary, before_data AS "beforeData",
              after_data AS "afterData", created_at AS "createdAt"
       FROM uniform_audit_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ success: true, logs: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
