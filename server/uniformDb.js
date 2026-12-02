import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Khởi tạo 12 bảng dữ liệu cho Module Quản lý cấp phát đồng phục
 * và nạp danh mục nhóm / size chuẩn ban đầu nếu bảng còn trống.
 */
export async function initUniformTables(client) {
  await client.query(`DROP INDEX IF EXISTS uq_uniform_sizes_code_cat;`);
  const sqlPath = path.join(__dirname, '..', 'database', 'init-uniforms.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await client.query(sql);

  // Migration bổ sung cột item_id, item_name, stock_qty cho uniform_sizes (quản lý tồn kho theo từng đồng phục & size)
  await client.query(`
    ALTER TABLE uniform_sizes ADD COLUMN IF NOT EXISTS item_id VARCHAR(100) REFERENCES uniform_items(id) ON DELETE SET NULL;
    ALTER TABLE uniform_sizes ADD COLUMN IF NOT EXISTS item_name VARCHAR(200) DEFAULT '';
    ALTER TABLE uniform_sizes ADD COLUMN IF NOT EXISTS stock_qty INT NOT NULL DEFAULT 0;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_uniform_sizes_code_item_cat
      ON uniform_sizes(LOWER(TRIM(code)), COALESCE(item_id, ''), COALESCE(category_id, ''));
    CREATE INDEX IF NOT EXISTS idx_uniform_sizes_item ON uniform_sizes(item_id);
  `);

  // Mở rộng cột phòng ban con để hỗ trợ chọn nhiều phòng ban con cùng lúc (backward compatible)
  await client.query(`
    ALTER TABLE uniform_norms
      ALTER COLUMN sub_department_id TYPE TEXT,
      ALTER COLUMN sub_department_name TYPE TEXT,
      ADD COLUMN IF NOT EXISTS sub_department_ids JSONB DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS sub_department_names JSONB DEFAULT '[]'::jsonb;
  `);

  // Nạp nhóm đồng phục cơ bản nếu chưa có (không tạo dữ liệu giao dịch giả)
  const catCount = await client.query('SELECT COUNT(*)::int AS cnt FROM uniform_categories');
  if (catCount.rows[0].cnt === 0) {
    await client.query(`
      INSERT INTO uniform_categories (id, code, name, description, order_index, status) VALUES
        ('ucat_ao', 'AO', 'Áo đồng phục', 'Các loại áo sơ mi, áo thun, áo bảo hộ', 1, 'active'),
        ('ucat_quan', 'QUAN', 'Quần / Váy đồng phục', 'Quần tây, quần bảo hộ, chân váy công sở', 2, 'active'),
        ('ucat_bo', 'BO', 'Bộ đồng phục', 'Bộ quần áo đồng phục sản xuất / bảo vệ', 3, 'active'),
        ('ucat_giay', 'GIAY', 'Giày / Dép bảo hộ', 'Giày bảo hộ, giày công sở, dép phòng sạch', 4, 'active'),
        ('ucat_mu', 'MU', 'Mũ / Phụ kiện', 'Mũ bảo hộ, nón kết, thẻ tên, dây đeo', 5, 'active')
      ON CONFLICT (code) DO NOTHING;
    `);
  }

  // Nạp danh mục size cơ bản theo nhóm nếu chưa có
  const sizeCount = await client.query('SELECT COUNT(*)::int AS cnt FROM uniform_sizes');
  if (sizeCount.rows[0].cnt === 0) {
    await client.query(`
      INSERT INTO uniform_sizes (id, code, name, category_id, category_name, order_index, description, status) VALUES
        ('usize_ao_xs', 'XS', 'XS', 'ucat_ao', 'Áo đồng phục', 1, 'Size XS (Áo)', 'active'),
        ('usize_ao_s', 'S', 'S', 'ucat_ao', 'Áo đồng phục', 2, 'Size S (Áo)', 'active'),
        ('usize_ao_m', 'M', 'M', 'ucat_ao', 'Áo đồng phục', 3, 'Size M (Áo)', 'active'),
        ('usize_ao_l', 'L', 'L', 'ucat_ao', 'Áo đồng phục', 4, 'Size L (Áo)', 'active'),
        ('usize_ao_xl', 'XL', 'XL', 'ucat_ao', 'Áo đồng phục', 5, 'Size XL (Áo)', 'active'),
        ('usize_ao_xxl', 'XXL', 'XXL', 'ucat_ao', 'Áo đồng phục', 6, 'Size XXL (Áo)', 'active'),
        ('usize_bo_s', 'S', 'S', 'ucat_bo', 'Bộ đồng phục', 1, 'Size S (Bộ)', 'active'),
        ('usize_bo_m', 'M', 'M', 'ucat_bo', 'Bộ đồng phục', 2, 'Size M (Bộ)', 'active'),
        ('usize_bo_l', 'L', 'L', 'ucat_bo', 'Bộ đồng phục', 3, 'Size L (Bộ)', 'active'),
        ('usize_bo_xl', 'XL', 'XL', 'ucat_bo', 'Bộ đồng phục', 4, 'Size XL (Bộ)', 'active'),
        ('usize_bo_xxl', 'XXL', 'XXL', 'ucat_bo', 'Bộ đồng phục', 5, 'Size XXL (Bộ)', 'active'),
        ('usize_q_28', '28', '28', 'ucat_quan', 'Quần / Váy đồng phục', 1, 'Size 28', 'active'),
        ('usize_q_29', '29', '29', 'ucat_quan', 'Quần / Váy đồng phục', 2, 'Size 29', 'active'),
        ('usize_q_30', '30', '30', 'ucat_quan', 'Quần / Váy đồng phục', 3, 'Size 30', 'active'),
        ('usize_q_31', '31', '31', 'ucat_quan', 'Quần / Váy đồng phục', 4, 'Size 31', 'active'),
        ('usize_q_32', '32', '32', 'ucat_quan', 'Quần / Váy đồng phục', 5, 'Size 32', 'active'),
        ('usize_q_34', '34', '34', 'ucat_quan', 'Quần / Váy đồng phục', 6, 'Size 34', 'active'),
        ('usize_g_36', '36', '36', 'ucat_giay', 'Giày / Dép bảo hộ', 1, 'Size 36', 'active'),
        ('usize_g_37', '37', '37', 'ucat_giay', 'Giày / Dép bảo hộ', 2, 'Size 37', 'active'),
        ('usize_g_38', '38', '38', 'ucat_giay', 'Giày / Dép bảo hộ', 3, 'Size 38', 'active'),
        ('usize_g_39', '39', '39', 'ucat_giay', 'Giày / Dép bảo hộ', 4, 'Size 39', 'active'),
        ('usize_g_40', '40', '40', 'ucat_giay', 'Giày / Dép bảo hộ', 5, 'Size 40', 'active'),
        ('usize_g_41', '41', '41', 'ucat_giay', 'Giày / Dép bảo hộ', 6, 'Size 41', 'active'),
        ('usize_g_42', '42', '42', 'ucat_giay', 'Giày / Dép bảo hộ', 7, 'Size 42', 'active'),
        ('usize_mu_fs', 'FREESIZE', 'Freesize', 'ucat_mu', 'Mũ / Phụ kiện', 1, 'Freesize', 'active')
      ON CONFLICT DO NOTHING;
    `);
  }
}
