import { pool } from '../db.js';

let excelSchemaReady = false;

export async function ensureExcelAssistantTables() {
  if (excelSchemaReady) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS excel_datasets (
      id VARCHAR(80) PRIMARY KEY,
      file_name VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      source_type VARCHAR(40) DEFAULT 'upload',
      file_path TEXT NOT NULL,
      file_hash VARCHAR(128) NOT NULL,
      file_size BIGINT DEFAULT 0,
      total_sheets INT DEFAULT 0,
      total_rows INT DEFAULT 0,
      status VARCHAR(30) DEFAULT 'ready',
      indexed_by VARCHAR(100) DEFAULT '',
      indexed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_excel_datasets_hash ON excel_datasets(file_hash);
    CREATE INDEX IF NOT EXISTS idx_excel_datasets_name ON excel_datasets(original_name);

    CREATE TABLE IF NOT EXISTS excel_sheets (
      id VARCHAR(100) PRIMARY KEY,
      dataset_id VARCHAR(80) NOT NULL REFERENCES excel_datasets(id) ON DELETE CASCADE,
      sheet_name VARCHAR(255) NOT NULL,
      sheet_index INT DEFAULT 0,
      header_row_index INT DEFAULT 1,
      row_count INT DEFAULT 0,
      duplicate_count INT DEFAULT 0,
      column_count INT DEFAULT 0,
      columns_meta JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_excel_sheets_dataset ON excel_sheets(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_excel_sheets_name ON excel_sheets(sheet_name);

    CREATE TABLE IF NOT EXISTS excel_data_dictionary (
      id VARCHAR(120) PRIMARY KEY,
      dataset_id VARCHAR(80) NOT NULL REFERENCES excel_datasets(id) ON DELETE CASCADE,
      sheet_id VARCHAR(100) NOT NULL REFERENCES excel_sheets(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      sheet_name VARCHAR(255) NOT NULL,
      actual_column VARCHAR(255) NOT NULL,
      normalized_key VARCHAR(255) NOT NULL,
      display_name VARCHAR(255) NOT NULL,
      description TEXT DEFAULT '',
      data_type VARCHAR(40) DEFAULT 'text',
      sample_values JSONB DEFAULT '[]'::jsonb,
      synonyms JSONB DEFAULT '[]'::jsonb,
      related_columns JSONB DEFAULT '[]'::jsonb,
      null_count INT DEFAULT 0,
      distinct_count INT DEFAULT 0,
      col_order INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_excel_dict_dataset ON excel_data_dictionary(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_excel_dict_sheet ON excel_data_dictionary(sheet_id);
    CREATE INDEX IF NOT EXISTS idx_excel_dict_norm_key ON excel_data_dictionary(normalized_key);
    CREATE INDEX IF NOT EXISTS idx_excel_dict_type ON excel_data_dictionary(data_type);

    CREATE TABLE IF NOT EXISTS excel_rows (
      id BIGSERIAL PRIMARY KEY,
      dataset_id VARCHAR(80) NOT NULL REFERENCES excel_datasets(id) ON DELETE CASCADE,
      sheet_id VARCHAR(100) NOT NULL REFERENCES excel_sheets(id) ON DELETE CASCADE,
      row_number INT NOT NULL,
      row_hash VARCHAR(64) NOT NULL,
      is_duplicate BOOLEAN DEFAULT FALSE,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      typed_data JSONB NOT NULL DEFAULT '{}'::jsonb,
      search_text TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_excel_rows_sheet_row ON excel_rows(sheet_id, row_number);
    CREATE INDEX IF NOT EXISTS idx_excel_rows_dataset ON excel_rows(dataset_id);
    CREATE INDEX IF NOT EXISTS idx_excel_rows_data_gin ON excel_rows USING GIN (data);
    CREATE INDEX IF NOT EXISTS idx_excel_rows_typed_gin ON excel_rows USING GIN (typed_data);

    CREATE TABLE IF NOT EXISTS excel_chat_sessions (
      session_id VARCHAR(120) PRIMARY KEY,
      user_id VARCHAR(100) DEFAULT '',
      last_query_plan JSONB DEFAULT NULL,
      pending_clarification JSONB DEFAULT NULL,
      last_result_meta JSONB DEFAULT NULL,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_excel_chat_sessions_user ON excel_chat_sessions(user_id);
  `);

  excelSchemaReady = true;
}
