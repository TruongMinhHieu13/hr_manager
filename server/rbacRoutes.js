import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import { pool } from './db.js';
import { hashPassword, verifyPassword, syncPermissionsAndMenus } from './rbacDb.js';
import { PERMISSIONS_CATALOG, MODULE_LABELS } from './rbacCatalog.js';
import {
  REMEMBER_SESSION_TTL_DAYS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_HOURS,
  authenticate,
  getClientIp,
  hasPermission,
  hashToken,
  loadUserContext,
  recordAuditLog,
  recordLoginLog,
  requirePermission,
  requireSuperAdmin,
} from './rbacMiddleware.js';
import {
  deleteImportFileAsSuperAdmin,
  recordCentralizedImport,
  resolveSafeStoragePath,
} from './importHistoryService.js';
import { requireAuth } from '../src/middleware/auth.ts';
import { getOrCreateUser } from '../src/db/users.ts';

const router = express.Router();

function isHttpsRequest(req) {
  const xfProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || xfProto === 'https' || req.protocol === 'https');
}

function buildSessionCookieHeader(req, value, maxAgeSeconds) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

function formatUserResponse(ctx) {
  return {
    id: ctx.id,
    username: ctx.username,
    fullName: ctx.fullName,
    email: ctx.email,
    phone: ctx.phone,
    employeeId: ctx.employeeId,
    isSuperAdmin: ctx.isSuperAdmin,
    status: ctx.status,
    lastLoginAt: ctx.lastLoginAt,
    roles: ctx.roles,
    permissions: ctx.permissions,
    allowedMenus: ctx.allowedMenus,
  };
}

// =============================================================================
// 1. AUTHENTICATION (ĐĂNG NHẬP / ĐĂNG XUẤT / PHIÊN HIỆN TẠI)
// =============================================================================
router.post('/auth/login', async (req, res) => {
  const ipAddress = getClientIp(req);
  const userAgent = req.headers['user-agent'] || '';
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.',
    });
  }

  try {
    const userRes = await pool.query(
      `SELECT id, username, password_hash, full_name, status, is_super_admin
       FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
      [username]
    );

    if (userRes.rowCount === 0) {
      await recordLoginLog({
        username,
        ipAddress,
        userAgent,
        status: 'failed',
        failureReason: 'Tài khoản không tồn tại',
      });
      return res.status(401).json({
        success: false,
        error: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    const userRow = userRes.rows[0];
    if (!verifyPassword(password, userRow.password_hash)) {
      await recordLoginLog({
        userId: userRow.id,
        username: userRow.username,
        ipAddress,
        userAgent,
        status: 'failed',
        failureReason: 'Sai mật khẩu',
      });
      return res.status(401).json({
        success: false,
        error: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    if (userRow.status !== 'active') {
      await recordLoginLog({
        userId: userRow.id,
        username: userRow.username,
        ipAddress,
        userAgent,
        status: 'locked',
        failureReason: `Tài khoản đang ở trạng thái: ${userRow.status}`,
      });
      return res.status(403).json({
        success: false,
        error: 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động. Vui lòng liên hệ quản trị viên.',
      });
    }

    // Tạo session token ngẫu nhiên & lưu hash
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const sessionId = `sess_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const ttlMs = rememberMe
      ? REMEMBER_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
      : SESSION_TTL_HOURS * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);

    await pool.query(
      `INSERT INTO user_sessions (id, token_hash, user_id, ip_address, user_agent, remember_me, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [sessionId, tokenHash, userRow.id, ipAddress, userAgent.slice(0, 500), rememberMe, expiresAt]
    );

    await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userRow.id]);

    const ctx = await loadUserContext(userRow.id);

    await recordLoginLog({
      userId: userRow.id,
      username: userRow.username,
      ipAddress,
      userAgent,
      status: 'success',
    });

    await recordAuditLog({
      user: ctx,
      action: 'LOGIN',
      moduleCode: 'auth',
      targetId: userRow.id,
      description: `Đăng nhập hệ thống (${userRow.username})`,
      ipAddress,
    });

    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(req, rawToken, Math.floor(ttlMs / 1000))
    );

    return res.json({
      success: true,
      token: rawToken,
      rememberMe,
      expiresAt: expiresAt.toISOString(),
      user: formatUserResponse(ctx),
    });
  } catch (err) {
    console.error('[Auth Login Error]', err);
    return res.status(500).json({ success: false, error: 'Lỗi đăng nhập hệ thống.' });
  }
});

router.post('/auth/firebase-sync', requireAuth, async (req, res) => {
  const ipAddress = getClientIp(req);
  const userAgent = req.headers['user-agent'] || '';
  try {
    const fbUser = req.firebaseUser;
    const syncedUser = await getOrCreateUser(
      fbUser.uid,
      fbUser.email || '',
      fbUser.name || ''
    );
    const ctx = await loadUserContext(syncedUser.id);
    if (!ctx) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy thông tin tài khoản.' });
    }
    if (ctx.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động.',
      });
    }

    await recordLoginLog({
      userId: ctx.id,
      username: ctx.username,
      ipAddress,
      userAgent,
      status: 'success',
    });

    await recordAuditLog({
      user: ctx,
      action: 'LOGIN',
      moduleCode: 'auth',
      targetId: ctx.id,
      description: `Đăng nhập Google (${ctx.email || ctx.username})`,
      ipAddress,
    });

    return res.json({
      success: true,
      user: formatUserResponse(ctx),
    });
  } catch (err) {
    console.error('[Firebase Auth Sync Error]', err);
    return res.status(500).json({ success: false, error: 'Lỗi đồng bộ tài khoản đăng nhập.' });
  }
});

router.post('/auth/logout', authenticate, async (req, res) => {
  const ipAddress = getClientIp(req);
  const userAgent = req.headers['user-agent'] || '';
  try {
    if (req.sessionId) {
      await pool.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1`, [req.sessionId]);
    }
    await recordLoginLog({
      userId: req.user.id,
      username: req.user.username,
      ipAddress,
      userAgent,
      status: 'logout',
    });
    await recordAuditLog({
      user: req.user,
      action: 'LOGOUT',
      moduleCode: 'auth',
      targetId: req.user.id,
      description: `Đăng xuất hệ thống (${req.user.username})`,
      ipAddress,
    });
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, '', 0));
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/auth/me', authenticate, async (req, res) => {
  return res.json({
    success: true,
    user: formatUserResponse(req.user),
  });
});

