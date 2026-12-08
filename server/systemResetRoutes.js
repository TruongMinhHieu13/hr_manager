import express from 'express';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import readline from 'readline';
import JSZip from 'jszip';
import { pool } from './db.js';
import { verifyPassword } from './rbacDb.js';
import {
  getClientIp,
  recordAuditLog,
  requireSuperAdmin,
} from './rbacMiddleware.js';

const router = express.Router();

const BACKUP_ROOT = path.resolve(process.cwd(), 'storage', 'system_backups');
const CONFIRMATION_PHRASE = 'RESET ALL DATA';
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 phút
const BACKUP_BATCH_SIZE = 500;

// Lưu trữ challenge token trong bộ nhớ server (gắn chặt với userId + sessionId)
const activeResetChallenges = new Map();

// Các thư mục file phát sinh được phép dọn dẹp khi Reset (TUYỆT ĐỐI KHÔNG chạm public/, dist/, storage/system_backups/)
const RESETTABLE_UPLOAD_DIRS = [
  { key: 'uploads_decisions', label: 'File quyết định bổ nhiệm / miễn nhiệm', dir: path.resolve(process.cwd(), 'uploads', 'decisions') },
  { key: 'uploads_onboarding', label: 'Hồ sơ tài liệu ứng viên hội nhập', dir: path.resolve(process.cwd(), 'uploads', 'onboarding') },
  { key: 'storage_imports', label: 'File Excel Import gốc đã tải lên', dir: path.resolve(process.cwd(), 'storage', 'imports') },
  { key: 'storage_import_errors', label: 'File báo cáo lỗi Import', dir: path.resolve(process.cwd(), 'storage', 'import_errors') },
];

/**
 * Danh sách bảng ĐƯỢC PHÉP XÓA khi Reset, sắp xếp theo thứ tự CON -> CHA (FK-safe).
 * Các bảng đặc biệt (users, user_roles, user_sessions) chỉ xóa bản ghi KHÔNG phải Super Admin.
 */
const RESETTABLE_TABLES_DELETE_ORDER = [
  { table: 'work_history_logs', label: 'Nhật ký lịch sử công tác', mode: 'all' },
  { table: 'employee_work_histories', label: 'Quá trình công tác nhân viên', mode: 'all' },
  { table: 'employee_position_histories', label: 'Lịch sử chức vụ nhân viên', mode: 'all' },
  { table: 'appointment_decisions', label: 'Quyết định bổ nhiệm / miễn nhiệm', mode: 'all' },
  { table: 'personnel_movement_logs', label: 'Nhật ký biến động nhân sự', mode: 'all' },
  { table: 'contracts', label: 'Hợp đồng lao động', mode: 'all' },
  { table: 'resignation_applications', label: 'Đơn / Hồ sơ nghỉ việc', mode: 'all' },
  { table: 'onboarding_call_logs', label: 'Nhật ký cuộc gọi hội nhập', mode: 'all' },
  { table: 'onboarding_candidate_documents', label: 'Tài liệu hồ sơ ứng viên', mode: 'all' },
  { table: 'onboarding_status_logs', label: 'Lịch sử trạng thái ứng viên', mode: 'all' },
  { table: 'onboarding_candidates', label: 'Ứng viên hội nhập', mode: 'all' },
  { table: 'training_plans', label: 'Kế hoạch đào tạo', mode: 'all' },
  { table: 'uniform_audit_logs', label: 'Nhật ký thao tác đồng phục', mode: 'all' },
  { table: 'uniform_adjustments', label: 'Điều chỉnh / Thu hồi đồng phục', mode: 'all' },
  { table: 'uniform_issuances', label: 'Lịch sử cấp phát đồng phục', mode: 'all' },
  { table: 'uniform_allocations', label: 'Phân bổ định mức đồng phục', mode: 'all' },
  { table: 'uniform_campaign_employees', label: 'Nhân viên trong đợt phát đồng phục', mode: 'all' },
  { table: 'uniform_campaigns', label: 'Đợt cấp phát đồng phục', mode: 'all' },
  { table: 'employee_uniform_sizes', label: 'Size đồng phục nhân viên', mode: 'all' },
  { table: 'import_history_details', label: 'Chi tiết lịch sử Import', mode: 'all' },
  { table: 'import_histories', label: 'Lịch sử Import tập trung', mode: 'all' },
  { table: 'import_logs', label: 'Nhật ký Import cũ', mode: 'all' },
  { table: 'audit_logs', label: 'Nhật ký thao tác hệ thống', mode: 'all' },
  { table: 'login_logs', label: 'Nhật ký đăng nhập', mode: 'all' },
  { table: 'user_sessions', label: 'Phiên đăng nhập (trừ ADMIN CHÍNH)', mode: 'non_super_admin' },
  { table: 'user_roles', label: 'Gán nhóm quyền (trừ ADMIN CHÍNH)', mode: 'non_super_admin' },
  { table: 'users', label: 'Tài khoản người dùng (trừ ADMIN CHÍNH)', mode: 'non_super_admin' },
  { table: 'employees', label: 'Hồ sơ nhân viên', mode: 'all' },
  { table: 'sub_departments', label: 'Bộ phận / Tổ trực thuộc', mode: 'all' },
  { table: 'departments', label: 'Phòng ban', mode: 'all' },
  { table: 'parent_departments', label: 'Phòng ban cấp trên', mode: 'all' },
  { table: 'divisions', label: 'Khối / Đơn vị', mode: 'all' },
];

