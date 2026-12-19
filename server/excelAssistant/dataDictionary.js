import { normalizeIdentifier, normalizeText, parseDateToIso, parseNumericValue } from './textUtils.js';

/**
 * Built-in domain vocabulary mapping technical/abbreviated column names to Vietnamese display names & synonyms.
 */
const KNOWN_COLUMN_PROFILES = [
  {
    patterns: ['total_revenue', 'revenue', 'doanh_thu', 'tong_doanh_thu', 'dt', 'sales_revenue'],
    displayName: 'Tổng doanh thu',
    description: 'Tổng số tiền doanh thu ghi nhận',
    dataType: 'currency',
    synonyms: ['doanh thu', 'tổng doanh thu', 'tổng tiền bán hàng', 'tiền thu được', 'giá trị doanh số', 'doanh số'],
  },
  {
    patterns: ['order_value', 'total_amount', 'grand_total', 'gia_tri_don', 'gia_tri_don_hang', 'tong_tien', 'amount'],
    displayName: 'Giá trị đơn hàng',
    description: 'Tổng giá trị của đơn hàng',
    dataType: 'currency',
    synonyms: ['giá trị đơn hàng', 'giá trị đơn', 'tổng tiền đơn hàng', 'trị giá đơn', 'số tiền đơn hàng'],
  },
  {
    patterns: ['paid_amount', 'payment_amount', 'so_tien_thanh_toan', 'tien_thanh_toan', 'da_thanh_toan'],
    displayName: 'Số tiền thanh toán',
    description: 'Số tiền thực tế khách hàng đã thanh toán',
    dataType: 'currency',
    synonyms: ['số tiền thanh toán', 'tiền thanh toán', 'đã thanh toán', 'số tiền đã trả'],
  },
  {
    patterns: ['profit', 'net_profit', 'loi_nhuan', 'lai'],
    displayName: 'Lợi nhuận',
    description: 'Lợi nhuận thu được sau chi phí',
    dataType: 'currency',
    synonyms: ['lợi nhuận', 'tiền lãi', 'lãi ròng'],
  },
  {
    patterns: ['customer_name', 'client_name', 'ten_khach_hang', 'khach_hang', 'ten_kh', 'kh'],
    displayName: 'Tên khách hàng',
    description: 'Tên đầy đủ của khách hàng / đối tác mua hàng',
    dataType: 'text',
    synonyms: ['tên khách hàng', 'khách hàng', 'tên kh', 'người mua'],
  },
  {
    patterns: ['contact_name', 'nguoi_lien_he', 'ten_nguoi_lien_he', 'lien_he'],
    displayName: 'Tên người liên hệ',
    description: 'Tên người đại diện hoặc đầu mối liên hệ của khách hàng',
    dataType: 'text',
    synonyms: ['tên người liên hệ', 'người liên hệ', 'đầu mối liên hệ', 'liên hệ'],
  },
  {
    patterns: ['employee_name', 'full_name', 'ho_ten', 'ho_va_ten', 'ten_nhan_vien', 'ten_nv', 'staff_name'],
    displayName: 'Họ và tên nhân viên',
    description: 'Họ và tên đầy đủ của nhân viên',
    dataType: 'text',
    synonyms: ['tên nhân viên', 'họ tên', 'họ và tên', 'nhân viên', 'tên nv'],
  },
  {
    patterns: ['msnv', 'employee_code', 'emp_code', 'ma_nv', 'ma_nhan_vien', 'staff_id'],
    displayName: 'Mã số nhân viên',
    description: 'Mã định danh duy nhất của nhân viên',
    dataType: 'identifier',
    synonyms: ['mã nhân viên', 'msnv', 'mã số nhân viên', 'mã nv'],
  },
  {
    patterns: ['customer_code', 'customer_id', 'ma_kh', 'ma_khach_hang'],
    displayName: 'Mã khách hàng',
    description: 'Mã định danh duy nhất của khách hàng',
    dataType: 'identifier',
    synonyms: ['mã khách hàng', 'mã kh', 'id khách hàng'],
  },
  {
    patterns: ['order_code', 'order_id', 'ma_don', 'ma_don_hang', 'so_don'],
    displayName: 'Mã đơn hàng',
    description: 'Mã định danh của đơn hàng',
    dataType: 'identifier',
    synonyms: ['mã đơn hàng', 'mã đơn', 'số đơn hàng'],
  },
  {
    patterns: ['region', 'area', 'khu_vuc', 'vung', 'mien', 'tinh_thanh', 'tinh_tp', 'city', 'province', 'address', 'dia_chi'],
    displayName: 'Khu vực / Địa chỉ',
    description: 'Thông tin địa bàn, tỉnh thành, khu vực hoặc địa chỉ',
    dataType: 'text',
    synonyms: ['khu vực', 'địa chỉ', 'tỉnh thành', 'thành phố', 'vùng', 'tỉnh', 'ở đâu', 'tại'],
  },
  {
    patterns: ['department', 'phong_ban', 'bo_phan', 'pb', 'dept'],
    displayName: 'Phòng ban / Bộ phận',
    description: 'Tên phòng ban hoặc bộ phận trực thuộc',
    dataType: 'text',
    synonyms: ['phòng ban', 'bộ phận', 'đơn vị', 'pb'],
  },
  {
    patterns: ['status', 'tinh_trang', 'trang_thai', 'order_status', 'state'],
    displayName: 'Trạng thái',
    description: 'Trạng thái xử lý hoặc tình trạng hiện tại',
    dataType: 'text',
    synonyms: ['trạng thái', 'tình trạng', 'tiến độ'],
  },
  {
    patterns: ['created_at', 'created_date', 'ngay_tao', 'ngay_lap', 'ngay_dat', 'order_date'],
    displayName: 'Ngày tạo',
    description: 'Ngày tạo bản ghi hoặc ngày lập đơn',
    dataType: 'date',
    synonyms: ['ngày tạo', 'ngày lập', 'ngày đặt', 'thời gian tạo'],
  },
  {
    patterns: ['updated_at', 'updated_date', 'ngay_cap_nhat', 'ngay_sua'],
    displayName: 'Ngày cập nhật',
    description: 'Ngày chỉnh sửa hoặc cập nhật gần nhất',
    dataType: 'date',
    synonyms: ['ngày cập nhật', 'ngày sửa', 'cập nhật lúc'],
  },
  {
    patterns: ['completed_at', 'completed_date', 'ngay_hoan_thanh', 'ngay_giao', 'ngay_ket_thuc'],
    displayName: 'Ngày hoàn thành',
    description: 'Ngày hoàn thành hoặc bàn giao',
    dataType: 'date',
    synonyms: ['ngày hoàn thành', 'hoàn thành lúc', 'ngày xong'],
  },
  {
    patterns: ['join_date', 'ngay_vao', 'ngay_vao_lam', 'start_date'],
    displayName: 'Ngày vào làm',
    description: 'Ngày nhân viên bắt đầu vào làm việc',
    dataType: 'date',
    synonyms: ['ngày vào làm', 'ngày vào', 'ngày nhận việc', 'thời gian vào'],
  },
  {
    patterns: ['quantity', 'qty', 'so_luong', 'sl'],
    displayName: 'Số lượng',
    description: 'Số lượng sản phẩm / hạng mục',
    dataType: 'number',
    synonyms: ['số lượng', 'sl', 'tổng số lượng'],
  },
  {
    patterns: ['phone', 'sdt', 'so_dien_thoai', 'dien_thoai', 'mobile'],
    displayName: 'Số điện thoại',
    description: 'Số điện thoại liên lạc',
    dataType: 'identifier',
    synonyms: ['số điện thoại', 'điện thoại', 'sđt', 'sdt'],
  },
  {
    patterns: ['email', 'mail', 'thu_dien_tu'],
    displayName: 'Email',
    description: 'Địa chỉ thư điện tử',
    dataType: 'text',
    synonyms: ['email', 'mail', 'hộp thư'],
  },
  {
    patterns: ['cccd', 'cmnd', 'so_cccd', 'id_card'],
    displayName: 'Số CCCD/CMND',
    description: 'Số căn cước công dân hoặc chứng minh nhân dân',
    dataType: 'identifier',
    synonyms: ['cccd', 'cmnd', 'căn cước', 'chứng minh nhân dân'],
  },
];

