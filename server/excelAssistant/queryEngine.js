import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { GoogleGenAI } from '@google/genai';
import { pool } from '../db.js';
import { ensureExcelAssistantTables } from './schema.js';
import { findColumnCandidates, scorePhraseToColumn } from './dataDictionary.js';
import { normalizeText, parseDateToIso, parseNumericValue } from './textUtils.js';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;

// In-memory short-lived export cache (also reconstructible from session/queryPlan)
const pendingExports = new Map();

/**
 * Load all sheets & Data Dictionary entries from PostgreSQL.
 */
export async function loadDataDictionaryCatalog() {
  await ensureExcelAssistantTables();

  const [sheetsRes, dictRes] = await Promise.all([
    pool.query(`
      SELECT s.id AS "sheetId", s.dataset_id AS "datasetId", d.original_name AS "fileName",
             s.sheet_name AS "sheetName", s.row_count AS "rowCount", s.duplicate_count AS "duplicateCount",
             s.column_count AS "columnCount", s.header_row_index AS "headerRowIndex"
      FROM excel_sheets s
      JOIN excel_datasets d ON d.id = s.dataset_id
      WHERE d.status = 'ready'
      ORDER BY d.indexed_at DESC, s.sheet_index ASC
    `),
    pool.query(`
      SELECT id, dataset_id AS "datasetId", sheet_id AS "sheetId", file_name AS "fileName",
             sheet_name AS "sheetName", actual_column AS "actualColumn", normalized_key AS "normalizedKey",
             display_name AS "displayName", description, data_type AS "dataType",
             sample_values AS "sampleValues", synonyms, related_columns AS "relatedColumns",
             null_count AS "nullCount", distinct_count AS "distinctCount", col_order AS "colOrder"
      FROM excel_data_dictionary
      ORDER BY sheet_id, col_order ASC
    `),
  ]);

  const dictBySheet = new Map();
  for (const row of dictRes.rows) {
    if (!dictBySheet.has(row.sheetId)) dictBySheet.set(row.sheetId, []);
    dictBySheet.get(row.sheetId).push(row);
  }

  return {
    sheets: sheetsRes.rows,
    dictRows: dictRes.rows,
    dictBySheet,
  };
}

/**
 * Load or initialize chat session context.
 */
export async function getChatSession(sessionId) {
  if (!sessionId) return null;
  await ensureExcelAssistantTables();
  const res = await pool.query(
    `SELECT session_id AS "sessionId", user_id AS "userId", last_query_plan AS "lastQueryPlan",
            pending_clarification AS "pendingClarification", last_result_meta AS "lastResultMeta"
     FROM excel_chat_sessions WHERE session_id = $1 LIMIT 1`,
    [sessionId]
  );
  return res.rows[0] || null;
}

export async function saveChatSession({ sessionId, userId = '', lastQueryPlan = null, pendingClarification = null, lastResultMeta = null }) {
  if (!sessionId) return;
  await ensureExcelAssistantTables();
  await pool.query(
    `INSERT INTO excel_chat_sessions (session_id, user_id, last_query_plan, pending_clarification, last_result_meta, updated_at)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, NOW())
     ON CONFLICT (session_id) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       last_query_plan = EXCLUDED.last_query_plan,
       pending_clarification = EXCLUDED.pending_clarification,
       last_result_meta = EXCLUDED.last_result_meta,
       updated_at = NOW()`,
    [
      sessionId,
      userId,
      lastQueryPlan ? JSON.stringify(lastQueryPlan) : null,
      pendingClarification ? JSON.stringify(pendingClarification) : null,
      lastResultMeta ? JSON.stringify(lastResultMeta) : null,
    ]
  );
}

/**
 * Parse Vietnamese relative date expressions (e.g., "tháng trước", "tháng này", "năm nay", "hôm nay").
 */
