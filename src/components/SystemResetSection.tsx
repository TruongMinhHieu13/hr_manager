import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  X,
  FileArchive,
  History,
  CreditCard,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';

interface ResetPreviewTable {
  table: string;
  label: string;
  mode: string;
  rowCount: number;
}

interface PreservedTable {
  table: string;
  label: string;
  group: string;
  rowCount: number | null;
}

interface ResetHistoryItem {
  id: string;
  username: string;
  fullName: string;
  action: string;
  status: string;
  backupSqlFile: string;
  backupSqlSizeBytes: number;
  backupFilesZip?: string;
  totalRowsAffected: number;
  errorMessage?: string;
  ipAddress?: string;
  createdAt: string;
}

interface PreviewData {
  totalResettableRows: number;
  totalUploadFiles: number;
  totalUploadBytes: number;
  resettableTables: ResetPreviewTable[];
  preservedTables: PreservedTable[];
  cardModuleHealth: {
    cardTemplatesCount: number;
    printLogsCount: number;
    appSettingsCount: number;
    healthy: boolean;
  };
  history: ResetHistoryItem[];
}

interface BackupResult {
  resetToken: string;
  expiresInSeconds: number;
  backup: {
    fileName: string;
    sizeBytes: number;
    sha256: string;
    createdAt: string;
    totalRowsBackedUp: number;
    restoreVerified: boolean;
    executedInserts: number;
    filesZipName: string | null;
    filesZipSizeBytes: number;
    externalFilesCount: number;
  };
}

interface SystemResetSectionProps {
  onSystemResetSuccess?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN');
  } catch {
    return iso;
  }
}

