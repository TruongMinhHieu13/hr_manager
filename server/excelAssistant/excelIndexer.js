import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { GoogleGenAI } from '@google/genai';
import { pool } from '../db.js';
import { ensureExcelAssistantTables } from './schema.js';
import { buildColumnDictionaryEntry, linkRelatedColumns } from './dataDictionary.js';
import { formatCellForDisplay, normalizeText, parseDateToIso, parseNumericValue } from './textUtils.js';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const EXCEL_ASSISTANT_DIR = path.join(STORAGE_ROOT, 'excel_assistant');
const IMPORTS_DIR = path.join(STORAGE_ROOT, 'imports');
const ALLOWED_EXTS = new Set(['.xlsx', '.xls', '.csv']);

export function ensureExcelStorageDir() {
  if (!fs.existsSync(EXCEL_ASSISTANT_DIR)) {
    fs.mkdirSync(EXCEL_ASSISTANT_DIR, { recursive: true });
  }
}

/**
 * Detect the most likely header row index (0-based) within the top 15 rows of a sheet.
 */
function detectHeaderRowIndex(matrix) {
  const maxScan = Math.min(matrix.length, 15);
  let bestIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < maxScan; r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const nonEmpty = row
      .map((c) => (c === null || c === undefined ? '' : String(c).trim()))
      .filter(Boolean);

    if (nonEmpty.length < 2) continue;

    const uniqueCount = new Set(nonEmpty.map((v) => v.toLowerCase())).size;
    const textLikeCount = nonEmpty.filter((v) => {
      if (v.length > 60) return false;
      // Pure numbers are usually data, not headers
      return !/^-?\d+([.,]\d+)?$/.test(v);
    }).length;

    // Bonus if the next row has data
    const nextRow = Array.isArray(matrix[r + 1]) ? matrix[r + 1] : [];
    const nextNonEmpty = nextRow.filter((c) => c !== null && c !== undefined && String(c).trim() !== '').length;

    const score =
      nonEmpty.length * 3 +
      uniqueCount * 2 +
      textLikeCount * 2 +
      (nextNonEmpty >= Math.max(2, Math.floor(nonEmpty.length * 0.5)) ? 8 : 0) -
      r * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestIdx;
}

/**
 * Optional AI enrichment for cryptic/abbreviated columns in a sheet.
 */