export function resolveRelativeDateRange(phrase, referenceDate = new Date()) {
  const norm = normalizeText(phrase);
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth(); // 0-based

  const fmt = (dt) => {
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  if (norm.includes('thang truoc')) {
    const start = new Date(y, m - 1, 1);
    const end = new Date(y, m, 0);
    return { from: fmt(start), to: fmt(end), label: `Tháng ${start.getMonth() + 1}/${start.getFullYear()}` };
  }
  if (norm.includes('thang nay')) {
    const start = new Date(y, m, 1);
    const end = new Date(y, m + 1, 0);
    return { from: fmt(start), to: fmt(end), label: `Tháng ${m + 1}/${y}` };
  }
  if (norm.includes('nam truoc') || norm.includes('nam ngoai')) {
    return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: `Năm ${y - 1}` };
  }
  if (norm.includes('nam nay')) {
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Năm ${y}` };
  }
  const monthMatch = norm.match(/thang\s+(\d{1,2})(?:\s*(?:nam|\/|-)\s*(\d{4}))?/);
  if (monthMatch) {
    const mm = Number(monthMatch[1]);
    const yy = monthMatch[2] ? Number(monthMatch[2]) : y;
    if (mm >= 1 && mm <= 12) {
      const start = new Date(yy, mm - 1, 1);
      const end = new Date(yy, mm, 0);
      return { from: fmt(start), to: fmt(end), label: `Tháng ${mm}/${yy}` };
    }
  }
  return null;
}

/**
 * Score which sheet in the catalog best matches the user's question.
 */
function rankSheetsForQuestion(message, catalog) {
  const normMsg = normalizeText(message);
  return catalog.sheets
    .map((sheet) => {
      const entries = catalog.dictBySheet.get(sheet.sheetId) || [];
      let score = 0;

      const splitCamel = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2');
      const normSheet = normalizeText(splitCamel(sheet.sheetName)).replace(/[_-]+/g, ' ');
      const normFile = normalizeText(splitCamel(sheet.fileName)).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      if (normSheet && (normMsg.includes(normSheet) || normSheet.split(/\s+/).filter((w) => w.length >= 3).some((w) => normMsg.includes(w)))) {
        score += 50;
      }
      if (normMsg.includes('don hang') && normSheet.includes('don hang')) score += 60;
      if (normMsg.includes('khach hang') && normSheet.includes('khach hang')) score += 60;
      if (normFile && normMsg.includes(normFile)) score += 25;

      // Score column synonym matches in message
      let colHits = 0;
      for (const col of entries) {
        const syns = [col.actualColumn, col.displayName, ...(col.synonyms || [])];
        let bestCol = 0;
        for (const s of syns) {
          const ns = normalizeText(s).replace(/_/g, ' ');
          if (ns.length >= 2 && normMsg.includes(ns)) {
            bestCol = Math.max(bestCol, 20);
          }
        }
        // Check sample values mention (e.g. "Hà Nội")
        for (const sample of col.sampleValues || []) {
          const ns = normalizeText(sample);
          if (ns.length >= 3 && normMsg.includes(ns)) {
            bestCol = Math.max(bestCol, 22);
          }
        }
        if (bestCol > 0) {
          score += bestCol;
          colHits++;
        }
      }

      return { sheet, entries, score, colHits };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * Build compact Data Dictionary prompt context for AI Query Planner (never sends raw rows).
 */
function buildPlannerCatalogPrompt(catalog, message) {
  const ranked = rankSheetsForQuestion(message, catalog);
  const topSheets = ranked.slice(0, 6);

  return topSheets.map(({ sheet, entries }) => ({
    sheetId: sheet.sheetId,
    fileName: sheet.fileName,
    sheetName: sheet.sheetName,
    rowCount: sheet.rowCount,
    columns: entries.map((c) => ({
      actualColumn: c.actualColumn,
      displayName: c.displayName,
      dataType: c.dataType,
      synonyms: (c.synonyms || []).slice(0, 6),
      samples: (c.sampleValues || []).slice(0, 4),
      related: c.relatedColumns || [],
    })),
  }));
}

/**
 * AI Query Planner (Gemini or Ollama) -> returns structured JSON Query Plan.
 */
async function planQueryWithAI({ message, catalog, session, aiConfig }) {
  const catalogSummary = buildPlannerCatalogPrompt(catalog, message);
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemPrompt = [
    'Bạn là Query Planner cho hệ thống Excel Data Assistant. Hôm nay là ' + todayIso + '.',
    'Nhiệm vụ: Chuyển câu hỏi tiếng Việt tự nhiên thành KẾ HOẠCH TRUY VẤN JSON (CHỈ TRẢ VỀ JSON HỢP LỆ, không markdown, không giải thích ngoài JSON).',
    'QUY TẮC BẮT BUỘC:',
    '1. Chỉ sử dụng `sheetId` và `actualColumn` có thật trong Data Dictionary bên dưới. Tuyệt đối không bịa tên cột.',
    '2. CHỐNG CHỌN NHẦM CỘT: Nếu người dùng hỏi một khái niệm có thể khớp >= 2 cột (ví dụ: "tên" khi có customer_name và contact_name; hoặc "tiền" khi có total_revenue, order_value, paid_amount, profit), KHÔNG tự đoán bừa. Hãy đưa vào `ambiguousConcepts` để hỏi lại người dùng.',
    '3. XÁC NHẬN NGƯỠNG MƠ HỒ: Nếu câu hỏi có điều kiện chưa rõ ngưỡng (ví dụ: "doanh thu cao", "giá trị lớn", "đơn hàng nhỏ"), đưa vào `vagueConditions` để hỏi lại ngưỡng cụ thể.',
    '4. Không nhầm lẫn giữa ngày tạo (created_at), ngày cập nhật (updated_at), ngày hoàn thành (completed_at).',
    '5. Nếu người dùng hỏi nối tiếp (ví dụ: "chỉ lấy...", "lọc thêm...", "xuất Excel") và có `lastQueryPlan`, hãy đặt `followUpAction`: "refine" hoặc "export" và giữ nguyên `targetSheetId` + kết hợp filters cũ.',
    '',
    'CẤU TRÚC JSON OUTPUT:',
    '{',
    '  "intent": "query" | "aggregate" | "export" | "clarify" | "not_excel",',
    '  "followUpAction": "new" | "refine" | "export",',
    '  "targetSheetId": "string or null",',
    '  "understoodSummary": "Mô tả ngắn gọn những gì đã hiểu",',
    '  "selectColumns": ["actualColumn"],',
    '  "filters": [{ "column": "actualColumn", "operator": "eq|neq|contains|gt|gte|lt|lte|between|in|is_null|is_not_null", "value": "any", "value2": "any_or_null", "rawPhrase": "cụm từ gốc của user" }],',
    '  "groupBy": ["actualColumn"],',
    '  "aggregations": [{ "func": "count|sum|avg|min|max", "column": "actualColumn_or_*", "alias": "Tên hiển thị" }],',
    '  "sortBy": { "column": "actualColumn", "direction": "asc|desc" } | null,',
    '  "limit": 50,',
    '  "ambiguousConcepts": [{ "userPhrase": "cụm từ user", "candidates": [{ "column": "actualColumn", "reason": "lý do phân biệt" }] }],',
    '  "vagueConditions": [{ "userPhrase": "doanh thu cao", "column": "actualColumn", "question": "Bạn muốn lọc từ bao nhiêu trở lên?" }]',
    '}',
    '',
    `DATA DICTIONARY: ${JSON.stringify(catalogSummary)}`,
    session?.lastQueryPlan ? `TRUY VẤN TRƯỚC ĐÓ (CONTEXT): ${JSON.stringify(session.lastQueryPlan)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let rawText = '';
  if (aiConfig?.provider === 'gemini' && aiConfig?.geminiApiKey) {
    const ai = new GoogleGenAI({ apiKey: aiConfig.geminiApiKey });
    const res = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: systemPrompt,
      input: message,
    });
    rawText = res?.output_text || '';
  } else if (aiConfig?.provider === 'ollama' && aiConfig?.ollamaUrl) {
    const resp = await fetch(`${aiConfig.ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: aiConfig.ollamaModel || 'qwen2.5:7b',
        stream: false,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
        options: { temperature: 0.1 },
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (resp.ok) {
      const json = await resp.json();
      rawText = json?.message?.content || '';
    }
  }

  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  return JSON.parse(jsonMatch[0]);
}

/**
 * Deterministic local Query Planner fallback (works without external AI or when AI is unconfigured).
 */
export function planQueryDeterministic({ message, catalog, session }) {
  const normMsg = normalizeText(message);

  // Follow-up export
  if (/^(xuat|tai)\s*(file\s*)?(excel|xlsx)/.test(normMsg) || (normMsg.includes('xuat excel') && normMsg.length < 35)) {
    if (session?.lastQueryPlan) {
      return {
        ...session.lastQueryPlan,
        intent: 'export',
        followUpAction: 'export',
        understoodSummary: 'Xuất Excel từ kết quả truy vấn trước đó',
      };
    }
  }

  const isFollowUp =
    Boolean(session?.lastQueryPlan) &&
    /^(chi lay|loc them|them dieu kien|bo sung|sap xep|nhom theo|va |voi )/.test(normMsg);

  const ranked = rankSheetsForQuestion(message, catalog);
  let targetSheet = isFollowUp
    ? catalog.sheets.find((s) => s.sheetId === session.lastQueryPlan.targetSheetId) || ranked[0]?.sheet
    : ranked[0]?.sheet;

  if (!targetSheet) {
    return { intent: 'not_excel', filters: [], ambiguousConcepts: [], vagueConditions: [] };
  }

  const entries = catalog.dictBySheet.get(targetSheet.sheetId) || [];
  const filters = isFollowUp ? [...(session.lastQueryPlan.filters || [])] : [];
  const ambiguousConcepts = [];
  const vagueConditions = [];
  const aggregations = [];
  const groupBy = [];

  // Detect vague thresholds like "doanh thu cao", "gia tri lon"
  const vagueMatch = normMsg.match(/(doanh thu|gia tri|so luong|loi nhuan|luong)\s+(cao|lon|nhieu|thap|it|nho)\b/);
  if (vagueMatch && !/\d/.test(normMsg)) {
    const colCand = findColumnCandidates(vagueMatch[1], entries);
    const targetCol = colCand.selected || colCand.candidates?.[0];
    if (targetCol) {
      vagueConditions.push({
        userPhrase: vagueMatch[0],
        column: targetCol.actualColumn,
        question: `Bạn muốn lọc "${targetCol.displayName}" từ bao nhiêu trở lên${vagueMatch[2] === 'thap' || vagueMatch[2] === 'it' || vagueMatch[2] === 'nho' ? ' (hoặc tối đa bao nhiêu)' : ''}?`,
      });
    }
  }

  // Detect numeric comparisons: "tren 50 trieu", "duoi 100 tr", ">= 10"
  const numCondRegex = /(?:(doanh thu|gia tri|tong tien|so luong|loi nhuan|thanh toan|luong)\s+)?(tren|lon hon|tu|>=|>|duoi|nho hon|<=|<)\s*(\d+(?:[.,]\d+)?(?:\s*(?:ty|trieu|tr|nghin|ngan|k))?)/gi;
  let nm;
  while ((nm = numCondRegex.exec(normMsg)) !== null) {
    const concept = nm[1] || (normMsg.includes('doanh thu') ? 'doanh thu' : normMsg.includes('gia tri') ? 'gia tri' : 'doanh thu');
    const opWord = nm[2];
    const valNum = parseNumericValue(nm[3]);
    if (valNum === null) continue;

    const colCand = findColumnCandidates(concept, entries.filter((e) => e.dataType === 'currency' || e.dataType === 'number'));
    if (colCand.status === 'ambiguous') {
      ambiguousConcepts.push({
        userPhrase: concept,
        candidates: colCand.candidates.map((c) => ({ column: c.actualColumn, reason: c.description })),
      });
    } else if (colCand.selected) {
      const op = /duoi|nho hon|</.test(opWord) ? (opWord === '<=' ? 'lte' : 'lt') : opWord === '>=' || opWord === 'tu' ? 'gte' : 'gt';
      filters.push({
        column: colCand.selected.actualColumn,
        operator: op,
        value: valNum,
        rawPhrase: nm[0],
      });
    }
  }

  // Detect relative date range ("thang truoc", "thang nay", "thang 11")
  const dateRange = resolveRelativeDateRange(normMsg);
  if (dateRange) {
    const dateCols = entries.filter((e) => e.dataType === 'date');
    if (dateCols.length === 1) {
      filters.push({
        column: dateCols[0].actualColumn,
        operator: 'between',
        value: dateRange.from,
        value2: dateRange.to,
        rawPhrase: dateRange.label,
      });
    } else if (dateCols.length > 1) {
      // Check if user specified which date ("tao", "cap nhat", "hoan thanh", "vao lam")
      const dateCand = findColumnCandidates(normMsg, dateCols);
      if (dateCand.status === 'resolved') {
        filters.push({
          column: dateCand.selected.actualColumn,
          operator: 'between',
          value: dateRange.from,
          value2: dateRange.to,
          rawPhrase: dateRange.label,
        });
      } else {
        ambiguousConcepts.push({
          userPhrase: 'ngày tháng',
          candidates: dateCols.map((c) => ({ column: c.actualColumn, reason: c.description })),
        });
      }
    }
  }

  // Detect sample value matches (e.g. "Hà Nội", "Chưa hoàn thành")
  for (const col of entries) {
    if (col.dataType !== 'text' && col.dataType !== 'identifier') continue;
    for (const sample of col.sampleValues || []) {
      const ns = normalizeText(sample);
      if (ns.length >= 3 && normMsg.includes(ns)) {
        const already = filters.some((f) => f.column === col.actualColumn && normalizeText(f.value) === ns);
        if (!already) {
          filters.push({
            column: col.actualColumn,
            operator: 'contains',
            value: sample,
            rawPhrase: sample,
          });
        }
        break;
      }
    }
  }

  // Detect explicit location phrase ("tai <place>", "o <place>") even if value does not exist in sampleValues
  const locMatch = message.match(/(?:tại|ở|khu vực)\s+([^\d,.;!?]{2,40}?)(?=\s+(?:có|chưa|đã|từ|trên|dưới|lớn|nhỏ|trong|vào|ngày|tháng|năm)|$)/i);
  if (locMatch) {
    const placeVal = locMatch[1].trim();
    const regionCols = entries.filter((e) => /(region|area|city|province|address|khu_vuc|dia_chi|tinh)/.test(e.normalizedKey));
    if (regionCols.length > 0 && placeVal) {
      const targetRegionCol = regionCols[0];
      const already = filters.some((f) => f.column === targetRegionCol.actualColumn);
      if (!already) {
        filters.push({
          column: targetRegionCol.actualColumn,
          operator: 'contains',
          value: placeVal,
          rawPhrase: locMatch[0],
        });
      }
    }
  }

  // Detect aggregation ("thong ke ... theo ...")
  if (/thong ke|tong hop|dem so|tong doanh thu/.test(normMsg)) {
    const theoMatch = normMsg.match(/theo\s+(?:tung\s+)?([a-z0-9\s]{2,30})/);
    if (theoMatch) {
      const grpCand = findColumnCandidates(theoMatch[1], entries);
      if (grpCand.selected) {
        groupBy.push(grpCand.selected.actualColumn);
      }
    }
    const sumCols = entries.filter((e) => e.dataType === 'currency' || e.dataType === 'number');
    if (sumCols.length > 0 && (normMsg.includes('doanh thu') || normMsg.includes('tong'))) {
      const sumCand = findColumnCandidates(normMsg.includes('doanh thu') ? 'doanh thu' : sumCols[0].displayName, sumCols);
      if (sumCand.selected) {
        aggregations.push({ func: 'sum', column: sumCand.selected.actualColumn, alias: `Tổng ${sumCand.selected.displayName}` });
      }
    }
    aggregations.push({ func: 'count', column: '*', alias: 'Số lượng' });
  }

  // Detect ambiguous "ten khach hang" / "ten" if multiple name columns exist
  if (/\bten\b/.test(normMsg) && filters.length === 0) {
    const nameCols = entries.filter((e) => /name|ten|ho_ten/.test(e.normalizedKey));
    if (nameCols.length > 1) {
      const cleanedConcept = normMsg.replace(/^(tim|lay|xem|cho toi|danh sach)\s+/g, '').trim();
      const cand = findColumnCandidates(cleanedConcept || 'ten', nameCols);
      if (cand.status === 'ambiguous') {
        ambiguousConcepts.push({
          userPhrase: cleanedConcept || 'tên',
          candidates: cand.candidates.map((c) => ({ column: c.actualColumn, reason: c.description })),
        });
      } else if (cand.status === 'none') {
        ambiguousConcepts.push({
          userPhrase: cleanedConcept || 'tên',
          candidates: nameCols.slice(0, 4).map((c) => ({ column: c.actualColumn, reason: c.description })),
        });
      }
    }
  }

  const intent =
    normMsg.includes('xuat excel') || normMsg.includes('tai excel')
      ? 'export'
      : groupBy.length > 0 || aggregations.length > 0
        ? 'aggregate'
        : 'query';

  return {
    intent,
    followUpAction: isFollowUp ? 'refine' : 'new',
    targetSheetId: targetSheet.sheetId,
    understoodSummary: `Truy vấn sheet "${targetSheet.sheetName}" (${targetSheet.fileName})`,
    selectColumns: [],
    filters,
    groupBy,
    aggregations,
    sortBy: null,
    limit: DEFAULT_PAGE_LIMIT,
    ambiguousConcepts,
    vagueConditions,
  };
}

/**
 * Query Validator: enforces strict column existence, disambiguation, and missing threshold checks.
 */
function validateQueryPlan(plan, catalog) {
  if (!plan || plan.intent === 'not_excel') {
    return { valid: false, reason: 'not_excel' };
  }

  const sheet = catalog.sheets.find((s) => s.sheetId === plan.targetSheetId);
  if (!sheet) {
    return {
      valid: false,
      reason: 'no_sheet',
      message: 'Chưa xác định được file/sheet Excel phù hợp. Bạn vui lòng tải lên hoặc đồng bộ file Excel trước.',
    };
  }

  const entries = catalog.dictBySheet.get(sheet.sheetId) || [];
  const colByActual = new Map(entries.map((e) => [e.actualColumn, e]));

  // 1. Check ambiguous columns -> ask user instead of guessing!
  if (Array.isArray(plan.ambiguousConcepts) && plan.ambiguousConcepts.length > 0) {
    const firstAmb = plan.ambiguousConcepts[0];
    const options = (firstAmb.candidates || [])
      .map((c, idx) => {
        const meta = colByActual.get(c.column);
        if (!meta) return null;
        return {
          index: idx + 1,
          column: meta.actualColumn,
          displayName: meta.displayName,
          description: meta.description,
          sampleValues: (meta.sampleValues || []).slice(0, 3),
          sheetId: sheet.sheetId,
          sheetName: sheet.sheetName,
          fileName: sheet.fileName,
        };
      })
      .filter(Boolean);

    if (options.length > 1) {
      return {
        valid: false,
        reason: 'clarification_needed',
        clarificationType: 'disambiguate_column',
        userPhrase: firstAmb.userPhrase,
        question: `Tôi tìm thấy ${options.length} trường dữ liệu có thể phù hợp với "${firstAmb.userPhrase}" trong sheet "${sheet.sheetName}":`,
        options,
        partialPlan: { ...plan, ambiguousConcepts: [] },
      };
    }
  }

  // 2. Check vague conditions -> ask user for exact threshold!
  if (Array.isArray(plan.vagueConditions) && plan.vagueConditions.length > 0) {
    const firstVague = plan.vagueConditions[0];
    const meta = colByActual.get(firstVague.column);
    return {
      valid: false,
      reason: 'clarification_needed',
      clarificationType: 'missing_threshold',
      userPhrase: firstVague.userPhrase,
      targetColumn: firstVague.column,
      displayName: meta?.displayName || firstVague.column,
      question: firstVague.question || `Bạn muốn lọc "${meta?.displayName || firstVague.column}" theo ngưỡng cụ thể nào?`,
      options: [],
      partialPlan: { ...plan, vagueConditions: [] },
    };
  }

  // 3. Validate all referenced columns exist (never allow hallucinated columns)
  const cleanFilters = [];
  for (const f of plan.filters || []) {
    let meta = colByActual.get(f.column);
    if (!meta) {
      const cand = findColumnCandidates(f.column, entries);
      if (cand.status === 'resolved') meta = cand.selected;
    }
    if (!meta) continue;
    cleanFilters.push({ ...f, column: meta.actualColumn, meta });
  }

  const cleanSelect = (plan.selectColumns || []).filter((c) => colByActual.has(c));
  const cleanGroupBy = (plan.groupBy || []).filter((c) => colByActual.has(c));
  const cleanAggs = (plan.aggregations || []).filter((a) => a.column === '*' || colByActual.has(a.column));

  return {
    valid: true,
    sheet,
    entries,
    colByActual,
    plan: {
      ...plan,
      selectColumns: cleanSelect,
      filters: cleanFilters,
      groupBy: cleanGroupBy,
      aggregations: cleanAggs,
      limit: Math.min(Math.max(Number(plan.limit) || DEFAULT_PAGE_LIMIT, 1), MAX_PAGE_LIMIT),
    },
  };
}

/**
 * Build strictly parameterized WHERE clause on excel_rows.
 */
function buildSqlWhereForPlan(sheetId, filters) {
  const clauses = [`sheet_id = $1`];
  const params = [sheetId];
  let idx = 2;

  for (const f of filters) {
    const col = f.column;
    const dtype = f.meta?.dataType || 'text';
    const op = f.operator || 'contains';

    if (op === 'is_null') {
      clauses.push(`COALESCE(data->>$${idx}, '') = ''`);
      params.push(col);
      idx++;
      continue;
    }
    if (op === 'is_not_null') {
      clauses.push(`COALESCE(data->>$${idx}, '') <> ''`);
      params.push(col);
      idx++;
      continue;
    }

    if (dtype === 'currency' || dtype === 'number') {
      const n1 = parseNumericValue(f.value);
      const n2 = parseNumericValue(f.value2);
      if (n1 === null) continue;
      const colExpr = `(typed_data->>$${idx})::numeric`;
      params.push(col);
      idx++;

      if (op === 'gt') {
        clauses.push(`${colExpr} > $${idx++}`);
        params.push(n1);
      } else if (op === 'gte') {
        clauses.push(`${colExpr} >= $${idx++}`);
        params.push(n1);
      } else if (op === 'lt') {
        clauses.push(`${colExpr} < $${idx++}`);
        params.push(n1);
      } else if (op === 'lte') {
        clauses.push(`${colExpr} <= $${idx++}`);
        params.push(n1);
      } else if (op === 'between' && n2 !== null) {
        clauses.push(`${colExpr} BETWEEN $${idx++} AND $${idx++}`);
        params.push(Math.min(n1, n2), Math.max(n1, n2));
      } else if (op === 'neq') {
        clauses.push(`${colExpr} <> $${idx++}`);
        params.push(n1);
      } else {
        clauses.push(`${colExpr} = $${idx++}`);
        params.push(n1);
      }
      continue;
    }

    if (dtype === 'date') {
      const d1 = parseDateToIso(f.value);
      const d2 = parseDateToIso(f.value2);
      if (!d1) continue;
      const colExpr = `typed_data->>$${idx}`;
      params.push(col);
      idx++;

      if (op === 'between' && d2) {
        clauses.push(`${colExpr} >= $${idx++} AND ${colExpr} <= $${idx++}`);
        params.push(d1 <= d2 ? d1 : d2, d1 <= d2 ? d2 : d1);
      } else if (op === 'gt') {
        clauses.push(`${colExpr} > $${idx++}`);
        params.push(d1);
      } else if (op === 'gte') {
        clauses.push(`${colExpr} >= $${idx++}`);
        params.push(d1);
      } else if (op === 'lt') {
        clauses.push(`${colExpr} < $${idx++}`);
        params.push(d1);
      } else if (op === 'lte') {
        clauses.push(`${colExpr} <= $${idx++}`);
        params.push(d1);
      } else {
        clauses.push(`${colExpr} = $${idx++}`);
        params.push(d1);
      }
      continue;
    }

    // Text / identifier
    if (op === 'eq') {
      clauses.push(`LOWER(TRIM(COALESCE(data->>$${idx}, ''))) = LOWER(TRIM($${idx + 1}))`);
      params.push(col, String(f.value ?? ''));
      idx += 2;
    } else if (op === 'neq') {
      clauses.push(`LOWER(TRIM(COALESCE(data->>$${idx}, ''))) <> LOWER(TRIM($${idx + 1}))`);
      params.push(col, String(f.value ?? ''));
      idx += 2;
    } else if (op === 'in' && Array.isArray(f.value)) {
      const lowered = f.value.map((v) => String(v).trim().toLowerCase());
      clauses.push(`LOWER(TRIM(COALESCE(data->>$${idx}, ''))) = ANY($${idx + 1}::text[])`);
      params.push(col, lowered);
      idx += 2;
    } else {
      // Accent-insensitive / substring match
      const normVal = normalizeText(f.value ?? '');
      clauses.push(`(COALESCE(data->>$${idx}, '') ILIKE $${idx + 1} OR search_text ILIKE $${idx + 2})`);
      params.push(col, `%${String(f.value ?? '').trim()}%`, `%${normVal}%`);
      idx += 3;
    }
  }

  return { whereSql: clauses.join(' AND '), params };
}

/**
 * Execute validated Query Plan against PostgreSQL (read-only).
 */
async function executeValidatedPlan(validated, offset = 0) {
  const { sheet, entries, colByActual, plan } = validated;
  const { whereSql, params } = buildSqlWhereForPlan(sheet.sheetId, plan.filters);

  // Aggregation mode
  if (plan.intent === 'aggregate' && (plan.groupBy.length > 0 || plan.aggregations.length > 0)) {
    const groupCol = plan.groupBy[0] || null;
    const selectParts = [];
    const outputCols = [];

    if (groupCol) {
      const gMeta = colByActual.get(groupCol);
      selectParts.push(`COALESCE(NULLIF(TRIM(data->>$${params.length + 1}), ''), '(Trống)') AS "group_key"`);
      params.push(groupCol);
      outputCols.push({ key: 'group_key', label: gMeta?.displayName || groupCol, dataType: gMeta?.dataType || 'text' });
    }

    for (let i = 0; i < plan.aggregations.length; i++) {
      const agg = plan.aggregations[i];
      const aliasKey = `agg_${i}`;
      if (agg.func === 'count' || agg.column === '*') {
        selectParts.push(`COUNT(*)::int AS "${aliasKey}"`);
        outputCols.push({ key: aliasKey, label: agg.alias || 'Số lượng', dataType: 'number' });
      } else {
        const colParamIdx = params.length + 1;
        params.push(agg.column);
        const fn = ['sum', 'avg', 'min', 'max'].includes(agg.func) ? agg.func.toUpperCase() : 'SUM';
        selectParts.push(`COALESCE(${fn}((typed_data->>$${colParamIdx})::numeric), 0) AS "${aliasKey}"`);
        outputCols.push({
          key: aliasKey,
          label: agg.alias || `${fn}(${colByActual.get(agg.column)?.displayName || agg.column})`,
          dataType: colByActual.get(agg.column)?.dataType || 'number',
        });
      }
    }

    const groupClause = groupCol ? `GROUP BY 1 ORDER BY 2 DESC` : '';
    const sql = `SELECT ${selectParts.join(', ')} FROM excel_rows WHERE ${whereSql} ${groupClause} LIMIT 100`;
    const aggRes = await pool.query(sql, params);

    return {
      mode: 'aggregate',
      totalMatched: aggRes.rowCount,
      columns: outputCols,
      rows: aggRes.rows,
    };
  }

  // Standard row query mode (always paginated!)
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM excel_rows WHERE ${whereSql}`, params);
  const totalMatched = countRes.rows[0]?.total || 0;

  let orderClause = `ORDER BY row_number ASC`;
  const dataParams = [...params];
  if (plan.sortBy?.column && colByActual.has(plan.sortBy.column)) {
    const sortMeta = colByActual.get(plan.sortBy.column);
    const dir = String(plan.sortBy.direction).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    const colIdx = dataParams.length + 1;
    dataParams.push(plan.sortBy.column);
    if (sortMeta.dataType === 'currency' || sortMeta.dataType === 'number') {
      orderClause = `ORDER BY (typed_data->>$${colIdx})::numeric ${dir} NULLS LAST`;
    } else if (sortMeta.dataType === 'date') {
      orderClause = `ORDER BY (typed_data->>$${colIdx}) ${dir} NULLS LAST`;
    } else {
      orderClause = `ORDER BY (data->>$${colIdx}) ${dir} NULLS LAST`;
    }
  }

  const limitIdx = dataParams.length + 1;
  const offsetIdx = dataParams.length + 2;
  dataParams.push(plan.limit, Math.max(0, Number(offset) || 0));

  const rowsRes = await pool.query(
    `SELECT row_number AS "_rowNumber", is_duplicate AS "_isDuplicate", data
     FROM excel_rows
     WHERE ${whereSql}
     ${orderClause}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    dataParams
  );

  const selectedEntries =
    plan.selectColumns.length > 0
      ? plan.selectColumns.map((c) => colByActual.get(c)).filter(Boolean)
      : entries;

  const columns = selectedEntries.map((e) => ({
    key: e.actualColumn,
    label: e.displayName,
    dataType: e.dataType,
  }));

  const rows = rowsRes.rows.map((r) => {
    const out = { _rowNumber: r._rowNumber, _isDuplicate: r._isDuplicate };
    for (const c of columns) {
      out[c.key] = r.data?.[c.key] ?? '';
    }
    return out;
  });

  return {
    mode: 'rows',
    totalMatched,
    columns,
    rows,
  };
}

/**
 * Generate an Excel (.xlsx) Buffer for any validated Query Plan (full filtered dataset).
 */
export async function exportQueryPlanToExcelBuffer(exportId) {
  const saved = pendingExports.get(exportId);
  if (!saved) {
    throw new Error('Phiên xuất Excel đã hết hạn. Vui lòng yêu cầu xuất lại từ Chatbox.');
  }

  const { sheet, colByActual, plan } = saved;
  const { whereSql, params } = buildSqlWhereForPlan(sheet.sheetId, plan.filters);

  const rowsRes = await pool.query(
    `SELECT data FROM excel_rows WHERE ${whereSql} ORDER BY row_number ASC LIMIT 10000`,
    params
  );

  const allCols =
    plan.selectColumns.length > 0
      ? plan.selectColumns.map((c) => colByActual.get(c)).filter(Boolean)
      : Array.from(colByActual.values());

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet.sheetName.slice(0, 30) || 'KetQua');

  const headerRow = ws.addRow(allCols.map((c) => c.displayName || c.actualColumn));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };

  for (const r of rowsRes.rows) {
    ws.addRow(allCols.map((c) => r.data?.[c.actualColumn] ?? ''));
  }

  ws.columns.forEach((col) => {
    col.width = 22;
  });

  const buffer = await wb.xlsx.writeBuffer();
  return {
    buffer,
    filename: `ket_qua_${sheet.sheetName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`,
    rowCount: rowsRes.rowCount,
  };
}

/**
 * Decide whether a chat message should be handled by the Excel Data Assistant.
 */
export function shouldRouteToExcel({ message, catalog, session, mode }) {
  if (mode === 'excel') return true;
  if (session?.pendingClarification) return true;
  if (!catalog || catalog.sheets.length === 0) return false;

  const norm = normalizeText(message);
  // Explicit website/HRM overview keywords stay with the HRM website analyzer unless mode === 'excel'
  const isWebsiteOverview =
    norm.includes('tong quan website') ||
    norm.includes('phan tich website') ||
    norm.includes('trang dang mo') ||
    norm.includes('hop dong sap het han') ||
    norm.includes('dong phuc');
  if (isWebsiteOverview) return false;

  // Follow-up to an active Excel query
  if (
    session?.lastQueryPlan &&
    (/^(chi lay|loc them|them dieu kien|bo sung|xuat excel|tai excel|sap xep|nhom theo)/.test(norm) ||
      norm.includes('xuat file excel'))
  ) {
    return true;
  }

  // Check if message mentions any indexed Excel file, sheet, column, synonym, or sample value
  const ranked = rankSheetsForQuestion(message, catalog);
  return Boolean(ranked[0] && ranked[0].score >= 20);
}

/**
 * Main entry point for Excel Data Assistant chat turn.
 */
export async function handleExcelAssistantTurn({ message, sessionId, userId, aiConfig, clarificationChoice = null }) {
  const catalog = await loadDataDictionaryCatalog();
  if (catalog.sheets.length === 0) {
    return { handled: false, reason: 'no_excel_data' };
  }

  const session = await getChatSession(sessionId);

  // 1. Check if user is answering a pending clarification
  if (session?.pendingClarification) {
    const pending = session.pendingClarification;
    let resolvedPlan = pending.partialPlan;

    if (pending.clarificationType === 'disambiguate_column') {
      const options = pending.options || [];
      let chosen = null;

      if (clarificationChoice) {
        chosen = options.find((o) => o.column === clarificationChoice || String(o.index) === String(clarificationChoice));
      } else {
        const numPick = message.trim().match(/^(\d+)$/);
        if (numPick) {
          chosen = options.find((o) => o.index === Number(numPick[1]));
        }
        if (!chosen) {
          chosen = options
            .map((o) => ({ o, score: scorePhraseToColumn(message, { actualColumn: o.column, displayName: o.displayName, synonyms: [o.displayName, o.column] }) }))
            .sort((a, b) => b.score - a.score)[0]?.o;
        }
      }

      if (chosen) {
        resolvedPlan = {
          ...resolvedPlan,
          selectColumns: resolvedPlan.selectColumns?.length ? resolvedPlan.selectColumns : [chosen.column],
          ambiguousConcepts: [],
        };
        const validated = validateQueryPlan(resolvedPlan, catalog);
        if (validated.valid) {
          return await finalizeExecution({ validated, sessionId, userId, understoodSummary: `Đã chọn trường "${chosen.displayName}" (${chosen.column})` });
        }
      }
    } else if (pending.clarificationType === 'missing_threshold') {
      const numMatch = message.match(/-?\d+(?:[.,]\d+)?(?:\s*(?:tỷ|ty|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k))?/i);
      const numVal = numMatch ? parseNumericValue(numMatch[0]) : null;
      if (numVal !== null) {
        const normAns = normalizeText(message);
        const op = /duoi|nho hon|</.test(normAns)
          ? /toi da|<=/.test(normAns)
            ? 'lte'
            : 'lt'
          : /tu|it nhat|>=/.test(normAns)
            ? 'gte'
            : 'gt';
        resolvedPlan = {
          ...resolvedPlan,
          filters: [
            ...(resolvedPlan.filters || []),
            {
              column: pending.targetColumn,
              operator: op,
              value: numVal,
              rawPhrase: message,
            },
          ],
          vagueConditions: [],
        };
        const validated = validateQueryPlan(resolvedPlan, catalog);
        if (validated.valid) {
          return await finalizeExecution({ validated, sessionId, userId });
        }
      }
    }
  }

  // 2. Plan query using AI (if configured) or deterministic fallback
  let plan = null;
  if ((aiConfig?.provider === 'gemini' && aiConfig?.geminiApiKey) || (aiConfig?.provider === 'ollama' && aiConfig?.ollamaUrl)) {
    try {
      plan = await planQueryWithAI({ message, catalog, session, aiConfig });
    } catch (err) {
      console.warn('[ExcelAssistant] AI Planner fallback:', err.message);
    }
  }

  if (!plan) {
    plan = planQueryDeterministic({ message, catalog, session });
  }

  if (!plan || plan.intent === 'not_excel') {
    return { handled: false, reason: 'not_excel' };
  }

  // 3. Validate Query Plan (check column existence, ambiguity, missing thresholds)
  const validated = validateQueryPlan(plan, catalog);
  if (!validated.valid) {
    if (validated.reason === 'clarification_needed') {
      await saveChatSession({
        sessionId,
        userId,
        lastQueryPlan: session?.lastQueryPlan || null,
        pendingClarification: validated,
      });

      return {
        handled: true,
        reply: validated.question,
        clarification: {
          type: validated.clarificationType,
          options: validated.options || [],
          userPhrase: validated.userPhrase,
        },
        understoodFilters: (validated.partialPlan?.filters || []).map((f) => ({
          column: f.column,
          operator: f.operator,
          value: f.value2 ? `${f.value} → ${f.value2}` : String(f.value ?? ''),
        })),
        source: 'excel-assistant-validator',
      };
    }

    return {
      handled: true,
      reply: validated.message || 'Không thể xác thực câu truy vấn.',
      source: 'excel-assistant-validator',
    };
  }

  // 4. Execute validated query
  return await finalizeExecution({ validated, sessionId, userId });
}

async function finalizeExecution({ validated, sessionId, userId, understoodSummary = '' }) {
  const execResult = await executeValidatedPlan(validated, 0);
  const { sheet, plan } = validated;

  // Store serializable plan in session
  const serializablePlan = {
    ...plan,
    filters: (plan.filters || []).map(({ meta, ...rest }) => rest),
  };

  await saveChatSession({
    sessionId,
    userId,
    lastQueryPlan: serializablePlan,
    pendingClarification: null,
    lastResultMeta: {
      sheetId: sheet.sheetId,
      totalMatched: execResult.totalMatched,
    },
  });

  // Register export descriptor
  const exportId = `exp_${crypto.randomBytes(6).toString('hex')}`;
  pendingExports.set(exportId, {
    sheet,
    colByActual: validated.colByActual,
    plan,
    createdAt: Date.now(),
  });

  const understoodFilters = (plan.filters || []).map((f) => ({
    column: f.meta?.displayName || f.column,
    actualColumn: f.column,
    operator: f.operator,
    value: f.value2 ? `${f.value} → ${f.value2}` : String(f.value ?? ''),
  }));

  let reply = '';
  if (execResult.totalMatched === 0) {
    reply = `Không tìm thấy dữ liệu phù hợp trong file **${sheet.fileName}** (Sheet: **${sheet.sheetName}**).`;
  } else if (execResult.mode === 'aggregate') {
    reply = `Đã thống kê xong từ **${sheet.fileName}** (Sheet: **${sheet.sheetName}**), có **${execResult.totalMatched}** nhóm kết quả.`;
  } else if (plan.intent === 'export') {
    reply = `Đã chuẩn bị file Excel gồm **${execResult.totalMatched}** dòng dữ liệu khớp từ **${sheet.fileName}** (Sheet: **${sheet.sheetName}**). Nhấn nút tải bên dưới để tải về.`;
  } else {
    reply = `${understoodSummary ? understoodSummary + '. ' : ''}Tôi đã tìm thấy **${execResult.totalMatched}** kết quả trong **${sheet.fileName}** (Sheet: **${sheet.sheetName}**).`;
  }

  return {
    handled: true,
    reply,
    tableData: {
      fileName: sheet.fileName,
      sheetName: sheet.sheetName,
      mode: execResult.mode,
      totalMatched: execResult.totalMatched,
      columns: execResult.columns,
      rows: execResult.rows,
    },
    understoodFilters,
    exports:
      execResult.totalMatched > 0
        ? [
            {
              label: `Xuất Excel (${execResult.totalMatched} dòng)`,
              url: `/api/assistant/excel/export/${exportId}`,
              filename: `ket_qua_${sheet.sheetName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`,
            },
          ]
        : [],
    metrics: [
      { label: 'File', value: sheet.fileName },
      { label: 'Sheet', value: sheet.sheetName },
      { label: 'Kết quả', value: execResult.totalMatched.toLocaleString('vi-VN') },
    ],
    source: 'excel-assistant',
  };
}