export const SystemResetSection: React.FC<SystemResetSectionProps> = ({
  onSystemResetSuccess,
}) => {
  const { isSuperAdmin, user } = useAuth();

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Modal state: 0 = closed, 1 = warning, 2 = auth & phrase, 3 = backup & download, 4 = success
  const [modalStep, setModalStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [password, setPassword] = useState('');
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [backupResult, setBackupResult] = useState<BackupResult | null>(null);
  const [hasDownloadedSql, setHasDownloadedSql] = useState(false);
  const [isDownloadingSql, setIsDownloadingSql] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);
  const [isExecutingReset, setIsExecutingReset] = useState(false);
  const [stepError, setStepError] = useState('');
  const [resetSummary, setResetSummary] = useState<{
    message: string;
    totalRowsDeleted: number;
    deletedFilesCount: number;
    backupSqlFile: string;
    cardModuleHealth?: {
      cardTemplatesCount: number;
      appSettingsCount: number;
      healthy: boolean;
    };
  } | null>(null);

  const loadPreview = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingPreview(true);
    setPreviewError('');
    try {
      const res = await api.getSystemResetPreview();
      setPreview(res);
    } catch (err: any) {
      setPreviewError(err?.message || 'Không thể tải thông tin dữ liệu hệ thống.');
    } finally {
      setLoadingPreview(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  // Bảo mật lớp giao diện: tuyệt đối không hiển thị nếu không phải ADMIN CHÍNH
  if (!isSuperAdmin) {
    return null;
  }

  const openResetFlow = () => {
    setModalStep(1);
    setPassword('');
    setConfirmationPhrase('');
    setBackupResult(null);
    setHasDownloadedSql(false);
    setConfirmedSaved(false);
    setStepError('');
    setResetSummary(null);
    void loadPreview();
  };

  const closeModal = () => {
    if (isCreatingBackup || isExecutingReset) return;
    setModalStep(0);
    setPassword('');
    setConfirmationPhrase('');
    setStepError('');
  };

  const handleVerifyAndBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');

    if (!password) {
      setStepError('Vui lòng nhập mật khẩu tài khoản ADMIN CHÍNH.');
      return;
    }
    if (confirmationPhrase.trim() !== 'RESET ALL DATA') {
      setStepError('Vui lòng nhập chính xác cụm từ xác nhận: RESET ALL DATA');
      return;
    }

    setIsCreatingBackup(true);
    try {
      const res = await api.verifyAndCreateSystemBackup(password, confirmationPhrase.trim());
      setBackupResult(res);
      setHasDownloadedSql(false);
      setConfirmedSaved(false);
      setPassword('');
      setModalStep(3);
    } catch (err: any) {
      setStepError(err?.message || 'Xác thực hoặc sao lưu SQL thất bại.');
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDownloadSql = async () => {
    if (!backupResult) return;
    setStepError('');
    setIsDownloadingSql(true);
    try {
      const blob = await api.downloadSystemBackupFile(
        backupResult.backup.fileName,
        backupResult.resetToken
      );
      triggerBlobDownload(blob, backupResult.backup.fileName);
      setHasDownloadedSql(true);
    } catch (err: any) {
      setStepError(err?.message || 'Không thể tải file backup SQL.');
    } finally {
      setIsDownloadingSql(false);
    }
  };

  const handleDownloadZip = async () => {
    if (!backupResult?.backup.filesZipName) return;
    setStepError('');
    setIsDownloadingZip(true);
    try {
      const blob = await api.downloadSystemBackupFile(
        backupResult.backup.filesZipName,
        backupResult.resetToken
      );
      triggerBlobDownload(blob, backupResult.backup.filesZipName);
    } catch (err: any) {
      setStepError(err?.message || 'Không thể tải file nén tài liệu đính kèm.');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleExecuteReset = async () => {
    if (!backupResult || !hasDownloadedSql || !confirmedSaved) return;
    setStepError('');
    setIsExecutingReset(true);
    try {
      const res = await api.executeSystemReset(backupResult.resetToken, true);
      setResetSummary({
        message: res.message,
        totalRowsDeleted: res.summary?.totalRowsDeleted ?? 0,
        deletedFilesCount: res.summary?.deletedFilesCount ?? 0,
        backupSqlFile: res.summary?.backupSqlFile || backupResult.backup.fileName,
        cardModuleHealth: res.summary?.cardModuleHealth,
      });
      setModalStep(4);
      void loadPreview();
      if (onSystemResetSuccess) {
        onSystemResetSuccess();
      }
    } catch (err: any) {
      setStepError(err?.message || 'Lỗi khi thực hiện Reset dữ liệu.');
    } finally {
      setIsExecutingReset(false);
    }
  };

  return (
    <div className="bg-white border-2 border-red-200 rounded-xl p-6 space-y-5 shadow-sm">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-red-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold uppercase tracking-wider text-red-700">
                QUẢN LÝ DỮ LIỆU HỆ THỐNG
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                <Lock className="w-3 h-3" />
                Chỉ ADMIN CHÍNH ({user?.username})
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Khu vực thao tác cấp cao dành riêng cho ADMIN CHÍNH để sao lưu và khôi phục trạng thái dữ liệu ban đầu của dự án.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadPreview()}
          disabled={loadingPreview}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`} />
          Kiểm tra dữ liệu
        </button>
      </div>

      {previewError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {previewError}
        </div>
      )}

      {/* Main danger action card */}
      <div className="p-4 rounded-xl bg-red-50/70 border border-red-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            Reset toàn bộ dữ liệu dự án
          </div>
          <p className="text-xs text-red-800 leading-relaxed">
            Xóa toàn bộ dữ liệu phát sinh trong quá trình sử dụng, đưa hệ thống trở về trạng thái ban đầu.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
              <CreditCard className="w-3 h-3" />
              Bảo toàn tuyệt đối Module Quản lý & In thẻ nhân viên
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
              <ShieldCheck className="w-3 h-3" />
              Bắt buộc xuất & tải file SQL backup trước khi xóa
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={openResetFlow}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wide text-white bg-red-600 hover:bg-red-700 active:bg-red-800 shadow-sm cursor-pointer shrink-0 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          RESET TOÀN BỘ DỮ LIỆU
        </button>
      </div>

      {/* Live Preview Stats */}
      {preview && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500 font-medium">Dữ liệu phát sinh sẽ xóa</div>
            <div className="text-lg font-bold text-red-700 font-mono-num mt-0.5">
              {preview.totalResettableRows.toLocaleString('vi-VN')} bản ghi
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {preview.totalUploadFiles.toLocaleString('vi-VN')} file upload ({formatBytes(preview.totalUploadBytes)})
            </div>
          </div>

          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/60">
            <div className="text-emerald-800 font-medium">Module Quản lý & In thẻ NV</div>
            <div className="text-lg font-bold text-emerald-700 mt-0.5">
              {preview.cardModuleHealth.healthy ? 'Được bảo toàn 100%' : 'Cần kiểm tra'}
            </div>
            <div className="text-[11px] text-emerald-700 mt-0.5">
              {preview.cardModuleHealth.cardTemplatesCount} mẫu thẻ • {preview.cardModuleHealth.appSettingsCount} cấu hình in
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500 font-medium">Tài khoản & Cấu hình nền tảng</div>
            <div className="text-lg font-bold text-slate-800 mt-0.5">Giữ nguyên vẹn</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ADMIN CHÍNH, phân quyền RBAC, mẫu văn bản & danh mục gốc
            </div>
          </div>
        </div>
      )}

      {/* Recent Reset History */}
      {preview && preview.history && preview.history.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <History className="w-3.5 h-3.5 text-slate-500" />
            Lịch sử sao lưu & Reset hệ thống gần đây
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-[11px] text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-semibold">Thời gian</th>
                  <th className="px-3 py-2 font-semibold">Người thực hiện</th>
                  <th className="px-3 py-2 font-semibold">Hành động</th>
                  <th className="px-3 py-2 font-semibold">File Backup SQL</th>
                  <th className="px-3 py-2 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.history.slice(0, 5).map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{formatDateTime(h.createdAt)}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">{h.username}</td>
                    <td className="px-3 py-2 text-slate-700">{h.action}</td>
                    <td className="px-3 py-2 font-mono text-slate-600">
                      {h.backupSqlFile || '—'}
                      {h.backupSqlSizeBytes > 0 ? ` (${formatBytes(h.backupSqlSizeBytes)})` : ''}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full font-semibold ${
                          h.status === 'success'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {h.status === 'success' ? 'Thành công' : 'Thất bại'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-step Confirmation Modal */}
      {modalStep > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <div>
                  <h4 className="text-sm font-bold uppercase tracking-wide">
                    Reset Toàn Bộ Dữ Liệu Dự Án
                  </h4>
                  <p className="text-[11px] text-red-100">
                    {modalStep === 1 && 'Bước 1/4: Cảnh báo nguy hiểm & kiểm tra phạm vi'}
                    {modalStep === 2 && 'Bước 2/4: Xác thực mật khẩu ADMIN CHÍNH & cụm từ xác nhận'}
                    {modalStep === 3 && 'Bước 3/4: Tải file SQL backup & xác nhận xóa dữ liệu'}
                    {modalStep === 4 && 'Bước 4/4: Hoàn tất Reset dữ liệu hệ thống'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isCreatingBackup || isExecutingReset}
                className="p-1.5 rounded-lg hover:bg-red-700 text-white/90 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {stepError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 font-medium">
                  {stepError}
                </div>
              )}

              {/* STEP 1: Cảnh báo nguy hiểm */}
              {modalStep === 1 && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 font-semibold leading-relaxed">
                    CẢNH BÁO NGUY HIỂM! Bạn đang chuẩn bị xóa toàn bộ dữ liệu của dự án. Thao tác này không thể hoàn tác. Vui lòng kiểm tra kỹ trước khi tiếp tục.
                  </div>

                  {preview && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="border border-red-200 rounded-xl p-3 bg-red-50/40">
                        <div className="font-bold text-red-800 mb-2">
                          Phạm vi SẼ XÓA ({preview.totalResettableRows.toLocaleString('vi-VN')} bản ghi)
                        </div>
                        <ul className="space-y-1 max-h-44 overflow-y-auto pr-1 text-[11px] text-slate-700">
                          {preview.resettableTables
                            .filter((t) => t.rowCount > 0)
                            .map((t) => (
                              <li key={t.table} className="flex justify-between gap-2">
                                <span>{t.label}</span>
                                <span className="font-mono font-semibold text-red-700">
                                  {t.rowCount.toLocaleString('vi-VN')}
                                </span>
                              </li>
                            ))}
                          {preview.totalResettableRows === 0 && (
                            <li className="text-slate-500 italic">Các bảng nghiệp vụ hiện đang trống.</li>
                          )}
                        </ul>
                      </div>

                      <div className="border border-emerald-200 rounded-xl p-3 bg-emerald-50/40">
                        <div className="font-bold text-emerald-800 mb-2">
                          Phạm vi BẢO TOÀN TUYỆT ĐỐI
                        </div>
                        <ul className="space-y-1 max-h-44 overflow-y-auto pr-1 text-[11px] text-emerald-950">
                          {preview.preservedTables.map((p) => (
                            <li key={p.table} className="flex justify-between gap-2">
                              <span>{p.label}</span>
                              <span className="font-mono font-semibold text-emerald-700">
                                {p.rowCount !== null ? p.rowCount : 'Giữ'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-4 py-2 rounded-lg font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                    >
                      Hủy bỏ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStepError('');
                        setModalStep(2);
                      }}
                      className="px-4 py-2 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                    >
                      Tôi hiểu rủi ro, tiếp tục xác thực
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Xác thực mật khẩu & RESET ALL DATA */}
              {modalStep === 2 && (
                <form onSubmit={handleVerifyAndBackup} className="space-y-4">
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                    Sau khi xác thực thành công, hệ thống sẽ tự động xuất file SQL backup và kiểm thử khả năng phục hồi trên PostgreSQL trước khi cho phép Reset.
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      1. Nhập lại mật khẩu tài khoản ADMIN CHÍNH ({user?.username})
                    </label>
                    <input
                      type="password"
                      required
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu hiện tại..."
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      2. Nhập chính xác cụm từ xác nhận:{' '}
                      <code className="px-1.5 py-0.5 bg-red-100 text-red-800 rounded font-mono">
                        RESET ALL DATA
                      </code>
                    </label>
                    <input
                      type="text"
                      required
                      value={confirmationPhrase}
                      onChange={(e) => setConfirmationPhrase(e.target.value)}
                      placeholder="RESET ALL DATA"
                      spellCheck={false}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                    />
                  </div>

                  <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setStepError('');
                        setModalStep(1);
                      }}
                      disabled={isCreatingBackup}
                      className="px-4 py-2 rounded-lg font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      Quay lại
                    </button>
                    <button
                      type="submit"
                      disabled={isCreatingBackup || confirmationPhrase.trim() !== 'RESET ALL DATA' || !password}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Database className="w-4 h-4" />
                      {isCreatingBackup ? 'Đang tạo & kiểm thử SQL Backup...' : 'Xác thực & Tạo Backup SQL'}
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 3: Tải file SQL backup & Xác nhận đã lưu */}
              {modalStep === 3 && backupResult && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Đã sao lưu dữ liệu thành công. Vui lòng tải file SQL về máy trước khi tiếp tục.
                      </div>
                      <div className="text-[11px] text-emerald-800 mt-1">
                        File SQL đã được kiểm thử phục hồi thành công trong Transaction PostgreSQL ({backupResult.backup.executedInserts.toLocaleString('vi-VN')} lệnh INSERT hợp lệ).
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500">Tên file backup:</span>
                        <div className="font-mono font-bold text-slate-900 break-all">
                          {backupResult.backup.fileName}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Dung lượng file:</span>
                        <div className="font-bold text-slate-900">
                          {formatBytes(backupResult.backup.sizeBytes)} ({backupResult.backup.totalRowsBackedUp.toLocaleString('vi-VN')} bản ghi)
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Thời gian tạo file:</span>
                        <div className="font-semibold text-slate-800">
                          {formatDateTime(backupResult.backup.createdAt)}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Mã kiểm tra SHA-256:</span>
                        <div className="font-mono text-[10px] text-slate-600 truncate" title={backupResult.backup.sha256}>
                          {backupResult.backup.sha256}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadSql}
                        disabled={isDownloadingSql}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-bold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-4 h-4" />
                        {isDownloadingSql ? 'Đang tải file SQL...' : 'TẢI FILE BACKUP SQL'}
                      </button>

                      {backupResult.backup.filesZipName && (
                        <button
                          type="button"
                          onClick={handleDownloadZip}
                          disabled={isDownloadingZip}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
                        >
                          <FileArchive className="w-4 h-4 text-amber-600" />
                          {isDownloadingZip
                            ? 'Đang tải ZIP...'
                            : `Tải thêm file đính kèm (${backupResult.backup.externalFilesCount} file - ${formatBytes(backupResult.backup.filesZipSizeBytes)})`}
                        </button>
                      )}

                      {hasDownloadedSql && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          Đã tải file SQL
                        </span>
                      )}
                    </div>
                  </div>

                  <label
                    className={`flex items-start gap-2.5 p-3.5 rounded-xl border cursor-pointer select-none ${
                      hasDownloadedSql
                        ? 'bg-red-50/70 border-red-200 text-red-950'
                        : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!hasDownloadedSql || isExecutingReset}
                      checked={confirmedSaved}
                      onChange={(e) => setConfirmedSaved(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-red-600"
                    />
                    <span className="font-semibold leading-relaxed">
                      Tôi xác nhận đã tải và lưu trữ file backup SQL. Tôi hiểu rằng thao tác tiếp theo sẽ xóa dữ liệu dự án và không thể hoàn tác.
                    </span>
                  </label>

                  <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={closeModal}
                      disabled={isExecutingReset}
                      className="px-4 py-2 rounded-lg font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      Hủy & Đóng
                    </button>
                    <button
                      type="button"
                      onClick={handleExecuteReset}
                      disabled={!hasDownloadedSql || !confirmedSaved || isExecutingReset}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-extrabold text-white bg-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                      {isExecutingReset ? 'Đang thực hiện Reset dữ liệu...' : 'THỰC HIỆN RESET DỮ LIỆU'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: Thành công */}
              {modalStep === 4 && resetSummary && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-50 border-2 border-emerald-300 text-emerald-950 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      Reset thành công!
                    </div>
                    <p className="font-semibold leading-relaxed">{resetSummary.message}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px] text-slate-700">
                    <div>
                      Tổng số bản ghi đã xóa: <strong className="font-mono">{resetSummary.totalRowsDeleted.toLocaleString('vi-VN')}</strong>
                    </div>
                    <div>
                      Số file upload/import đã dọn dẹp: <strong className="font-mono">{resetSummary.deletedFilesCount.toLocaleString('vi-VN')}</strong>
                    </div>
                    <div>
                      File backup SQL tương ứng: <strong className="font-mono">{resetSummary.backupSqlFile}</strong>
                    </div>
                    {resetSummary.cardModuleHealth && (
                      <div className="text-emerald-700 font-semibold pt-1">
                        Kiểm tra Module Quản lý & In thẻ nhân viên: {resetSummary.cardModuleHealth.cardTemplatesCount} mẫu thẻ và {resetSummary.cardModuleHealth.appSettingsCount} cấu hình in vẫn nguyên vẹn.
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-5 py-2.5 rounded-lg font-bold text-white bg-blue-700 hover:bg-blue-800 cursor-pointer"
                    >
                      Đóng & Hoàn tất
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
