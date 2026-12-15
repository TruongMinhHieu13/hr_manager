import crypto from 'crypto';
import { pool } from './db.js';
import { SYSTEM_MENUS, PERMISSIONS_CATALOG } from './rbacCatalog.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export async function syncPermissionsAndMenus(externalClient = null) {
  const client = externalClient || (await pool.connect());
  const shouldRelease = !externalClient;

  try {
    if (!externalClient) await client.query('BEGIN');

    // 1. Sync system_menus
    for (const menu of SYSTEM_MENUS) {
      await client.query(
        `INSERT INTO system_menus (id, code, parent_code, name, order_index, status)
         VALUES ($1, $2, $3, $4, $5, 'active')
         ON CONFLICT (code) DO UPDATE SET
           parent_code = EXCLUDED.parent_code,
           name = EXCLUDED.name,
           order_index = EXCLUDED.order_index`,
        [`menu_${menu.code}`, menu.code, menu.parentCode || '', menu.name, menu.orderIndex || 0]
      );
    }

    // 2. Sync permissions
    for (const perm of PERMISSIONS_CATALOG) {
      await client.query(
        `INSERT INTO permissions (id, code, name, module_code, group_code, description, is_sensitive, is_admin_only, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')
         ON CONFLICT (code) DO UPDATE SET
           name = EXCLUDED.name,
           module_code = EXCLUDED.module_code,
           group_code = EXCLUDED.group_code,
           description = EXCLUDED.description,
           is_sensitive = EXCLUDED.is_sensitive,
           is_admin_only = EXCLUDED.is_admin_only`,
        [
          `perm_${perm.code.replace(/[^a-zA-Z0-9_]/g, '_')}`,
          perm.code,
          perm.name,
          perm.moduleCode,
          perm.groupCode || 'general',
          perm.description || '',
          Boolean(perm.isSensitive),
          Boolean(perm.isAdminOnly),
        ]
      );
    }

    // 3. Sync menu_permissions
    for (const perm of PERMISSIONS_CATALOG) {
      for (const menuCode of perm.menus || []) {
        await client.query(
          `INSERT INTO menu_permissions (id, menu_code, permission_code)
           VALUES ($1, $2, $3)
           ON CONFLICT (menu_code, permission_code) DO NOTHING`,
          [`mp_${menuCode}_${perm.code.replace(/[^a-zA-Z0-9_]/g, '_')}`, menuCode, perm.code]
        );
      }
    }

    // 4. Đảm bảo nhóm quyền hệ thống SUPER_ADMIN luôn có đủ toàn bộ quyền
    const superRoleRes = await client.query(`SELECT id FROM roles WHERE code = 'SUPER_ADMIN' LIMIT 1`);
    if (superRoleRes.rowCount > 0) {
      const superRoleId = superRoleRes.rows[0].id;
      const allPermsRes = await client.query(`SELECT id FROM permissions WHERE status = 'active'`);
      for (const p of allPermsRes.rows) {
        await client.query(
          `INSERT INTO role_permissions (id, role_id, permission_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (role_id, permission_id) DO NOTHING`,
          [`rp_${superRoleId}_${p.id}`, superRoleId, p.id]
        );
      }
    }

    if (!externalClient) await client.query('COMMIT');
    return {
      menuCount: SYSTEM_MENUS.length,
      permissionCount: PERMISSIONS_CATALOG.length,
    };
  } catch (err) {
    if (!externalClient) {
      try {
        await client.query('ROLLBACK');
      } catch {}
    }
    throw err;
  } finally {
    if (shouldRelease) client.release();
  }
}