// Thứ tự CHA -> CON để xuất INSERT và phục hồi SQL hợp lệ theo khóa ngoại
const RESETTABLE_TABLES_INSERT_ORDER = [...RESETTABLE_TABLES_DELETE_ORDER].reverse();

/**
 * Danh sách bảng TUYỆT ĐỐI BẢO TOÀN (không bao gồm trong SQL backup Reset và không bao giờ xóa).
 */
const PRESERVED_TABLES = [
  { table: 'card_templates', label: 'Mẫu thiết kế thẻ nhân viên (Module In Thẻ)', group: 'card_module' },
  { table: 'print_logs', label: 'Lịch sử in thẻ nhân viên (Module In Thẻ)', group: 'card_module' },
  { table: 'app_settings', label: 'Cấu hình hệ thống, logo & thông số in thẻ mặc định', group: 'card_module' },
  { table: 'roles', label: 'Nhóm quyền hệ thống (RBAC)', group: 'rbac' },
  { table: 'permissions', label: 'Danh mục quyền hạn (RBAC)', group: 'rbac' },
  { table: 'role_permissions', label: 'Phân quyền nhóm (RBAC)', group: 'rbac' },
  { table: 'system_menus', label: 'Cấu trúc menu hệ thống (RBAC)', group: 'rbac' },
  { table: 'menu_permissions', label: 'Phân quyền menu (RBAC)', group: 'rbac' },
  { table: 'users (is_super_admin = TRUE)', label: 'Tài khoản ADMIN CHÍNH (Super Admin)', group: 'rbac' },
  { table: 'document_templates', label: 'Mẫu văn bản Word mặc định', group: 'seed' },
  { table: 'onboarding_document_types', label: 'Danh mục loại hồ sơ hội nhập mặc định', group: 'seed' },
  { table: 'uniform_categories', label: 'Danh mục loại đồng phục mặc định', group: 'seed' },
  { table: 'uniform_sizes', label: 'Danh mục size đồng phục mặc định', group: 'seed' },
  { table: 'uniform_items', label: 'Danh mục vật tư đồng phục (Cấu hình)', group: 'seed' },
  { table: 'uniform_norms', label: 'Định mức đồng phục chuẩn (Cấu hình)', group: 'seed' },
  { table: 'uniform_norm_details', label: 'Chi tiết định mức đồng phục (Cấu hình)', group: 'seed' },
  { table: 'system_reset_logs', label: 'Nhật ký Reset hệ thống độc lập', group: 'audit' },
];

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_ROOT)) {
    fs.mkdirSync(BACKUP_ROOT, { recursive: true });
  }
}

function purgeExpiredChallenges() {
  const now = Date.now();
  for (const [token, info] of activeResetChallenges.entries()) {
    if (info.expiresAt <= now) {
      activeResetChallenges.delete(token);
    }
  }
}

function formatTimestampForFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function escapePgString(str) {
  const cleaned = String(str).replace(/\0/g, '');
  if (/[\r\n\t\\]/.test(cleaned)) {
    return `E'${cleaned
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "''")
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')}'`;
  }
  return `'${cleaned.replace(/'/g, "''")}'`;
}

function formatSqlValue(val, colMeta) {
  if (val === null || val === undefined) return 'NULL';

  const dataType = (colMeta.data_type || '').toLowerCase();
  const udtName = (colMeta.udt_name || '').toLowerCase();

  if (dataType === 'boolean' || udtName === 'bool') {
    return val ? 'TRUE' : 'FALSE';
  }

  if (
    ['integer', 'bigint', 'smallint', 'numeric', 'decimal', 'real', 'double precision'].includes(dataType)
  ) {
    const num = Number(val);
    return Number.isFinite(num) ? String(num) : 'NULL';
  }

  if (dataType === 'jsonb' || dataType === 'json' || udtName === 'jsonb' || udtName === 'json') {
    const jsonStr = typeof val === 'string' ? val : JSON.stringify(val);
    return `${escapePgString(jsonStr)}::${udtName === 'json' ? 'json' : 'jsonb'}`;
  }

  if (dataType === 'array' || udtName.startsWith('_')) {
    const arr = Array.isArray(val) ? val : [];
    const elemType = udtName.startsWith('_') ? udtName.slice(1) : 'text';
    if (arr.length === 0) {
      return `'{}'::${elemType}[]`;
    }
    const items = arr.map((item) => {
      if (item === null || item === undefined) return 'NULL';
      if (['int2', 'int4', 'int8', 'float4', 'float8', 'numeric'].includes(elemType)) {
        return Number.isFinite(Number(item)) ? String(item) : 'NULL';
      }
      if (elemType === 'bool') return item ? 'TRUE' : 'FALSE';
      return escapePgString(String(item));
    });
    return `ARRAY[${items.join(', ')}]::${elemType}[]`;
  }

  if (dataType === 'bytea' || udtName === 'bytea') {
    const hex = Buffer.isBuffer(val) ? val.toString('hex') : Buffer.from(String(val)).toString('hex');
    return `'\\x${hex}'::bytea`;
  }

  if (dataType === 'date') {
    if (val instanceof Date) {
      return `'${val.toISOString().slice(0, 10)}'::date`;
    }
    return `${escapePgString(String(val).slice(0, 10))}::date`;
  }

  if (dataType.startsWith('timestamp')) {
    const iso = val instanceof Date ? val.toISOString() : String(val);
    return `${escapePgString(iso)}::timestamptz`;
  }

  return escapePgString(String(val));
}

