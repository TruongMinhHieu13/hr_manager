import ExcelJS from 'exceljs';
import { VIETSUN_LOGO_BASE64 } from './vietsunLogoBase64';

export interface ExcelColumnDef {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
}

export interface StyledExcelSheetInput {
  sheetName: string;
  title: string;
  columns: ExcelColumnDef[];
  rows: Array<Array<string | number | null | undefined>>;
  summaryRow?: Array<string | number | null | undefined>;
}

export interface StyledExcelExportOptions extends StyledExcelSheetInput {
  fileName: string;
}

const THIN_BLACK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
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

function appendStyledWorksheet(wb: ExcelJS.Workbook, logoId: number, opts: StyledExcelSheetInput) {
  const { sheetName, title, columns, rows, summaryRow } = opts;
  const ws = wb.addWorksheet(sheetName, {
    views: [{ showGridLines: true }],
  });

  ws.columns = columns.map((col, idx) => ({
    key: `col_${idx}`,
    width: col.width,
  }));

  // Gộp A1:<LAST_COL>2 cho tiêu đề chính giống file Danh sách nhân viên
  ws.mergeCells(1, 1, 2, columns.length);
  const titleCell = ws.getCell('A1');
  titleCell.value = title;
  titleCell.font = {
    name: 'Times New Roman',
    size: 15,
    bold: true,
    color: { argb: 'FF000000' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFFFFF' },
  };

  ws.getRow(1).height = 26;
  ws.getRow(2).height = 26;

  ws.addImage(logoId, {
    tl: { col: 0, row: 0 },
    ext: { width: 122, height: 50 },
  });

  // Dòng 3: Tiêu đề cột
  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: 'Times New Roman', size: 11, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    cell.border = THIN_BLACK_BORDER;
  });

  // Dòng 4+: Dữ liệu
  rows.forEach((vals, rowIdx) => {
    const row = ws.getRow(4 + rowIdx);
    row.height = 22;
    columns.forEach((col, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      const v = vals[colIdx];
      cell.value = v === undefined || v === '' ? null : v;
      cell.font = { name: 'Times New Roman', size: 11 };
      cell.alignment = {
        horizontal: col.align ?? 'left',
        vertical: 'middle',
        wrapText: false,
      };
      cell.border = THIN_BLACK_BORDER;
    });
  });

  if (summaryRow && summaryRow.length > 0) {
    const totalRow = ws.getRow(4 + rows.length);
    totalRow.height = 24;
    columns.forEach((col, colIdx) => {
      const cell = totalRow.getCell(colIdx + 1);
      const v = summaryRow[colIdx];
      cell.value = v === undefined || v === '' ? null : v;
      cell.font = { name: 'Times New Roman', size: 11, bold: true };
      cell.alignment = {
        horizontal: col.align ?? 'left',
        vertical: 'middle',
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' },
      };
      cell.border = THIN_BLACK_BORDER;
    });
  }
}

/**
 * Xuất file Excel (.xlsx) được định dạng chuẩn VietSun (logo, tiêu đề gộp, Times New Roman, viền mảnh, căn chỉnh cột).
 */
export async function exportStyledExcelTable(options: StyledExcelExportOptions): Promise<void> {
  await exportStyledMultiSheetExcel({
    fileName: options.fileName,
    sheets: [options],
  });
}

/**
 * Xuất file Excel nhiều sheet theo chuẩn định dạng VietSun.
 */
export async function exportStyledMultiSheetExcel({
  fileName,
  sheets,
}: {
  fileName: string;
  sheets: StyledExcelSheetInput[];
}): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VietSun HR';
  wb.created = new Date();
  wb.modified = new Date();

  const logoId = wb.addImage({
    base64: VIETSUN_LOGO_BASE64,
    extension: 'png',
  });

  for (const sheet of sheets) {
    appendStyledWorksheet(wb, logoId, sheet);
  }

  const buffer = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`
  );
}