export async function initRbacTablesAndSeed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. users (Tài khoản người dùng - liên kết tùy chọn với employees)
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(100) PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        full_name VARCHAR(150) NOT NULL,
        email VARCHAR(150) DEFAULT '',
        phone VARCHAR(50) DEFAULT '',
        employee_id VARCHAR(100) REFERENCES employees(id) ON DELETE SET NULL,
        is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        permission_version INT NOT NULL DEFAULT 1,
        last_login_at TIMESTAMPTZ,
        created_by VARCHAR(100) DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_employee_id ON users(employee_id);
      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    `);

    // 2. user_sessions (Phiên đăng nhập có thể thu hồi tức thì)
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id VARCHAR(100) PRIMARY KEY,
        token_hash VARCHAR(128) NOT NULL UNIQUE,
        user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ip_address VARCHAR(100) DEFAULT '',
        user_agent TEXT DEFAULT '',
        remember_me BOOLEAN NOT NULL DEFAULT FALSE,
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT FALSE;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_user_sessions_token_hash ON user_sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);
    `);

    // 3. roles (Nhóm quyền)
    await client.query(`
      CREATE TABLE IF NOT EXISTS roles (
        id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(100) NOT NULL UNIQUE,
        name VARCHAR(150) NOT NULL,
        description TEXT DEFAULT '',
        is_system BOOLEAN NOT NULL DEFAULT FALSE,
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        created_by VARCHAR(100) DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_roles_code ON roles(code);
      CREATE INDEX IF NOT EXISTS idx_roles_code ON roles(code);
      CREATE INDEX IF NOT EXISTS idx_roles_status ON roles(status);
    `);

    // 4. permissions (Danh mục quyền)
    await client.query(`
      CREATE TABLE IF NOT EXISTS permissions (
        id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(120) NOT NULL UNIQUE,
        name VARCHAR(200) NOT NULL,
        module_code VARCHAR(100) NOT NULL,
        group_code VARCHAR(100) NOT NULL DEFAULT 'general',
        description TEXT DEFAULT '',
        is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
        is_admin_only BOOLEAN NOT NULL DEFAULT FALSE,
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_permissions_code ON permissions(code);
      CREATE INDEX IF NOT EXISTS idx_permissions_module ON permissions(module_code);
      CREATE INDEX IF NOT EXISTS idx_permissions_code ON permissions(code);
    `);

    // 5. role_permissions
    await client.query(`
      CREATE TABLE IF NOT EXISTS role_permissions (
        id VARCHAR(100) PRIMARY KEY,
        role_id VARCHAR(100) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id VARCHAR(100) NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(role_id, permission_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_role_permissions_pair ON role_permissions(role_id, permission_id);
      CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
      CREATE INDEX IF NOT EXISTS idx_role_permissions_perm ON role_permissions(permission_id);
    `);

    // 6. user_roles
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_roles (
        id VARCHAR(100) PRIMARY KEY,
        user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_id VARCHAR(100) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        assigned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        assigned_by VARCHAR(100) DEFAULT '',
        UNIQUE(user_id, role_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_pair ON user_roles(user_id, role_id);
      CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);
    `);

    // 7. system_menus & menu_permissions
    await client.query(`
      CREATE TABLE IF NOT EXISTS system_menus (
        id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(100) NOT NULL UNIQUE,
        parent_code VARCHAR(100) DEFAULT '',
        name VARCHAR(150) NOT NULL,
        order_index INT DEFAULT 0,
        status VARCHAR(30) DEFAULT 'active'
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_system_menus_code ON system_menus(code);
      CREATE TABLE IF NOT EXISTS menu_permissions (
        id VARCHAR(100) PRIMARY KEY,
        menu_code VARCHAR(100) NOT NULL REFERENCES system_menus(code) ON DELETE CASCADE,
        permission_code VARCHAR(120) NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
        UNIQUE(menu_code, permission_code)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_menu_permissions_pair ON menu_permissions(menu_code, permission_code);
    `);

    // 8. import_histories & import_history_details
    await client.query(`
      CREATE TABLE IF NOT EXISTS import_histories (
        id VARCHAR(100) PRIMARY KEY,
        import_code VARCHAR(60) NOT NULL UNIQUE,
        module_code VARCHAR(80) NOT NULL,
        module_name VARCHAR(150) DEFAULT '',
        original_file_name VARCHAR(255) NOT NULL,
        stored_file_path TEXT NOT NULL,
        file_extension VARCHAR(30) DEFAULT '',
        file_size BIGINT DEFAULT 0,
        file_mime_type VARCHAR(150) DEFAULT '',
        file_hash VARCHAR(128) NOT NULL,
        uploaded_by VARCHAR(100) DEFAULT '',
        imported_by VARCHAR(100) DEFAULT '',
        imported_by_name VARCHAR(150) DEFAULT '',
        started_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        total_rows INT DEFAULT 0,
        success_rows INT DEFAULT 0,
        failed_rows INT DEFAULT 0,
        status VARCHAR(40) NOT NULL DEFAULT 'success',
        error_file_path TEXT DEFAULT '',
        error_summary TEXT DEFAULT '',
        is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
        deleted_at TIMESTAMPTZ,
        deleted_by VARCHAR(100) DEFAULT '',
        deleted_by_name VARCHAR(150) DEFAULT '',
        deletion_reason TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_import_histories_code ON import_histories(import_code);
      CREATE INDEX IF NOT EXISTS idx_import_histories_module ON import_histories(module_code);
      CREATE INDEX IF NOT EXISTS idx_import_histories_status ON import_histories(status);
      CREATE INDEX IF NOT EXISTS idx_import_histories_created ON import_histories(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_import_histories_user ON import_histories(imported_by);

      CREATE TABLE IF NOT EXISTS import_history_details (
        id VARCHAR(100) PRIMARY KEY,
        import_history_id VARCHAR(100) NOT NULL REFERENCES import_histories(id) ON DELETE CASCADE,
        row_number INT NOT NULL,
        record_identifier VARCHAR(200) DEFAULT '',
        status VARCHAR(30) NOT NULL,
        error_message TEXT DEFAULT '',
        result_data JSONB DEFAULT '{}'::jsonb
      );
      CREATE INDEX IF NOT EXISTS idx_import_details_history ON import_history_details(import_history_id);
      CREATE INDEX IF NOT EXISTS idx_import_details_status ON import_history_details(status);
    `);

    // 9. audit_logs & login_logs
    await client.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id VARCHAR(100) PRIMARY KEY,
        user_id VARCHAR(100) DEFAULT '',
        username VARCHAR(100) DEFAULT '',
        full_name VARCHAR(150) DEFAULT '',
        action VARCHAR(100) NOT NULL,
        module_code VARCHAR(100) NOT NULL,
        target_id VARCHAR(100) DEFAULT '',
        description TEXT DEFAULT '',
        old_data JSONB,
        new_data JSONB,
        ip_address VARCHAR(100) DEFAULT '',
        status VARCHAR(30) DEFAULT 'success',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON audit_logs(module_code);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);

      CREATE TABLE IF NOT EXISTS login_logs (
        id VARCHAR(100) PRIMARY KEY,
        user_id VARCHAR(100) DEFAULT '',
        username VARCHAR(100) NOT NULL,
        ip_address VARCHAR(100) DEFAULT '',
        user_agent TEXT DEFAULT '',
        status VARCHAR(30) NOT NULL,
        failure_reason TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_login_logs_created ON login_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_login_logs_username ON login_logs(username);
      CREATE INDEX IF NOT EXISTS idx_login_logs_status ON login_logs(status);
    `);

    // 10. Đồng bộ danh mục menu & quyền từ source code
    await syncPermissionsAndMenus(client);

    // 11. Khởi tạo các nhóm quyền mặc định nếu bảng roles đang trống
    const roleCountRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM roles`);
    if (roleCountRes.rows[0].cnt === 0) {
      const defaultRoles = [
        {
          id: 'role_super_admin',
          code: 'SUPER_ADMIN',
          name: 'ADMIN CHÍNH',
          description: 'Nhóm quyền quản trị tối cao toàn hệ thống VietSun HRM (bao gồm xóa file Import gốc).',
          isSystem: true,
        },
        {
          id: 'role_hr_admin',
          code: 'HR_ADMIN',
          name: 'HR Admin',
          description: 'Quản trị nhân sự & phân quyền thông thường (không có quyền ADMIN CHÍNH / xóa file Import).',
          isSystem: false,
        },
        {
          id: 'role_hr_manager',
          code: 'HR_MANAGER',
          name: 'HR Manager',
          description: 'Trưởng bộ phận nhân sự: phê duyệt biến động, xem báo cáo, lương và quản lý nghiệp vụ.',
          isSystem: false,
        },
        {
          id: 'role_hr_staff',
          code: 'HR_STAFF',
          name: 'HR Staff',
          description: 'Chuyên viên nhân sự: nhập liệu hồ sơ, hợp đồng, hội nhập, đồng phục.',
          isSystem: false,
        },
        {
          id: 'role_employee',
          code: 'EMPLOYEE',
          name: 'Nhân viên',
          description: 'Quyền xem cơ bản Dashboard và thông tin được phép.',
          isSystem: false,
        },
      ];

      for (const r of defaultRoles) {
        await client.query(
          `INSERT INTO roles (id, code, name, description, is_system, status, created_by)
           VALUES ($1, $2, $3, $4, $5, 'active', 'system')`,
          [r.id, r.code, r.name, r.description, r.isSystem]
        );
      }

      // Gán quyền cho SUPER_ADMIN (toàn bộ quyền)
      const allPerms = await client.query(`SELECT id, code, is_admin_only, is_sensitive, group_code FROM permissions`);
      for (const p of allPerms.rows) {
        await client.query(
          `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, 'role_super_admin', $2) ON CONFLICT DO NOTHING`,
          [`rp_super_${p.id}`, p.id]
        );
        // HR_ADMIN: toàn bộ quyền TRỪ is_admin_only (không được xóa file import và không được quản trị ADMIN CHÍNH)
        if (!p.is_admin_only) {
          await client.query(
            `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, 'role_hr_admin', $2) ON CONFLICT DO NOTHING`,
            [`rp_hradmin_${p.id}`, p.id]
          );
        }
        // HR_MANAGER: các quyền nghiệp vụ HRM (trừ rbac.* và is_admin_only)
        if (!p.is_admin_only && !p.code.startsWith('rbac.') && p.code !== 'settings.update') {
          await client.query(
            `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, 'role_hr_manager', $2) ON CONFLICT DO NOTHING`,
            [`rp_hrmgr_${p.id}`, p.id]
          );
        }
        // HR_STAFF: các quyền thao tác cơ bản (không xóa nhân sự, không phê duyệt, không xem lương, không rbac)
        const staffAllowed =
          !p.is_admin_only &&
          !p.code.startsWith('rbac.') &&
          !p.code.startsWith('settings.') &&
          p.code !== 'employee.delete' &&
          p.code !== 'employee.view_salary' &&
          p.code !== 'appointment.approve' &&
          p.code !== 'appointment.delete' &&
          p.code !== 'contract.delete';
        if (staffAllowed) {
          await client.query(
            `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, 'role_hr_staff', $2) ON CONFLICT DO NOTHING`,
            [`rp_hrstaff_${p.id}`, p.id]
          );
        }
        // EMPLOYEE: chỉ xem dashboard & sinh nhật
        if (p.code === 'dashboard.view' || p.code === 'birthday.view') {
          await client.query(
            `INSERT INTO role_permissions (id, role_id, permission_id) VALUES ($1, 'role_employee', $2) ON CONFLICT DO NOTHING`,
            [`rp_emp_${p.id}`, p.id]
          );
        }
      }
    }

    // 12. Bootstrap tài khoản ADMIN CHÍNH đầu tiên nếu chưa có user nào
    const userCountRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM users`);
    if (userCountRes.rows[0].cnt === 0) {
      const defaultUsername = (process.env.ADMIN_DEFAULT_USERNAME || 'admin').trim();
      const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'VietSun@2026';
      const adminId = 'user_super_admin_01';

      await client.query(
        `INSERT INTO users (id, username, password_hash, full_name, email, is_super_admin, status, created_by)
         VALUES ($1, $2, $3, 'Quản trị viên hệ thống (ADMIN CHÍNH)', 'admin@vietsun.vn', TRUE, 'active', 'system')`,
        [adminId, defaultUsername, hashPassword(defaultPassword)]
      );

      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id, assigned_by)
         VALUES ('ur_super_admin_01', $1, 'role_super_admin', 'system')
         ON CONFLICT DO NOTHING`,
        [adminId]
      );

      console.log('=======================================================');
      console.log(`[RBAC Bootstrap] Đã khởi tạo tài khoản ADMIN CHÍNH đầu tiên:`);
      console.log(`  - Tên đăng nhập: ${defaultUsername}`);
      if (!process.env.ADMIN_DEFAULT_PASSWORD) {
        console.log(`  - Mật khẩu mặc định: ${defaultPassword} (Vui lòng đổi ngay sau khi đăng nhập)`);
      }
      console.log('=======================================================');
    }

    await client.query('COMMIT');
    console.log('[RBAC] Hệ thống phân quyền & lịch sử Import đã sẵn sàng.');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    console.error('[RBAC] Lỗi khởi tạo bảng phân quyền:', err);
    throw err;
  } finally {
    client.release();
  }
}