export function inferColumnDataType(columnName, nonEmptyValues) {
  const normCol = normalizeIdentifier(columnName);

  // Check identifier keywords first (phone, code, id, cccd, msnv) so leading-zero numbers aren't typed as numeric
  if (/(^|_)(id|code|ma|msnv|cccd|cmnd|sdt|phone|so_hd|so_don|zip|postal)($|_)/.test(normCol)) {
    return 'identifier';
  }

  if (nonEmptyValues.length === 0) {
    if (/(date|ngay|time|thang|nam)/.test(normCol)) return 'date';
    if (/(revenue|amount|price|cost|salary|luong|tien|doanh_thu|loi_nhuan|gia_tri)/.test(normCol)) return 'currency';
    if (/(qty|quantity|count|so_luong|tuoi|age|stt)/.test(normCol)) return 'number';
    return 'text';
  }

  let dateCount = 0;
  let numCount = 0;
  let currencyHint = /(revenue|amount|price|cost|salary|luong|tien|doanh_thu|loi_nhuan|gia_tri|vnd|usd)/.test(normCol);

  for (const val of nonEmptyValues) {
    const str = String(val).trim();
    if (parseDateToIso(val)) {
      dateCount++;
      continue;
    }
    // Check if value looks like a leading-zero code (e.g. "00455", "0912345678")
    if (/^0\d{3,}$/.test(str)) {
      continue;
    }
    if (/[₫đ$]|vnd|usd|trieu|tr\b|ty\b/i.test(str)) {
      currencyHint = true;
    }
    const num = parseNumericValue(val);
    if (num !== null) {
      numCount++;
    }
  }

  const ratio = nonEmptyValues.length;
  if (dateCount / ratio >= 0.7) return 'date';
  if (numCount / ratio >= 0.75) {
    if (currencyHint) return 'currency';
    // Large numbers (>= 100,000) without ID hint are often money if column mentions value/total
    return 'number';
  }

  return 'text';
}

