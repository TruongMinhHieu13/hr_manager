import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pool } from './db.js';
import { recordAuditLog } from './rbacMiddleware.js';
import { MODULE_LABELS } from './rbacCatalog.js';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const IMPORTS_DIR = path.join(STORAGE_ROOT, 'imports');
const IMPORT_ERRORS_DIR = path.join(STORAGE_ROOT, 'import_errors');

const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv']);
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

function ensureStorageDirs() {
  if (!fs.existsSync(IMPORTS_DIR)) {
    fs.mkdirSync(IMPORTS_DIR, { recursive: true });
  }
  if (!fs.existsSync(IMPORT_ERRORS_DIR)) {
    fs.mkdirSync(IMPORT_ERRORS_DIR, { recursive: true });
  }
}

function decodeBase64File(base64Input) {
  if (!base64Input || typeof base64Input !== 'string') return null;
  const commaIdx = base64Input.indexOf(',');
  const rawBase64 = commaIdx !== -1 && base64Input.startsWith('data:')
    ? base64Input.slice(commaIdx + 1)
    : base64Input;
  return Buffer.from(rawBase64, 'base64');
}

function generateImportCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `IMP-${y}${m}${d}-${rand}`;
}

export function resolveSafeStoragePath(storedPath) {
  if (!storedPath) return null;
  const resolved = path.resolve(storedPath);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Lưu file gốc vào khu vực lưu trữ riêng (bất biến, dùng UUID, tính SHA-256).
 */
export function saveOriginalImportFile({ fileBase64, originalFileName, fileMimeType = '' }) {
  ensureStorageDirs();

  const safeOriginalName = path.basename(String(originalFileName || 'import_file.xlsx'));
  const ext = path.extname(safeOriginalName).toLowerCase() || '.xlsx';

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Định dạng file "${ext}" không được hỗ trợ. Chỉ chấp nhận .xlsx, .xls, .csv`);
  }

  const buffer = decodeBase64File(fileBase64);
  if (!buffer || buffer.length === 0) {
    throw new Error('Nội dung file Import trống hoặc không hợp lệ.');
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new Error('Dung lượng file vượt quá giới hạn cho phép (tối đa 25MB).');
  }

  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const uniqueName = `${crypto.randomUUID()}${ext}`;
  const storedFilePath = path.join(IMPORTS_DIR, uniqueName);

  fs.writeFileSync(storedFilePath, buffer);

  return {
    originalFileName: safeOriginalName,
    storedFilePath,
    fileExtension: ext.replace('.', ''),
    fileSize: buffer.length,
    fileMimeType: fileMimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileHash,
  };
}

export function saveErrorImportFile({ errorFileBase64, errorFileName }) {
  if (!errorFileBase64) return '';
  ensureStorageDirs();
  const buffer = decodeBase64File(errorFileBase64);
  if (!buffer || buffer.length === 0) return '';
  const ext = path.extname(String(errorFileName || 'errors.xlsx')).toLowerCase();
  const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.xlsx';
  const uniqueName = `err_${crypto.randomUUID()}${safeExt}`;
  const targetPath = path.join(IMPORT_ERRORS_DIR, uniqueName);
  fs.writeFileSync(targetPath, buffer);
  return targetPath;
}

/**
 * Ghi nhận lịch sử Import tập trung (độc lập với kết quả thành công/thất bại).
 */
export async function recordCentralizedImport({
  moduleCode,
  moduleName = '',
  originalFileName,
  fileBase64,
  fileMimeType = '',
  user,
  startedAt = null,
  completedAt = null,
  totalRows = 0,
  successRows = 0,
  failedRows = 0,
  status = '',
  errorSummary = '',
  details = [],
  errorFileBase64 = '',
  errorFileName = '',
  ipAddress = '',
}) {
  // Bước 1 & 2: Lưu file gốc trước tiên (ngay cả khi import thất bại)
  let fileMeta;
  if (fileBase64) {
    fileMeta = saveOriginalImportFile({ fileBase64, originalFileName, fileMimeType });
  } else {
    // Fallback nếu gọi từ luồng cũ không gửi binary: tạo bản ghi metadata tối thiểu
    fileMeta = {
      originalFileName: path.basename(String(originalFileName || 'import.xlsx')),
      storedFilePath: '',
      fileExtension: path.extname(String(originalFileName || 'import.xlsx')).replace('.', '') || 'xlsx',
      fileSize: 0,
      fileMimeType: fileMimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileHash: crypto.createHash('sha256').update(`${originalFileName}_${Date.now()}`).digest('hex'),
    };
  }

  const errorFilePath = saveErrorImportFile({ errorFileBase64, errorFileName });

  const resolvedStatus =
    status ||
    (failedRows > 0 && successRows > 0
      ? 'partial'
      : failedRows > 0 && successRows === 0
      ? 'failed'
      : 'success');

  const resolvedModuleName = moduleName || MODULE_LABELS[moduleCode] || moduleCode;
  const historyId = `imp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const importCode = generateImportCode();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO import_histories (
        id, import_code, module_code, module_name,
        original_file_name, stored_file_path, file_extension, file_size, file_mime_type, file_hash,
        uploaded_by, imported_by, imported_by_name,
        started_at, completed_at, total_rows, success_rows, failed_rows, status,
        error_file_path, error_summary
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, $7, $8, $9, $10,
        $11, $12, $13,
        $14, $15, $16, $17, $18, $19,
        $20, $21
      )`,
      [
        historyId,
        importCode,
        moduleCode,
        resolvedModuleName,
        fileMeta.originalFileName,
        fileMeta.storedFilePath,
        fileMeta.fileExtension,
        fileMeta.fileSize,
        fileMeta.fileMimeType,
        fileMeta.fileHash,
        user?.id || '',
        user?.id || '',
        user?.fullName || user?.username || 'Hệ thống',
        startedAt ? new Date(startedAt) : new Date(),
        completedAt ? new Date(completedAt) : new Date(),
        Number(totalRows) || 0,
        Number(successRows) || 0,
        Number(failedRows) || 0,
        resolvedStatus,
        errorFilePath,
        errorSummary || '',
      ]
    );

    if (Array.isArray(details) && details.length > 0) {
      for (let i = 0; i < details.length; i++) {
        const d = details[i];
        const detailId = `impd_${Date.now()}_${i}_${crypto.randomBytes(2).toString('hex')}`;
        await client.query(
          `INSERT INTO import_history_details (
            id, import_history_id, row_number, record_identifier, status, error_message, result_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [
            detailId,
            historyId,
            Number(d.rowNumber ?? i + 1),
            String(d.recordIdentifier || '').slice(0, 200),
            d.status === 'failed' ? 'failed' : 'success',
            String(d.errorMessage || ''),
            JSON.stringify(d.resultData || {}),
          ]
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    client.release();
  }

  await recordAuditLog({
    user,
    action: 'IMPORT_FILE',
    moduleCode,
    targetId: historyId,
    description: `Import file "${fileMeta.originalFileName}" (${importCode}) vào module ${resolvedModuleName}: ${successRows}/${totalRows} thành công, ${failedRows} thất bại.`,
    newData: {
      importCode,
      moduleCode,
      originalFileName: fileMeta.originalFileName,
      fileHash: fileMeta.fileHash,
      totalRows,
      successRows,
      failedRows,
      status: resolvedStatus,
    },
    ipAddress,
  });

  return {
    id: historyId,
    importCode,
    moduleCode,
    moduleName: resolvedModuleName,
    originalFileName: fileMeta.originalFileName,
    fileHash: fileMeta.fileHash,
    fileSize: fileMeta.fileSize,
    totalRows,
    successRows,
    failedRows,
    status: resolvedStatus,
  };
}

/**
 * Xóa file Import gốc (CHỈ ADMIN CHÍNH) - luôn giữ lại bản ghi lịch sử Import & ghi Audit Log.
 */
export async function deleteImportFileAsSuperAdmin({ historyId, user, reason, ipAddress = '' }) {
  if (!user?.isSuperAdmin) {
    const err = new Error('Chỉ tài khoản ADMIN CHÍNH mới được phép xóa file Import gốc.');
    err.statusCode = 403;
    throw err;
  }

  const trimmedReason = String(reason || '').trim();
  if (!trimmedReason) {
    const err = new Error('Vui lòng nhập lý do xóa file Import.');
    err.statusCode = 400;
    throw err;
  }

  const existingRes = await pool.query(`SELECT * FROM import_histories WHERE id = $1`, [historyId]);
  if (existingRes.rowCount === 0) {
    const err = new Error('Không tìm thấy bản ghi lịch sử Import.');
    err.statusCode = 404;
    throw err;
  }

  const row = existingRes.rows[0];
  if (row.is_deleted) {
    const err = new Error('File Import này đã được xóa trước đó.');
    err.statusCode = 400;
    throw err;
  }

  const safeStored = resolveSafeStoragePath(row.stored_file_path);
  if (safeStored && fs.existsSync(safeStored)) {
    fs.unlinkSync(safeStored);
  }

  const safeErr = resolveSafeStoragePath(row.error_file_path);
  if (safeErr && fs.existsSync(safeErr)) {
    fs.unlinkSync(safeErr);
  }

  await pool.query(
    `UPDATE import_histories
     SET is_deleted = TRUE,
         deleted_at = NOW(),
         deleted_by = $2,
         deleted_by_name = $3,
         deletion_reason = $4
     WHERE id = $1`,
    [historyId, user.id, user.fullName || user.username, trimmedReason]
  );

  await recordAuditLog({
    user,
    action: 'DELETE_IMPORT_FILE',
    moduleCode: 'import_history',
    targetId: historyId,
    description: `ADMIN CHÍNH xóa file Import gốc "${row.original_file_name}" (${row.import_code}). Lý do: ${trimmedReason}`,
    oldData: {
      importCode: row.import_code,
      moduleCode: row.module_code,
      originalFileName: row.original_file_name,
      fileHash: row.file_hash,
      isDeleted: false,
    },
    newData: {
      isDeleted: true,
      deletedBy: user.username,
      deletionReason: trimmedReason,
    },
    ipAddress,
  });

  return {
    id: historyId,
    importCode: row.import_code,
    originalFileName: row.original_file_name,
    isDeleted: true,
    deletionReason: trimmedReason,
  };
}