async function getExistingPublicTables(client) {
  const res = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
  );
  return new Set(res.rows.map((r) => r.table_name));
}

async function countResettableRow(client, item, existingTables) {
  if (!existingTables.has(item.table)) return 0;
  if (item.mode === 'non_super_admin') {
    if (item.table === 'users') {
      const r = await client.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = FALSE`);
      return r.rows[0].cnt;
    }
    if (item.table === 'user_roles') {
      const r = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM user_roles WHERE user_id NOT IN (SELECT id FROM users WHERE is_super_admin = TRUE)`
      );
      return r.rows[0].cnt;
    }
    if (item.table === 'user_sessions') {
      const r = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM user_sessions WHERE user_id NOT IN (SELECT id FROM users WHERE is_super_admin = TRUE)`
      );
      return r.rows[0].cnt;
    }
  }
  const r = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${item.table}"`);
  return r.rows[0].cnt;
}

async function collectDirStats(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return { fileCount: 0, totalBytes: 0, files: [] };
  }
  const files = [];
  let totalBytes = 0;

  async function walk(currentDir) {
    const entries = await fsp.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const stat = await fsp.stat(fullPath);
        totalBytes += stat.size;
        files.push({
          fullPath,
          relPath: path.relative(dirPath, fullPath),
          size: stat.size,
        });
      }
    }
  }

  await walk(dirPath);
  return { fileCount: files.length, totalBytes, files };
}

/**
 * Tạo file SQL backup chỉ chứa dữ liệu của các bảng thuộc phạm vi Reset.
 * Không chứa card_templates, print_logs, app_settings, thông tin bí mật, hoặc dữ liệu Super Admin.
 * Sử dụng phân trang theo batch 500 dòng để tối ưu bộ nhớ (No Load All).
 */
async function generateResetSqlBackup(client, sqlFilePath, existingTables) {
  const expectedCounts = {};
  let totalRows = 0;

  const stream = fs.createWriteStream(sqlFilePath, { encoding: 'utf8' });
  const writeLine = (line) =>
    new Promise((resolve, reject) => {
      if (!stream.write(`${line}\n`, 'utf8')) {
        stream.once('drain', resolve);
      } else {
        resolve();
      }
    });

  try {
    await writeLine('-- ============================================================================');
    await writeLine('-- VIETSUN HRM - PROJECT RESET BACKUP (POSTGRESQL)');
    await writeLine(`-- Generated At : ${new Date().toISOString()}`);
    await writeLine('-- Scope        : Operational & Transactional Data Eligible for System Reset');
    await writeLine('-- Excluded     : card_templates, print_logs, app_settings, RBAC catalog, Super Admin');
    await writeLine('-- ============================================================================');
    await writeLine("SET client_encoding = 'UTF8';");
    await writeLine('SET standard_conforming_strings = on;');
    await writeLine('BEGIN;');
    await writeLine('');

    for (const item of RESETTABLE_TABLES_INSERT_ORDER) {
      if (!existingTables.has(item.table)) {
        expectedCounts[item.table] = 0;
        continue;
      }

      // Không xuất user_sessions (chứa token_hash phiên đăng nhập) để đảm bảo không rò rỉ token
      if (item.table === 'user_sessions') {
        expectedCounts[item.table] = 0;
        await writeLine(`-- [SKIPPED SENSITIVE SESSION TOKENS] ${item.table}`);
        continue;
      }

      const colRes = await client.query(
        `SELECT column_name, data_type, udt_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
         ORDER BY ordinal_position ASC`,
        [item.table]
      );
      const columns = colRes.rows;
      if (columns.length === 0) {
        expectedCounts[item.table] = 0;
        continue;
      }

      // Với bảng users, loại bỏ password_hash? Không: cần giữ cấu trúc hoặc chỉ backup non-super-admin
      const colNamesSql = columns.map((c) => `"${c.column_name}"`).join(', ');
      let whereClause = '';
      if (item.mode === 'non_super_admin') {
        if (item.table === 'users') {
          whereClause = 'WHERE is_super_admin = FALSE';
        } else if (item.table === 'user_roles') {
          whereClause = 'WHERE user_id NOT IN (SELECT id FROM users WHERE is_super_admin = TRUE)';
        }
      }

      const cntRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${item.table}" ${whereClause}`);
      const tableCount = cntRes.rows[0].cnt;
      expectedCounts[item.table] = tableCount;
      totalRows += tableCount;

      await writeLine(`-- Table: ${item.table} (${tableCount} rows)`);
      if (tableCount === 0) {
        await writeLine('');
        continue;
      }

      let offset = 0;
      while (offset < tableCount) {
        const batchRes = await client.query(
          `SELECT ${colNamesSql} FROM "${item.table}" ${whereClause} ORDER BY ctid ASC LIMIT $1 OFFSET $2`,
          [BACKUP_BATCH_SIZE, offset]
        );
        if (batchRes.rows.length === 0) break;

        for (const row of batchRes.rows) {
          const valsSql = columns.map((col) => formatSqlValue(row[col.column_name], col)).join(', ');
          await writeLine(
            `INSERT INTO "${item.table}" (${colNamesSql}) VALUES (${valsSql}) ON CONFLICT DO NOTHING;`
          );
        }
        offset += batchRes.rows.length;
      }
      await writeLine('');
    }

    await writeLine('COMMIT;');
    await writeLine('-- END OF VIETSUN HRM RESET BACKUP');

    await new Promise((resolve, reject) => {
      stream.end(() => resolve());
      stream.on('error', reject);
    });

    return { totalRows, expectedCounts };
  } catch (err) {
    stream.destroy();
    throw err;
  }
}