export function buildColumnDictionaryEntry({
  datasetId,
  sheetId,
  fileName,
  sheetName,
  actualColumn,
  colOrder,
  rawValues,
}) {
  const normKey = normalizeIdentifier(actualColumn);
  const nonEmpty = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
  const nullCount = rawValues.length - nonEmpty.length;

  const uniqueMap = new Map();
  for (const v of nonEmpty) {
    const s = String(v).trim();
    if (!uniqueMap.has(s)) uniqueMap.set(s, s);
  }
  const distinctCount = uniqueMap.size;
  const sampleValues = Array.from(uniqueMap.values()).slice(0, 6);

  let dataType = inferColumnDataType(actualColumn, nonEmpty.slice(0, 80));
  let displayName = actualColumn.replace(/_/g, ' ').trim();
  let description = `Cột "${actualColumn}" trong sheet "${sheetName}"`;
  const synonyms = new Set([actualColumn, displayName, normalizeText(actualColumn)]);

  // Match known profiles
  for (const profile of KNOWN_COLUMN_PROFILES) {
    const matched = profile.patterns.some(
      (p) => normKey === p || normKey.endsWith(`_${p}`) || normKey.startsWith(`${p}_`)
    );
    if (matched) {
      displayName = profile.displayName;
      description = profile.description;
      if (nonEmpty.length === 0 || profile.dataType === 'identifier' || profile.dataType === 'currency') {
        dataType = profile.dataType;
      }
      for (const syn of profile.synonyms) synonyms.add(syn);
      break;
    }
  }

  return {
    id: `${sheetId}__col_${colOrder}`,
    datasetId,
    sheetId,
    fileName,
    sheetName,
    actualColumn,
    normalizedKey: normKey || `col_${colOrder}`,
    displayName,
    description,
    dataType,
    sampleValues,
    synonyms: Array.from(synonyms).filter(Boolean),
    relatedColumns: [],
    nullCount,
    distinctCount,
    colOrder,
  };
}

