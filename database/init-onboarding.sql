-- =============================================================================
-- CHỨC NĂNG HỘI NHẬP NHÂN SỰ (ONBOARDING WAITLIST)
-- Tách biệt hoàn toàn với bảng employees chính thức
-- =============================================================================

-- 1. Danh mục giấy tờ cần thiết theo quy định công ty
CREATE TABLE IF NOT EXISTS onboarding_document_types (
    id VARCHAR(100) PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(200) NOT NULL,
    is_required BOOLEAN DEFAULT true,
    order_index INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Hồ sơ ứng viên chờ hội nhập
CREATE TABLE IF NOT EXISTS onboarding_candidates (
    id VARCHAR(100) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    cccd VARCHAR(50) NOT NULL,
    ngay_cap_cccd VARCHAR(50) DEFAULT '',
    noi_cap_cccd VARCHAR(150) DEFAULT '',
    ngay_sinh VARCHAR(50) DEFAULT '',
    gioi_tinh VARCHAR(20) DEFAULT '',
    so_dien_thoai VARCHAR(50) DEFAULT '',
    email VARCHAR(150) DEFAULT '',
    dia_chi_thuong_tru TEXT DEFAULT '',
    dia_chi_hien_tai TEXT DEFAULT '',
    trinh_do_hoc_van VARCHAR(150) DEFAULT '',
    trinh_do_chuyen_mon VARCHAR(150) DEFAULT '',
    kinh_nghiem_lam_viec TEXT DEFAULT '',
    noi_sinh VARCHAR(150) DEFAULT '',
    nguyen_quan VARCHAR(150) DEFAULT '',
    dan_toc VARCHAR(50) DEFAULT 'Kinh',
    ton_giao VARCHAR(50) DEFAULT 'Không',
    tinh_trang_hon_nhan VARCHAR(50) DEFAULT '',
    so_cmnd_cu VARCHAR(50) DEFAULT '',
    photo_url TEXT DEFAULT '',
    vi_tri_mong_muon VARCHAR(200) DEFAULT '',
    ghi_chu_hr TEXT DEFAULT '',
    status VARCHAR(60) NOT NULL DEFAULT 'Mới tiếp nhận',
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    next_contact_date DATE DEFAULT NULL,
    last_called_at TIMESTAMPTZ DEFAULT NULL,
    last_call_result VARCHAR(150) DEFAULT '',
    last_call_note TEXT DEFAULT '',
    call_count INT DEFAULT 0,
    doc_status VARCHAR(50) DEFAULT 'Chưa đủ hồ sơ',
    doc_updated_at TIMESTAMPTZ DEFAULT NULL,
    doc_updated_by VARCHAR(100) DEFAULT '',
    converted_employee_id VARCHAR(100) DEFAULT NULL,
    converted_msnv VARCHAR(50) DEFAULT '',
    converted_at TIMESTAMPTZ DEFAULT NULL,
    converted_by VARCHAR(100) DEFAULT '',
    extra_data JSONB DEFAULT '{}'::jsonb,
    created_by VARCHAR(100) DEFAULT '',
    updated_by VARCHAR(100) DEFAULT '',
    owner_id VARCHAR(100) DEFAULT 'workspace_vietsun_dong_nai_v1',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_onboarding_cccd
    ON onboarding_candidates (LOWER(TRIM(cccd)))
    WHERE cccd IS NOT NULL AND TRIM(cccd) <> '';

CREATE INDEX IF NOT EXISTS idx_onboarding_status ON onboarding_candidates(status);
CREATE INDEX IF NOT EXISTS idx_onboarding_next_contact ON onboarding_candidates(next_contact_date);
CREATE INDEX IF NOT EXISTS idx_onboarding_received_date ON onboarding_candidates(received_date);

-- 3. Theo dõi giấy tờ của từng ứng viên
CREATE TABLE IF NOT EXISTS onboarding_candidate_documents (
    id VARCHAR(100) PRIMARY KEY,
    candidate_id VARCHAR(100) NOT NULL REFERENCES onboarding_candidates(id) ON DELETE CASCADE,
    doc_type_id VARCHAR(100) NOT NULL,
    doc_name VARCHAR(200) NOT NULL,
    is_required BOOLEAN DEFAULT true,
    is_submitted BOOLEAN DEFAULT false,
    submitted_at TIMESTAMPTZ DEFAULT NULL,
    file_name VARCHAR(255) DEFAULT '',
    file_path VARCHAR(500) DEFAULT '',
    file_mime VARCHAR(120) DEFAULT '',
    file_size INT DEFAULT 0,
    note TEXT DEFAULT '',
    updated_by VARCHAR(100) DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(candidate_id, doc_type_id)
);

CREATE INDEX IF NOT EXISTS idx_onboarding_docs_cand ON onboarding_candidate_documents(candidate_id);

-- 4. Lịch sử cuộc gọi (append-only, không ghi đè)
CREATE TABLE IF NOT EXISTS onboarding_call_logs (
    id VARCHAR(100) PRIMARY KEY,
    candidate_id VARCHAR(100) NOT NULL REFERENCES onboarding_candidates(id) ON DELETE CASCADE,
    called_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    caller_name VARCHAR(150) NOT NULL,
    call_result VARCHAR(150) NOT NULL,
    note TEXT DEFAULT '',
    next_contact_date DATE DEFAULT NULL,
    created_by VARCHAR(100) DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_onboarding_calls_cand ON onboarding_call_logs(candidate_id, called_at DESC);

-- 5. Lịch sử thay đổi trạng thái & tiếp nhận chính thức
CREATE TABLE IF NOT EXISTS onboarding_status_logs (
    id VARCHAR(100) PRIMARY KEY,
    candidate_id VARCHAR(100) NOT NULL REFERENCES onboarding_candidates(id) ON DELETE CASCADE,
    old_status VARCHAR(60) DEFAULT '',
    new_status VARCHAR(60) NOT NULL,
    changed_by VARCHAR(100) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reason TEXT DEFAULT '',
    action_type VARCHAR(50) DEFAULT 'status_change'
);

CREATE INDEX IF NOT EXISTS idx_onboarding_status_logs_cand ON onboarding_status_logs(candidate_id, changed_at DESC);