router.post('/auth/change-password', authenticate, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({
      success: false,
      error: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới tối thiểu 6 ký tự.',
    });
  }
  try {
    const uRes = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [req.user.id]);
    if (uRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    if (!uRes.rows[0].password_hash) {
      return res.status(400).json({
        success: false,
        error: 'Tài khoản đăng nhập bằng Google không sử dụng mật khẩu nội bộ.',
      });
    }
    if (!verifyPassword(currentPassword, uRes.rows[0].password_hash)) {
      return res.status(400).json({ success: false, error: 'Mật khẩu hiện tại không đúng.' });
    }
    await pool.query(`UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1`, [
      req.user.id,
      hashPassword(newPassword),
    ]);
    await recordAuditLog({
      user: req.user,
      action: 'CHANGE_PASSWORD',
      moduleCode: 'auth',
      targetId: req.user.id,
      description: `Người dùng ${req.user.username} tự đổi mật khẩu`,
      ipAddress: getClientIp(req),
    });
    return res.json({ success: true, message: 'Đổi mật khẩu thành công.' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 2. DASHBOARD PHÂN QUYỀN
// =============================================================================
router.get('/rbac/dashboard', authenticate, requirePermission('rbac.dashboard.view'), async (_req, res) => {
  try {
    const [
      userStats,
      roleStats,
      permStats,
      unassignedUsers,
      importStats,
      recentImports,
      recentAudits,
    ] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'active')::int AS active,
          COUNT(*) FILTER (WHERE status != 'active')::int AS locked,
          COUNT(*) FILTER (WHERE is_super_admin = TRUE)::int AS "superAdmins"
        FROM users
      `),
      pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'active')::int AS active FROM roles`),
      pool.query(`SELECT COUNT(*)::int AS total FROM permissions WHERE status = 'active'`),
      pool.query(`
        SELECT COUNT(*)::int AS cnt
        FROM users u
        WHERE u.is_super_admin = FALSE
          AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id)
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
          COUNT(*) FILTER (WHERE status = 'partial')::int AS partial,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS "last7Days"
        FROM import_histories
      `),
      pool.query(`
        SELECT id, import_code AS "importCode", module_code AS "moduleCode", module_name AS "moduleName",
               original_file_name AS "originalFileName", imported_by_name AS "importedByName",
               total_rows AS "totalRows", success_rows AS "successRows", failed_rows AS "failedRows",
               status, is_deleted AS "isDeleted", created_at AS "createdAt"
        FROM import_histories
        ORDER BY created_at DESC
        LIMIT 8
      `),
      pool.query(`
        SELECT id, username, full_name AS "fullName", action, module_code AS "moduleCode",
               description, ip_address AS "ipAddress", created_at AS "createdAt"
        FROM audit_logs
        ORDER BY created_at DESC
        LIMIT 12
      `),
    ]);

    return res.json({
      success: true,
      data: {
        users: userStats.rows[0],
        roles: roleStats.rows[0],
        permissions: permStats.rows[0],
        unassignedUsersCount: unassignedUsers.rows[0].cnt,
        imports: importStats.rows[0],
        recentImports: recentImports.rows,
        recentAudits: recentAudits.rows,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 3. QUẢN LÝ TÀI KHOẢN (USERS)
// =============================================================================
router.get('/rbac/users', authenticate, requirePermission('rbac.user.view'), async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const roleId = String(req.query.roleId || '').trim();

    const params = [];
    const conditions = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(u.username ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }
    if (status) {
      params.push(status);
      conditions.push(`u.status = $${params.length}`);
    }
    if (roleId) {
      params.push(roleId);
      conditions.push(`EXISTS (SELECT 1 FROM user_roles ur2 WHERE ur2.user_id = u.id AND ur2.role_id = $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const usersRes = await pool.query(
      `SELECT u.id, u.username, u.full_name AS "fullName", u.email, u.phone,
              u.employee_id AS "employeeId", u.is_super_admin AS "isSuperAdmin",
              u.status, u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
              e.msnv AS "employeeMsnv", e.full_name AS "employeeFullName", e.department AS "employeeDepartment",
              COALESCE(
                JSON_AGG(
                  DISTINCT JSONB_BUILD_OBJECT('id', r.id, 'code', r.code, 'name', r.name, 'isSystem', r.is_system)
                ) FILTER (WHERE r.id IS NOT NULL),
                '[]'::json
              ) AS roles
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       ${whereClause}
       GROUP BY u.id, e.msnv, e.full_name, e.department
       ORDER BY u.is_super_admin DESC, u.created_at DESC`,
      params
    );

    return res.json({ success: true, users: usersRes.rows });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/rbac/users/:id', authenticate, requirePermission('rbac.user.view'), async (req, res) => {
  try {
    const ctx = await loadUserContext(req.params.id);
    if (!ctx) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    let linkedEmployee = null;
    if (ctx.employeeId) {
      const empRes = await pool.query(
        `SELECT id, msnv, full_name AS "fullName", department, chuc_vu AS "chucVu" FROM employees WHERE id = $1`,
        [ctx.employeeId]
      );
      linkedEmployee = empRes.rows[0] || null;
    }

    return res.json({
      success: true,
      user: {
        ...formatUserResponse(ctx),
        createdAt: ctx.createdAt,
        linkedEmployee,
        permissionDetails: ctx.permissionDetails,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/rbac/users', authenticate, requirePermission('rbac.user.create'), async (req, res) => {
  const { username, password, fullName, email = '', phone = '', employeeId = null, roleIds = [], isSuperAdmin = false } = req.body || {};
  const cleanUsername = String(username || '').trim();
  const cleanFullName = String(fullName || '').trim();

  if (!cleanUsername || !password || String(password).length < 6 || !cleanFullName) {
    return res.status(400).json({
      success: false,
      error: 'Tên đăng nhập, họ tên và mật khẩu (tối thiểu 6 ký tự) là bắt buộc.',
    });
  }

  if (isSuperAdmin && !req.user.isSuperAdmin) {
    return res.status(403).json({
      success: false,
      error: 'Chỉ ADMIN CHÍNH mới có quyền tạo tài khoản ADMIN CHÍNH.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const dupCheck = await client.query(`SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)`, [cleanUsername]);
    if (dupCheck.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, error: `Tên đăng nhập "${cleanUsername}" đã tồn tại.` });
    }

    const userId = `user_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await client.query(
      `INSERT INTO users (id, username, password_hash, full_name, email, phone, employee_id, is_super_admin, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)`,
      [
        userId,
        cleanUsername,
        hashPassword(password),
        cleanFullName,
        String(email || '').trim(),
        String(phone || '').trim(),
        employeeId || null,
        Boolean(isSuperAdmin),
        req.user.username,
      ]
    );

    const roleIdList = Array.isArray(roleIds) ? roleIds : [];
    for (const rid of roleIdList) {
      const rCheck = await client.query(`SELECT id, code FROM roles WHERE id = $1`, [rid]);
      if (rCheck.rowCount === 0) continue;
      if (rCheck.rows[0].code === 'SUPER_ADMIN' && !req.user.isSuperAdmin) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          error: 'Chỉ ADMIN CHÍNH mới được gán nhóm quyền ADMIN CHÍNH.',
        });
      }
      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id, assigned_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [`ur_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, userId, rid, req.user.username]
      );
    }

    await client.query('COMMIT');

    await recordAuditLog({
      user: req.user,
      action: 'CREATE_USER',
      moduleCode: 'rbac',
      targetId: userId,
      description: `Tạo tài khoản mới "${cleanUsername}" (${cleanFullName})`,
      newData: { username: cleanUsername, fullName: cleanFullName, email, phone, employeeId, roleIds: roleIdList, isSuperAdmin: Boolean(isSuperAdmin) },
      ipAddress: getClientIp(req),
    });

    const ctx = await loadUserContext(userId);
    return res.status(201).json({ success: true, user: formatUserResponse(ctx) });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.put('/rbac/users/:id', authenticate, requirePermission('rbac.user.update'), async (req, res) => {
  const targetId = req.params.id;
  const { fullName, email = '', phone = '', employeeId = null, isSuperAdmin } = req.body || {};

  try {
    const oldRes = await pool.query(`SELECT * FROM users WHERE id = $1`, [targetId]);
    if (oldRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    const oldUser = oldRes.rows[0];

    let nextIsSuperAdmin = oldUser.is_super_admin;
    if (typeof isSuperAdmin === 'boolean' && isSuperAdmin !== oldUser.is_super_admin) {
      if (!req.user.isSuperAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Chỉ ADMIN CHÍNH mới có quyền thay đổi đặc quyền ADMIN CHÍNH.',
        });
      }
      if (!isSuperAdmin && oldUser.is_super_admin) {
        const cntRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = TRUE AND status = 'active' AND id != $1`, [targetId]);
        if (cntRes.rows[0].cnt === 0) {
          return res.status(400).json({
            success: false,
            error: 'Không thể thu hồi quyền ADMIN CHÍNH của tài khoản ADMIN CHÍNH hoạt động cuối cùng.',
          });
        }
      }
      nextIsSuperAdmin = isSuperAdmin;
    }

    await pool.query(
      `UPDATE users
       SET full_name = $2, email = $3, phone = $4, employee_id = $5, is_super_admin = $6,
           permission_version = permission_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [
        targetId,
        String(fullName || oldUser.full_name).trim(),
        String(email || '').trim(),
        String(phone || '').trim(),
        employeeId || null,
        nextIsSuperAdmin,
      ]
    );

    await recordAuditLog({
      user: req.user,
      action: 'UPDATE_USER',
      moduleCode: 'rbac',
      targetId,
      description: `Cập nhật thông tin tài khoản "${oldUser.username}"`,
      oldData: { fullName: oldUser.full_name, email: oldUser.email, phone: oldUser.phone, employeeId: oldUser.employee_id, isSuperAdmin: oldUser.is_super_admin },
      newData: { fullName, email, phone, employeeId, isSuperAdmin: nextIsSuperAdmin },
      ipAddress: getClientIp(req),
    });

    const ctx = await loadUserContext(targetId);
    return res.json({ success: true, user: formatUserResponse(ctx) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/rbac/users/:id/roles', authenticate, requirePermission('rbac.user.update'), async (req, res) => {
  const targetId = req.params.id;
  const roleIds = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(`SELECT id, username, is_super_admin FROM users WHERE id = $1`, [targetId]);
    if (userRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    const targetUser = userRes.rows[0];

    const oldRolesRes = await client.query(
      `SELECT r.id, r.code, r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
      [targetId]
    );

    // Kiểm tra xem có cố gán nhóm quyền SUPER_ADMIN không
    if (roleIds.length > 0) {
      const rolesCheck = await client.query(`SELECT id, code FROM roles WHERE id = ANY($1::text[])`, [roleIds]);
      const hasSuperRole = rolesCheck.rows.some((r) => r.code === 'SUPER_ADMIN');
      if (hasSuperRole && !req.user.isSuperAdmin) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          error: 'Không cho phép tài khoản thông thường gán nhóm quyền ADMIN CHÍNH.',
        });
      }
    }

    await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [targetId]);

    for (const rid of roleIds) {
      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id, assigned_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [`ur_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, targetId, rid, req.user.username]
      );
    }

    await client.query(`UPDATE users SET permission_version = permission_version + 1, updated_at = NOW() WHERE id = $1`, [targetId]);
    await client.query('COMMIT');

    await recordAuditLog({
      user: req.user,
      action: 'ASSIGN_USER_ROLES',
      moduleCode: 'rbac',
      targetId,
      description: `Cập nhật nhóm quyền cho tài khoản "${targetUser.username}"`,
      oldData: { roles: oldRolesRes.rows.map((r) => r.code) },
      newData: { roleIds },
      ipAddress: getClientIp(req),
    });

    const ctx = await loadUserContext(targetId);
    return res.json({ success: true, user: formatUserResponse(ctx) });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.patch('/rbac/users/:id/status', authenticate, requirePermission('rbac.user.update'), async (req, res) => {
  const targetId = req.params.id;
  const nextStatus = String(req.body?.status || '').trim();
  if (!['active', 'locked', 'inactive'].includes(nextStatus)) {
    return res.status(400).json({ success: false, error: 'Trạng thái không hợp lệ.' });
  }

  try {
    const uRes = await pool.query(`SELECT id, username, status, is_super_admin FROM users WHERE id = $1`, [targetId]);
    if (uRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    const target = uRes.rows[0];

    if (target.is_super_admin && nextStatus !== 'active') {
      if (!req.user.isSuperAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Chỉ ADMIN CHÍNH mới được thay đổi trạng thái tài khoản ADMIN CHÍNH.',
        });
      }
      if (targetId === req.user.id) {
        return res.status(400).json({
          success: false,
          error: 'Không thể tự khóa tài khoản ADMIN CHÍNH đang đăng nhập.',
        });
      }
      const cntRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = TRUE AND status = 'active' AND id != $1`,
        [targetId]
      );
      if (cntRes.rows[0].cnt === 0) {
        return res.status(400).json({
          success: false,
          error: 'Không thể khóa tài khoản ADMIN CHÍNH cuối cùng của hệ thống.',
        });
      }
    }

    await pool.query(
      `UPDATE users SET status = $2, permission_version = permission_version + 1, updated_at = NOW() WHERE id = $1`,
      [targetId, nextStatus]
    );

    // Thu hồi toàn bộ phiên đăng nhập khi khóa hoặc ngừng kích hoạt
    if (nextStatus !== 'active') {
      await pool.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [targetId]);
    }

    await recordAuditLog({
      user: req.user,
      action: nextStatus === 'active' ? 'UNLOCK_USER' : 'LOCK_USER',
      moduleCode: 'rbac',
      targetId,
      description: `Thay đổi trạng thái tài khoản "${target.username}" từ ${target.status} thành ${nextStatus}`,
      oldData: { status: target.status },
      newData: { status: nextStatus },
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, status: nextStatus });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/rbac/users/:id/reset-password', authenticate, requirePermission('rbac.user.update'), async (req, res) => {
  const targetId = req.params.id;
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, error: 'Mật khẩu mới phải có tối thiểu 6 ký tự.' });
  }

  try {
    const uRes = await pool.query(`SELECT id, username, is_super_admin FROM users WHERE id = $1`, [targetId]);
    if (uRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản.' });
    }
    const target = uRes.rows[0];
    if (target.is_super_admin && !req.user.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Chỉ ADMIN CHÍNH mới được đặt lại mật khẩu cho tài khoản ADMIN CHÍNH.',
      });
    }

    await pool.query(`UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1`, [
      targetId,
      hashPassword(newPassword),
    ]);
    await pool.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [targetId]);

    await recordAuditLog({
      user: req.user,
      action: 'RESET_USER_PASSWORD',
      moduleCode: 'rbac',
      targetId,
      description: `Đặt lại mật khẩu cho tài khoản "${target.username}"`,
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, message: 'Đặt lại mật khẩu thành công.' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 4. QUẢN LÝ NHÓM QUYỀN (ROLES) & THIẾT LẬP QUYỀN
// =============================================================================
router.get('/rbac/roles', authenticate, requirePermission(['rbac.role.view', 'rbac.user.view']), async (_req, res) => {
  try {
    const rolesRes = await pool.query(`
      SELECT r.id, r.code, r.name, r.description, r.is_system AS "isSystem", r.status,
             r.created_by AS "createdBy", r.created_at AS "createdAt", r.updated_at AS "updatedAt",
             COUNT(DISTINCT ur.user_id)::int AS "userCount",
             COUNT(DISTINCT rp.permission_id)::int AS "permissionCount"
      FROM roles r
      LEFT JOIN user_roles ur ON ur.role_id = r.id
      LEFT JOIN role_permissions rp ON rp.role_id = r.id
      GROUP BY r.id
      ORDER BY r.is_system DESC, r.created_at ASC
    `);
    return res.json({ success: true, roles: rolesRes.rows });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/rbac/roles/:id', authenticate, requirePermission('rbac.role.view'), async (req, res) => {
  try {
    const roleRes = await pool.query(
      `SELECT id, code, name, description, is_system AS "isSystem", status, created_by AS "createdBy", created_at AS "createdAt"
       FROM roles WHERE id = $1`,
      [req.params.id]
    );
    if (roleRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhóm quyền.' });
    }
    const permRes = await pool.query(
      `SELECT p.id, p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
      [req.params.id]
    );
    return res.json({
      success: true,
      role: roleRes.rows[0],
      permissionIds: permRes.rows.map((p) => p.id),
      permissionCodes: permRes.rows.map((p) => p.code),
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/rbac/roles', authenticate, requirePermission('rbac.role.create'), async (req, res) => {
  const { code, name, description = '', status = 'active' } = req.body || {};
  const cleanCode = String(code || '').trim().toUpperCase().replace(/\s+/g, '_');
  const cleanName = String(name || '').trim();
  if (!cleanCode || !cleanName) {
    return res.status(400).json({ success: false, error: 'Mã nhóm quyền và tên nhóm quyền là bắt buộc.' });
  }
  if (cleanCode === 'SUPER_ADMIN') {
    return res.status(400).json({ success: false, error: 'Mã SUPER_ADMIN được bảo lưu cho hệ thống.' });
  }

  try {
    const dup = await pool.query(`SELECT 1 FROM roles WHERE code = $1`, [cleanCode]);
    if (dup.rowCount > 0) {
      return res.status(409).json({ success: false, error: `Mã nhóm quyền "${cleanCode}" đã tồn tại.` });
    }
    const roleId = `role_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await pool.query(
      `INSERT INTO roles (id, code, name, description, is_system, status, created_by)
       VALUES ($1, $2, $3, $4, FALSE, $5, $6)`,
      [roleId, cleanCode, cleanName, String(description || '').trim(), status === 'inactive' ? 'inactive' : 'active', req.user.username]
    );

    await recordAuditLog({
      user: req.user,
      action: 'CREATE_ROLE',
      moduleCode: 'rbac',
      targetId: roleId,
      description: `Tạo nhóm quyền "${cleanName}" (${cleanCode})`,
      newData: { code: cleanCode, name: cleanName, description },
      ipAddress: getClientIp(req),
    });

    return res.status(201).json({ success: true, id: roleId });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/rbac/roles/:id/copy', authenticate, requirePermission('rbac.role.create'), async (req, res) => {
  const sourceId = req.params.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const srcRes = await client.query(`SELECT * FROM roles WHERE id = $1`, [sourceId]);
    if (srcRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhóm quyền nguồn.' });
    }
    const src = srcRes.rows[0];
    const newCode = String(req.body?.code || `${src.code}_COPY_${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const newName = String(req.body?.name || `${src.name} (Bản sao)`).trim();
    const newId = `role_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    await client.query(
      `INSERT INTO roles (id, code, name, description, is_system, status, created_by)
       VALUES ($1, $2, $3, $4, FALSE, 'active', $5)`,
      [newId, newCode, newName, src.description, req.user.username]
    );

    // Sao chép quyền (loại trừ các quyền is_admin_only để bảo vệ nguyên tắc ADMIN CHÍNH)
    const srcPerms = await client.query(
      `SELECT p.id FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = $1 AND p.is_admin_only = FALSE`,
      [sourceId]
    );
    for (const p of srcPerms.rows) {
      await client.query(
        `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [`rp_${newId}_${p.id}`, newId, p.id]
      );
    }

    await client.query('COMMIT');
    await recordAuditLog({
      user: req.user,
      action: 'COPY_ROLE',
      moduleCode: 'rbac',
      targetId: newId,
      description: `Sao chép nhóm quyền "${src.name}" thành "${newName}"`,
      newData: { sourceRoleId: sourceId, newCode, newName },
      ipAddress: getClientIp(req),
    });
    return res.status(201).json({ success: true, id: newId });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.put('/rbac/roles/:id', authenticate, requirePermission('rbac.role.update'), async (req, res) => {
  const { name, description = '', status = 'active' } = req.body || {};
  try {
    const oldRes = await pool.query(`SELECT * FROM roles WHERE id = $1`, [req.params.id]);
    if (oldRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhóm quyền.' });
    }
    const old = oldRes.rows[0];
    if (old.is_system && status === 'inactive') {
      return res.status(400).json({ success: false, error: 'Không thể ngừng hoạt động nhóm quyền hệ thống.' });
    }
    await pool.query(
      `UPDATE roles SET name = $2, description = $3, status = $4, updated_at = NOW() WHERE id = $1`,
      [req.params.id, String(name || old.name).trim(), String(description || '').trim(), status === 'inactive' ? 'inactive' : 'active']
    );
    await recordAuditLog({
      user: req.user,
      action: 'UPDATE_ROLE',
      moduleCode: 'rbac',
      targetId: req.params.id,
      description: `Cập nhật thông tin nhóm quyền "${old.name}"`,
      oldData: { name: old.name, description: old.description, status: old.status },
      newData: { name, description, status },
      ipAddress: getClientIp(req),
    });
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/rbac/roles/:id/permissions', authenticate, requirePermission('rbac.role.update'), async (req, res) => {
  const roleId = req.params.id;
  const permissionIds = Array.isArray(req.body?.permissionIds) ? req.body.permissionIds : [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const roleRes = await client.query(`SELECT * FROM roles WHERE id = $1`, [roleId]);
    if (roleRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhóm quyền.' });
    }
    const role = roleRes.rows[0];
    if (role.code === 'SUPER_ADMIN') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        error: 'Nhóm quyền ADMIN CHÍNH mặc định có toàn quyền hệ thống, không thể sửa đổi.',
      });
    }

    // Kiểm tra quyền đặc biệt is_admin_only
    if (permissionIds.length > 0) {
      const adminOnlyCheck = await client.query(
        `SELECT code FROM permissions WHERE id = ANY($1::text[]) AND is_admin_only = TRUE`,
        [permissionIds]
      );
      if (adminOnlyCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          success: false,
          error: `Không được phép gán quyền đặc biệt của ADMIN CHÍNH (${adminOnlyCheck.rows.map((r) => r.code).join(', ')}) vào nhóm quyền thông thường.`,
        });
      }
    }

    const oldPermsRes = await client.query(
      `SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`,
      [roleId]
    );

    await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
    for (const pid of permissionIds) {
      await client.query(
        `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [`rp_${roleId}_${pid}`, roleId, pid]
      );
    }

    // Tăng permission_version cho các user thuộc nhóm quyền này
    await client.query(
      `UPDATE users SET permission_version = permission_version + 1
       WHERE id IN (SELECT user_id FROM user_roles WHERE role_id = $1)`,
      [roleId]
    );

    await client.query('COMMIT');

    await recordAuditLog({
      user: req.user,
      action: 'UPDATE_ROLE_PERMISSIONS',
      moduleCode: 'rbac',
      targetId: roleId,
      description: `Cập nhật ${permissionIds.length} quyền cho nhóm "${role.name}" (${role.code})`,
      oldData: { permissionCount: oldPermsRes.rowCount },
      newData: { permissionCount: permissionIds.length },
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, permissionCount: permissionIds.length });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    return res.status(500).json({ success: false, error: err.message });
  } finally {
    client.release();
  }
});

router.delete('/rbac/roles/:id', authenticate, requirePermission('rbac.role.delete'), async (req, res) => {
  const roleId = req.params.id;
  try {
    const roleRes = await pool.query(`SELECT * FROM roles WHERE id = $1`, [roleId]);
    if (roleRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy nhóm quyền.' });
    }
    const role = roleRes.rows[0];
    if (role.is_system) {
      return res.status(400).json({ success: false, error: 'Không thể xóa nhóm quyền hệ thống.' });
    }
    const usageRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM user_roles WHERE role_id = $1`, [roleId]);
    if (usageRes.rows[0].cnt > 0) {
      return res.status(400).json({
        success: false,
        error: `Nhóm quyền đang được gán cho ${usageRes.rows[0].cnt} tài khoản. Vui lòng gỡ khỏi các tài khoản hoặc chuyển sang trạng thái Ngừng hoạt động.`,
      });
    }
    await pool.query(`DELETE FROM roles WHERE id = $1`, [roleId]);
    await recordAuditLog({
      user: req.user,
      action: 'DELETE_ROLE',
      moduleCode: 'rbac',
      targetId: roleId,
      description: `Xóa nhóm quyền "${role.name}" (${role.code})`,
      oldData: { code: role.code, name: role.name },
      ipAddress: getClientIp(req),
    });
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 5. DANH MỤC QUYỀN & ĐỒNG BỘ QUYỀN
// =============================================================================
router.get('/rbac/permissions', authenticate, requirePermission(['rbac.permission.view', 'rbac.role.view']), async (_req, res) => {
  try {
    const [permsRes, menusRes, mpRes] = await Promise.all([
      pool.query(`
        SELECT p.id, p.code, p.name, p.module_code AS "moduleCode", p.group_code AS "groupCode",
               p.description, p.is_sensitive AS "isSensitive", p.is_admin_only AS "isAdminOnly", p.status,
               COUNT(DISTINCT rp.role_id)::int AS "assignedRoleCount"
        FROM permissions p
        LEFT JOIN role_permissions rp ON rp.permission_id = p.id
        GROUP BY p.id
        ORDER BY p.module_code, p.code
      `),
      pool.query(`SELECT id, code, parent_code AS "parentCode", name, order_index AS "orderIndex" FROM system_menus ORDER BY order_index ASC`),
      pool.query(`SELECT menu_code AS "menuCode", permission_code AS "permissionCode" FROM menu_permissions`),
    ]);

    const catalogCodes = new Set(PERMISSIONS_CATALOG.map((p) => p.code));
    const permissions = permsRes.rows.map((p) => ({
      ...p,
      moduleName: MODULE_LABELS[p.moduleCode] || p.moduleCode,
      isUnassigned: p.assignedRoleCount === 0,
      isOrphaned: !catalogCodes.has(p.code),
    }));

    return res.json({
      success: true,
      permissions,
      menus: menusRes.rows,
      menuPermissions: mpRes.rows,
      moduleLabels: MODULE_LABELS,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/rbac/permissions/sync', authenticate, requirePermission('rbac.permission.sync'), async (req, res) => {
  try {
    const result = await syncPermissionsAndMenus();
    await recordAuditLog({
      user: req.user,
      action: 'SYNC_PERMISSIONS',
      moduleCode: 'rbac',
      description: `Đồng bộ danh mục quyền (${result.permissionCount} quyền, ${result.menuCount} menu)`,
      ipAddress: getClientIp(req),
    });
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// =============================================================================
// 6. QUẢN LÝ LỊCH SỬ IMPORT FILE TẬP TRUNG
// =============================================================================
function canViewImportHistoryForModule(user, moduleCode) {
  if (!user) return false;
  if (user.isSuperAdmin || hasPermission(user, 'import_history.view')) return true;
  if (!moduleCode) return false;
  const modulePermMap = {
    employees: ['employee.view', 'employee.import'],
    contracts: ['contract.view', 'contract.import'],
    resignation: ['resignation.view', 'resignation.import'],
    uniforms: ['uniform.item.view', 'uniform.size.view', 'uniform.campaign.view'],
  };
  const allowed = modulePermMap[moduleCode] || [];
  return hasPermission(user, allowed);
}

router.get('/import-histories', authenticate, async (req, res) => {
  const moduleCode = String(req.query.moduleCode || '').trim();
  if (!canViewImportHistoryForModule(req.user, moduleCode)) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền xem lịch sử Import file.',
    });
  }

  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (page - 1) * limit;

    const params = [];
    const conds = [];

    if (moduleCode) {
      params.push(moduleCode);
      conds.push(`module_code = $${params.length}`);
    }
    if (status === 'deleted') {
      conds.push(`is_deleted = TRUE`);
    } else if (status) {
      params.push(status);
      conds.push(`status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      conds.push(`(original_file_name ILIKE $${params.length} OR import_code ILIKE $${params.length} OR imported_by_name ILIKE $${params.length})`);
    }
    if (fromDate) {
      params.push(fromDate);
      conds.push(`created_at >= $${params.length}::date`);
    }
    if (toDate) {
      params.push(toDate);
      conds.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM import_histories ${where}`, params);
    const total = countRes.rows[0].total;

    params.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT id, import_code AS "importCode", module_code AS "moduleCode", module_name AS "moduleName",
              original_file_name AS "originalFileName", file_extension AS "fileExtension",
              file_size AS "fileSize", file_hash AS "fileHash",
              imported_by AS "importedBy", imported_by_name AS "importedByName",
              started_at AS "startedAt", completed_at AS "completedAt",
              total_rows AS "totalRows", success_rows AS "successRows", failed_rows AS "failedRows",
              status, error_summary AS "errorSummary",
              (error_file_path != '') AS "hasErrorFile",
              is_deleted AS "isDeleted", deleted_at AS "deletedAt",
              deleted_by_name AS "deletedByName", deletion_reason AS "deletionReason",
              created_at AS "createdAt"
       FROM import_histories
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({
      success: true,
      items: rowsRes.rows,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/import-histories/record', authenticate, async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.moduleCode || !body.originalFileName) {
      return res.status(400).json({ success: false, error: 'Thiếu moduleCode hoặc originalFileName.' });
    }
    const result = await recordCentralizedImport({
      moduleCode: body.moduleCode,
      moduleName: body.moduleName || '',
      originalFileName: body.originalFileName,
      fileBase64: body.fileBase64 || '',
      fileMimeType: body.fileMimeType || '',
      user: req.user,
      startedAt: body.startedAt,
      completedAt: body.completedAt,
      totalRows: body.totalRows || 0,
      successRows: body.successRows || 0,
      failedRows: body.failedRows || 0,
      status: body.status || '',
      errorSummary: body.errorSummary || '',
      details: Array.isArray(body.details) ? body.details : [],
      errorFileBase64: body.errorFileBase64 || '',
      errorFileName: body.errorFileName || '',
      ipAddress: getClientIp(req),
    });
    return res.status(201).json({ success: true, record: result });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/import-histories/:id', authenticate, async (req, res) => {
  try {
    const histRes = await pool.query(
      `SELECT id, import_code AS "importCode", module_code AS "moduleCode", module_name AS "moduleName",
              original_file_name AS "originalFileName", file_extension AS "fileExtension",
              file_size AS "fileSize", file_mime_type AS "fileMimeType", file_hash AS "fileHash",
              uploaded_by AS "uploadedBy", imported_by AS "importedBy", imported_by_name AS "importedByName",
              started_at AS "startedAt", completed_at AS "completedAt",
              total_rows AS "totalRows", success_rows AS "successRows", failed_rows AS "failedRows",
              status, error_summary AS "errorSummary",
              (error_file_path != '') AS "hasErrorFile",
              is_deleted AS "isDeleted", deleted_at AS "deletedAt",
              deleted_by AS "deletedBy", deleted_by_name AS "deletedByName", deletion_reason AS "deletionReason",
              created_at AS "createdAt"
       FROM import_histories WHERE id = $1`,
      [req.params.id]
    );
    if (histRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi lịch sử Import.' });
    }
    const item = histRes.rows[0];
    if (!hasPermission(req.user, 'import_history.view_detail') && !canViewImportHistoryForModule(req.user, item.moduleCode)) {
      return res.status(403).json({ success: false, error: 'Bạn không có quyền xem chi tiết lần Import này.' });
    }

    const detailStatus = String(req.query.detailStatus || '').trim();
    const detailParams = [item.id];
    let detailWhere = 'WHERE import_history_id = $1';
    if (detailStatus === 'success' || detailStatus === 'failed') {
      detailParams.push(detailStatus);
      detailWhere += ' AND status = $2';
    }
    const detailsRes = await pool.query(
      `SELECT id, row_number AS "rowNumber", record_identifier AS "recordIdentifier",
              status, error_message AS "errorMessage", result_data AS "resultData"
       FROM import_history_details
       ${detailWhere}
       ORDER BY row_number ASC
       LIMIT 500`,
      detailParams
    );

    return res.json({ success: true, item, details: detailsRes.rows });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/import-histories/:id/download', authenticate, requirePermission('import_history.download'), async (req, res) => {
  try {
    const histRes = await pool.query(`SELECT * FROM import_histories WHERE id = $1`, [req.params.id]);
    if (histRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi lịch sử Import.' });
    }
    const row = histRes.rows[0];
    if (row.is_deleted) {
      return res.status(410).json({ success: false, error: 'File Import gốc đã bị ADMIN CHÍNH xóa.' });
    }
    const safePath = resolveSafeStoragePath(row.stored_file_path);
    if (!safePath || !fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, error: 'File gốc không tồn tại trên hệ thống lưu trữ.' });
    }

    await recordAuditLog({
      user: req.user,
      action: 'DOWNLOAD_IMPORT_FILE',
      moduleCode: 'import_history',
      targetId: row.id,
      description: `Tải file Import gốc "${row.original_file_name}" (${row.import_code})`,
      ipAddress: getClientIp(req),
    });

    return res.download(safePath, row.original_file_name);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/import-histories/:id/download-error', authenticate, requirePermission('import_history.view_error'), async (req, res) => {
  try {
    const histRes = await pool.query(`SELECT * FROM import_histories WHERE id = $1`, [req.params.id]);
    if (histRes.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi lịch sử Import.' });
    }
    const row = histRes.rows[0];
    if (row.is_deleted) {
      return res.status(410).json({ success: false, error: 'File lỗi Import đã bị ADMIN CHÍNH xóa.' });
    }
    const safePath = resolveSafeStoragePath(row.error_file_path);
    if (!safePath || !fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, error: 'Không có file lỗi cho lần Import này.' });
    }
    return res.download(safePath, `ERRORS_${row.original_file_name}`);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// CHỈ ADMIN CHÍNH MỚI ĐƯỢC XÓA FILE IMPORT GỐC
router.delete(
  '/import-histories/:id/file',
  authenticate,
  requireSuperAdmin,
  requirePermission('import.delete_admin'),
  async (req, res) => {
    try {
      const reason = req.body?.reason || req.query?.reason || '';
      const result = await deleteImportFileAsSuperAdmin({
        historyId: req.params.id,
        user: req.user,
        reason,
        ipAddress: getClientIp(req),
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
  }
);

// =============================================================================
// 7. NHẬT KÝ HOẠT ĐỘNG (AUDIT LOGS) & LỊCH SỬ ĐĂNG NHẬP (LOGIN LOGS)
// =============================================================================
router.get('/rbac/audit-logs', authenticate, requirePermission('rbac.audit_log.view'), async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const moduleCode = String(req.query.moduleCode || '').trim();
    const action = String(req.query.action || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '30'), 10) || 30));
    const offset = (page - 1) * limit;

    const params = [];
    const conds = [];
    if (search) {
      params.push(`%${search}%`);
      conds.push(`(username ILIKE $${params.length} OR full_name ILIKE $${params.length} OR description ILIKE $${params.length})`);
    }
    if (moduleCode) {
      params.push(moduleCode);
      conds.push(`module_code = $${params.length}`);
    }
    if (action) {
      params.push(action);
      conds.push(`action = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conds.push(`created_at >= $${params.length}::date`);
    }
    if (toDate) {
      params.push(toDate);
      conds.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM audit_logs ${where}`, params);
    const total = countRes.rows[0].total;

    params.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT id, user_id AS "userId", username, full_name AS "fullName",
              action, module_code AS "moduleCode", target_id AS "targetId",
              description, old_data AS "oldData", new_data AS "newData",
              ip_address AS "ipAddress", status, created_at AS "createdAt"
       FROM audit_logs
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({
      success: true,
      items: rowsRes.rows,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/rbac/login-logs', authenticate, requirePermission('rbac.login_log.view'), async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '30'), 10) || 30));
    const offset = (page - 1) * limit;

    const params = [];
    const conds = [];
    if (search) {
      params.push(`%${search}%`);
      conds.push(`(username ILIKE $${params.length} OR ip_address ILIKE $${params.length})`);
    }
    if (status) {
      params.push(status);
      conds.push(`status = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conds.push(`created_at >= $${params.length}::date`);
    }
    if (toDate) {
      params.push(toDate);
      conds.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM login_logs ${where}`, params);
    const total = countRes.rows[0].total;

    params.push(limit, offset);
    const rowsRes = await pool.query(
      `SELECT id, user_id AS "userId", username, ip_address AS "ipAddress",
              user_agent AS "userAgent", status, failure_reason AS "failureReason",
              created_at AS "createdAt"
       FROM login_logs
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({
      success: true,
      items: rowsRes.rows,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
