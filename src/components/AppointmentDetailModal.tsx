import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Download,
  FileText,
  Calendar,
  Building2,
  User,
  Briefcase,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
  ArrowRightLeft,
  UserMinus,
  Send,
  XCircle,
  History,
} from 'lucide-react';
import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx';
import { AppSettings, AppointmentDecision, MovementLogItem, UserRole } from '../types';
import { api } from '../api';
import { NotificationModal } from './NotificationModal';

interface AppointmentDetailModalProps {
  decision: AppointmentDecision | null;
  appSettings?: AppSettings | null;
  userRole?: UserRole;
  onClose: () => void;
  onActionSuccess?: (message: string) => void;
}

function formatVnDate(iso?: string) {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const TYPE_LABEL: Record<AppointmentDecision['decisionType'], string> = {
  thuyen_chuyen: 'Thuyên chuyển nhân viên',
  bo_nhiem: 'Bổ nhiệm chức vụ',
  mien_nhiem: 'Miễn nhiệm chức vụ',
  dieu_dong: 'Điều động nhân viên',
};

export function getMovementStatusBadge(status: AppointmentDecision['status']) {
  switch (status) {
    case 'draft':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
          Bản nháp
        </span>
      );
    case 'pending_approval':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
          <Clock className="w-3.5 h-3.5" /> Chờ phê duyệt
        </span>
      );
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
          <CheckCircle2 className="w-3.5 h-3.5" /> Đã phê duyệt
        </span>
      );
    case 'executed':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" /> Đã thực hiện
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
          <XCircle className="w-3.5 h-3.5" /> Đã hủy
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
          {status}
        </span>
      );
  }
}

