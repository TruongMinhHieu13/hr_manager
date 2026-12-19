/**
 * Shared text, number, and date normalization utilities for Excel Data Assistant.
 */

export function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function normalizeIdentifier(str) {
  return normalizeText(str)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Parse Vietnamese/international currency or numeric strings into JS number, or null if not numeric.
 * Examples: "50.000.000", "50,000,000 đ", "50 triệu", "1.5 tỷ", "125.5"
 */
export function parseNumericValue(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'boolean') return null;

  const str = String(raw).trim();
  if (!str) return null;

  // Avoid treating phone numbers / codes with leading 0 (like "0912345678" or "00455") as numbers if they look like IDs
  const lower = normalizeText(str);
  const unitMatch = lower.match(/^(-?\d+(?:[.,]\d+)?)\s*(ty|tỷ|trieu|tr|nghin|ngan|k)\b/i);
  if (unitMatch) {
    const base = Number(unitMatch[1].replace(',', '.'));
    if (!Number.isFinite(base)) return null;
    const unit = unitMatch[2];
    if (unit === 'ty' || unit === 'tỷ') return base * 1_000_000_000;
    if (unit === 'trieu' || unit === 'tr') return base * 1_000_000;
    if (unit === 'nghin' || unit === 'ngan' || unit === 'k') return base * 1_000;
  }

  // Strip currency symbols and spaces
  let cleaned = str.replace(/[₫đ$€£¥\s]/g, '').replace(/vnd|usd/gi, '');
  if (!/^-?[\d.,]+$/.test(cleaned)) return null;

  // Handle thousand separators:
  // e.g. 50.000.000 or 50,000,000
  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
    // Decimal comma: 12,5 -> 12.5
    cleaned = cleaned.replace(',', '.');
  } else {
    // Mixed separators: 1,234,567.89 or 1.234.567,89
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
      if (lastComma > lastDot) {
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parse Excel serial date, ISO date, or Vietnamese dd/mm/yyyy into ISO YYYY-MM-DD string (or null).
 */
export function parseDateToIso(raw) {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Excel serial date (days since 1899-12-30)
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

export function formatCellForDisplay(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const d = String(raw.getDate()).padStart(2, '0');
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const y = raw.getFullYear();
    return `${d}/${m}/${y}`;
  }
  return String(raw).trim();
}