async function enrichDictionaryWithAI(entries, aiConfig) {
  if (!aiConfig || entries.length === 0) return entries;
  if (aiConfig.provider === 'gemini' && !aiConfig.geminiApiKey) return entries;
  if (aiConfig.provider === 'ollama' && !aiConfig.ollamaUrl) return entries;

  const compactCols = entries.map((e) => ({
    col: e.actualColumn,
    type: e.dataType,
    samples: e.sampleValues.slice(0, 3),
  }));

  const prompt = [
    'Phân tích danh sách cột Excel sau và trả về JSON array (CHỈ JSON, không markdown) gồm các object:',
    '{ "col": "tên cột gốc", "displayName": "Tên tiếng Việt dễ hiểu", "description": "Mô tả ngắn gọn ý nghĩa", "synonyms": ["từ đồng nghĩa 1", "cách gọi tự nhiên 2"] }',
    `Dữ liệu cột: ${JSON.stringify(compactCols)}`,
  ].join('\n');

  try {
    let rawText = '';
    if (aiConfig.provider === 'gemini' && aiConfig.geminiApiKey) {
      const ai = new GoogleGenAI({ apiKey: aiConfig.geminiApiKey });
      const res = await Promise.race([
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('AI enrich timeout')), 8000)),
      ]);
      rawText = res?.output_text || '';
    } else if (aiConfig.provider === 'ollama' && aiConfig.ollamaUrl) {
      const resp = await fetch(`${aiConfig.ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: aiConfig.ollamaModel || 'qwen2.5:7b',
          stream: false,
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) {
        const json = await resp.json();
        rawText = json?.message?.content || '';
      }
    }

    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return entries;
    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) return entries;

    const byCol = new Map(parsed.map((item) => [String(item.col || ''), item]));
    for (const entry of entries) {
      const enriched = byCol.get(entry.actualColumn);
      if (!enriched) continue;
      if (enriched.displayName && typeof enriched.displayName === 'string') {
        entry.displayName = enriched.displayName.trim();
      }
      if (enriched.description && typeof enriched.description === 'string') {
        entry.description = enriched.description.trim();
      }
      if (Array.isArray(enriched.synonyms)) {
        const merged = new Set([...entry.synonyms, ...enriched.synonyms.map((s) => String(s).trim()).filter(Boolean)]);
        entry.synonyms = Array.from(merged);
      }
    }
  } catch {
    // Graceful fallback: keep deterministic Data Dictionary
  }
  return entries;
}

/**
 * Parse and index a single Excel/CSV file into PostgreSQL.
 */
export async function indexExcelFile({
  filePath,
  originalName,
  sourceType = 'upload',
  indexedBy = 'system',
  aiConfig = null,
  forceReindex = false,
}) {
  await ensureExcelAssistantTables();

  if (!fs.existsSync(filePath)) {
    throw new Error(`File không tồn tại: ${filePath}`);
  }

  const buffer = fs.readFileSync(filePath);
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const fileSize = buffer.length;

  const existingRes = await pool.query(
    `SELECT id, original_name, total_sheets, total_rows FROM excel_datasets WHERE file_hash = $1 LIMIT 1`,
    [fileHash]
  );
  if (existingRes.rowCount > 0 && !forceReindex) {
    return {
      datasetId: existingRes.rows[0].id,
      originalName: existingRes.rows[0].original_name,
      totalSheets: existingRes.rows[0].total_sheets,
      totalRows: existingRes.rows[0].total_rows,
      skipped: true,
    };
  }

  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    cellDates: true,
    raw: true,
  });

  const datasetId = existingRes.rows[0]?.id || `ds_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (existingRes.rowCount > 0) {
      await client.query(`DELETE FROM excel_datasets WHERE id = $1`, [datasetId]);
    }

    await client.query(
      `INSERT INTO excel_datasets (id, file_name, original_name, source_type, file_path, file_hash, file_size, status, indexed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'indexing', $8)`,
      [datasetId, path.basename(filePath), originalName, sourceType, filePath, fileHash, fileSize, indexedBy]
    );

    let totalDatasetRows = 0;
    let indexedSheetsCount = 0;

    for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx++) {
      const sheetName = workbook.SheetNames[sIdx];
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;

      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
      if (!Array.isArray(matrix) || matrix.length < 2) continue;

      const headerIdx = detectHeaderRowIndex(matrix);
      const rawHeaders = Array.isArray(matrix[headerIdx]) ? matrix[headerIdx] : [];

      // Map column indices to unique, non-empty column names
      const usedNames = new Map();
      const colMapping = [];
      for (let c = 0; c < rawHeaders.length; c++) {
        let headerText = formatCellForDisplay(rawHeaders[c]);
        if (!headerText) {
          // Check if column has any data below before discarding
          let hasData = false;
          for (let r = headerIdx + 1; r < Math.min(matrix.length, headerIdx + 20); r++) {
            const v = matrix[r]?.[c];
            if (v !== null && v !== undefined && String(v).trim() !== '') {
              hasData = true;
              break;
            }
          }
          if (!hasData) continue;
          headerText = `Cot_${c + 1}`;
        }

        const count = usedNames.get(headerText) || 0;
        usedNames.set(headerText, count + 1);
        const finalName = count > 0 ? `${headerText}_${count + 1}` : headerText;
        colMapping.push({ colIdx: c, actualColumn: finalName });
      }

      if (colMapping.length === 0) continue;

      const sheetId = `${datasetId}__s${sIdx}`;
      const colValuesMap = new Map(colMapping.map((m) => [m.actualColumn, []]));
      const parsedRows = [];
      const seenHashes = new Set();
      let duplicateCount = 0;

      for (let r = headerIdx + 1; r < matrix.length; r++) {
        const rowArr = Array.isArray(matrix[r]) ? matrix[r] : [];
        const dataObj = {};
        let nonEmptyCount = 0;

        for (const { colIdx, actualColumn } of colMapping) {
          const rawVal = rowArr[colIdx];
          const displayVal = formatCellForDisplay(rawVal);
          if (displayVal !== '') nonEmptyCount++;
          dataObj[actualColumn] = displayVal;
          colValuesMap.get(actualColumn).push(rawVal);
        }

        if (nonEmptyCount === 0) continue;

        const rowHash = crypto.createHash('md5').update(JSON.stringify(dataObj)).digest('hex');
        const isDuplicate = seenHashes.has(rowHash);
        if (isDuplicate) duplicateCount++;
        seenHashes.add(rowHash);

        parsedRows.push({
          rowNumber: r + 1,
          rowHash,
          isDuplicate,
          rawRow: rowArr,
          dataObj,
        });
      }

      if (parsedRows.length === 0) continue;

      // Build Data Dictionary for this sheet
      let dictEntries = colMapping.map((m, idx) =>
        buildColumnDictionaryEntry({
          datasetId,
          sheetId,
          fileName: originalName,
          sheetName,
          actualColumn: m.actualColumn,
          colOrder: idx,
          rawValues: colValuesMap.get(m.actualColumn) || [],
        })
      );

      dictEntries = linkRelatedColumns(dictEntries);
      dictEntries = await enrichDictionaryWithAI(dictEntries, aiConfig);

      const typeByCol = new Map(dictEntries.map((d) => [d.actualColumn, d.dataType]));

      // Insert sheet metadata
      await client.query(
        `INSERT INTO excel_sheets (id, dataset_id, sheet_name, sheet_index, header_row_index, row_count, duplicate_count, column_count, columns_meta)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
        [
          sheetId,
          datasetId,
          sheetName,
          sIdx,
          headerIdx + 1,
          parsedRows.length,
          duplicateCount,
          dictEntries.length,
          JSON.stringify(
            dictEntries.map((d) => ({
              actualColumn: d.actualColumn,
              displayName: d.displayName,
              dataType: d.dataType,
            }))
          ),
        ]
      );

      // Insert Data Dictionary entries
      for (const d of dictEntries) {
        await client.query(
          `INSERT INTO excel_data_dictionary (
            id, dataset_id, sheet_id, file_name, sheet_name, actual_column, normalized_key,
            display_name, description, data_type, sample_values, synonyms, related_columns,
            null_count, distinct_count, col_order
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16)`,
          [
            d.id,
            d.datasetId,
            d.sheetId,
            d.fileName,
            d.sheetName,
            d.actualColumn,
            d.normalizedKey,
            d.displayName,
            d.description,
            d.dataType,
            JSON.stringify(d.sampleValues),
            JSON.stringify(d.synonyms),
            JSON.stringify(d.relatedColumns),
            d.nullCount,
            d.distinctCount,
            d.colOrder,
          ]
        );
      }

      // Batch insert rows (chunks of 250)
      const CHUNK_SIZE = 250;
      for (let i = 0; i < parsedRows.length; i += CHUNK_SIZE) {
        const chunk = parsedRows.slice(i, i + CHUNK_SIZE);
        const valuesPlaceholders = [];
        const params = [];
        let pIdx = 1;

        for (const row of chunk) {
          const typedObj = {};
          const searchParts = [];

          for (const { colIdx, actualColumn } of colMapping) {
            const rawVal = row.rawRow[colIdx];
            const disp = row.dataObj[actualColumn];
            const dtype = typeByCol.get(actualColumn) || 'text';

            if (disp) searchParts.push(normalizeText(disp));

            if (dtype === 'currency' || dtype === 'number') {
              const num = parseNumericValue(rawVal ?? disp);
              typedObj[actualColumn] = num;
            } else if (dtype === 'date') {
              const iso = parseDateToIso(rawVal ?? disp);
              typedObj[actualColumn] = iso;
              if (iso && (!disp || /^\d+(\.\d+)?$/.test(disp))) {
                const [y, m, d] = iso.split('-');
                row.dataObj[actualColumn] = `${d}/${m}/${y}`;
              }
            } else {
              typedObj[actualColumn] = disp;
            }
          }

          valuesPlaceholders.push(
            `($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}::jsonb, $${pIdx++}::jsonb, $${pIdx++})`
          );
          params.push(
            datasetId,
            sheetId,
            row.rowNumber,
            row.rowHash,
            row.isDuplicate,
            JSON.stringify(row.dataObj),
            JSON.stringify(typedObj),
            searchParts.join(' | ')
          );
        }

        await client.query(
          `INSERT INTO excel_rows (dataset_id, sheet_id, row_number, row_hash, is_duplicate, data, typed_data, search_text)
           VALUES ${valuesPlaceholders.join(', ')}`,
          params
        );
      }

      totalDatasetRows += parsedRows.length;
      indexedSheetsCount++;
    }

    await client.query(
      `UPDATE excel_datasets SET total_sheets = $2, total_rows = $3, status = 'ready', indexed_at = NOW() WHERE id = $1`,
      [datasetId, indexedSheetsCount, totalDatasetRows]
    );

    await client.query('COMMIT');
    return {
      datasetId,
      originalName,
      totalSheets: indexedSheetsCount,
      totalRows: totalDatasetRows,
      skipped: false,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Scan storage/excel_assistant and storage/imports (with original_file_name from import_histories) and index new files.
 */
export async function syncAllExcelSources({ aiConfig = null, indexedBy = 'system' } = {}) {
  await ensureExcelAssistantTables();
  ensureExcelStorageDir();

  const results = [];

  // 1. Scan storage/excel_assistant
  if (fs.existsSync(EXCEL_ASSISTANT_DIR)) {
    const files = fs.readdirSync(EXCEL_ASSISTANT_DIR);
    for (const f of files) {
      const ext = path.extname(f).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) continue;
      const fullPath = path.join(EXCEL_ASSISTANT_DIR, f);
      if (!fs.statSync(fullPath).isFile()) continue;
      const displayName = f.replace(/^[0-9a-f]{8}_/i, '');
      const res = await indexExcelFile({
        filePath: fullPath,
        originalName: displayName,
        sourceType: 'assistant_upload',
        indexedBy,
        aiConfig,
      });
      results.push(res);
    }
  }

  // 2. Scan import_histories in PostgreSQL for files in storage/imports
  try {
    const impRes = await pool.query(
      `SELECT DISTINCT ON (file_hash) original_file_name, stored_file_path
       FROM import_histories
       WHERE COALESCE(stored_file_path, '') <> ''
       ORDER BY file_hash, created_at DESC
       LIMIT 30`
    );
    for (const row of impRes.rows) {
      const fullPath = path.resolve(row.stored_file_path);
      if (!fullPath.startsWith(STORAGE_ROOT + path.sep)) continue;
      if (!fs.existsSync(fullPath)) continue;
      const ext = path.extname(fullPath).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) continue;
      const res = await indexExcelFile({
        filePath: fullPath,
        originalName: row.original_file_name || path.basename(fullPath),
        sourceType: 'import_history',
        indexedBy,
        aiConfig,
      });
      results.push(res);
    }
  } catch {
    // import_histories might not exist yet
  }

  return results;
}

export function saveUploadedExcelBuffer({ buffer, originalFileName }) {
  ensureExcelStorageDir();
  const safeName = path.basename(String(originalFileName || 'data.xlsx'));
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error(`Định dạng "${ext}" không được hỗ trợ. Chỉ chấp nhận .xlsx, .xls, .csv`);
  }
  if (!buffer || buffer.length === 0) {
    throw new Error('File Excel trống.');
  }
  if (buffer.length > 25 * 1024 * 1024) {
    throw new Error('File vượt quá 25MB.');
  }
  const prefix = crypto.randomBytes(4).toString('hex');
  const targetPath = path.join(EXCEL_ASSISTANT_DIR, `${prefix}_${safeName}`);
  fs.writeFileSync(targetPath, buffer);
  return { filePath: targetPath, originalName: safeName };
}