export const AppointmentDetailModal: React.FC<AppointmentDetailModalProps> = ({
  decision,
  appSettings,
  userRole = 'admin',
  onClose,
  onActionSuccess,
}) => {
  const [exporting, setExporting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [errorModalMessage, setErrorModalMessage] = useState<string | null>(null);
  const [logs, setLogs] = useState<MovementLogItem[]>([]);

  useEffect(() => {
    if (!decision) {
      setLogs([]);
      return;
    }
    api.getMovementLogs(decision.id).then(setLogs).catch(() => setLogs([]));
  }, [decision]);

  if (!decision) return null;

  const canAct = userRole === 'admin' || userRole === 'hr';
  const companyName = appSettings?.companyName || 'CÔNG TY CP ĐẦU TƯ MẶT TRỜI VIỆT';
  const companyBranch = appSettings?.companyBranch || 'VIETSUN ĐỒNG NAI';

  const handleWorkflowAction = async (action: 'submit' | 'approve' | 'cancel', cancelReasonText?: string) => {
    if (action === 'cancel' && cancelReasonText === undefined) {
      setCancelReasonInput('');
      setShowCancelPrompt(true);
      return;
    }
    try {
      setActionLoading(true);
      let res;
      if (action === 'submit') {
        res = await api.submitAppointment(decision.id, userRole);
      } else if (action === 'approve') {
        res = await api.approveAppointment(decision.id, decision.approverName || '', userRole);
      } else {
        res = await api.cancelAppointment(decision.id, cancelReasonText || '', userRole);
      }
      if (onActionSuccess) onActionSuccess(res.message);
      onClose();
    } catch (err: any) {
      setErrorModalMessage(err.message || 'Không thể thực hiện thao tác.');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePrintDecision = () => {
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) return;

    const signParts = (decision.signDate || '').split('-');
    const day = signParts[2] || '...';
    const month = signParts[1] || '...';
    const year = signParts[0] || '....';

    const prevOrgPath = [
      decision.previousDivisionName,
      decision.previousDepartment,
      decision.previousSubDepartment,
    ]
      .filter(Boolean)
      .join(' - ');
    const nextOrgPath = [
      decision.divisionName || decision.previousDivisionName,
      decision.departmentName || decision.previousDepartment,
      decision.newSubDepartment || decision.subDepartmentName || decision.previousSubDepartment,
    ]
      .filter(Boolean)
      .join(' - ');

    const titleText = `V/v: ${TYPE_LABEL[decision.decisionType]}`;
    let article1 = '';
    if (decision.decisionType === 'bo_nhiem') {
      article1 = `Bổ nhiệm Ông/Bà: <strong>${decision.fullName}</strong> (MSNV: <strong>${decision.msnv}</strong>) giữ chức vụ: <strong>${decision.positionTitle}</strong>${decision.jobTitle ? `, công việc: <strong>${decision.jobTitle}</strong>` : ''} tại đơn vị: <strong>${nextOrgPath || decision.departmentName || '—'}</strong>.`;
    } else if (decision.decisionType === 'mien_nhiem') {
      article1 = `Miễn nhiệm chức vụ: <strong>${decision.positionTitle}</strong> tại đơn vị: <strong>${nextOrgPath || decision.departmentName || '—'}</strong> đối với Ông/Bà: <strong>${decision.fullName}</strong> (MSNV: <strong>${decision.msnv}</strong>)${decision.jobTitle ? `, chuyển sang công việc: <strong>${decision.jobTitle}</strong>` : ''}.`;
    } else if (decision.decisionType === 'thuyen_chuyen') {
      article1 = `Thuyên chuyển Ông/Bà: <strong>${decision.fullName}</strong> (MSNV: <strong>${decision.msnv}</strong>) từ đơn vị <strong>${prevOrgPath || decision.previousDepartment || '—'}</strong> sang công tác tại đơn vị: <strong>${nextOrgPath || decision.departmentName || '—'}</strong>${decision.newBranch ? ` (Chi nhánh: <strong>${decision.newBranch}</strong>)` : ''} với chức vụ: <strong>${decision.positionTitle || decision.previousPosition || '—'}</strong>${decision.jobTitle ? `, công việc: <strong>${decision.jobTitle}</strong>` : ''}.`;
    } else {
      article1 = `Điều động Ông/Bà: <strong>${decision.fullName}</strong> (MSNV: <strong>${decision.msnv}</strong>) đến công tác tại đơn vị: <strong>${nextOrgPath || decision.departmentName || '—'}</strong>${decision.newBranch ? ` (Chi nhánh: <strong>${decision.newBranch}</strong>)` : ''} với chức vụ: <strong>${decision.positionTitle || decision.previousPosition || '—'}</strong>${decision.jobTitle ? `, công việc: <strong>${decision.jobTitle}</strong>` : ''}${decision.durationText ? ` trong thời hạn <strong>${decision.durationText}</strong>` : ''}.`;
    }

    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${TYPE_LABEL[decision.decisionType]}</title>
  <style>
    body { font-family: "Times New Roman", serif; font-size: 14pt; line-height: 1.5; color: #000; margin: 20mm 20mm 20mm 25mm; }
    .header-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    .header-table td { vertical-align: top; text-align: center; }
    .bold { font-weight: bold; }
    .upper { text-transform: uppercase; }
    .title { text-align: center; font-weight: bold; font-size: 16pt; margin-top: 20px; }
    .sub-title { text-align: center; font-style: italic; margin-bottom: 20px; }
    .article { margin-bottom: 12px; text-align: justify; }
    .sign-block { width: 45%; float: right; text-align: center; margin-top: 30px; }
    @media print { body { margin: 15mm; } }
  </style>
</head>
<body>
  <table class="header-table">
    <tr>
      <td style="width: 45%;">
        <div class="bold upper" style="font-size: 12pt;">${companyName}</div>
        <div class="bold upper" style="font-size: 12pt;">${companyBranch}</div>
        <div>──────────</div>
        ${decision.decisionNumber ? `<div style="margin-top: 6px;">Số: <strong>${decision.decisionNumber}</strong></div>` : ''}
      </td>
      <td style="width: 55%;">
        <div class="bold upper" style="font-size: 12pt;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div class="bold" style="font-size: 13pt;">Độc lập - Tự do - Hạnh phúc</div>
        <div>────────────────</div>
        <div style="font-style: italic; margin-top: 6px;">Đồng Nai, ngày ${day} tháng ${month} năm ${year}</div>
      </td>
    </tr>
  </table>
  <div class="title upper">QUYẾT ĐỊNH</div>
  <div class="sub-title">${titleText}</div>
  <div class="article">
    - Căn cứ vào Điều lệ tổ chức và hoạt động của ${companyName};<br/>
    - Căn cứ vào nhu cầu công tác và đề xuất của bộ phận nhân sự;
  </div>
  <div style="text-align: center; font-weight: bold; margin: 14px 0;">QUYẾT ĐỊNH:</div>
  <div class="article"><strong>Điều 1.</strong> ${article1}</div>
  ${decision.reason ? `<div class="article"><strong>Lý do:</strong> ${decision.reason}</div>` : ''}
  <div class="article">
    <strong>Điều 2.</strong> Quyết định này có hiệu lực kể từ ngày <strong>${formatVnDate(decision.effectiveDate)}</strong>${decision.endDate ? ` đến ngày <strong>${formatVnDate(decision.endDate)}</strong>` : ''}${decision.dispatchEndDate ? ` đến hết ngày <strong>${formatVnDate(decision.dispatchEndDate)}</strong>` : ''}.
  </div>
  <div class="article">
    <strong>Điều 3.</strong> Phòng Hành chính - Nhân sự, các bộ phận liên quan và Ông/Bà <strong>${decision.fullName}</strong> chịu trách nhiệm thi hành Quyết định này.
  </div>
  <div class="sign-block">
    <div class="bold upper">${decision.approverName || decision.signerName || 'NGƯỜI PHÊ DUYỆT'}</div>
    <div style="font-style: italic; font-size: 11pt;">(Ký, ghi rõ họ tên và đóng dấu)</div>
    <div style="height: 70px;"></div>
    <div class="bold">${decision.approverName || decision.signerName || ''}</div>
  </div>
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const handleExportDocx = async () => {
    try {
      setExporting(true);
      const doc = new Document({
        sections: [
          {
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: `${companyName} - ${companyBranch}`, bold: true, size: 24 })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 160, after: 120 },
                children: [
                  new TextRun({
                    text: `QUYẾT ĐỊNH ${TYPE_LABEL[decision.decisionType].toUpperCase()}`,
                    bold: true,
                    size: 28,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 120 },
                children: [
                  new TextRun({
                    text: `Nhân viên: ${decision.fullName} (MSNV: ${decision.msnv}) | Số QĐ: ${decision.decisionNumber || 'Không có'}`,
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 120 },
                children: [
                  new TextRun({
                    text: `Trước thay đổi: ${decision.previousBranch ? `${decision.previousBranch} - ` : ''}${[decision.previousDivisionName, decision.previousDepartment, decision.previousSubDepartment].filter(Boolean).join(' / ') || '—'} | Chức vụ: ${decision.previousPosition || '—'}${decision.previousJobTitle ? ` | Công việc: ${decision.previousJobTitle}` : ''}`,
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 120 },
                children: [
                  new TextRun({
                    text: `Sau thay đổi: ${decision.newBranch ? `${decision.newBranch} - ` : ''}${[decision.divisionName || decision.previousDivisionName, decision.departmentName || decision.previousDepartment, decision.newSubDepartment || decision.subDepartmentName || decision.previousSubDepartment].filter(Boolean).join(' / ') || '—'} | Chức vụ: ${decision.positionTitle || '—'}${decision.jobTitle ? ` | Công việc: ${decision.jobTitle}` : ''}`,
                    bold: true,
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 120 },
                children: [
                  new TextRun({
                    text: `Ngày hiệu lực: ${formatVnDate(decision.effectiveDate)}${decision.dispatchEndDate ? ` - Kết thúc điều động: ${formatVnDate(decision.dispatchEndDate)}` : ''}`,
                    size: 24,
                  }),
                ],
              }),
              ...(decision.reason
                ? [
                    new Paragraph({
                      spacing: { after: 120 },
                      children: [new TextRun({ text: `Lý do: ${decision.reason}`, size: 24 })],
                    }),
                  ]
                : []),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 240 },
                children: [
                  new TextRun({
                    text: `Người phê duyệt: ${decision.approverName || decision.signerName || 'Ban Giám đốc'}`,
                    bold: true,
                    size: 24,
                  }),
                ],
              }),
            ],
          },
        ],
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BienDong_${decision.msnv}_${(decision.decisionNumber || decision.id).replace(/[^\w.-]/g, '_')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-100 text-blue-700">
              {decision.decisionType === 'thuyen_chuyen' && <ArrowRightLeft className="w-5 h-5" />}
              {decision.decisionType === 'bo_nhiem' && <Briefcase className="w-5 h-5" />}
              {decision.decisionType === 'mien_nhiem' && <UserMinus className="w-5 h-5" />}
              {decision.decisionType === 'dieu_dong' && <Send className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{TYPE_LABEL[decision.decisionType]}</h3>
              <p className="text-xs text-slate-500">
                Số quyết định: {decision.decisionNumber || 'Chưa cấp số'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-blue-600" />
              <span className="font-bold text-slate-900 text-base">{decision.fullName}</span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                MSNV: {decision.msnv}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {getMovementStatusBadge(decision.status)}
              {decision.isDispatchExpired && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-800">
                  <AlertTriangle className="w-3 h-3" /> Hết hạn điều động
                </span>
              )}
            </div>
          </div>

          {/* Trước & Sau thay đổi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-500 uppercase text-[10px]">Trước khi thay đổi</div>
              <div>
                Chi nhánh: <strong className="text-slate-800">{decision.previousBranch || '—'}</strong>
              </div>
              <div>
                Cấp 1 (Khối): <strong className="text-slate-800">{decision.previousDivisionName || '—'}</strong>
              </div>
              <div>
                Cấp 2 (Phòng ban): <strong className="text-slate-800">{decision.previousDepartment || '—'}</strong>
              </div>
              <div>
                Cấp 3 (Bộ phận con): <strong className="text-slate-800">{decision.previousSubDepartment || '—'}</strong>
              </div>
              <div>
                Công việc: <strong className="text-slate-800">{decision.previousJobTitle || '—'}</strong>
              </div>
              <div>
                Chức vụ: <strong className="text-slate-800">{decision.previousPosition || '—'}</strong>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-1.5">
              <div className="font-bold text-blue-700 uppercase text-[10px]">Sau khi thay đổi</div>
              <div>
                Chi nhánh: <strong className="text-slate-900">{decision.newBranch || decision.previousBranch || '—'}</strong>
              </div>
              <div>
                Cấp 1 (Khối):{' '}
                <strong className="text-slate-900">
                  {decision.divisionName || decision.previousDivisionName || '—'}
                </strong>
              </div>
              <div>
                Cấp 2 (Phòng ban):{' '}
                <strong className="text-slate-900">
                  {decision.departmentName || decision.previousDepartment || '—'}
                </strong>
              </div>
              <div>
                Cấp 3 (Bộ phận con):{' '}
                <strong className="text-slate-900">
                  {decision.newSubDepartment || decision.subDepartmentName || decision.previousSubDepartment || '—'}
                </strong>
              </div>
              <div>
                Công việc:{' '}
                <strong className="text-slate-900">
                  {decision.jobTitle || (decision.decisionType === 'mien_nhiem' ? '—' : decision.previousJobTitle || '—')}
                </strong>
              </div>
              <div>
                Chức vụ:{' '}
                <strong className="text-blue-700">
                  {decision.decisionType === 'mien_nhiem'
                    ? `${decision.positionTitle} (Miễn nhiệm)`
                    : decision.positionTitle || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Thời gian & Phê duyệt */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> Ngày quyết định & Hiệu lực
              </div>
              <div className="font-semibold text-slate-800">
                Ngày QĐ: {formatVnDate(decision.signDate)} • Hiệu lực:{' '}
                <span className="text-blue-700 font-bold">{formatVnDate(decision.effectiveDate)}</span>
              </div>
              {decision.endDate && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Kết thúc nhiệm kỳ: {formatVnDate(decision.endDate)}
                </div>
              )}
              {decision.dispatchEndDate && (
                <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
                  Kết thúc điều động: {formatVnDate(decision.dispatchEndDate)}
                  {decision.durationText ? ` (${decision.durationText})` : ''}
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-500 mb-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" /> Người phê duyệt
              </div>
              <div className="font-bold text-slate-900">
                {decision.approverName || decision.signerName || 'Chưa cập nhật'}
              </div>
            </div>
          </div>

          {decision.reason && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-700 mb-1">Lý do</div>
              <div className="text-slate-800">{decision.reason}</div>
            </div>
          )}

          {decision.notes && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-700 mb-1">Ghi chú</div>
              <div className="text-slate-700 whitespace-pre-line">{decision.notes}</div>
            </div>
          )}

          {/* File đính kèm */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span className="font-semibold text-slate-700">File quyết định:</span>
              <span className="text-slate-800">{decision.attachmentName || 'Không có file đính kèm'}</span>
            </div>
            {decision.attachmentPath && (
              <div className="flex items-center gap-2">
                <a
                  href={api.getAppointmentAttachmentUrl(decision.id, false)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Xem file
                </a>
                <a
                  href={api.getAppointmentAttachmentUrl(decision.id, true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Tải xuống
                </a>
              </div>
            )}
          </div>

          {/* Nhật ký thao tác */}
          {logs.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="font-bold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>Nhật ký thao tác ({logs.length})</span>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {logs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>
                      <strong className="text-slate-800">{l.action}</strong>: {l.note}
                    </span>
                    <span className="text-slate-400 shrink-0">
                      {new Date(l.created_at).toLocaleString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintDecision}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-4 h-4 text-blue-600" />
              <span>In QĐ</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportDocx}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Đang xuất...' : 'Xuất Word'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAct && decision.status === 'draft' && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleWorkflowAction('submit')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Gửi duyệt
              </button>
            )}
            {canAct && (decision.status === 'draft' || decision.status === 'pending_approval') && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleWorkflowAction('approve')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Phê duyệt
              </button>
            )}
            {canAct && ['draft', 'pending_approval', 'approved'].includes(decision.status) && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleWorkflowAction('cancel')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" /> Hủy QĐ
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>

      <NotificationModal
        isOpen={showCancelPrompt}
        onClose={() => setShowCancelPrompt(false)}
        type="warning"
        title="Xác nhận hủy quyết định"
        message={`Nhập lý do hủy quyết định của ${decision.fullName} (nếu có):`}
        inputLabel="Lý do hủy"
        inputPlaceholder="Nhập lý do hủy quyết định..."
        inputValue={cancelReasonInput}
        onInputChange={setCancelReasonInput}
        confirmText="Xác nhận hủy QĐ"
        cancelText="Đóng"
        onConfirm={() => {
          setShowCancelPrompt(false);
          void handleWorkflowAction('cancel', cancelReasonInput);
        }}
      />

      <NotificationModal
        isOpen={Boolean(errorModalMessage)}
        onClose={() => setErrorModalMessage(null)}
        type="error"
        title="Không thể thực hiện thao tác"
        message={errorModalMessage || ''}
        confirmText="Đóng"
      />
    </div>
  );
};
