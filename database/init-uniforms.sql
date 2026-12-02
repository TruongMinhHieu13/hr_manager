-- ============================================================================
-- MODULE QUẢN LÝ CẤP PHÁT ĐỒNG PHỤC (UNIFORM MANAGEMENT)
-- Tích hợp trực tiếp vào hệ thống VietSun HRM (PostgreSQL)
-- ============================================================================

-- 1. Nhóm đồng phục
CREATE TABLE IF NOT EXISTS uniform_categories (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  order_index INT DEFAULT 0,
  status VARCHAR(30) DEFAULT 'active',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Danh mục đồng phục
CREATE TABLE IF NOT EXISTS uniform_items (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  category_id VARCHAR(100) REFERENCES uniform_categories(id) ON DELETE SET NULL,
  category_name VARCHAR(150) DEFAULT '',
  item_type VARCHAR(100) NOT NULL,
  unit VARCHAR(50) NOT NULL DEFAULT 'Chiếc',
  description TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  status VARCHAR(30) DEFAULT 'active',
  note TEXT DEFAULT '',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_uniform_items_category ON uniform_items(category_id);
CREATE INDEX IF NOT EXISTS idx_uniform_items_status ON uniform_items(status);

-- 3. Danh mục size
CREATE TABLE IF NOT EXISTS uniform_sizes (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  item_id VARCHAR(100) REFERENCES uniform_items(id) ON DELETE SET NULL,
  item_name VARCHAR(200) DEFAULT '',
  category_id VARCHAR(100) REFERENCES uniform_categories(id) ON DELETE SET NULL,
  category_name VARCHAR(150) DEFAULT '',
  stock_qty INT NOT NULL DEFAULT 0,
  order_index INT DEFAULT 0,
  description TEXT DEFAULT '',
  status VARCHAR(30) DEFAULT 'active',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_uniform_sizes_code_item_cat
  ON uniform_sizes(LOWER(TRIM(code)), COALESCE(item_id, ''), COALESCE(category_id, ''));
CREATE INDEX IF NOT EXISTS idx_uniform_sizes_category ON uniform_sizes(category_id);
CREATE INDEX IF NOT EXISTS idx_uniform_sizes_item ON uniform_sizes(item_id);

-- 4. Size cá nhân của nhân viên
CREATE TABLE IF NOT EXISTS employee_uniform_sizes (
  id VARCHAR(100) PRIMARY KEY,
  employee_id VARCHAR(100) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  msnv VARCHAR(50) DEFAULT '',
  item_id VARCHAR(100) NOT NULL REFERENCES uniform_items(id) ON DELETE CASCADE,
  size_id VARCHAR(100) REFERENCES uniform_sizes(id) ON DELETE SET NULL,
  size_name VARCHAR(100) NOT NULL,
  updated_by VARCHAR(150) DEFAULT 'HR',
  note TEXT DEFAULT '',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(employee_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_emp_uniform_sizes_emp ON employee_uniform_sizes(employee_id);
CREATE INDEX IF NOT EXISTS idx_emp_uniform_sizes_item ON employee_uniform_sizes(item_id);

-- 5. Bộ định mức cấp phát
CREATE TABLE IF NOT EXISTS uniform_norms (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  company_name VARCHAR(150) DEFAULT '',
  division_id VARCHAR(100) DEFAULT '',
  division_name VARCHAR(150) DEFAULT '',
  department_id VARCHAR(100) DEFAULT '',
  department_name VARCHAR(150) DEFAULT '',
  sub_department_id TEXT DEFAULT '',
  sub_department_name TEXT DEFAULT '',
  sub_department_ids JSONB DEFAULT '[]'::jsonb,
  sub_department_names JSONB DEFAULT '[]'::jsonb,
  job_title VARCHAR(150) DEFAULT '',
  employee_group VARCHAR(100) DEFAULT 'all',
  cycle_type VARCHAR(50) NOT NULL DEFAULT 'yearly',
  cycle_months INT DEFAULT 12,
  effective_from DATE NOT NULL,
  effective_to DATE,
  priority INT DEFAULT 10,
  condition_note TEXT DEFAULT '',
  is_exception_allowed BOOLEAN DEFAULT true,
  status VARCHAR(30) DEFAULT 'active',
  version INT DEFAULT 1,
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_uniform_norms_status ON uniform_norms(status);
CREATE INDEX IF NOT EXISTS idx_uniform_norms_dept ON uniform_norms(department_id);

-- 6. Chi tiết định mức
CREATE TABLE IF NOT EXISTS uniform_norm_details (
  id VARCHAR(100) PRIMARY KEY,
  norm_id VARCHAR(100) NOT NULL REFERENCES uniform_norms(id) ON DELETE CASCADE,
  item_id VARCHAR(100) NOT NULL REFERENCES uniform_items(id) ON DELETE RESTRICT,
  item_code VARCHAR(50) DEFAULT '',
  item_name VARCHAR(200) DEFAULT '',
  unit VARCHAR(50) DEFAULT 'Chiếc',
  quantity INT NOT NULL CHECK (quantity > 0),
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(norm_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_uniform_norm_details_norm ON uniform_norm_details(norm_id);

-- 7. Đợt cấp phát
CREATE TABLE IF NOT EXISTS uniform_campaigns (
  id VARCHAR(100) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  year INT NOT NULL,
  campaign_type VARCHAR(50) NOT NULL DEFAULT 'periodic',
  scope_type VARCHAR(50) NOT NULL DEFAULT 'company',
  scope_config JSONB DEFAULT '{}'::jsonb,
  start_date DATE NOT NULL,
  end_date DATE,
  expected_date DATE,
  pic_name VARCHAR(150) DEFAULT '',
  note TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_uniform_campaigns_status ON uniform_campaigns(status);
CREATE INDEX IF NOT EXISTS idx_uniform_campaigns_year ON uniform_campaigns(year);

-- 8. Danh sách nhân viên trong đợt
CREATE TABLE IF NOT EXISTS uniform_campaign_employees (
  id VARCHAR(100) PRIMARY KEY,
  campaign_id VARCHAR(100) NOT NULL REFERENCES uniform_campaigns(id) ON DELETE CASCADE,
  employee_id VARCHAR(100) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  msnv VARCHAR(50) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  department VARCHAR(150) DEFAULT '',
  job_title VARCHAR(150) DEFAULT '',
  join_date VARCHAR(50) DEFAULT '',
  employee_status VARCHAR(50) DEFAULT '',
  applied_norm_id VARCHAR(100) DEFAULT '',
  applied_norm_name VARCHAR(200) DEFAULT '',
  has_size_warning BOOLEAN DEFAULT false,
  is_manual BOOLEAN DEFAULT false,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id, employee_id)
);
CREATE INDEX IF NOT EXISTS idx_uce_campaign ON uniform_campaign_employees(campaign_id);
CREATE INDEX IF NOT EXISTS idx_uce_employee ON uniform_campaign_employees(employee_id);

-- 9. Chi tiết phân bổ
CREATE TABLE IF NOT EXISTS uniform_allocations (
  id VARCHAR(100) PRIMARY KEY,
  campaign_id VARCHAR(100) NOT NULL REFERENCES uniform_campaigns(id) ON DELETE CASCADE,
  campaign_employee_id VARCHAR(100) NOT NULL REFERENCES uniform_campaign_employees(id) ON DELETE CASCADE,
  employee_id VARCHAR(100) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  item_id VARCHAR(100) NOT NULL REFERENCES uniform_items(id) ON DELETE RESTRICT,
  item_code VARCHAR(50) DEFAULT '',
  item_name VARCHAR(200) DEFAULT '',
  unit VARCHAR(50) DEFAULT 'Chiếc',
  size_id VARCHAR(100) REFERENCES uniform_sizes(id) ON DELETE SET NULL,
  size_name VARCHAR(100) DEFAULT '',
  norm_quantity INT NOT NULL DEFAULT 0,
  previously_issued_qty INT NOT NULL DEFAULT 0,
  remaining_allowance_qty INT NOT NULL DEFAULT 0,
  planned_qty INT NOT NULL DEFAULT 0 CHECK (planned_qty >= 0),
  issued_qty INT NOT NULL DEFAULT 0 CHECK (issued_qty >= 0),
  shortage_qty INT NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'not_issued',
  is_manual BOOLEAN DEFAULT false,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id, employee_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_ua_campaign ON uniform_allocations(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ua_employee ON uniform_allocations(employee_id);
CREATE INDEX IF NOT EXISTS idx_ua_item ON uniform_allocations(item_id);
CREATE INDEX IF NOT EXISTS idx_ua_status ON uniform_allocations(status);

-- 10. Giao dịch cấp phát thực tế
CREATE TABLE IF NOT EXISTS uniform_issuances (
  id VARCHAR(100) PRIMARY KEY,
  issuance_code VARCHAR(50) NOT NULL UNIQUE,
  campaign_id VARCHAR(100) REFERENCES uniform_campaigns(id) ON DELETE SET NULL,
  allocation_id VARCHAR(100) REFERENCES uniform_allocations(id) ON DELETE SET NULL,
  employee_id VARCHAR(100) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  msnv VARCHAR(50) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  department VARCHAR(150) DEFAULT '',
  item_id VARCHAR(100) NOT NULL REFERENCES uniform_items(id) ON DELETE RESTRICT,
  item_code VARCHAR(50) DEFAULT '',
  item_name VARCHAR(200) DEFAULT '',
  unit VARCHAR(50) DEFAULT 'Chiếc',
  size_id VARCHAR(100) REFERENCES uniform_sizes(id) ON DELETE SET NULL,
  size_name VARCHAR(100) DEFAULT '',
  planned_qty INT NOT NULL DEFAULT 0,
  issued_qty INT NOT NULL CHECK (issued_qty >= 0),
  transaction_type VARCHAR(50) NOT NULL DEFAULT 'campaign',
  issuance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  issued_by VARCHAR(150) DEFAULT 'HR',
  receiver_name VARCHAR(150) DEFAULT '',
  reason TEXT DEFAULT '',
  is_over_norm BOOLEAN DEFAULT false,
  note TEXT DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'completed',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ui_campaign ON uniform_issuances(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ui_allocation ON uniform_issuances(allocation_id);
CREATE INDEX IF NOT EXISTS idx_ui_employee ON uniform_issuances(employee_id);
CREATE INDEX IF NOT EXISTS idx_ui_item ON uniform_issuances(item_id);
CREATE INDEX IF NOT EXISTS idx_ui_date ON uniform_issuances(issuance_date);

-- 11. Giao dịch điều chỉnh hoặc hoàn trả
CREATE TABLE IF NOT EXISTS uniform_adjustments (
  id VARCHAR(100) PRIMARY KEY,
  issuance_id VARCHAR(100) NOT NULL REFERENCES uniform_issuances(id) ON DELETE CASCADE,
  allocation_id VARCHAR(100) REFERENCES uniform_allocations(id) ON DELETE SET NULL,
  employee_id VARCHAR(100) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  item_id VARCHAR(100) NOT NULL REFERENCES uniform_items(id) ON DELETE RESTRICT,
  size_name VARCHAR(100) DEFAULT '',
  adjustment_type VARCHAR(50) NOT NULL DEFAULT 'return',
  quantity_delta INT NOT NULL,
  reason TEXT NOT NULL,
  adjusted_by VARCHAR(150) DEFAULT 'HR',
  adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT DEFAULT '',
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_uadj_issuance ON uniform_adjustments(issuance_id);
CREATE INDEX IF NOT EXISTS idx_uadj_employee ON uniform_adjustments(employee_id);

-- 12. Nhật ký thao tác đồng phục
CREATE TABLE IF NOT EXISTS uniform_audit_logs (
  id VARCHAR(100) PRIMARY KEY,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  action VARCHAR(50) NOT NULL,
  actor_name VARCHAR(150) DEFAULT 'HR',
  summary TEXT DEFAULT '',
  before_data JSONB,
  after_data JSONB,
  owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ual_entity ON uniform_audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_ual_created ON uniform_audit_logs(created_at DESC);
