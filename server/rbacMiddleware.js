import crypto from 'crypto';
import { pool } from './db.js';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { getOrCreateUser } from '../src/db/users.ts';

export const SESSION_TTL_HOURS = 12;
export const REMEMBER_SESSION_TTL_DAYS = 30;
const REMEMBER_SESSION_RENEW_WINDOW_DAYS = 5;

export function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || '';
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function sanitizeAuditPayload(data) {
  if (!data || typeof data !== 'object') return data ?? null;
  if (Array.isArray(data)) return data.map(sanitizeAuditPayload);
  const sensitiveKeys = new Set(['password', 'passwordHash', 'password_hash', 'token', 'tokenHash', 'token_hash', 'secret']);
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (sensitiveKeys.has(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeAuditPayload(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAuditLog({
  user = null,
  action,
  moduleCode,
  targetId = '',
  description = '',
  oldData = null,
  newData = null,
  ipAddress = '',
  status = 'success',
}) {
  try {
    const id = `audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await pool.query(
      `INSERT INTO audit_logs (
        id, user_id, username, full_name, action, module_code, target_id,
        description, old_data, new_data, ip_address, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)`,
      [
        id,
        user?.id || '',
        user?.username || 'system',
        user?.fullName || 'Hệ thống',
        action,
        moduleCode,
        String(targetId || ''),
        description,
        oldData ? JSON.stringify(sanitizeAuditPayload(oldData)) : null,
        newData ? JSON.stringify(sanitizeAuditPayload(newData)) : null,
        ipAddress || '',
        status,
      ]
    );
  } catch (err) {
    console.error('[AuditLog] Lỗi ghi nhật ký:', err.message);
  }
}

export async function recordLoginLog({
  userId = '',
  username,
  ipAddress = '',
  userAgent = '',
  status,
  failureReason = '',
}) {
  try {
    const id = `login_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await pool.query(
      `INSERT INTO login_logs (id, user_id, username, ip_address, user_agent, status, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, userId || '', username || '', ipAddress || '', (userAgent || '').slice(0, 500), status, failureReason || '']
    );
  } catch (err) {
    console.error('[LoginLog] Lỗi ghi lịch sử đăng nhập:', err.message);
  }
}

/**
 * Tải toàn bộ thông tin tài khoản, nhóm quyền, quyền hiệu lực và menu được phép.
 */
export async function loadUserContext(userId) {
  const userRes = await pool.query(
    `SELECT u.id, u.username, u.full_name AS "fullName", u.email, u.phone,
            u.employee_id AS "employeeId", u.is_super_admin AS "isSuperAdmin",
            u.status, u.permission_version AS "permissionVersion",
            u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt"
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );

  if (userRes.rowCount === 0) return null;
  const user = userRes.rows[0];

  const rolesRes = await pool.query(
    `SELECT r.id, r.code, r.name, r.is_system AS "isSystem", r.status,
            ur.assigned_at AS "assignedAt", ur.assigned_by AS "assignedBy"
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND r.status = 'active'
     ORDER BY r.is_system DESC, r.name ASC`,
    [userId]
  );

  let permsRows = [];
  if (user.isSuperAdmin) {
    const allPermsRes = await pool.query(
      `SELECT code, name, module_code AS "moduleCode", group_code AS "groupCode",
              is_sensitive AS "isSensitive", is_admin_only AS "isAdminOnly"
       FROM permissions
       WHERE status = 'active'
       ORDER BY module_code, code`
    );
    permsRows = allPermsRes.rows.map((p) => ({
      ...p,
      sources: ['ADMIN CHÍNH (Hệ thống)'],
    }));
  } else {
    const permRes = await pool.query(
      `SELECT p.code, p.name, p.module_code AS "moduleCode", p.group_code AS "groupCode",
              p.is_sensitive AS "isSensitive", p.is_admin_only AS "isAdminOnly",
              ARRAY_AGG(DISTINCT r.name) AS sources
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       JOIN role_permissions rp ON rp.role_id = r.id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = $1
         AND r.status = 'active'
         AND p.status = 'active'
         AND p.is_admin_only = FALSE
       GROUP BY p.code, p.name, p.module_code, p.group_code, p.is_sensitive, p.is_admin_only
       ORDER BY p.module_code, p.code`,
      [userId]
    );
    permsRows = permRes.rows;
  }

  const permissions = permsRows.map((p) => p.code);
  const permissionsSet = new Set(permissions);

  // Tính danh sách menu được phép truy cập dựa trên menu_permissions
  const menusRes = await pool.query(`SELECT code, parent_code AS "parentCode", name, order_index AS "orderIndex" FROM system_menus WHERE status = 'active' ORDER BY order_index ASC`);
  const mpRes = await pool.query(`SELECT menu_code AS "menuCode", permission_code AS "permissionCode" FROM menu_permissions`);

  const menuToPerms = new Map();
  for (const mp of mpRes.rows) {
    if (!menuToPerms.has(mp.menuCode)) menuToPerms.set(mp.menuCode, []);
    menuToPerms.get(mp.menuCode).push(mp.permissionCode);
  }

  const allowedMenusSet = new Set();
  for (const menu of menusRes.rows) {
    if (user.isSuperAdmin) {
      allowedMenusSet.add(menu.code);
      continue;
    }
    const requiredPerms = menuToPerms.get(menu.code) || [];
    // Chỉ hiển thị menu nếu người dùng có ít nhất một quyền xem/thao tác thuộc menu đó
    const hasAccess = requiredPerms.some((code) => permissionsSet.has(code));
    if (hasAccess) {
      allowedMenusSet.add(menu.code);
      if (menu.parentCode) {
        allowedMenusSet.add(menu.parentCode);
      }
    }
  }

  return {
    ...user,
    roles: rolesRes.rows,
    permissions,
    permissionDetails: permsRows,
    permissionsSet,
    allowedMenus: Array.from(allowedMenusSet),
    allowedMenusSet,
  };
}

export const SESSION_COOKIE_NAME = 'vietsun_session';

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSameOriginOrCustomHeader(req) {
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;
  const originHeader = req.headers.origin || req.headers.referer;
  if (!originHeader || typeof originHeader !== 'string') return false;
  try {
    return new URL(originHeader).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

/**
 * Middleware xác thực Firebase ID token, Bearer token hoặc HttpOnly session cookie.
 */
export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    let token = '';
    let authSource = '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
      authSource = 'bearer';
    } else {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[SESSION_COOKIE_NAME]) {
        token = cookies[SESSION_COOKIE_NAME].trim();
        authSource = 'cookie';
      }
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const method = (req.method || 'GET').toUpperCase();
    if (authSource === 'cookie' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      if (!isSameOriginOrCustomHeader(req)) {
        return res.status(403).json({
          success: false,
          code: 'CSRF_CHECK_FAILED',
          error: 'Yêu cầu không hợp lệ (CSRF validation failed).',
        });
      }
    }

    // 1. Firebase ID Token (JWT format with dots)
    if (token.includes('.')) {
      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(token);
      } catch (verifyErr) {
        console.error('Error verifying Firebase ID token:', verifyErr);
        return res.status(401).json({
          success: false,
          code: 'INVALID_FIREBASE_TOKEN',
          error: 'Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
        });
      }

      const syncedUser = await getOrCreateUser(
        decoded.uid,
        decoded.email || '',
        decoded.name || ''
      );
      const userContext = await loadUserContext(syncedUser.id);
      if (!userContext) {
        return res.status(401).json({
          success: false,
          code: 'USER_NOT_FOUND',
          error: 'Tài khoản không tồn tại.',
        });
      }
      if (userContext.status !== 'active') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          error: 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động.',
        });
      }

      req.user = userContext;
      req.firebaseUser = decoded;
      req.sessionId = null;
      return next();
    }

    // 2. Internal user_sessions Bearer token
    const tokenHash = hashToken(token);
    const sessRes = await pool.query(
      `SELECT s.id AS "sessionId", s.user_id AS "userId", s.expires_at AS "expiresAt",
              s.revoked_at AS "revokedAt", s.remember_me AS "rememberMe"
       FROM user_sessions s
       WHERE s.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );

    if (sessRes.rowCount === 0) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_SESSION',
        error: 'Phiên đăng nhập không tồn tại. Vui lòng đăng nhập lại.',
      });
    }

    const session = sessRes.rows[0];
    if (session.revokedAt || new Date(session.expiresAt) <= new Date()) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_EXPIRED',
        error: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.',
      });
    }

    if (session.rememberMe) {
      const rememberTtlMs = REMEMBER_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
      const renewThresholdMs = (REMEMBER_SESSION_TTL_DAYS - REMEMBER_SESSION_RENEW_WINDOW_DAYS) * 24 * 60 * 60 * 1000;
      const remainingMs = new Date(session.expiresAt).getTime() - Date.now();
      if (remainingMs < renewThresholdMs) {
        const nextExpiresAt = new Date(Date.now() + rememberTtlMs);
        pool
          .query(`UPDATE user_sessions SET expires_at = $2 WHERE id = $1`, [session.sessionId, nextExpiresAt])
          .catch((err) => {
            console.error('[Auth Middleware] Lỗi gia hạn phiên đăng nhập:', err.message);
          });
      }
    }

    const userContext = await loadUserContext(session.userId);
    if (!userContext) {
      return res.status(401).json({
        success: false,
        code: 'USER_NOT_FOUND',
        error: 'Tài khoản không tồn tại.',
      });
    }

    if (userContext.status !== 'active') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        error: 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động.',
      });
    }

    req.user = userContext;
    req.sessionId = session.sessionId;
    next();
  } catch (err) {
    console.error('[Auth Middleware] Lỗi xác thực:', err);
    return res.status(500).json({ success: false, error: 'Lỗi xác thực hệ thống.' });
  }
}

export function hasPermission(user, permCodeOrArray, mode = 'any') {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  const list = Array.isArray(permCodeOrArray) ? permCodeOrArray : [permCodeOrArray];
  if (list.length === 0) return false;
  if (mode === 'all') {
    return list.every((code) => user.permissionsSet?.has(code));
  }
  return list.some((code) => user.permissionsSet?.has(code));
}

export function requirePermission(permCodeOrArray, mode = 'any') {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Chưa xác thực người dùng.' });
    }
    if (hasPermission(req.user, permCodeOrArray, mode)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      error: 'Bạn không có quyền thực hiện thao tác này.',
      requiredPermission: permCodeOrArray,
    });
  };
}

export function requireSuperAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Chưa xác thực người dùng.' });
  }
  if (!req.user.isSuperAdmin) {
    return res.status(403).json({
      success: false,
      code: 'SUPER_ADMIN_REQUIRED',
      error: 'Chỉ tài khoản ADMIN CHÍNH mới được phép thực hiện thao tác này.',
    });
  }
  return next();
}

/**
 * Lọc thông tin nhạy cảm của nhân viên ở Backend dựa trên quyền được cấp.
 */
export function filterSensitiveEmployeeFields(emp, user) {
  if (!emp || !user || user.isSuperAdmin) return emp;

  const canViewSalary = hasPermission(user, ['employee.view_salary', 'contract.view_detail']);
  const canViewIdentity = hasPermission(user, 'employee.view_sensitive_identity');
  const canViewContact = hasPermission(user, 'employee.view_sensitive_contact');

  const clone = { ...emp };

  if (!canViewSalary) {
    clone.luongThuViec = clone.luongThuViec ? '***' : '';
    clone.luongChinhThuc = clone.luongChinhThuc ? '***' : '';
    clone.bacLuong = clone.bacLuong ? '***' : '';
    clone.ngachLuong = clone.ngachLuong ? '***' : '';
    clone.salary = clone.salary ? '***' : '';
    clone.probationSalary = clone.probationSalary ? '***' : '';
  }

  if (!canViewIdentity) {
    clone.cccd = clone.cccd ? '***' : '';
    clone.soCmndCu = clone.soCmndCu ? '***' : '';
    clone.ngayCapCccd = '';
    clone.noiCapCccd = '';
    clone.ngayHetHanCccd = '';
    clone.ngaySinh = clone.ngaySinh ? '**/**/****' : '';
    clone.noiSinh = '';
    clone.nguyenQuan = '';
  }

  if (!canViewContact) {
    clone.soDienThoai = clone.soDienThoai ? '***' : '';
    clone.soNhaThuongTru = '';
    clone.phuongXaThuongTru = '';
    clone.tinhTpThuongTru = '';
    clone.diaChiThuongTru = clone.diaChiThuongTru ? '***' : '';
    clone.soNhaTamTru = '';
    clone.phuongXaTamTru = '';
    clone.tinhTpTamTru = '';
  }

  return clone;
}
