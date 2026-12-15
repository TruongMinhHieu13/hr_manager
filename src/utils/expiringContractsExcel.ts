import ExcelJS from 'exceljs';
import { AppSettings, Employee } from '../types';
import { VIETSUN_LOGO_BASE64 } from './vietsunLogoBase64';

export type ExpiringStatusKey = 'expired' | 'today' | 'urgent' | 'warning' | 'upcoming';

export interface ExpiringContractExportItem {
  employee: Employee;
  diffDays: number;
  status: ExpiringStatusKey;
  loaiHd: string;
  soHd: string;
  thoiHan: string;
  tuNgay: string;
  denNgay: string;
}

export interface ExpiringContractsExcelOptions {
  items: ExpiringContractExportItem[];
  companySettings?: AppSettings | null;
  filterSummary?: {
    rangeLabel?: string;
    division?: string;
    department?: string;
    contractType?: string;
    duration?: string;
    statusLabel?: string;
    search?: string;
  };
}

interface ResolvedLogo {
  base64: string;
  extension: 'png' | 'jpeg';
  width: number;
  height: number;
}

const FONT_NAME = 'Arial';
const NAVY_HEX = 'FF0F2942';
const HEADER_BG_HEX = 'FF1E3A5F';
const SUB_BANNER_BG_HEX = 'FFF1F5F9';
const ZEBRA_BG_HEX = 'FFF8FAFC';
const SUMMARY_BG_HEX = 'FFE2E8F0';
const BORDER_HEX = 'FFCBD5E1';
const DARK_BORDER_HEX = 'FF1E3A5F';
const ACCENT_AMBER_HEX = 'FFD97706';

const CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_HEX } },
  left: { style: 'thin', color: { argb: BORDER_HEX } },
  bottom: { style: 'thin', color: { argb: BORDER_HEX } },
  right: { style: 'thin', color: { argb: BORDER_HEX } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function measureImageDimensions(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function resolveLogoForExcel(logoUrl?: string | null): Promise<ResolvedLogo> {
  const fallback: ResolvedLogo = {
    base64: VIETSUN_LOGO_BASE64,
    extension: 'png',
    width: 564,
    height: 232,
  };

  const trimmed = (logoUrl || '').trim();
  if (!trimmed) return fallback;

  try {
    let dataUrl = trimmed;
    if (!trimmed.startsWith('data:image/')) {
      const resp = await fetch(trimmed);
      if (!resp.ok) return fallback;
      const blob = await resp.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read logo blob'));
        reader.readAsDataURL(blob);
      });
    }

    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!match) return fallback;

    const rawExt = match[1].toLowerCase();
    const dims = await measureImageDimensions(dataUrl);

    if (rawExt === 'webp') {
      const canvas = document.createElement('canvas');
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load error'));
        img.src = dataUrl;
      });
      canvas.width = img.naturalWidth || 564;
      canvas.height = img.naturalHeight || 232;
      const ctx = canvas.getContext('2d');
      if (!ctx) return fallback;
      ctx.drawImage(img, 0, 0);
      const pngDataUrl = canvas.toDataURL('image/png');
      const pngBase64 = pngDataUrl.split(',')[1] || '';
      if (!pngBase64) return fallback;
      return {
        base64: pngBase64,
        extension: 'png',
        width: canvas.width,
        height: canvas.height,
      };
    }

    return {
      base64: match[2],
      extension: rawExt === 'png' ? 'png' : 'jpeg',
      width: dims?.width || 564,
      height: dims?.height || 232,
    };
  } catch {
    return fallback;
  }
}

function fitLogoInBox(naturalW: number, naturalH: number, maxW: number, maxH: number) {
  const ratio = Math.min(maxW / naturalW, maxH / naturalH);
  return {
    width: Math.round(naturalW * ratio),
    height: Math.round(naturalH * ratio),
  };
}

