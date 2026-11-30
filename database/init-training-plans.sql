-- =============================================================================
-- KẾ HOẠCH ĐÀO TẠO (TRAINING PLANS) - LIÊN KẾT HỘI NHẬP NHÂN SỰ
-- =============================================================================

CREATE TABLE IF NOT EXISTS training_plans (
    id VARCHAR(100) PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    division_id VARCHAR(100) DEFAULT '',
    division_name VARCHAR(150) DEFAULT '',
    department_id VARCHAR(100) DEFAULT '',
    department_name VARCHAR(150) DEFAULT '',
    sub_department_id VARCHAR(100) DEFAULT '',
    sub_department_name VARCHAR(150) DEFAULT '',
    title_name VARCHAR(150) DEFAULT '',
    position_name VARCHAR(200) DEFAULT '',
    target_quantity INT NOT NULL DEFAULT 0,
    start_date DATE DEFAULT NULL,
    end_date DATE DEFAULT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Đang triển khai',
    note TEXT DEFAULT '',
    created_by VARCHAR(100) DEFAULT '',
    updated_by VARCHAR(100) DEFAULT '',
    owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_training_plans_status ON training_plans(status);

ALTER TABLE onboarding_candidates
    ADD COLUMN IF NOT EXISTS training_plan_id VARCHAR(100) REFERENCES training_plans(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_onboarding_training_plan ON onboarding_candidates(training_plan_id);