/**
 * Kiểm thử phục hồi thực tế file SQL trên PostgreSQL trong Transaction cô lập (ROLLBACK sau khi test).
 * Đảm bảo file SQL không có lỗi cú pháp, lỗi kiểu dữ liệu, lỗi UTF-8 hay lỗi khóa ngoại.
 */
async function verifySqlBackupIntegrityAndRestore(sqlFilePath, expectedCounts, existingTables) {
  if (!fs.existsSync(sqlFilePath)) {
    throw new Error('File backup SQL không tồn tại sau khi tạo.');
  }

  const stat = await fsp.stat(sqlFilePath);
  if (stat.size <= 0) {
    throw new Error('File backup SQL có dung lượng 0 bytes.');
  }

  // Tính SHA-256 và kiểm tra marker đầu/cuối
  const hash = crypto.createHash('sha256');
  const fd = await fsp.open(sqlFilePath, 'r');
  let headerText = '';
  let footerText = '';
  try {
    const headBuf = Buffer.alloc(Math.min(512, stat.size));
    await fd.read(headBuf, 0, headBuf.length, 0);
    headerText = headBuf.toString('utf8');

    const tailLen = Math.min(512, stat.size);
    const tailBuf = Buffer.alloc(tailLen);
    await fd.read(tailBuf, 0, tailLen, Math.max(0, stat.size - tailLen));
    footerText = tailBuf.toString('utf8');
  } finally {
    await fd.close();
  }

  if (!headerText.includes('VIETSUN HRM - PROJECT RESET BACKUP') || !footerText.includes('-- END OF VIETSUN HRM RESET BACKUP')) {
    throw new Error('Cấu trúc file backup SQL không hoàn chỉnh.');
  }

  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(sqlFilePath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', resolve);
    rs.on('error', reject);
  });
  const sha256 = hash.digest('hex');

  // Kiểm thử chạy phục hồi thực tế trong Transaction bị ROLLBACK
  const testClient = await pool.connect();
  let executedInserts = 0;
  try {
    await testClient.query('BEGIN');
    await testClient.query("SET LOCAL statement_timeout = '60s'");

    // Xóa tạm dữ liệu trong transaction test (sẽ ROLLBACK ở finally) để kiểm chứng INSERT phục hồi hoàn toàn
    await deleteResettableDataInTransaction(testClient, existingTables);

    const rl = readline.createInterface({
      input: fs.createReadStream(sqlFilePath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('--')) continue;
      if (trimmed === 'BEGIN;' || trimmed === 'COMMIT;') continue;
      if (trimmed.startsWith('SET ')) {
        await testClient.query(trimmed);
        continue;
      }
      if (trimmed.startsWith('INSERT INTO ')) {
        await testClient.query(trimmed);
        executedInserts += 1;
      }
    }

    // Đối chiếu lại số dòng sau khi phục hồi thử
    for (const item of RESETTABLE_TABLES_INSERT_ORDER) {
      if (!existingTables.has(item.table) || item.table === 'user_sessions') continue;
      const restoredCnt = await countResettableRow(testClient, item, existingTables);
      if (restoredCnt !== expectedCounts[item.table]) {
        throw new Error(
          `Kiểm thử phục hồi bảng "${item.table}" không khớp số lượng (${restoredCnt} != ${expectedCounts[item.table]}).`
        );
      }
    }

    await testClient.query('ROLLBACK');
  } catch (err) {
    try {
      await testClient.query('ROLLBACK');
    } catch {}
    throw new Error(`Kiểm thử phục hồi SQL thất bại: ${err.message}`);
  } finally {
    testClient.release();
  }

  return {
    sizeBytes: stat.size,
    sha256,
    executedInserts,
    restoreVerified: true,
  };
}

/**
 * Đóng gói các file upload / import phát sinh thành file .zip dự phòng trước khi xóa.
 */