function estimateRowHeight(texts: Array<{ text: string; colWidth: number }>, minHeight = 24): number {
  let maxLines = 1;
  for (const { text, colWidth } of texts) {
    if (!text) continue;
    const usableChars = Math.max(8, colWidth - 3);
    const paragraphs = String(text).split(/\r?\n/);
    let lines = 0;
    for (const p of paragraphs) {
      lines += Math.max(1, Math.ceil(p.length / usableChars));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(minHeight, maxLines * 15 + 8);
}

function formatTodayVi(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateTimeVi(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${min} - ${formatTodayVi()}`;
}

function getStatusDisplay(item: ExpiringContractExportItem): {
  label: string;
  fgArgb: string;
  bgArgb: string;
} {
  if (item.status === 'expired') {
    return {
      label: `Đã quá hạn ${Math.abs(item.diffDays)} ngày`,
      fgArgb: 'FFB91C1C',
      bgArgb: 'FFFEF2F2',
    };
  }
  if (item.status === 'today') {
    return {
      label: 'Hết hạn hôm nay',
      fgArgb: 'FFBE123C',
      bgArgb: 'FFFFF1F2',
    };
  }
  if (item.status === 'urgent') {
    return {
      label: `Còn ${item.diffDays} ngày (Gấp)`,
      fgArgb: 'FFC2410C',
      bgArgb: 'FFFFF7ED',
    };
  }
  if (item.status === 'warning') {
    return {
      label: `Còn ${item.diffDays} ngày`,
      fgArgb: 'FFB45309',
      bgArgb: 'FFFFFBEB',
    };
  }
  return {
    label: `Còn ${item.diffDays} ngày`,
    fgArgb: 'FF1D4ED8',
    bgArgb: 'FFEFF6FF',
  };
}

export async function exportExpiringContractsExcel(
  options: ExpiringContractsExcelOptions
): Promise<void> {
  const { items, companySettings = null, filterSummary } = options;

  const companyName = (companySettings?.companyName || 'CÔNG TY CP ĐẦU TƯ MẶT TRỜI VIỆT')
    .trim()
    .toUpperCase();
  const companyBranch = (companySettings?.companyBranch || 'VIETSUN ĐỒNG NAI')
    .trim()
    .toUpperCase();
  const companySubName = (companySettings?.companySubName || 'PHÒNG HÀNH CHÍNH - NHÂN SỰ')
    .trim()
    .toUpperCase();

  const resolvedLogo = await resolveLogoForExcel(companySettings?.logoUrl);
  const logoSize = fitLogoInBox(resolvedLogo.width, resolvedLogo.height, 134, 54);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'VietSun HRM';
  wb.lastModifiedBy = 'VietSun HRM';
  wb.created = new Date();
  wb.modified = new Date();

  const logoId = wb.addImage({
    base64: resolvedLogo.base64,
    extension: resolvedLogo.extension,
  });

  const expiredCount = items.filter((i) => i.diffDays < 0).length;
  const urgentCount = items.filter((i) => i.diffDays >= 0 && i.diffDays <= 7).length;
  const warningCount = items.filter((i) => i.diffDays > 7 && i.diffDays <= 30).length;
  const upcomingCount = items.filter((i) => i.diffDays > 30).length;

  const todayStr = formatTodayVi();
  const dateTimeStr = formatDateTimeVi();

  // ============================================================================
  // SHEET 1: DANH SÁCH HỢP ĐỒNG SẮP HẾT HẠN (TÁCH ĐẦY ĐỦ CỘT + AUTOFILTER)
  // ============================================================================
  const ws = wb.addWorksheet('HopDongSapHetHan', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '6:6',
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const columns = [
    { key: 'stt', header: 'STT', width: 7, align: 'center' as const },
    { key: 'msnv', header: 'MSNV', width: 13, align: 'center' as const },
    { key: 'fullName', header: 'Họ và tên', width: 25, align: 'left' as const },
    { key: 'khoi', header: 'Khối', width: 15, align: 'left' as const },
    { key: 'phongBan', header: 'Phòng ban', width: 23, align: 'left' as const },
    { key: 'boPhanCon', header: 'Bộ phận con', width: 23, align: 'left' as const },
    { key: 'chucVu', header: 'Chức vụ', width: 16, align: 'left' as const },
    { key: 'congViec', header: 'Công việc', width: 24, align: 'left' as const },
    { key: 'loaiHd', header: 'Loại HĐ', width: 14, align: 'center' as const },
    { key: 'soHd', header: 'Số HĐ', width: 18, align: 'center' as const },
    { key: 'thoiHan', header: 'Thời hạn HĐ', width: 14, align: 'center' as const },
    { key: 'tuNgay', header: 'Từ ngày', width: 13, align: 'center' as const },
    { key: 'denNgay', header: 'Đến ngày (Hết hạn)', width: 16, align: 'center' as const },
    { key: 'diffDays', header: 'Số ngày còn lại', width: 14, align: 'center' as const },
    { key: 'tinhTrang', header: 'Tình trạng hết hạn', width: 22, align: 'center' as const },
  ];

  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));

  // Rows 1-3: Branded Letterhead
  ws.getRow(1).height = 22;
  ws.getRow(2).height = 20;
  ws.getRow(3).height = 20;

  ws.mergeCells('A1:B3');
  const logoBgCell = ws.getCell('A1');
  logoBgCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
  logoBgCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.addImage(logoId, {
    tl: { col: 0.14, row: 0.14 },
    ext: { width: logoSize.width, height: logoSize.height },
  });

  ws.mergeCells('C1:L1');
  const compCell = ws.getCell('C1');
  compCell.value = companyName;
  compCell.font = { name: FONT_NAME, size: 12, bold: true, color: { argb: NAVY_HEX } };
  compCell.alignment = { horizontal: 'left', vertical: 'bottom' };
  compCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('C2:L2');
  const branchCell = ws.getCell('C2');
  branchCell.value = `${companyBranch}  •  ${companySubName}`;
  branchCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: 'FF475569' } };
  branchCell.alignment = { horizontal: 'left', vertical: 'middle' };
  branchCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('C3:L3');
  const tagCell = ws.getCell('C3');
  tagCell.value = 'Hệ thống Quản lý Nhân sự & Theo dõi Hợp đồng Lao động VietSun HRM';
  tagCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF64748B' } };
  tagCell.alignment = { horizontal: 'left', vertical: 'top' };
  tagCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('M1:O1');
  const formCodeCell = ws.getCell('M1');
  formCodeCell.value = 'Mã biểu mẫu: BM-HCNS-HD01';
  formCodeCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: HEADER_BG_HEX } };
  formCodeCell.alignment = { horizontal: 'right', vertical: 'bottom' };
  formCodeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('M2:O2');
  const dateMetaCell = ws.getCell('M2');
  dateMetaCell.value = `Ngày xuất: ${todayStr}`;
  dateMetaCell.font = { name: FONT_NAME, size: 9.5, color: { argb: 'FF475569' } };
  dateMetaCell.alignment = { horizontal: 'right', vertical: 'middle' };
  dateMetaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('M3:O3');
  const countMetaCell = ws.getCell('M3');
  countMetaCell.value = `Tổng: ${items.length} HĐ (${expiredCount} quá hạn • ${urgentCount} gấp)`;
  countMetaCell.font = {
    name: FONT_NAME,
    size: 9.5,
    bold: true,
    color: { argb: expiredCount > 0 ? 'FFB91C1C' : 'FF047857' },
  };
  countMetaCell.alignment = { horizontal: 'right', vertical: 'top' };
  countMetaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  for (let c = 1; c <= columns.length; c++) {
    ws.getRow(3).getCell(c).border = {
      bottom: { style: 'medium', color: { argb: ACCENT_AMBER_HEX } },
    };
  }

  // Row 4: Title Banner
  ws.getRow(4).height = 32;
  ws.mergeCells('A4:O4');
  const titleCell = ws.getCell('A4');
  titleCell.value = 'DANH SÁCH THEO DÕI HỢP ĐỒNG SẮP HẾT HẠN';
  titleCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: NAVY_HEX } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_BANNER_BG_HEX } };

  // Row 5: Filter Scope Banner
  const scopeParts: string[] = [];
  if (filterSummary?.rangeLabel) scopeParts.push(`Mốc lọc: ${filterSummary.rangeLabel}`);
  if (filterSummary?.division && filterSummary.division !== 'ALL') {
    scopeParts.push(`Khối: ${filterSummary.division}`);
  }
  if (filterSummary?.department && filterSummary.department !== 'ALL') {
    scopeParts.push(`Bộ phận: ${filterSummary.department}`);
  }
  if (filterSummary?.contractType && filterSummary.contractType !== 'ALL') {
    scopeParts.push(`Loại HĐ: ${filterSummary.contractType}`);
  }
  if (filterSummary?.duration && filterSummary.duration !== 'ALL') {
    scopeParts.push(`Thời hạn: ${filterSummary.duration}`);
  }
  if (filterSummary?.statusLabel && filterSummary.statusLabel !== 'Tất cả') {
    scopeParts.push(`Tình trạng: ${filterSummary.statusLabel}`);
  }
  if (filterSummary?.search) scopeParts.push(`Từ khóa: "${filterSummary.search}"`);
  scopeParts.push(`Xuất lúc: ${dateTimeStr}`);

  ws.getRow(5).height = 21;
  ws.mergeCells('A5:O5');
  const subBarCell = ws.getCell('A5');
  subBarCell.value = scopeParts.join('   |   ');
  subBarCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF475569' } };
  subBarCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subBarCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  // Row 6: Table Header + AutoFilter on ALL 15 columns
  const headerRow = ws.getRow(6);
  headerRow.height = 30;
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG_HEX } };
    cell.border = HEADER_BORDER;
  });

  ws.autoFilter = {
    from: { row: 6, column: 1 },
    to: { row: Math.max(6, 6 + items.length), column: columns.length },
  };

  // Rows 7+: Contract Rows
  items.forEach((item, idx) => {
    const emp = item.employee;
    const rowNumber = 7 + idx;
    const row = ws.getRow(rowNumber);
    const isEven = idx % 2 === 1;
    const baseFill = isEven ? ZEBRA_BG_HEX : 'FFFFFFFF';
    const st = getStatusDisplay(item);

    const boPhanCon = (emp.phongBanCon || emp.boPhan || emp.department || '').trim();
    const rowValues: Array<string | number> = [
      idx + 1,
      emp.msnv || '',
      emp.fullName || '',
      emp.khoi || '',
      emp.phongBan || emp.department || '',
      boPhanCon,
      emp.chucVu || '',
      emp.congViec || emp.jobTitle || '',
      item.loaiHd || '',
      item.soHd || '',
      item.thoiHan || '',
      item.tuNgay || '',
      item.denNgay || '',
      item.diffDays,
      st.label,
    ];

    row.height = estimateRowHeight([
      { text: emp.fullName || '', colWidth: 25 },
      { text: emp.phongBan || '', colWidth: 23 },
      { text: boPhanCon, colWidth: 23 },
      { text: emp.congViec || emp.jobTitle || '', colWidth: 24 },
    ]);

    columns.forEach((col, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      const val = rowValues[colIdx];
      cell.value = val === '' ? null : val;
      cell.border = CELL_BORDER;
      cell.alignment = {
        horizontal: col.align,
        vertical: 'middle',
        wrapText: colIdx === 2 || colIdx === 4 || colIdx === 5 || colIdx === 7,
      };

      if (colIdx === 0) {
        cell.font = { name: FONT_NAME, size: 10, color: { argb: 'FF64748B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      } else if (colIdx === 1) {
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: NAVY_HEX } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      } else if (colIdx === 2) {
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      } else if (colIdx === 12) {
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF1E293B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      } else if (colIdx === 13 || colIdx === 14) {
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: st.fgArgb } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.bgArgb } };
      } else {
        cell.font = { name: FONT_NAME, size: 10, color: { argb: 'FF334155' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      }
    });
  });

  // Summary Row
  const summaryRowNum = 7 + items.length;
  const summaryRow = ws.getRow(summaryRowNum);
  summaryRow.height = 25;
  ws.mergeCells(summaryRowNum, 1, summaryRowNum, 8);
  ws.mergeCells(summaryRowNum, 9, summaryRowNum, 15);

  const leftSum = summaryRow.getCell(1);
  leftSum.value = `TỔNG CỘNG DANH SÁCH: ${items.length} nhân sự sắp / đã hết hạn hợp đồng`;
  leftSum.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: NAVY_HEX } };
  leftSum.alignment = { horizontal: 'left', vertical: 'middle' };

  const rightSum = summaryRow.getCell(9);
  rightSum.value = `Quá hạn: ${expiredCount}  |  Gấp (≤ 7 ngày): ${urgentCount}  |  Trong 8-30 ngày: ${warningCount}  |  > 30 ngày: ${upcomingCount}`;
  rightSum.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF1E3A5F' } };
  rightSum.alignment = { horizontal: 'right', vertical: 'middle' };

  for (let c = 1; c <= columns.length; c++) {
    const cell = summaryRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_BG_HEX } };
    cell.border = {
      top: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      bottom: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      left: c === 1 || c === 9 ? { style: 'thin', color: { argb: BORDER_HEX } } : undefined,
      right: c === 8 || c === 15 ? { style: 'thin', color: { argb: BORDER_HEX } } : undefined,
    };
  }

  // Signature Block
  const sigDateRowNum = summaryRowNum + 2;
  const sigTitleRowNum = summaryRowNum + 3;
  const sigNoteRowNum = summaryRowNum + 4;

  ws.getRow(sigDateRowNum).height = 18;
  ws.mergeCells(sigDateRowNum, 11, sigDateRowNum, 15);
  const sigDateCell = ws.getCell(sigDateRowNum, 11);
  sigDateCell.value = `Đồng Nai, ngày ...... tháng ...... năm ${new Date().getFullYear()}`;
  sigDateCell.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: 'FF475569' } };
  sigDateCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getRow(sigTitleRowNum).height = 20;
  ws.getRow(sigNoteRowNum).height = 18;

  const signatures = [
    { startCol: 1, endCol: 4, title: 'NGƯỜI LẬP BIỂU', note: '(Ký, ghi rõ họ tên)' },
    { startCol: 5, endCol: 10, title: 'PHÒNG HÀNH CHÍNH - NHÂN SỰ', note: '(Ký, ghi rõ họ tên)' },
    { startCol: 11, endCol: 15, title: 'BAN GIÁM ĐỐC PHÊ DUYỆT', note: '(Ký, đóng dấu)' },
  ];

  signatures.forEach((sig) => {
    ws.mergeCells(sigTitleRowNum, sig.startCol, sigTitleRowNum, sig.endCol);
    const tCell = ws.getCell(sigTitleRowNum, sig.startCol);
    tCell.value = sig.title;
    tCell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: NAVY_HEX } };
    tCell.alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(sigNoteRowNum, sig.startCol, sigNoteRowNum, sig.endCol);
    const nCell = ws.getCell(sigNoteRowNum, sig.startCol);
    nCell.value = sig.note;
    nCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF64748B' } };
    nCell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // ============================================================================
  // SHEET 2: THỐNG KÊ THEO PHÒNG BAN
  // ============================================================================
  const wsSummary = wb.addWorksheet('ThongKeTheoPhongBan', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '6:6',
    },
  });

  const sumCols = [
    { key: 'stt', header: 'STT', width: 7, align: 'center' as const },
    { key: 'division', header: 'Khối', width: 18, align: 'left' as const },
    { key: 'department', header: 'Phòng ban / Bộ phận', width: 32, align: 'left' as const },
    { key: 'total', header: 'Tổng HĐ', width: 12, align: 'center' as const },
    { key: 'expired', header: 'Đã quá hạn', width: 14, align: 'center' as const },
    { key: 'urgent', header: 'Gấp (≤ 7 ngày)', width: 15, align: 'center' as const },
    { key: 'warning', header: '8 - 30 ngày', width: 14, align: 'center' as const },
    { key: 'upcoming', header: '> 30 ngày', width: 13, align: 'center' as const },
  ];

  wsSummary.columns = sumCols.map((c) => ({ key: c.key, width: c.width }));
  wsSummary.getRow(1).height = 22;
  wsSummary.getRow(2).height = 20;
  wsSummary.getRow(3).height = 20;
  wsSummary.getRow(4).height = 30;
  wsSummary.getRow(5).height = 20;

  wsSummary.mergeCells('A1:B3');
  wsSummary.addImage(logoId, {
    tl: { col: 0.14, row: 0.14 },
    ext: { width: logoSize.width, height: logoSize.height },
  });

  wsSummary.mergeCells('C1:H1');
  wsSummary.getCell('C1').value = companyName;
  wsSummary.getCell('C1').font = { name: FONT_NAME, size: 11.5, bold: true, color: { argb: NAVY_HEX } };
  wsSummary.getCell('C1').alignment = { horizontal: 'left', vertical: 'bottom' };

  wsSummary.mergeCells('C2:H2');
  wsSummary.getCell('C2').value = `${companyBranch}  •  ${companySubName}`;
  wsSummary.getCell('C2').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: 'FF475569' } };
  wsSummary.getCell('C2').alignment = { horizontal: 'left', vertical: 'middle' };

  wsSummary.mergeCells('C3:H3');
  wsSummary.getCell('C3').value = `Ngày xuất báo cáo: ${dateTimeStr}`;
  wsSummary.getCell('C3').font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF64748B' } };
  wsSummary.getCell('C3').alignment = { horizontal: 'left', vertical: 'top' };

  for (let c = 1; c <= sumCols.length; c++) {
    wsSummary.getRow(3).getCell(c).border = {
      bottom: { style: 'medium', color: { argb: ACCENT_AMBER_HEX } },
    };
  }

  wsSummary.mergeCells('A4:H4');
  const sTitle = wsSummary.getCell('A4');
  sTitle.value = 'THỐNG KÊ HỢP ĐỒNG SẮP HẾT HẠN THEO PHÒNG BAN';
  sTitle.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: NAVY_HEX } };
  sTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_BANNER_BG_HEX } };

  wsSummary.mergeCells('A5:H5');
  const sSub = wsSummary.getCell('A5');
  sSub.value = `Tổng hợp số lượng theo khối & phòng ban (${items.length} hợp đồng)`;
  sSub.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF475569' } };
  sSub.alignment = { horizontal: 'center', vertical: 'middle' };

  const sHeaderRow = wsSummary.getRow(6);
  sHeaderRow.height = 28;
  sumCols.forEach((col, idx) => {
    const cell = sHeaderRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG_HEX } };
    cell.border = HEADER_BORDER;
  });

  const deptMap = new Map<
    string,
    {
      division: string;
      department: string;
      total: number;
      expired: number;
      urgent: number;
      warning: number;
      upcoming: number;
    }
  >();

  items.forEach((item) => {
    const div = (item.employee.khoi || 'Chưa phân khối').trim();
    const dept = (item.employee.phongBan || item.employee.department || 'Chưa phân phòng ban').trim();
    const mapKey = `${div}__${dept}`;
    const entry = deptMap.get(mapKey) || {
      division: div,
      department: dept,
      total: 0,
      expired: 0,
      urgent: 0,
      warning: 0,
      upcoming: 0,
    };
    entry.total += 1;
    if (item.diffDays < 0) entry.expired += 1;
    else if (item.diffDays <= 7) entry.urgent += 1;
    else if (item.diffDays <= 30) entry.warning += 1;
    else entry.upcoming += 1;
    deptMap.set(mapKey, entry);
  });

  const deptRows = Array.from(deptMap.values()).sort(
    (a, b) => b.expired + b.urgent - (a.expired + a.urgent) || b.total - a.total
  );

  wsSummary.autoFilter = {
    from: { row: 6, column: 1 },
    to: { row: Math.max(6, 6 + deptRows.length), column: sumCols.length },
  };

  deptRows.forEach((d, idx) => {
    const row = wsSummary.getRow(7 + idx);
    row.height = 24;
    const baseFill = idx % 2 === 1 ? ZEBRA_BG_HEX : 'FFFFFFFF';
    const vals: Array<string | number> = [
      idx + 1,
      d.division,
      d.department,
      d.total,
      d.expired,
      d.urgent,
      d.warning,
      d.upcoming,
    ];
    sumCols.forEach((col, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = vals[cIdx];
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: cIdx === 2 || cIdx === 3 || (cIdx === 4 && d.expired > 0) || (cIdx === 5 && d.urgent > 0),
        color: {
          argb:
            cIdx === 4 && d.expired > 0
              ? 'FFB91C1C'
              : cIdx === 5 && d.urgent > 0
                ? 'FFC2410C'
                : cIdx === 6 && d.warning > 0
                  ? 'FFB45309'
                  : 'FF1E293B',
        },
      };
      cell.alignment = { horizontal: col.align, vertical: 'middle' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      cell.border = CELL_BORDER;
    });
  });

  const sTotalRowNum = 7 + deptRows.length;
  const sTotalRow = wsSummary.getRow(sTotalRowNum);
  sTotalRow.height = 25;
  const sTotals: Array<string | number> = [
    '',
    '',
    'TỔNG CỘNG',
    items.length,
    expiredCount,
    urgentCount,
    warningCount,
    upcomingCount,
  ];
  sumCols.forEach((col, cIdx) => {
    const cell = sTotalRow.getCell(cIdx + 1);
    cell.value = sTotals[cIdx] === '' ? null : sTotals[cIdx];
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: NAVY_HEX } };
    cell.alignment = { horizontal: col.align, vertical: 'middle' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_BG_HEX } };
    cell.border = {
      top: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      bottom: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      left: { style: 'thin', color: { argb: BORDER_HEX } },
      right: { style: 'thin', color: { argb: BORDER_HEX } },
    };
  });

  const buffer = await wb.xlsx.writeBuffer();
  const dateSuffix = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Danh_Sach_Hop_Dong_Sap_Het_Han_${dateSuffix}.xlsx`
  );
}
