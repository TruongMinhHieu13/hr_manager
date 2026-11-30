import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  User,
  FileText,
  PhoneCall,
  History,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Download,
  Trash2,
  Calendar,
  UserCheck,
  Loader2,
  Clock,
} from 'lucide-react';
import { api } from '../api';
import {
  OnboardingCallLog,
  OnboardingCandidate,
  OnboardingCandidateDocument,
  OnboardingStatusLog,
  ONBOARDING_STATUSES,
  UserRole,
} from '../types';

interface OnboardingDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateId: string | null;
  initialTab?: 'profile' | 'documents' | 'calls' | 'history';
  onOpenCallModal: (candidate: OnboardingCandidate) => void;
  onOpenEditModal: (candidate: OnboardingCandidate) => void;
  onOpenConvertModal: (candidate: OnboardingCandidate) => void;
  onUpdated: () => void;
  userRole?: UserRole;
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const OnboardingDetailModal: React.FC<OnboardingDetailModalProps> = ({
  isOpen,
  onClose,
  candidateId,
  initialTab = 'profile',
  onOpenCallModal,
  onOpenEditModal,
  onOpenConvertModal,
  onUpdated,
  userRole = 'admin',
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'documents' | 'calls' | 'history'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [candidate, setCandidate] = useState<OnboardingCandidate | null>(null);
  const [documents, setDocuments] = useState<OnboardingCandidateDocument[]>([]);
  const [callLogs, setCallLogs] = useState<OnboardingCallLog[]>([]);
  const [statusLogs, setStatusLogs] = useState<OnboardingStatusLog[]>([]);
  const [savingDocs, setSavingDocs] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = userRole === 'admin' || userRole === 'hr';

  const loadDetail = useCallback(async () => {
    if (!candidateId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getOnboardingCandidateDetail(candidateId);
      setCandidate(res.candidate);
      setDocuments(res.documents);
      setCallLogs(res.callLogs);
      setStatusLogs(res.statusLogs);
      setSelectedStatus(res.candidate.status);
    } catch (err: any) {
      setError(err?.message || 'Lỗi tải chi tiết hồ sơ.');
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => {
    if (isOpen && candidateId) {
      setActiveTab(initialTab);
      setStatusReason('');
      loadDetail();
    }
  }, [isOpen, candidateId, initialTab, loadDetail]);

  if (!isOpen || !candidateId) return null;

  const isConverted = Boolean(candidate?.convertedEmployeeId || candidate?.status === 'Đã nhận việc');

  const handleToggleDoc = async (doc: OnboardingCandidateDocument) => {
    if (!canEdit || !candidate) return;
    setSavingDocs(true);
    try {
      const res = await api.updateOnboardingDocuments(
        candidate.id,
        [{ docTypeId: doc.docTypeId, docName: doc.docName, isSubmitted: !doc.isSubmitted, note: doc.note }],
        userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        userRole
      );
      setDocuments(res.documents);
      setCandidate((prev) => (prev ? { ...prev, docStatus: res.docStatus } : prev));
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Lỗi cập nhật giấy tờ.');
    } finally {
      setSavingDocs(false);
    }
  };

  const handleUploadDocFile = async (doc: OnboardingCandidateDocument, file: File) => {
    if (!canEdit || !candidate) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Dung lượng file không được vượt quá 10MB.');
      return;
    }
    setSavingDocs(true);
    setError(null);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const res = await api.updateOnboardingDocuments(
            candidate.id,
            [
              {
                docTypeId: doc.docTypeId,
                docName: doc.docName,
                isSubmitted: true,
                fileDataBase64: base64,
                fileName: file.name,
                fileMime: file.type,
              },
            ],
            userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
            userRole
          );
          setDocuments(res.documents);
          setCandidate((prev) => (prev ? { ...prev, docStatus: res.docStatus } : prev));
          onUpdated();
        } catch (err: any) {
          setError(err?.message || 'Lỗi tải lên file giấy tờ.');
        } finally {
          setSavingDocs(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setError(err?.message || 'Lỗi đọc file.');
      setSavingDocs(false);
    }
  };

  const handleRemoveDocFile = async (doc: OnboardingCandidateDocument) => {
    if (!canEdit || !candidate) return;
    setSavingDocs(true);
    try {
      const res = await api.updateOnboardingDocuments(
        candidate.id,
        [{ docTypeId: doc.docTypeId, isSubmitted: doc.isSubmitted, removeFile: true }],
        userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        userRole
      );
      setDocuments(res.documents);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Lỗi xóa file đính kèm.');
    } finally {
      setSavingDocs(false);
    }
  };

  const handleQuickSchedule = async (dateStr: string | null) => {
    if (!canEdit || !candidate) return;
    try {
      const updated = await api.updateOnboardingSchedule(
        candidate.id,
        dateStr,
        userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        userRole
      );
      setCandidate(updated);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Lỗi cập nhật lịch liên hệ.');
    }
  };

  const handleStatusChange = async () => {
    if (!canEdit || !candidate || !selectedStatus || selectedStatus === candidate.status) return;
    setUpdatingStatus(true);
    setError(null);
    try {
      const updated = await api.updateOnboardingStatus(
        candidate.id,
        selectedStatus,
        statusReason.trim() || 'Cập nhật trạng thái từ chi tiết hồ sơ',
        userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        userRole
      );
      setCandidate(updated);
      setStatusReason('');
      await loadDetail();
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Lỗi cập nhật trạng thái.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const missingRequiredDocs = documents.filter((d) => d.isRequired && !d.isSubmitted);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-slate-900">
                {candidate?.fullName || 'Chi tiết hồ sơ ứng viên'}
              </h3>
              {candidate && (
                <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-blue-100 text-blue-800">
                  {candidate.status}
                </span>
              )}
              {candidate?.convertedMsnv && (
                <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-full bg-emerald-100 text-emerald-800 font-mono">
                  MSNV: {candidate.convertedMsnv}
                </span>
              )}
            </div>
            {candidate && (
              <p className="text-xs text-slate-500 mt-0.5">
                CCCD: <span className="font-mono font-semibold text-slate-700">{candidate.cccd}</span> • SĐT:{' '}
                <span className="font-semibold text-slate-700">{candidate.soDienThoai || '—'}</span> • Vị trí mong muốn:{' '}
                <span className="font-semibold text-blue-700">{candidate.viTriMongMuon || '—'}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 bg-white border-b border-slate-200 flex items-center gap-1 overflow-x-auto shrink-0">
          {[
            { id: 'profile' as const, label: 'Hồ sơ & Trạng thái', icon: User },
            {
              id: 'documents' as const,
              label: `Giấy tờ (${documents.filter((d) => d.isSubmitted).length}/${documents.length})`,
              icon: FileText,
            },
            { id: 'calls' as const, label: `Lịch sử gọi (${callLogs.length})`, icon: PhoneCall },
            { id: 'history' as const, label: `Lịch sử trạng thái (${statusLogs.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center text-slate-500 text-sm gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              Đang tải chi tiết hồ sơ...
            </div>
          ) : candidate ? (
            <>
              {activeTab === 'profile' && (
                <div className="space-y-4">
                  {/* Personal details grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <span className="text-slate-500 block">Họ và tên</span>
                      <strong className="text-slate-900">{candidate.fullName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Số CCCD / Ngày cấp</span>
                      <strong className="font-mono text-slate-900">
                        {candidate.cccd} {candidate.ngayCapCccd ? `(${candidate.ngayCapCccd})` : ''}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Ngày sinh / Giới tính</span>
                      <strong>
                        {candidate.ngaySinh || '—'} / {candidate.gioiTinh || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Số điện thoại</span>
                      <strong>{candidate.soDienThoai || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Email</span>
                      <strong>{candidate.email || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Trình độ học vấn / Chuyên môn</span>
                      <strong>
                        {[candidate.trinhDoHocVan, candidate.trinhDoChuyenMon].filter(Boolean).join(' - ') || '—'}
                      </strong>
                    </div>
                    <div className="sm:col-span-3">
                      <span className="text-slate-500 block">Địa chỉ thường trú</span>
                      <strong>{candidate.diaChiThuongTru || '—'}</strong>
                    </div>
                    <div className="sm:col-span-3">
                      <span className="text-slate-500 block">Địa chỉ hiện tại</span>
                      <strong>{candidate.diaChiHienTai || '—'}</strong>
                    </div>
                    <div className="sm:col-span-3">
                      <span className="text-slate-500 block">Kinh nghiệm làm việc</span>
                      <p className="font-medium text-slate-800 whitespace-pre-line">
                        {candidate.kinhNghiemLamViec || '—'}
                      </p>
                    </div>
                    <div className="sm:col-span-3">
                      <span className="text-slate-500 block">Ghi chú của HR</span>
                      <p className="font-medium text-slate-800 whitespace-pre-line">
                        {candidate.ghiChuHr || '—'}
                      </p>
                    </div>
                  </div>

                  {/* Quick Schedule & Status Change */}
                  {canEdit && !isConverted && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200 space-y-2.5">
                        <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-blue-600" />
                          Lịch liên hệ tiếp theo:{' '}
                          <span className="font-mono text-blue-700">
                            {candidate.nextContactDate || 'Chưa đặt lịch'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickSchedule(addDaysISO(7))}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:border-blue-500 cursor-pointer"
                          >
                            +7 ngày
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickSchedule(addDaysISO(15))}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:border-blue-500 cursor-pointer"
                          >
                            +15 ngày
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickSchedule(addDaysISO(30))}
                            className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:border-blue-500 cursor-pointer"
                          >
                            +30 ngày
                          </button>
                          <input
                            type="date"
                            value={candidate.nextContactDate || ''}
                            onChange={(e) => handleQuickSchedule(e.target.value || null)}
                            className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <label className="block text-xs font-bold text-slate-700">
                          Cập nhật trạng thái ứng viên
                        </label>
                        <div className="flex gap-2">
                          <select
                            value={selectedStatus}
                            onChange={(e) => setSelectedStatus(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            {ONBOARDING_STATUSES.filter((s) => s !== 'Đã nhận việc').map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={handleStatusChange}
                            disabled={updatingStatus || selectedStatus === candidate.status}
                            className="px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                          >
                            Lưu
                          </button>
                        </div>
                        <input
                          type="text"
                          value={statusReason}
                          onChange={(e) => setStatusReason(e.target.value)}
                          placeholder="Lý do thay đổi trạng thái..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'documents' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-700">Tình trạng hồ sơ:</span>
                      {candidate.docStatus === 'Đã đủ hồ sơ' ? (
                        <span className="px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                          Đã đủ hồ sơ
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
                          Chưa đủ hồ sơ (thiếu {missingRequiredDocs.length} mục bắt buộc)
                        </span>
                      )}
                    </div>
                    {candidate.docUpdatedAt && (
                      <span className="text-[11px] text-slate-500">
                        Cập nhật: {new Date(candidate.docUpdatedAt).toLocaleString('vi-VN')} bởi{' '}
                        <strong>{candidate.docUpdatedBy || 'HR'}</strong>
                      </span>
                    )}
                  </div>

                  {missingRequiredDocs.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <strong>Giấy tờ bắt buộc còn thiếu:</strong>{' '}
                      {missingRequiredDocs.map((d) => d.docName).join(', ')}
                    </div>
                  )}

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={doc.isSubmitted}
                            disabled={!canEdit || savingDocs}
                            onChange={() => handleToggleDoc(doc)}
                            className="mt-0.5 w-4 h-4 rounded text-blue-600 cursor-pointer"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-xs font-semibold ${
                                  doc.isSubmitted ? 'text-emerald-800' : 'text-slate-800'
                                }`}
                              >
                                {doc.docName}
                              </span>
                              {doc.isRequired ? (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-700">
                                  Bắt buộc
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 text-slate-500">
                                  Tùy chọn
                                </span>
                              )}
                            </div>
                            {doc.submittedAt && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Đã nộp: {new Date(doc.submittedAt).toLocaleString('vi-VN')}
                                {doc.updatedBy ? ` • ${doc.updatedBy}` : ''}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {doc.fileName ? (
                            <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg text-[11px] text-blue-800">
                              <a
                                href={api.getOnboardingDocFileUrl(doc.id, false)}
                                target="_blank"
                                rel="noreferrer"
                                className="font-medium hover:underline truncate max-w-[160px]"
                                title={doc.fileName}
                              >
                                {doc.fileName}
                              </a>
                              <a
                                href={api.getOnboardingDocFileUrl(doc.id, true)}
                                className="text-blue-600 hover:text-blue-800"
                                title="Tải xuống"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDocFile(doc)}
                                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                  title="Xóa file"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            canEdit && (
                              <label className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer flex items-center gap-1">
                                <Upload className="w-3 h-3" />
                                Đính kèm file
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleUploadDocFile(doc, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'calls' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-700 uppercase">
                      Lịch sử các lần gọi điện ({callLogs.length} lần)
                    </h4>
                    {canEdit && !isConverted && (
                      <button
                        type="button"
                        onClick={() => onOpenCallModal(candidate)}
                        className="px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        CHECK Đã gọi
                      </button>
                    )}
                  </div>

                  {callLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                      Chưa có lịch sử cuộc gọi nào. Nhấn <strong>CHECK Đã gọi</strong> để ghi nhận lần liên hệ đầu tiên.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2.5">Ngày giờ gọi</th>
                            <th className="px-3 py-2.5">Người gọi</th>
                            <th className="px-3 py-2.5">Kết quả</th>
                            <th className="px-3 py-2.5">Ghi chú trao đổi</th>
                            <th className="px-3 py-2.5">Hẹn gọi lại</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {callLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-600">
                                {new Date(log.calledAt).toLocaleString('vi-VN')}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                                {log.callerName}
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-medium">
                                  {log.callResult}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-slate-700">{log.note || '—'}</td>
                              <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                                {log.nextContactDate || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'history' && (
                <div className="space-y-2.5">
                  {statusLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                      Chưa có nhật ký thay đổi trạng thái.
                    </div>
                  ) : (
                    statusLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span className="font-mono text-slate-500">
                              {new Date(log.changedAt).toLocaleString('vi-VN')}
                            </span>
                            <span className="font-bold text-slate-800">{log.changedBy}</span>
                          </div>
                          <div className="text-slate-700">
                            {log.oldStatus ? (
                              <>
                                <span className="text-slate-500">{log.oldStatus}</span> →{' '}
                                <strong className="text-blue-700">{log.newStatus}</strong>
                              </>
                            ) : (
                              <strong className="text-emerald-700">{log.newStatus}</strong>
                            )}
                          </div>
                          {log.reason && <p className="text-slate-600">Lý do: {log.reason}</p>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {candidate && canEdit && !isConverted && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEditModal(candidate);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  Chỉnh sửa hồ sơ
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCallModal(candidate)}
                  className="px-3.5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  CHECK Đã gọi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenConvertModal(candidate);
                  }}
                  className="px-3.5 py-2 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  TIẾP NHẬN NHÂN SỰ
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
