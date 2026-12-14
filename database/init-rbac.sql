-- =============================================================================
-- HỆ THỐNG QUẢN TRỊ PHÂN QUYỀN (RBAC) & LỊCH SỬ IMPORT TẬP TRUNG - VIETSUN HRM
-- =============================================================================
-- Rollback (nếu cần):
-- DROP TABLE IF EXISTS login_logs, audit_logs, import_history_details, import_histories,
--   menu_permissions, system_menus, user_roles, role_permissions, permissions, roles,
--   user_sessions, users CASCADE;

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
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_employee_id ON users(employee_id);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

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
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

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
CREATE INDEX IF NOT EXISTS idx_roles_code ON roles(code);
CREATE INDEX IF NOT EXISTS idx_roles_status ON roles(status);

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
CREATE INDEX IF NOT EXISTS idx_permissions_module ON permissions(module_code);
CREATE INDEX IF NOT EXISTS idx_permissions_code ON permissions(code);

CREATE TABLE IF NOT EXISTS role_permissions (
  id VARCHAR(100) PRIMARY KEY,
  role_id VARCHAR(100) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id VARCHAR(100) NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(role_id, permission_id)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_perm ON role_permissions(permission_id);

CREATE TABLE IF NOT EXISTS user_roles (
  id VARCHAR(100) PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id VARCHAR(100) NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  assigned_by VARCHAR(100) DEFAULT '',
  UNIQUE(user_id, role_id)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);

CREATE TABLE IF NOT EXISTS system_menus (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(100) NOT NULL UNIQUE,
  parent_code VARCHAR(100) DEFAULT '',
  name VARCHAR(150) NOT NULL,
  order_index INT DEFAULT 0,
  status VARCHAR(30) DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS menu_permissions (
  id VARCHAR(100) PRIMARY KEY,
  menu_code VARCHAR(100) NOT NULL REFERENCES system_menus(code) ON DELETE CASCADE,
  permission_code VARCHAR(120) NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  UNIQUE(menu_code, permission_code)
);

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