/**
 * Populate related_columns within the same sheet (columns that share semantic group or could be confused).
 */
export function linkRelatedColumns(entries) {
  const groups = [
    ['name', 'ten', 'ho_ten', 'customer', 'contact', 'employee', 'khach_hang', 'nhan_vien', 'nguoi_lien_he'],
    ['revenue', 'amount', 'profit', 'paid', 'price', 'cost', 'doanh_thu', 'loi_nhuan', 'gia_tri', 'thanh_toan'],
    ['date', 'ngay', 'created', 'updated', 'completed', 'join', 'tao', 'cap_nhat', 'hoan_thanh'],
    ['region', 'area', 'city', 'province', 'address', 'khu_vuc', 'dia_chi', 'tinh'],
    ['status', 'state', 'tinh_trang', 'trang_thai'],
  ];

  for (const entry of entries) {
    const related = new Set();
    for (const other of entries) {
      if (other.actualColumn === entry.actualColumn) continue;
      if (other.dataType === entry.dataType && entry.dataType !== 'text') {
        related.add(other.actualColumn);
        continue;
      }
      for (const g of groups) {
        const aHit = g.some((kw) => entry.normalizedKey.includes(kw));
        const bHit = g.some((kw) => other.normalizedKey.includes(kw));
        if (aHit && bHit) {
          related.add(other.actualColumn);
          break;
        }
      }
    }
    entry.relatedColumns = Array.from(related).slice(0, 6);
  }
  return entries;
}

/**
 * Score how well a user phrase matches a Data Dictionary column entry.
 * Returns a score 0..100.
 */
export function scorePhraseToColumn(phrase, entry) {
  const normPhrase = normalizeText(phrase);
  if (!normPhrase) return 0;

  const normActual = normalizeText(entry.actualColumn).replace(/_/g, ' ');
  const normDisplay = normalizeText(entry.displayName);

  if (normPhrase === normActual || normPhrase === normDisplay) return 100;

  let best = 0;
  const syns = Array.isArray(entry.synonyms) ? entry.synonyms : [];
  for (const s of syns) {
    const ns = normalizeText(s).replace(/_/g, ' ');
    if (!ns) continue;
    if (ns === normPhrase) return 96;
    if (normPhrase.includes(ns) || ns.includes(normPhrase)) {
      const lenRatio = Math.min(ns.length, normPhrase.length) / Math.max(ns.length, normPhrase.length);
      best = Math.max(best, Math.round(65 + lenRatio * 25));
    }
  }

  // Token overlap
  const phraseTokens = new Set(normPhrase.split(/\s+/).filter((t) => t.length > 1));
  const targetTokens = new Set(
    `${normActual} ${normDisplay} ${syns.map((s) => normalizeText(s)).join(' ')}`
      .split(/[\s_]+/)
      .filter((t) => t.length > 1)
  );
  if (phraseTokens.size > 0 && targetTokens.size > 0) {
    let overlap = 0;
    for (const t of phraseTokens) {
      if (targetTokens.has(t)) overlap++;
    }
    if (overlap > 0) {
      const tokenScore = Math.round((overlap / phraseTokens.size) * 70);
      best = Math.max(best, tokenScore);
    }
  }

  return best;
}

/**
 * Find candidate columns in a sheet for a user concept, detecting ambiguity.
 */
export function findColumnCandidates(phrase, sheetEntries) {
  const scored = sheetEntries
    .map((entry) => ({
      entry,
      score: scorePhraseToColumn(phrase, entry),
    }))
    .filter((x) => x.score >= 45)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { status: 'none', candidates: [] };
  }

  const top = scored[0];
  // If top score is very high (>= 94) and strictly ahead of #2 by >= 12 points -> unambiguous
  const closeCompetitors = scored.filter(
    (x, idx) => idx === 0 || (top.score - x.score <= 12 && x.score >= 55)
  );

  if (closeCompetitors.length > 1 && top.score < 95) {
    return {
      status: 'ambiguous',
      candidates: closeCompetitors.slice(0, 4).map((x) => x.entry),
    };
  }

  return {
    status: 'resolved',
    selected: top.entry,
    candidates: [top.entry],
  };
}
