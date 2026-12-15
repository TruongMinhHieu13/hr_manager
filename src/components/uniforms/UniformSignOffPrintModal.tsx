import React, { useMemo, useState } from 'react';
import { Printer, X, FileText, CheckCircle2, Sparkles } from 'lucide-react';
import { UniformAllocation, UniformCampaign } from '../../uniformTypes';
import { AppSettings } from '../../types';
import { VIETSUN_LOGO_BASE64 } from '../../utils/vietsunLogoBase64';

interface UniformSignOffPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaign: UniformCampaign;
  allocations: UniformAllocation[];
  singleAlloc?: UniformAllocation | null;
  companySettings?: AppSettings | null;
  campaignTypeLabel?: string;
}

const FALLBACK_LOGO_DATA_URI = `data:image/png;base64,${VIETSUN_LOGO_BASE64}`;

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateVi(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const trimmed = String(dateStr).trim();
  if (!trimmed) return '—';
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return trimmed;
}

function resolveLogoSrc(companySettings?: AppSettings | null): string {
  const custom = (companySettings?.logoUrl || '').trim();
  if (!custom) return FALLBACK_LOGO_DATA_URI;
  if (custom.startsWith('data:image/')) return custom;
  return custom;
}

export const UniformSignOffPrintModal: React.FC<UniformSignOffPrintModalProps> = ({
  isOpen,
  onClose,
  campaign,
  allocations,
  singleAlloc = null,
  companySettings = null,
  campaignTypeLabel = '',
}) => {
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>(
    singleAlloc ? 'portrait' : 'landscape'
  );
  const [showDateCol, setShowDateCol] = useState<boolean>(true);
  const [showNoteCol, setShowNoteCol] = useState<boolean>(false);
  const [onlyPending, setOnlyPending] = useState<boolean>(false);
  const [logoSrc, setLogoSrc] = useState<string>(() => resolveLogoSrc(companySettings));

  const companyName = (companySettings?.companyName || 'CÔNG TY CP ĐẦU TƯ MẶT TRỜI VIỆT').trim();
  const companyBranch = (companySettings?.companyBranch || 'VIETSUN ĐỒNG NAI').trim();
  const companySubName = (companySettings?.companySubName || 'PHÒNG HÀNH CHÍNH - NHÂN SỰ').trim();
  const todayStr = new Date().toLocaleDateString('vi-VN');

  const rowsToPrint = useMemo(() => {
    if (singleAlloc) return [singleAlloc];
    const activeRows = allocations.filter((a) => a.status !== 'declined');
    if (onlyPending) {
      return activeRows.filter((a) => a.issuedQty < a.plannedQty);
    }
    return activeRows;
  }, [allocations, singleAlloc, onlyPending]);

  const totals = useMemo(() => {
    const planned = rowsToPrint.reduce((s, r) => s + Number(r.plannedQty || 0), 0);
    const issued = rowsToPrint.reduce((s, r) => s + Number(r.issuedQty || 0), 0);
    const uniqueEmployees = new Set(rowsToPrint.map((r) => r.employeeId || r.msnv)).size;
    return { planned, issued, uniqueEmployees };
  }, [rowsToPrint]);

  if (!isOpen) return null;

  const buildPrintHtml = () => {
    const docTitle = singleAlloc
      ? `Phiếu cấp phát đồng phục - ${singleAlloc.msnv} - ${campaign.code}`
      : `Danh sách ký nhận đồng phục - ${campaign.code}`;
    const mainHeading = singleAlloc
      ? 'PHIẾU CẤP PHÁT ĐỒNG PHỤC CÁ NHÂN'
      : 'DANH SÁCH KÝ NHẬN CẤP PHÁT ĐỒNG PHỤC';
    const formCode = singleAlloc ? 'BM-HCNS-DP02' : 'BM-HCNS-DP01';
    const pageSizeCss = orientation === 'landscape' ? 'A4 landscape' : 'A4 portrait';
    const safeLogo = escapeHtml(logoSrc);
    const safeFallbackLogo = escapeHtml(FALLBACK_LOGO_DATA_URI);

    const periodText = campaign.expectedDate
      ? formatDateVi(campaign.expectedDate)
      : `${formatDateVi(campaign.startDate)}${campaign.endDate ? ` → ${formatDateVi(campaign.endDate)}` : ''}`;

    const rowsHtml =
      rowsToPrint.length === 0
        ? `<tr><td colspan="${8 + (showDateCol ? 1 : 0) + (showNoteCol ? 1 : 0)}" style="text-align:center; padding: 24px; color: #64748b;">Không có dòng dữ liệu nào phù hợp để in.</td></tr>`
        : rowsToPrint
            .map(
              (a, idx) => `
          <tr>
            <td class="c mono">${idx + 1}</td>
            <td class="c mono bold">${escapeHtml(a.msnv)}</td>
            <td class="bold">${escapeHtml(a.fullName)}</td>
            <td>${escapeHtml(a.department || '—')}</td>
            <td>${escapeHtml(a.itemName)}</td>
            <td class="c"><span class="size-badge">${escapeHtml(a.sizeName || '—')}</span></td>
            <td class="c">${a.plannedQty} ${escapeHtml(a.unit)}</td>
            <td class="c ${a.issuedQty >= a.plannedQty ? 'text-green bold' : 'text-amber'}">${a.issuedQty} ${escapeHtml(a.unit)}</td>
            ${showDateCol ? `<td class="c muted"></td>` : ''}
            <td class="sign-cell"></td>
            ${showNoteCol ? `<td class="muted">${escapeHtml(a.note || '')}</td>` : ''}
          </tr>`
            )
            .join('');

    const singleEmpCard = singleAlloc
      ? `
        <div class="emp-card">
          <div class="emp-card-item"><span class="lbl">Họ và tên:</span> <strong>${escapeHtml(singleAlloc.fullName)}</strong></div>
          <div class="emp-card-item"><span class="lbl">Mã số NV:</span> <strong class="mono">${escapeHtml(singleAlloc.msnv)}</strong></div>
          <div class="emp-card-item"><span class="lbl">Phòng ban:</span> <strong>${escapeHtml(singleAlloc.department || '—')}</strong></div>
          <div class="emp-card-item"><span class="lbl">Đợt cấp phát:</span> <strong>${escapeHtml(campaign.code)}</strong></div>
        </div>
      `
      : '';

    const commitmentNote = singleAlloc
      ? `<div class="commitment">Tôi xác nhận đã kiểm tra và nhận đủ số lượng, đúng chủng loại và kích cỡ đồng phục như bảng kê nêu trên.</div>`
      : '';

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <base href="${escapeHtml(window.location.origin)}/" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: 11mm 12mm 12mm 12mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif;
      font-size: 11px;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .page-wrap {
      width: 100%;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 2.5px solid #E87D1E;
      gap: 16px;
    }
    .brand-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .logo-box {
      width: 56px;
      height: 56px;
      border-radius: 10px;
      border: 1px solid #fed7aa;
      background: #fffaf5;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      flex-shrink: 0;
    }
    .logo-box img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .company-name {
      font-size: 13px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: 0.2px;
      text-transform: uppercase;
    }
    .company-branch {
      font-size: 11px;
      font-weight: 700;
      color: #c2410c;
      margin-top: 2px;
      text-transform: uppercase;
    }
    .company-sub {
      font-size: 10px;
      color: #475569;
      margin-top: 1px;
    }
    .doc-meta-box {
      text-align: right;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 10px;
      line-height: 1.5;
      min-width: 175px;
    }
    .doc-meta-box .form-code {
      font-weight: 800;
      color: #c2410c;
      font-size: 10.5px;
    }
    .title-block {
      text-align: center;
      margin: 14px 0 10px;
    }
    .title-block h1 {
      margin: 0;
      font-size: 17px;
      font-weight: 800;
      letter-spacing: 0.5px;
      color: #0f172a;
      text-transform: uppercase;
    }
    .title-block .subtitle {
      margin-top: 4px;
      font-size: 11.5px;
      color: #475569;
    }
    .title-block .subtitle strong {
      color: #0f172a;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 12px;
      background: #fffaf5;
      border: 1px solid #fed7aa;
      border-radius: 8px;
      padding: 8px 12px;
    }
    .summary-cell .lbl {
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      color: #9a3412;
      font-weight: 700;
    }
    .summary-cell .val {
      font-size: 11px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 2px;
    }
    .emp-card {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 16px;
      margin-bottom: 12px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 11.5px;
    }
    .emp-card .lbl {
      color: #64748b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-row-group;
    }
    th {
      background: #1e293b;
      color: #ffffff;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      padding: 7px 6px;
      border: 1px solid #334155;
      text-align: left;
      white-space: nowrap;
    }
    th.c, td.c {
      text-align: center;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 7px 6px;
      font-size: 10.5px;
      vertical-align: middle;
    }
    tbody tr {
      height: 36px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    tfoot td {
      background: #fff7ed;
      font-weight: 700;
      border-top: 2px solid #E87D1E;
      padding: 7px 6px;
      color: #0f172a;
    }
    .mono {
      font-family: 'IBM Plex Mono', Consolas, monospace;
    }
    .bold {
      font-weight: 700;
    }
    .muted {
      color: #64748b;
    }
    .text-green { color: #047857; }
    .text-amber { color: #b45309; }
    .size-badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      font-weight: 700;
      font-size: 10px;
    }
    .sign-cell {
      width: 125px;
      min-width: 115px;
    }
    .commitment {
      margin-top: 12px;
      padding: 8px 12px;
      background: #f8fafc;
      border-left: 3px solid #E87D1E;
      font-size: 10.5px;
      font-style: italic;
      color: #334155;
    }
    .sign-block {
      margin-top: 22px;
      display: flex;
      justify-content: space-between;
      gap: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sign-col {
      width: 31%;
      text-align: center;
    }
    .sign-col .role {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      color: #0f172a;
    }
    .sign-col .hint {
      font-size: 10px;
      color: #64748b;
      font-style: italic;
      margin-top: 2px;
    }
    .sign-col .space {
      height: 58px;
    }
    .sign-col .line {
      width: 75%;
      margin: 0 auto;
      border-top: 1px dashed #94a3b8;
    }
    .footer-note {
      margin-top: 18px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="page-wrap">
    <div class="header">
      <div class="brand-left">
        <div class="logo-box">
          <img src="${safeLogo}" onerror="this.onerror=null;this.src='${safeFallbackLogo}';" alt="Logo Công ty" />
        </div>
        <div>
          <div class="company-name">${escapeHtml(companyName)}</div>
          <div class="company-branch">${escapeHtml(companyBranch)}</div>
          <div class="company-sub">${escapeHtml(companySubName)}</div>
        </div>
      </div>
      <div class="doc-meta-box">
        <div class="form-code">Biểu mẫu: ${formCode}</div>
        <div>Mã đợt: <strong>${escapeHtml(campaign.code)}</strong></div>
        <div>Ngày in: <strong>${escapeHtml(todayStr)}</strong></div>
        <div>Số dòng: <strong>${rowsToPrint.length}</strong>${!singleAlloc ? ` (${totals.uniqueEmployees} NV)` : ''}</div>
      </div>
    </div>

    <div class="title-block">
      <h1>${mainHeading}</h1>
      <div class="subtitle">
        Đợt cấp phát: <strong>${escapeHtml(campaign.name)}</strong>
        ${campaignTypeLabel ? ` • ${escapeHtml(campaignTypeLabel)}` : ''}
      </div>
    </div>

    ${singleEmpCard}

    <div class="summary-grid">
      <div class="summary-cell">
        <div class="lbl">Mã &amp; Năm đợt</div>
        <div class="val">${escapeHtml(campaign.code)} (${campaign.year})</div>
      </div>
      <div class="summary-cell">
        <div class="lbl">Ngày cấp dự kiến</div>
        <div class="val">${escapeHtml(periodText)}</div>
      </div>
      <div class="summary-cell">
        <div class="lbl">Phụ trách đợt</div>
        <div class="val">${escapeHtml(campaign.picName || 'Phòng HCNS')}</div>
      </div>
      <div class="summary-cell">
        <div class="lbl">Tổng dự kiến / Đã cấp</div>
        <div class="val">${totals.planned} / ${totals.issued} sản phẩm</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c" style="width: 34px;">STT</th>
          <th class="c" style="width: 72px;">MSNV</th>
          <th>Họ và tên</th>
          <th>Phòng ban</th>
          <th>Loại đồng phục</th>
          <th class="c" style="width: 58px;">Size</th>
          <th class="c" style="width: 68px;">Dự kiến</th>
          <th class="c" style="width: 68px;">Đã cấp</th>
          ${showDateCol ? '<th class="c" style="width: 80px;">Ngày nhận</th>' : ''}
          <th class="c sign-cell">Ký nhận</th>
          ${showNoteCol ? '<th>Ghi chú</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      ${
        rowsToPrint.length > 0
          ? `<tfoot>
        <tr>
          <td colspan="6" style="text-align:right; text-transform: uppercase; font-size: 10px;">Tổng cộng (${rowsToPrint.length} mục):</td>
          <td class="c">${totals.planned}</td>
          <td class="c">${totals.issued}</td>
          ${showDateCol ? '<td></td>' : ''}
          <td></td>
          ${showNoteCol ? '<td></td>' : ''}
        </tr>
      </tfoot>`
          : ''
      }
    </table>

    ${commitmentNote}

    <div class="sign-block">
      <div class="sign-col">
        <div class="role">Người lập biểu</div>
        <div class="hint">(Ký, ghi rõ họ tên)</div>
        <div class="space"></div>
        <div class="line"></div>
      </div>
      <div class="sign-col">
        <div class="role">Phụ trách cấp phát</div>
        <div class="hint">(Ký, ghi rõ họ tên)</div>
        <div class="space"></div>
        <div class="line"></div>
      </div>
      <div class="sign-col">
        <div class="role">${singleAlloc ? 'Người nhận đồng phục' : 'Xác nhận Phòng HCNS'}</div>
        <div class="hint">(Ký, ghi rõ họ tên)</div>
        <div class="space"></div>
        <div class="line"></div>
      </div>
    </div>

    <div class="footer-note">
      <span>${escapeHtml(companyName)} — ${escapeHtml(companyBranch)}</span>
      <span>Hệ thống Quản lý Đồng phục • Tài liệu lưu hành nội bộ</span>
    </div>
  </div>
</body>
</html>`;
  };

  const handleTriggerPrint = () => {
    const html = buildPrintHtml();
    const printWin = window.open(
      '',
      'vietsun_uniform_signoff_print',
      'width=1120,height=840,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
    );
    if (!printWin) {
      window.focus();
      window.print();
      return;
    }

    const withAutoPrint = html.replace(
      '</body>',
      `  <script>
    (function() {
      var printed = false;
      function doPrint() {
        if (printed) return;
        printed = true;
        window.focus();
        window.print();
      }
      var imgs = Array.prototype.slice.call(document.images);
      if (imgs.length === 0 || imgs.every(function(i) { return i.complete; })) {
        setTimeout(doPrint, 80);
      } else {
        var done = 0;
        function tick() {
          done++;
          if (done >= imgs.length) setTimeout(doPrint, 80);
        }
        imgs.forEach(function(img) {
          if (img.complete) tick();
          else {
            img.addEventListener('load', tick);
            img.addEventListener('error', tick);
          }
        });
        setTimeout(doPrint, 600);
      }
    })();
  </script>
</body>`
    );

    printWin.document.open();
    printWin.document.write(withAutoPrint);
    printWin.document.close();
  };

  const periodText = campaign.expectedDate
    ? formatDateVi(campaign.expectedDate)
    : `${formatDateVi(campaign.startDate)}${campaign.endDate ? ` → ${formatDateVi(campaign.endDate)}` : ''}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-100 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F29129] to-[#E57C16] text-white flex items-center justify-center shadow-xs">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                {singleAlloc ? 'Xem trước Phiếu cấp phát cá nhân' : 'Xem trước Danh sách ký nhận đồng phục'}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                  <Sparkles className="w-2.5 h-2.5" /> Chuẩn in A4
                </span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Đợt <strong>{campaign.code}</strong> • {rowsToPrint.length} dòng sẽ in
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Orientation switch */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                  orientation === 'landscape'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                A4 Ngang
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer ${
                  orientation === 'portrait'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                A4 Dọc
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showDateCol}
                onChange={(e) => setShowDateCol(e.target.checked)}
                className="rounded border-slate-300 text-[#E87D1E] focus:ring-[#E87D1E]"
              />
              <span>Cột Ngày nhận</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showNoteCol}
                onChange={(e) => setShowNoteCol(e.target.checked)}
                className="rounded border-slate-300 text-[#E87D1E] focus:ring-[#E87D1E]"
              />
              <span>Cột Ghi chú</span>
            </label>

            {!singleAlloc && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyPending}
                  onChange={(e) => setOnlyPending(e.target.checked)}
                  className="rounded border-slate-300 text-[#E87D1E] focus:ring-[#E87D1E]"
                />
                <span>Chỉ dòng chưa cấp đủ</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleTriggerPrint}
              disabled={rowsToPrint.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#F29129] to-[#E57C16] hover:from-[#E5831D] hover:to-[#D46B0B] disabled:opacity-50 rounded-lg shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              In ngay / Lưu PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Đóng xem trước"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Paper Preview */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 flex justify-center">
          <div
            className={`bg-white shadow-lg border border-slate-200 rounded-sm p-6 sm:p-8 w-full transition-all ${
              orientation === 'landscape' ? 'max-w-[1040px]' : 'max-w-[760px]'
            }`}
          >
            {/* Corporate Header with Logo */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b-[2.5px] border-[#E87D1E]">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-xl border border-orange-200 bg-orange-50/40 flex items-center justify-center p-1.5 shrink-0">
                  <img
                    src={logoSrc}
                    onError={() => {
                      if (logoSrc !== FALLBACK_LOGO_DATA_URI) {
                        setLogoSrc(FALLBACK_LOGO_DATA_URI);
                      }
                    }}
                    alt="Logo Công ty"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-[13px] font-extrabold text-slate-900 uppercase tracking-wide">
                    {companyName}
                  </div>
                  <div className="text-[11px] font-bold text-[#c2410c] uppercase mt-0.5">
                    {companyBranch}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{companySubName}</div>
                </div>
              </div>

              <div className="text-right border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-[10.5px] leading-relaxed min-w-[185px]">
                <div className="font-extrabold text-[#c2410c]">
                  Biểu mẫu: {singleAlloc ? 'BM-HCNS-DP02' : 'BM-HCNS-DP01'}
                </div>
                <div className="text-slate-600">
                  Mã đợt: <strong className="text-slate-900">{campaign.code}</strong>
                </div>
                <div className="text-slate-600">
                  Ngày in: <strong className="text-slate-900">{todayStr}</strong>
                </div>
                <div className="text-slate-600">
                  Số dòng: <strong className="text-slate-900">{rowsToPrint.length}</strong>
                  {!singleAlloc && ` (${totals.uniqueEmployees} NV)`}
                </div>
              </div>
            </div>

            {/* Title */}
            <div className="text-center my-4">
              <h2 className="text-[17px] font-extrabold text-slate-900 uppercase tracking-wide">
                {singleAlloc ? 'PHIẾU CẤP PHÁT ĐỒNG PHỤC CÁ NHÂN' : 'DANH SÁCH KÝ NHẬN CẤP PHÁT ĐỒNG PHỤC'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Đợt cấp phát: <strong className="text-slate-800">{campaign.name}</strong>
                {campaignTypeLabel ? ` • ${campaignTypeLabel}` : ''}
              </p>
            </div>

            {/* Single employee quick card */}
            {singleAlloc && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3.5 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs">
                <div>
                  <span className="text-slate-500">Họ và tên: </span>
                  <strong className="text-slate-900">{singleAlloc.fullName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Mã số NV: </span>
                  <strong className="font-mono text-slate-900">{singleAlloc.msnv}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Phòng ban: </span>
                  <strong className="text-slate-900">{singleAlloc.department || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Đợt cấp phát: </span>
                  <strong className="text-slate-900">{campaign.code}</strong>
                </div>
              </div>
            )}

            {/* Campaign summary strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 bg-orange-50/50 border border-orange-200 rounded-lg px-3.5 py-2.5">
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-orange-800">
                  Mã &amp; Năm đợt
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">
                  {campaign.code} ({campaign.year})
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-orange-800">
                  Ngày cấp dự kiến
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">{periodText}</div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-orange-800">
                  Phụ trách đợt
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">
                  {campaign.picName || 'Phòng HCNS'}
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-orange-800">
                  Tổng dự kiến / Đã cấp
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">
                  {totals.planned} / {totals.issued} sản phẩm
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-800 text-white text-[10px] uppercase tracking-wider">
                    <th className="border border-slate-700 py-2 px-1.5 text-center w-9">STT</th>
                    <th className="border border-slate-700 py-2 px-2 text-center w-20">MSNV</th>
                    <th className="border border-slate-700 py-2 px-2 text-left">Họ và tên</th>
                    <th className="border border-slate-700 py-2 px-2 text-left">Phòng ban</th>
                    <th className="border border-slate-700 py-2 px-2 text-left">Loại đồng phục</th>
                    <th className="border border-slate-700 py-2 px-1.5 text-center w-16">Size</th>
                    <th className="border border-slate-700 py-2 px-1.5 text-center w-18">Dự kiến</th>
                    <th className="border border-slate-700 py-2 px-1.5 text-center w-18">Đã cấp</th>
                    {showDateCol && (
                      <th className="border border-slate-700 py-2 px-1.5 text-center w-24">Ngày nhận</th>
                    )}
                    <th className="border border-slate-700 py-2 px-2 text-center w-32">Ký nhận</th>
                    {showNoteCol && (
                      <th className="border border-slate-700 py-2 px-2 text-left">Ghi chú</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rowsToPrint.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9 + (showDateCol ? 1 : 0) + (showNoteCol ? 1 : 0)}
                        className="border border-slate-300 py-8 text-center text-slate-500"
                      >
                        Không có dòng dữ liệu nào phù hợp để in.
                      </td>
                    </tr>
                  ) : (
                    rowsToPrint.map((a, idx) => (
                      <tr key={a.id} className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}>
                        <td className="border border-slate-300 py-2.5 px-1.5 text-center font-mono text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 py-2.5 px-2 text-center font-mono font-bold text-slate-900">
                          {a.msnv}
                        </td>
                        <td className="border border-slate-300 py-2.5 px-2 font-semibold text-slate-900">
                          {a.fullName}
                        </td>
                        <td className="border border-slate-300 py-2.5 px-2 text-slate-700">
                          {a.department || '—'}
                        </td>
                        <td className="border border-slate-300 py-2.5 px-2 text-slate-800">
                          {a.itemName}
                        </td>
                        <td className="border border-slate-300 py-2.5 px-1.5 text-center">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-bold text-[10px]">
                            {a.sizeName || '—'}
                          </span>
                        </td>
                        <td className="border border-slate-300 py-2.5 px-1.5 text-center">
                          {a.plannedQty} {a.unit}
                        </td>
                        <td
                          className={`border border-slate-300 py-2.5 px-1.5 text-center font-semibold ${
                            a.issuedQty >= a.plannedQty ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {a.issuedQty} {a.unit}
                        </td>
                        {showDateCol && (
                          <td className="border border-slate-300 py-2.5 px-1.5 text-center text-slate-400" />
                        )}
                        <td className="border border-slate-300 py-2.5 px-2 h-10" />
                        {showNoteCol && (
                          <td className="border border-slate-300 py-2.5 px-2 text-slate-500">
                            {a.note || ''}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                {rowsToPrint.length > 0 && (
                  <tfoot>
                    <tr className="bg-orange-50/70 font-bold text-slate-900">
                      <td
                        colSpan={6}
                        className="border border-slate-300 border-t-2 border-t-[#E87D1E] py-2 px-2 text-right uppercase text-[10px]"
                      >
                        Tổng cộng ({rowsToPrint.length} mục):
                      </td>
                      <td className="border border-slate-300 border-t-2 border-t-[#E87D1E] py-2 px-1.5 text-center">
                        {totals.planned}
                      </td>
                      <td className="border border-slate-300 border-t-2 border-t-[#E87D1E] py-2 px-1.5 text-center">
                        {totals.issued}
                      </td>
                      {showDateCol && (
                        <td className="border border-slate-300 border-t-2 border-t-[#E87D1E]" />
                      )}
                      <td className="border border-slate-300 border-t-2 border-t-[#E87D1E]" />
                      {showNoteCol && (
                        <td className="border border-slate-300 border-t-2 border-t-[#E87D1E]" />
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {singleAlloc && (
              <div className="mt-3 px-3 py-2 bg-slate-50 border-l-[3px] border-[#E87D1E] text-[11px] italic text-slate-600 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#E87D1E] shrink-0" />
                <span>
                  Tôi xác nhận đã kiểm tra và nhận đủ số lượng, đúng chủng loại và kích cỡ đồng phục như bảng kê nêu trên.
                </span>
              </div>
            )}

            {/* Signature block */}
            <div className="mt-6 grid grid-cols-3 gap-6 text-center">
              <div>
                <div className="text-[11px] font-extrabold uppercase text-slate-900">Người lập biểu</div>
                <div className="text-[10px] text-slate-500 italic mt-0.5">(Ký, ghi rõ họ tên)</div>
                <div className="h-14" />
                <div className="w-3/4 mx-auto border-t border-dashed border-slate-400" />
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase text-slate-900">
                  Phụ trách cấp phát
                </div>
                <div className="text-[10px] text-slate-500 italic mt-0.5">(Ký, ghi rõ họ tên)</div>
                <div className="h-14" />
                <div className="w-3/4 mx-auto border-t border-dashed border-slate-400" />
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase text-slate-900">
                  {singleAlloc ? 'Người nhận đồng phục' : 'Xác nhận Phòng HCNS'}
                </div>
                <div className="text-[10px] text-slate-500 italic mt-0.5">(Ký, ghi rõ họ tên)</div>
                <div className="h-14" />
                <div className="w-3/4 mx-auto border-t border-dashed border-slate-400" />
              </div>
            </div>

            {/* Footer */}
            <div className="mt-5 pt-2 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
              <span>
                {companyName} — {companyBranch}
              </span>
              <span>Hệ thống Quản lý Đồng phục • Tài liệu lưu hành nội bộ</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
