import ExcelJS from 'exceljs';
import { AppSettings } from '../types';
import { UniformCategory, UniformItem } from '../uniformTypes';
import { VIETSUN_LOGO_BASE64 } from './vietsunLogoBase64';

export interface UniformCatalogExcelOptions {
  items: UniformItem[];
  categories?: UniformCategory[];
  companySettings?: AppSettings | null;
  filterSummary?: {
    search?: string;
    categoryName?: string;
    statusLabel?: string;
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
      // Convert WebP to PNG using offscreen canvas so ExcelJS embeds it cleanly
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

export async function exportUniformCatalogExcel(options: UniformCatalogExcelOptions): Promise<void> {
  const { items, categories = [], companySettings = null, filterSummary } = options;

  const companyName = (companySettings?.companyName || 'CÔNG TY CP ĐẦU TƯ MẶT TRỜI VIỆT').trim().toUpperCase();
  const companyBranch = (companySettings?.companyBranch || 'VIETSUN ĐỒNG NAI').trim().toUpperCase();
  const companySubName = (companySettings?.companySubName || 'PHÒNG HÀNH CHÍNH - NHÂN SỰ').trim().toUpperCase();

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

  const activeCount = items.filter((i) => i.status === 'active').length;
  const inactiveCount = items.length - activeCount;
  const todayStr = formatTodayVi();
  const dateTimeStr = formatDateTimeVi();

  // ============================================================================
  // SHEET 1: DANH MỤC ĐỒNG PHỤC CHI TIẾT
  // ============================================================================
  const ws = wb.addWorksheet('DanhMucDongPhuc', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '6:6',
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const columns = [
    { key: 'stt', header: 'STT', width: 7, align: 'center' as const },
    { key: 'code', header: 'Mã đồng phục', width: 18, align: 'center' as const },
    { key: 'name', header: 'Tên đồng phục', width: 32, align: 'left' as const },
    { key: 'category', header: 'Nhóm đồng phục', width: 22, align: 'left' as const },
    { key: 'itemType', header: 'Loại đồng phục', width: 16, align: 'center' as const },
    { key: 'unit', header: 'Đơn vị tính', width: 13, align: 'center' as const },
    { key: 'status', header: 'Trạng thái', width: 18, align: 'center' as const },
    { key: 'description', header: 'Mô tả', width: 34, align: 'left' as const },
    { key: 'note', header: 'Ghi chú', width: 24, align: 'left' as const },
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
    tl: { col: 0.16, row: 0.14 },
    ext: { width: logoSize.width, height: logoSize.height },
  });

  ws.mergeCells('C1:G1');
  const compCell = ws.getCell('C1');
  compCell.value = companyName;
  compCell.font = { name: FONT_NAME, size: 12, bold: true, color: { argb: NAVY_HEX } };
  compCell.alignment = { horizontal: 'left', vertical: 'bottom' };
  compCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('C2:G2');
  const branchCell = ws.getCell('C2');
  branchCell.value = `${companyBranch}  •  ${companySubName}`;
  branchCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: 'FF475569' } };
  branchCell.alignment = { horizontal: 'left', vertical: 'middle' };
  branchCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('C3:G3');
  const tagCell = ws.getCell('C3');
  tagCell.value = 'Hệ thống Quản lý Nhân sự & Cấp phát Đồng phục VietSun HRM';
  tagCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF64748B' } };
  tagCell.alignment = { horizontal: 'left', vertical: 'top' };
  tagCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('H1:I1');
  const formCodeCell = ws.getCell('H1');
  formCodeCell.value = 'Mã biểu mẫu: BM-HCNS-DP00';
  formCodeCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: HEADER_BG_HEX } };
  formCodeCell.alignment = { horizontal: 'right', vertical: 'bottom' };
  formCodeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('H2:I2');
  const dateMetaCell = ws.getCell('H2');
  dateMetaCell.value = `Ngày xuất: ${todayStr}`;
  dateMetaCell.font = { name: FONT_NAME, size: 9.5, color: { argb: 'FF475569' } };
  dateMetaCell.alignment = { horizontal: 'right', vertical: 'middle' };
  dateMetaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  ws.mergeCells('H3:I3');
  const countMetaCell = ws.getCell('H3');
  countMetaCell.value = `Tổng: ${items.length} mặt hàng (${activeCount} đang dùng)`;
  countMetaCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: 'FF047857' } };
  countMetaCell.alignment = { horizontal: 'right', vertical: 'top' };
  countMetaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  // Bottom accent divider under letterhead
  for (let c = 1; c <= columns.length; c++) {
    ws.getRow(3).getCell(c).border = {
      bottom: { style: 'medium', color: { argb: ACCENT_AMBER_HEX } },
    };
  }

  // Row 4: Document Title Banner
  ws.getRow(4).height = 32;
  ws.mergeCells('A4:I4');
  const titleCell = ws.getCell('A4');
  titleCell.value = 'DANH MỤC ĐỒNG PHỤC DOANH NGHIỆP';
  titleCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: NAVY_HEX } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_BANNER_BG_HEX } };

  // Row 5: Filter Scope & Timestamp Bar
  const scopeParts: string[] = [];
  if (filterSummary?.categoryName) scopeParts.push(`Nhóm: ${filterSummary.categoryName}`);
  else scopeParts.push('Nhóm: Tất cả');
  if (filterSummary?.statusLabel) scopeParts.push(`Trạng thái: ${filterSummary.statusLabel}`);
  else scopeParts.push('Trạng thái: Tất cả');
  if (filterSummary?.search) scopeParts.push(`Từ khóa: "${filterSummary.search}"`);
  scopeParts.push(`Xuất lúc: ${dateTimeStr}`);

  ws.getRow(5).height = 21;
  ws.mergeCells('A5:I5');
  const subBarCell = ws.getCell('A5');
  subBarCell.value = scopeParts.join('   |   ');
  subBarCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF475569' } };
  subBarCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subBarCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };

  // Row 6: Table Header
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
    from: 'A6',
    to: 'I6',
  };

  // Rows 7+: Uniform Item Data
  items.forEach((item, idx) => {
    const rowNumber = 7 + idx;
    const row = ws.getRow(rowNumber);
    const isEven = idx % 2 === 1;
    const isActive = item.status === 'active';
    const baseFill = isEven ? ZEBRA_BG_HEX : 'FFFFFFFF';

    const rowValues: Array<string | number> = [
      idx + 1,
      item.code || '',
      item.name || '',
      item.categoryName || 'Chưa phân nhóm',
      item.itemType || '',
      item.unit || '',
      isActive ? 'Đang sử dụng' : 'Ngừng sử dụng',
      item.description || '',
      item.note || '',
    ];

    row.height = estimateRowHeight([
      { text: item.name || '', colWidth: 32 },
      { text: item.categoryName || '', colWidth: 22 },
      { text: item.description || '', colWidth: 34 },
      { text: item.note || '', colWidth: 24 },
    ]);

    columns.forEach((col, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      const val = rowValues[colIdx];
      cell.value = val === '' ? null : val;
      cell.border = CELL_BORDER;
      cell.alignment = {
        horizontal: col.align,
        vertical: 'middle',
        wrapText: colIdx === 2 || colIdx === 3 || colIdx === 7 || colIdx === 8,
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
      } else if (colIdx === 6) {
        cell.font = {
          name: FONT_NAME,
          size: 9.5,
          bold: true,
          color: { argb: isActive ? 'FF047857' : 'FF64748B' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isActive ? 'FFECFDF5' : 'FFF1F5F9' },
        };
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
  ws.mergeCells(summaryRowNum, 1, summaryRowNum, 6);
  ws.mergeCells(summaryRowNum, 7, summaryRowNum, 9);

  const leftSum = summaryRow.getCell(1);
  leftSum.value = `TỔNG CỘNG DANH MỤC: ${items.length} mặt hàng đồng phục`;
  leftSum.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: NAVY_HEX } };
  leftSum.alignment = { horizontal: 'left', vertical: 'middle' };

  const rightSum = summaryRow.getCell(7);
  rightSum.value = `Đang sử dụng: ${activeCount}   |   Ngừng sử dụng: ${inactiveCount}`;
  rightSum.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF047857' } };
  rightSum.alignment = { horizontal: 'right', vertical: 'middle' };

  for (let c = 1; c <= columns.length; c++) {
    const cell = summaryRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_BG_HEX } };
    cell.border = {
      top: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      bottom: { style: 'medium', color: { argb: DARK_BORDER_HEX } },
      left: c === 1 || c === 7 ? { style: 'thin', color: { argb: BORDER_HEX } } : undefined,
      right: c === 6 || c === 9 ? { style: 'thin', color: { argb: BORDER_HEX } } : undefined,
    };
  }

  // Signature Block
  const sigDateRowNum = summaryRowNum + 2;
  const sigTitleRowNum = summaryRowNum + 3;
  const sigNoteRowNum = summaryRowNum + 4;

  ws.getRow(sigDateRowNum).height = 18;
  ws.mergeCells(sigDateRowNum, 7, sigDateRowNum, 9);
  const sigDateCell = ws.getCell(sigDateRowNum, 7);
  sigDateCell.value = `Đồng Nai, ngày ...... tháng ...... năm ${new Date().getFullYear()}`;
  sigDateCell.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: 'FF475569' } };
  sigDateCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getRow(sigTitleRowNum).height = 20;
  ws.getRow(sigNoteRowNum).height = 18;

  const signatures = [
    { startCol: 1, endCol: 3, title: 'NGƯỜI LẬP BIỂU', note: '(Ký, ghi rõ họ tên)' },
    { startCol: 4, endCol: 6, title: 'PHÒNG HÀNH CHÍNH - NHÂN SỰ', note: '(Ký, ghi rõ họ tên)' },
    { startCol: 7, endCol: 9, title: 'BAN GIÁM ĐỐC PHÊ DUYỆT', note: '(Ký, đóng dấu)' },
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
  // SHEET 2: THỐNG KÊ THEO NHÓM ĐỒNG PHỤC
  // ============================================================================
  const wsSummary = wb.addWorksheet('ThongKeTheoNhom', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 6 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const sumCols = [
    { key: 'stt', header: 'STT', width: 8, align: 'center' as const },
    { key: 'group', header: 'Nhóm đồng phục', width: 34, align: 'left' as const },
    { key: 'total', header: 'Tổng mặt hàng', width: 16, align: 'center' as const },
    { key: 'active', header: 'Đang sử dụng', width: 16, align: 'center' as const },
    { key: 'inactive', header: 'Ngừng sử dụng', width: 16, align: 'center' as const },
    { key: 'units', header: 'Đơn vị tính sử dụng', width: 24, align: 'center' as const },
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

  wsSummary.mergeCells('C1:F1');
  wsSummary.getCell('C1').value = companyName;
  wsSummary.getCell('C1').font = { name: FONT_NAME, size: 11.5, bold: true, color: { argb: NAVY_HEX } };
  wsSummary.getCell('C1').alignment = { horizontal: 'left', vertical: 'bottom' };

  wsSummary.mergeCells('C2:F2');
  wsSummary.getCell('C2').value = `${companyBranch}  •  ${companySubName}`;
  wsSummary.getCell('C2').font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: 'FF475569' } };
  wsSummary.getCell('C2').alignment = { horizontal: 'left', vertical: 'middle' };

  wsSummary.mergeCells('C3:F3');
  wsSummary.getCell('C3').value = `Ngày xuất báo cáo: ${dateTimeStr}`;
  wsSummary.getCell('C3').font = { name: FONT_NAME, size: 9, italic: true, color: { argb: 'FF64748B' } };
  wsSummary.getCell('C3').alignment = { horizontal: 'left', vertical: 'top' };

  for (let c = 1; c <= sumCols.length; c++) {
    wsSummary.getRow(3).getCell(c).border = {
      bottom: { style: 'medium', color: { argb: ACCENT_AMBER_HEX } },
    };
  }

  wsSummary.mergeCells('A4:F4');
  const sTitle = wsSummary.getCell('A4');
  sTitle.value = 'THỐNG KÊ DANH MỤC ĐỒNG PHỤC THEO NHÓM';
  sTitle.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: NAVY_HEX } };
  sTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_BANNER_BG_HEX } };

  wsSummary.mergeCells('A5:F5');
  const sSub = wsSummary.getCell('A5');
  sSub.value = `Tổng hợp theo ${categories.length || 'các'} nhóm đồng phục hiện hành`;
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

  // Aggregate by category
  const groupMap = new Map<
    string,
    { name: string; total: number; active: number; inactive: number; units: Set<string> }
  >();
  categories.forEach((cat) => {
    groupMap.set(cat.name, { name: cat.name, total: 0, active: 0, inactive: 0, units: new Set() });
  });
  items.forEach((item) => {
    const key = item.categoryName || 'Chưa phân nhóm';
    const existing = groupMap.get(key) || {
      name: key,
      total: 0,
      active: 0,
      inactive: 0,
      units: new Set<string>(),
    };
    existing.total += 1;
    if (item.status === 'active') existing.active += 1;
    else existing.inactive += 1;
    if (item.unit) existing.units.add(item.unit);
    groupMap.set(key, existing);
  });

  const groupRows = Array.from(groupMap.values()).filter((g) => g.total > 0 || categories.length > 0);
  groupRows.forEach((g, idx) => {
    const row = wsSummary.getRow(7 + idx);
    row.height = 24;
    const baseFill = idx % 2 === 1 ? ZEBRA_BG_HEX : 'FFFFFFFF';
    const vals: Array<string | number> = [
      idx + 1,
      g.name,
      g.total,
      g.active,
      g.inactive,
      g.units.size > 0 ? Array.from(g.units).join(', ') : '—',
    ];
    sumCols.forEach((col, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = vals[cIdx];
      cell.font = {
        name: FONT_NAME,
        size: 10,
        bold: cIdx === 1 || cIdx === 2,
        color: { argb: cIdx === 3 ? 'FF047857' : cIdx === 4 && g.inactive > 0 ? 'FFB45309' : 'FF1E293B' },
      };
      cell.alignment = { horizontal: col.align, vertical: 'middle' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
      cell.border = CELL_BORDER;
    });
  });

  const sTotalRowNum = 7 + groupRows.length;
  const sTotalRow = wsSummary.getRow(sTotalRowNum);
  sTotalRow.height = 25;
  const sTotals: Array<string | number> = [
    '',
    'TỔNG CỘNG',
    items.length,
    activeCount,
    inactiveCount,
    '',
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
    `Danh_Muc_Dong_Phuc_${dateSuffix}.xlsx`
  );
}