async function archiveResettableExternalFiles(zipFilePath) {
  const zip = new JSZip();
  let totalFiles = 0;
  let totalOriginalBytes = 0;

  for (const entry of RESETTABLE_UPLOAD_DIRS) {
    const stats = await collectDirStats(entry.dir);
    if (stats.fileCount === 0) continue;
    const folder = zip.folder(entry.key);
    for (const f of stats.files) {
      const content = await fsp.readFile(f.fullPath);
      folder.file(f.relPath.replace(/\\/g, '/'), content);
      totalFiles += 1;
      totalOriginalBytes += f.size;
    }
  }

  if (totalFiles === 0) {
    return { created: false, totalFiles: 0, totalOriginalBytes: 0, zipSizeBytes: 0 };
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  await fsp.writeFile(zipFilePath, buffer);
  return {
    created: true,
    totalFiles,
    totalOriginalBytes,
    zipSizeBytes: buffer.length,
  };
}

/**
 * Thực thi xóa toàn bộ dữ liệu thuộc phạm vi Reset trong Transaction hiện tại theo đúng thứ tự FK.
 */
async function deleteResettableDataInTransaction(client, existingTables) {
  const deletedCounts = {};

  // Gỡ tham chiếu FK từ các bảng được bảo toàn sang bảng sắp xóa
  if (existingTables.has('users')) {
    await client.query(`UPDATE users SET employee_id = NULL WHERE employee_id IS NOT NULL`);
  }

  for (const item of RESETTABLE_TABLES_DELETE_ORDER) {
    if (!existingTables.has(item.table)) {
      deletedCounts[item.table] = 0;
      continue;
    }

    let result;
    if (item.mode === 'non_super_admin') {
      if (item.table === 'user_sessions') {
        result = await client.query(
          `DELETE FROM user_sessions WHERE user_id NOT IN (SELECT id FROM users WHERE is_super_admin = TRUE)`
        );
      } else if (item.table === 'user_roles') {
        result = await client.query(
          `DELETE FROM user_roles WHERE user_id NOT IN (SELECT id FROM users WHERE is_super_admin = TRUE)`
        );
      } else if (item.table === 'users') {
        result = await client.query(`DELETE FROM users WHERE is_super_admin = FALSE`);
      }
    } else {
      result = await client.query(`DELETE FROM "${item.table}"`);
    }

    deletedCounts[item.table] = result?.rowCount || 0;
  }

  return deletedCounts;
}

async function verifyCardModuleHealth(client, existingTables) {
  const cardTemplatesCount = existingTables.has('card_templates')
    ? (await client.query(`SELECT COUNT(*)::int AS cnt FROM card_templates`)).rows[0].cnt
    : 0;
  const printLogsCount = existingTables.has('print_logs')
    ? (await client.query(`SELECT COUNT(*)::int AS cnt FROM print_logs`)).rows[0].cnt
    : 0;
  const appSettingsCount = existingTables.has('app_settings')
    ? (await client.query(`SELECT COUNT(*)::int AS cnt FROM app_settings`)).rows[0].cnt
    : 0;

  return {
    cardTemplatesCount,
    printLogsCount,
    appSettingsCount,
    healthy: cardTemplatesCount > 0 && appSettingsCount > 0,
  };
}

async function recordSystemResetLog({
  user,
  action,
  status,
  backupSqlFile = '',
  backupSqlSizeBytes = 0,
  backupSqlSha256 = '',
  backupFilesZip = '',
  totalRowsAffected = 0,
  details = {},
  errorMessage = '',
  ipAddress = '',
}) {
  try {
    const id = `sysreset_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    await pool.query(
      `INSERT INTO system_reset_logs (
        id, user_id, username, full_name, action, status,
        backup_sql_file, backup_sql_size_bytes, backup_sql_sha256, backup_files_zip,
        total_rows_affected, details, error_message, ip_address
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14)`,
      [
        id,
        user?.id || '',
        user?.username || '',
        user?.fullName || '',
        action,
        status,
        backupSqlFile,
        backupSqlSizeBytes,
        backupSqlSha256,
        backupFilesZip,
        totalRowsAffected,
        JSON.stringify(details || {}),
        errorMessage,
        ipAddress || '',
      ]
    );
  } catch (err) {
    console.error('[SystemResetLog] Không thể ghi nhật ký Reset:', err.message);
  }
}

// Bắt buộc kiểm tra quyền ADMIN CHÍNH cho toàn bộ route trong router này
router.use(requireSuperAdmin);

/**
 * 1. GET /api/system-reset/preview
 * Trả về thống kê phạm vi bảng bị xóa, bảng bảo toàn, file upload và lịch sử Reset gần đây.
 */
router.get('/preview', async (req, res) => {
  try {
    const existingTables = await getExistingPublicTables(pool);
    const resettableSummary = [];
    let totalResettableRows = 0;

    for (const item of RESETTABLE_TABLES_DELETE_ORDER) {
      const count = await countResettableRow(pool, item, existingTables);
      totalResettableRows += count;
      resettableSummary.push({
        table: item.table,
        label: item.label,
        mode: item.mode,
        rowCount: count,
      });
    }

    const preservedSummary = [];
    for (const item of PRESERVED_TABLES) {
      let rowCount = null;
      if (item.table.startsWith('users (')) {
        rowCount = (await pool.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = TRUE`)).rows[0].cnt;
      } else if (existingTables.has(item.table)) {
        rowCount = (await pool.query(`SELECT COUNT(*)::int AS cnt FROM "${item.table}"`)).rows[0].cnt;
      }
      preservedSummary.push({
        ...item,
        rowCount,
      });
    }

    const uploadSummary = [];
    let totalUploadFiles = 0;
    let totalUploadBytes = 0;
    for (const entry of RESETTABLE_UPLOAD_DIRS) {
      const st = await collectDirStats(entry.dir);
      totalUploadFiles += st.fileCount;
      totalUploadBytes += st.totalBytes;
      uploadSummary.push({
        key: entry.key,
        label: entry.label,
        fileCount: st.fileCount,
        totalBytes: st.totalBytes,
      });
    }

    const cardHealth = await verifyCardModuleHealth(pool, existingTables);

    let history = [];
    if (existingTables.has('system_reset_logs')) {
      const histRes = await pool.query(
        `SELECT id, username, full_name AS "fullName", action, status,
                backup_sql_file AS "backupSqlFile", backup_sql_size_bytes AS "backupSqlSizeBytes",
                backup_files_zip AS "backupFilesZip", total_rows_affected AS "totalRowsAffected",
                error_message AS "errorMessage", ip_address AS "ipAddress", created_at AS "createdAt"
         FROM system_reset_logs
         ORDER BY created_at DESC
         LIMIT 20`
      );
      history = histRes.rows;
    }

    return res.json({
      success: true,
      totalResettableRows,
      totalUploadFiles,
      totalUploadBytes,
      resettableTables: resettableSummary,
      preservedTables: preservedSummary,
      uploadDirectories: uploadSummary,
      cardModuleHealth: cardHealth,
      history,
    });
  } catch (err) {
    console.error('[SystemReset Preview] Error:', err);
    return res.status(500).json({ success: false, error: 'Không thể phân tích dữ liệu hệ thống.' });
  }
});

/**
 * 2. POST /api/system-reset/verify-and-backup
 * Xác thực lại mật khẩu ADMIN CHÍNH + cụm từ RESET ALL DATA, sau đó tạo & kiểm thử phục hồi file SQL backup.
 */
router.post('/verify-and-backup', async (req, res) => {
  const ipAddress = getClientIp(req);
  const { password = '', confirmationPhrase = '' } = req.body || {};

  try {
    purgeExpiredChallenges();

    if (String(confirmationPhrase).trim() !== CONFIRMATION_PHRASE) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_CONFIRMATION_PHRASE',
        error: `Vui lòng nhập chính xác cụm từ xác nhận "${CONFIRMATION_PHRASE}".`,
      });
    }

    if (!password) {
      return res.status(400).json({
        success: false,
        code: 'PASSWORD_REQUIRED',
        error: 'Vui lòng nhập lại mật khẩu tài khoản ADMIN CHÍNH.',
      });
    }

    // Kiểm tra trực tiếp từ DB để chống giả mạo hoặc nâng quyền
    const userRes = await pool.query(
      `SELECT id, username, full_name, password_hash, is_super_admin, status
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [req.user.id]
    );
    if (userRes.rowCount === 0 || !userRes.rows[0].is_super_admin || userRes.rows[0].status !== 'active') {
      return res.status(403).json({
        success: false,
        code: 'SUPER_ADMIN_REQUIRED',
        error: 'Chỉ tài khoản ADMIN CHÍNH đang hoạt động mới được phép thực hiện thao tác này.',
      });
    }

    const dbUser = userRes.rows[0];
    if (!verifyPassword(password, dbUser.password_hash)) {
      await recordAuditLog({
        user: req.user,
        action: 'SYSTEM_RESET_AUTH_FAILED',
        moduleCode: 'settings',
        description: 'Nhập sai mật khẩu khi xác thực Reset toàn bộ dữ liệu dự án.',
        ipAddress,
        status: 'failed',
      });
      await recordSystemResetLog({
        user: req.user,
        action: 'VERIFY_AND_BACKUP',
        status: 'failed',
        errorMessage: 'Mật khẩu xác thực không chính xác.',
        ipAddress,
      });
      return res.status(403).json({
        success: false,
        code: 'INVALID_PASSWORD',
        error: 'Mật khẩu xác thực không chính xác.',
      });
    }

    ensureBackupDir();
    const stamp = formatTimestampForFilename(new Date());
    const sqlFileName = `project_backup_${stamp}.sql`;
    const sqlFilePath = path.join(BACKUP_ROOT, sqlFileName);
    const zipFileName = `project_files_backup_${stamp}.zip`;
    const zipFilePath = path.join(BACKUP_ROOT, zipFileName);

    const existingTables = await getExistingPublicTables(pool);

    // Tạo file SQL backup
    const { totalRows, expectedCounts } = await generateResetSqlBackup(pool, sqlFilePath, existingTables);

    // Kiểm thử toàn vẹn và khả năng phục hồi thực tế trên PostgreSQL
    let verification;
    try {
      verification = await verifySqlBackupIntegrityAndRestore(sqlFilePath, expectedCounts, existingTables);
    } catch (verifyErr) {
      // Nếu file không hợp lệ -> xóa ngay file lỗi và dừng quy trình Reset
      try {
        await fsp.unlink(sqlFilePath);
      } catch {}
      await recordSystemResetLog({
        user: req.user,
        action: 'VERIFY_AND_BACKUP',
        status: 'failed',
        backupSqlFile: sqlFileName,
        errorMessage: verifyErr.message,
        ipAddress,
      });
      return res.status(500).json({
        success: false,
        code: 'BACKUP_VERIFICATION_FAILED',
        error: `Tạo hoặc kiểm thử file SQL backup thất bại: ${verifyErr.message}. Quy trình Reset đã bị dừng để bảo toàn dữ liệu.`,
      });
    }

    // Đóng gói file upload/import phát sinh nếu có
    const filesArchive = await archiveResettableExternalFiles(zipFilePath);

    const resetToken = crypto.randomBytes(32).toString('hex');
    const createdAt = new Date().toISOString();
    activeResetChallenges.set(resetToken, {
      userId: req.user.id,
      sessionId: req.sessionId,
      sqlFileName,
      sqlFilePath,
      sqlSizeBytes: verification.sizeBytes,
      sha256: verification.sha256,
      totalRowsBackedUp: totalRows,
      zipFileName: filesArchive.created ? zipFileName : '',
      zipFilePath: filesArchive.created ? zipFilePath : '',
      zipSizeBytes: filesArchive.zipSizeBytes || 0,
      downloaded: false,
      downloadedAt: null,
      createdAt,
      expiresAt: Date.now() + RESET_TOKEN_TTL_MS,
      used: false,
    });

    await recordSystemResetLog({
      user: req.user,
      action: 'BACKUP_CREATED',
      status: 'success',
      backupSqlFile: sqlFileName,
      backupSqlSizeBytes: verification.sizeBytes,
      backupSqlSha256: verification.sha256,
      backupFilesZip: filesArchive.created ? zipFileName : '',
      totalRowsAffected: totalRows,
      details: {
        executedInserts: verification.executedInserts,
        restoreVerified: true,
        externalFilesCount: filesArchive.totalFiles,
      },
      ipAddress,
    });

    return res.json({
      success: true,
      resetToken,
      expiresInSeconds: Math.floor(RESET_TOKEN_TTL_MS / 1000),
      backup: {
        fileName: sqlFileName,
        sizeBytes: verification.sizeBytes,
        sha256: verification.sha256,
        createdAt,
        totalRowsBackedUp: totalRows,
        restoreVerified: verification.restoreVerified,
        executedInserts: verification.executedInserts,
        filesZipName: filesArchive.created ? zipFileName : null,
        filesZipSizeBytes: filesArchive.zipSizeBytes || 0,
        externalFilesCount: filesArchive.totalFiles,
      },
    });
  } catch (err) {
    console.error('[SystemReset verify-and-backup] Error:', err);
    await recordSystemResetLog({
      user: req.user,
      action: 'VERIFY_AND_BACKUP',
      status: 'failed',
      errorMessage: err.message,
      ipAddress,
    });
    return res.status(500).json({
      success: false,
      error: `Không thể tạo bản sao lưu SQL: ${err.message}`,
    });
  }
});

/**
 * 3. GET /api/system-reset/download-backup/:fileName
 * Tải file SQL backup (hoặc zip tài liệu đính kèm). Chỉ ADMIN CHÍNH được phép tải.
 * Không lưu trong thư mục public.
 */
router.get('/download-backup/:fileName', async (req, res) => {
  try {
    const fileName = String(req.params.fileName || '');
    const isSql = /^project_backup_\d{8}_\d{6}\.sql$/.test(fileName);
    const isZip = /^project_files_backup_\d{8}_\d{6}\.zip$/.test(fileName);

    if (!isSql && !isZip) {
      return res.status(400).json({ success: false, error: 'Tên file backup không hợp lệ.' });
    }

    const resolvedPath = path.resolve(BACKUP_ROOT, fileName);
    if (!resolvedPath.startsWith(BACKUP_ROOT + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy file backup.' });
    }

    // Đánh dấu đã tải cho challenge token tương ứng
    const resetToken = String(req.query?.resetToken || req.headers['x-reset-token'] || '');
    if (isSql && resetToken && activeResetChallenges.has(resetToken)) {
      const challenge = activeResetChallenges.get(resetToken);
      if (
        challenge.userId === req.user.id &&
        challenge.sessionId === req.sessionId &&
        challenge.sqlFileName === fileName
      ) {
        challenge.downloaded = true;
        challenge.downloadedAt = new Date().toISOString();
      }
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, fileName);
  } catch (err) {
    console.error('[SystemReset download-backup] Error:', err);
    return res.status(500).json({ success: false, error: 'Lỗi khi tải file backup.' });
  }
});

/**
 * 4. POST /api/system-reset/execute
 * Thực hiện Reset toàn bộ dữ liệu thuộc phạm vi cho phép trong Transaction an toàn.
 * Bắt buộc: đã tạo backup hợp lệ + đã tải file SQL backup + xác nhận đã lưu trữ backup.
 */
router.post('/execute', async (req, res) => {
  const ipAddress = getClientIp(req);
  const { resetToken = '', confirmedBackupDownloaded = false } = req.body || {};

  purgeExpiredChallenges();

  const challenge = activeResetChallenges.get(String(resetToken));
  if (!challenge) {
    return res.status(400).json({
      success: false,
      code: 'RESET_TOKEN_INVALID',
      error: 'Phiên xác thực Reset không tồn tại hoặc đã hết hạn. Vui lòng thực hiện lại từ bước xác thực và sao lưu.',
    });
  }

  if (challenge.userId !== req.user.id || challenge.sessionId !== req.sessionId) {
    return res.status(403).json({
      success: false,
      code: 'RESET_TOKEN_OWNERSHIP_MISMATCH',
      error: 'Token Reset không thuộc phiên đăng nhập của bạn.',
    });
  }

  if (challenge.used) {
    return res.status(400).json({
      success: false,
      code: 'RESET_TOKEN_ALREADY_USED',
      error: 'Yêu cầu Reset này đã được thực thi trước đó.',
    });
  }

  if (!challenge.downloaded) {
    return res.status(400).json({
      success: false,
      code: 'BACKUP_NOT_DOWNLOADED',
      error: 'Bạn bắt buộc phải tải file backup SQL về máy trước khi thực hiện Reset.',
    });
  }

  if (confirmedBackupDownloaded !== true) {
    return res.status(400).json({
      success: false,
      code: 'BACKUP_CONFIRMATION_REQUIRED',
      error: 'Vui lòng tích xác nhận đã tải và lưu trữ file backup SQL trước khi Reset.',
    });
  }

  if (!fs.existsSync(challenge.sqlFilePath)) {
    return res.status(400).json({
      success: false,
      code: 'BACKUP_FILE_MISSING',
      error: 'Không tìm thấy file backup SQL trên máy chủ. Đã hủy thao tác Reset.',
    });
  }

  // Khóa token ngay lập tức để chống bấm đúp / race condition
  challenge.used = true;

  const client = await pool.connect();
  try {
    const existingTables = await getExistingPublicTables(client);

    // Kiểm tra lại tình trạng module In thẻ & tài khoản Super Admin trước khi xóa
    const preCardHealth = await verifyCardModuleHealth(client, existingTables);
    const preSuperAdminCount = (
      await client.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = TRUE AND status = 'active'`)
    ).rows[0].cnt;

    if (!preCardHealth.healthy || preSuperAdminCount === 0) {
      throw new Error(
        'Phát hiện trạng thái bất thường ở cấu hình Module Thẻ nhân viên hoặc tài khoản ADMIN CHÍNH. Đã dừng Reset.'
      );
    }

    await client.query('BEGIN');

    const deletedCounts = await deleteResettableDataInTransaction(client, existingTables);

    // Kiểm tra toàn vẹn sau khi xóa (bên trong Transaction trước khi COMMIT)
    const postCardHealth = await verifyCardModuleHealth(client, existingTables);
    const postSuperAdminCount = (
      await client.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE is_super_admin = TRUE AND status = 'active'`)
    ).rows[0].cnt;

    if (
      postCardHealth.cardTemplatesCount !== preCardHealth.cardTemplatesCount ||
      postCardHealth.printLogsCount !== preCardHealth.printLogsCount ||
      postCardHealth.appSettingsCount !== preCardHealth.appSettingsCount
    ) {
      throw new Error('Phát hiện thay đổi ngoài ý muốn ở Module Quản lý & In thẻ nhân viên. Đã tự động ROLLBACK.');
    }

    if (postSuperAdminCount !== preSuperAdminCount || postSuperAdminCount === 0) {
      throw new Error('Phát hiện thay đổi tài khoản ADMIN CHÍNH. Đã tự động ROLLBACK.');
    }

    await client.query('COMMIT');

    // Dọn dẹp các file upload/import phát sinh bên ngoài DB (KHÔNG chạm public/, dist/, storage/system_backups/)
    let deletedFilesCount = 0;
    for (const entry of RESETTABLE_UPLOAD_DIRS) {
      const stats = await collectDirStats(entry.dir);
      for (const f of stats.files) {
        try {
          await fsp.unlink(f.fullPath);
          deletedFilesCount += 1;
        } catch (unlinkErr) {
          console.warn(`[SystemReset] Không thể xóa file ${f.fullPath}:`, unlinkErr.message);
        }
      }
    }

    const totalRowsDeleted = Object.values(deletedCounts).reduce((acc, n) => acc + n, 0);

    // Ghi nhận Audit Log mới (sau khi audit_logs cũ đã được dọn sạch) và System Reset Log độc lập
    await recordAuditLog({
      user: req.user,
      action: 'SYSTEM_RESET_EXECUTED',
      moduleCode: 'settings',
      targetId: challenge.sqlFileName,
      description: `ADMIN CHÍNH (${req.user.username}) đã Reset toàn bộ dữ liệu dự án thành công. Backup: ${challenge.sqlFileName}. Bảo toàn Module Quản lý & In thẻ nhân viên.`,
      newData: {
        backupSqlFile: challenge.sqlFileName,
        backupFilesZip: challenge.zipFileName || null,
        totalRowsDeleted,
        deletedFilesCount,
        preservedCardTemplates: postCardHealth.cardTemplatesCount,
      },
      ipAddress,
      status: 'success',
    });

    await recordSystemResetLog({
      user: req.user,
      action: 'SYSTEM_RESET_EXECUTE',
      status: 'success',
      backupSqlFile: challenge.sqlFileName,
      backupSqlSizeBytes: challenge.sqlSizeBytes,
      backupSqlSha256: challenge.sha256,
      backupFilesZip: challenge.zipFileName,
      totalRowsAffected: totalRowsDeleted,
      details: {
        deletedCounts,
        deletedFilesCount,
        cardModuleHealth: postCardHealth,
      },
      ipAddress,
    });

    activeResetChallenges.delete(String(resetToken));

    return res.json({
      success: true,
      message:
        'Đã Reset toàn bộ dữ liệu dự án thành công. Hệ thống đã trở về trạng thái ban đầu. Module Quản lý và In thẻ nhân viên vẫn được bảo toàn.',
      summary: {
        totalRowsDeleted,
        deletedFilesCount,
        backupSqlFile: challenge.sqlFileName,
        backupFilesZip: challenge.zipFileName || null,
        cardModuleHealth: postCardHealth,
        executedAt: new Date().toISOString(),
        executedBy: req.user.username,
      },
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    // Cho phép thử lại nếu cần hoặc giữ an toàn
    challenge.used = false;
    console.error('[SystemReset execute] Error (ROLLED BACK):', err);

    await recordSystemResetLog({
      user: req.user,
      action: 'SYSTEM_RESET_EXECUTE',
      status: 'failed',
      backupSqlFile: challenge.sqlFileName,
      backupSqlSizeBytes: challenge.sqlSizeBytes,
      backupSqlSha256: challenge.sha256,
      backupFilesZip: challenge.zipFileName,
      errorMessage: err.message,
      ipAddress,
    });

    return res.status(500).json({
      success: false,
      code: 'RESET_FAILED_ROLLED_BACK',
      error: `Reset dữ liệu thất bại và hệ thống đã được ROLLBACK nguyên vẹn: ${err.message}`,
    });
  } finally {
    client.release();
  }
});

export default router;
