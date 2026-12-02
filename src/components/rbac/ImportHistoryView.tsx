import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Search,
  Download,
  Eye,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  FileWarning,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { ImportHistoryDetailRow, ImportHistoryItem } from '../../rbacTypes';
import { useAuth } from '../../auth/AuthContext';

interface ImportHistoryViewProps {
  /** Nếu truyền fixedModuleCode, chỉ hiển thị lịch sử Import của module đó (dùng trong modal/tab từng module). */
  fixedModuleCode?: string;
  fixedModuleTitle?: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ImportHistoryView: React.FC<ImportHistoryViewProps> = ({
  fixedModuleCode,
  fixedModuleTitle,
}) => {
  const { hasPermission, isSuperAdmin } = useAuth();
  const canDownload = hasPermission('import_history.download');
  const canViewError = hasPermission('import_history.view_error');
  const canDeleteAdmin = isSuperAdmin && hasPermission('import.delete_admin');

  const [items, setItems] = useState<ImportHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [moduleCode, setModuleCode] = useState(fixedModuleCode || '');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Detail Modal
  const [detailItem, setDetailItem] = useState<ImportHistoryItem | null>(null);
  const [detailRows, setDetailRows] = useState<ImportHistoryDetailRow[]>([]);
  const [detailFilter, setDetailFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [detailLoading, setDetailLoading] = useState(false);

  // Delete Modal (ADMIN CHÍNH ONLY)
  const [deleteTarget, setDeleteTarget] = useState<ImportHistoryItem | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await rbacApi.getImportHistories({
        moduleCode: fixedModuleCode || moduleCode,
        status,
        search,
        fromDate,
        toDate,
        page: targetPage,
        limit: 15,
      });
      setItems(res.items);
      setTotalPages(res.pagination.totalPages);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải lịch sử Import.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(1);
  }, [fixedModuleCode, moduleCode, status, fromDate, toDate]);

  const openDetail = async (item: ImportHistoryItem, filter: 'all' | 'success' | 'failed' = 'all') => {
    setDetailItem(item);
    setDetailFilter(filter);
    setDetailLoading(true);
    try {
      const res = await rbacApi.getImportHistoryDetail(item.id, filter);
      setDetailItem(res.item);
      setDetailRows(res.details);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết lần Import.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadOriginal = async (item: ImportHistoryItem) => {
    try {
      await rbacApi.downloadImportFile(item.id, item.originalFileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải file gốc.');
    }
  };

  const handleDownloadError = async (item: ImportHistoryItem) => {
    try {
      await rbacApi.downloadImportErrorFile(item.id, item.originalFileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải file lỗi.');
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await rbacApi.deleteImportFileAdmin(deleteTarget.id, deleteReason);
      setNotice(`Đã xóa file gốc của mã Import ${deleteTarget.importCode}. Bản ghi lịch sử vẫn được bảo toàn.`);
      setTimeout(() => setNotice(''), 5000);
      setDeleteTarget(null);
      setDeleteReason('');
      await loadData(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa file Import.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            {fixedModuleTitle ? `Lịch Sử Import - ${fixedModuleTitle}` : 'Quản Lý Lịch Sử Import File Toàn Hệ Thống'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Lưu trữ file Import gốc bất biến (SHA-256) &bull; Tổng cộng <strong>{total}</strong> lần Import
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(page)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Làm mới
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{error}</div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData(1)}
            placeholder="Tìm tên file, mã Import, người Import..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        {!fixedModuleCode && (
          <select
            value={moduleCode}
            onChange={(e) => setModuleCode(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Tất cả module</option>
            <option value="employees">Quản lý nhân viên</option>
            <option value="contracts">Hợp đồng</option>
            <option value="resignation">Nhân viên nghỉ việc</option>
            <option value="uniforms">Quản lý đồng phục</option>
          </select>
        )}
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="success">Thành công</option>
          <option value="partial">Thành công một phần</option>
          <option value="failed">Thất bại</option>
          <option value="deleted">Đã xóa file</option>
        </select>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg"
          title="Từ ngày"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg"
          title="Đến ngày"
        />
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="px-3 py-3">STT</th>
                <th className="px-3 py-3">Mã Import</th>
                <th className="px-3 py-3">Tên file</th>
                <th className="px-3 py-3">Module</th>
                <th className="px-3 py-3">Người Import</th>
                <th className="px-3 py-3">Thời gian</th>
                <th className="px-3 py-3 text-center">Tổng / OK / Lỗi</th>
                <th className="px-3 py-3 text-center">Trạng thái</th>
                <th className="px-3 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Đang tải lịch sử Import...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Chưa có bản ghi lịch sử Import nào.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3 text-slate-500">{(page - 1) * 15 + idx + 1}</td>
                    <td className="px-3 py-3 font-mono font-semibold text-slate-700">{item.importCode}</td>
                    <td className="px-3 py-3 max-w-[220px]">
                      <div className="font-semibold text-slate-900 truncate" title={item.originalFileName}>
                        {item.originalFileName}
                      </div>
                      <div className="text-[10px] text-slate-400">{formatBytes(item.fileSize)}</div>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{item.moduleName || item.moduleCode}</td>
                    <td className="px-3 py-3 text-slate-700">{item.importedByName}</td>
                    <td className="px-3 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold">
                      <span className="text-slate-700">{item.totalRows}</span> /{' '}
                      <span className="text-emerald-700">{item.successRows}</span> /{' '}
                      <span className="text-rose-700">{item.failedRows}</span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {item.isDeleted ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                          Đã xóa file
                        </span>
                      ) : item.status === 'success' ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                          Thành công
                        </span>
                      ) : item.status === 'partial' ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">
                          Một phần
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                          Thất bại
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(item)}
                          title="Xem chi tiết"
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canDownload && !item.isDeleted && item.fileSize > 0 && (
                          <button
                            type="button"
                            onClick={() => handleDownloadOriginal(item)}
                            title="Tải file gốc"
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canViewError && !item.isDeleted && item.hasErrorFile && (
                          <button
                            type="button"
                            onClick={() => handleDownloadError(item)}
                            title="Tải file lỗi"
                            className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer"
                          >
                            <FileWarning className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDeleteAdmin && !item.isDeleted && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(item);
                              setDeleteReason('');
                            }}
                            title="Xóa file Import (Chỉ ADMIN CHÍNH)"
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Trang {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  const p = page - 1;
                  setPage(p);
                  void loadData(p);
                }}
                className="px-3 py-1 border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  const p = page + 1;
                  setPage(p);
                  void loadData(p);
                }}
                className="px-3 py-1 border border-slate-200 rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Chi tiết lần Import */}
      {detailItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Chi tiết Import: {detailItem.importCode}
                </h3>
                <p className="text-xs text-slate-500">{detailItem.originalFileName}</p>
              </div>
              <button type="button" onClick={() => setDetailItem(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div><span className="text-slate-500">Module:</span> <strong>{detailItem.moduleName}</strong></div>
                <div><span className="text-slate-500">Người thực hiện:</span> <strong>{detailItem.importedByName}</strong></div>
                <div><span className="text-slate-500">Dung lượng:</span> <strong>{formatBytes(detailItem.fileSize)}</strong></div>
                <div><span className="text-slate-500">Tổng dòng:</span> <strong>{detailItem.totalRows}</strong></div>
                <div><span className="text-slate-500">Thành công:</span> <strong className="text-emerald-700">{detailItem.successRows}</strong></div>
                <div><span className="text-slate-500">Thất bại:</span> <strong className="text-rose-700">{detailItem.failedRows}</strong></div>
                <div className="sm:col-span-3">
                  <span className="text-slate-500">SHA-256:</span>{' '}
                  <span className="font-mono text-[11px] break-all text-slate-700">{detailItem.fileHash}</span>
                </div>
                {detailItem.isDeleted && (
                  <div className="sm:col-span-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                    <strong>File gốc đã bị xóa</strong> bởi {detailItem.deletedByName} lúc{' '}
                    {detailItem.deletedAt ? new Date(detailItem.deletedAt).toLocaleString('vi-VN') : ''}. Lý do:{' '}
                    {detailItem.deletionReason}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(['all', 'success', 'failed'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => openDetail(detailItem, f)}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        detailFilter === f ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {f === 'all' ? 'Tất cả' : f === 'success' ? 'Thành công' : 'Thất bại'}
                    </button>
                  ))}
                </div>
                {canDownload && !detailItem.isDeleted && detailItem.fileSize > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDownloadOriginal(detailItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải file gốc
                  </button>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="px-3 py-2">Dòng</th>
                      <th className="px-3 py-2">Định danh bản ghi</th>
                      <th className="px-3 py-2">Trạng thái</th>
                      <th className="px-3 py-2">Chi tiết / Lỗi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailLoading ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          Đang tải chi tiết...
                        </td>
                      </tr>
                    ) : detailRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          Không có dữ liệu chi tiết từng dòng.
                        </td>
                      </tr>
                    ) : (
                      detailRows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-semibold">{row.recordIdentifier || '—'}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold ${
                                row.status === 'success' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {row.status === 'success' ? 'Thành công' : 'Thất bại'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{row.errorMessage || 'OK'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xóa file Import (CHỈ ADMIN CHÍNH) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmDelete} className="bg-white rounded-2xl border border-rose-200 w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-rose-700">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="text-base font-bold">Xác nhận xóa file Import gốc (ADMIN CHÍNH)</h3>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 space-y-1">
              <div><strong>Mã Import:</strong> {deleteTarget.importCode}</div>
              <div><strong>Tên file:</strong> {deleteTarget.originalFileName}</div>
              <div><strong>Module:</strong> {deleteTarget.moduleName}</div>
              <div className="pt-1 text-[11px] flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                File gốc sẽ bị xóa vĩnh viễn khỏi vùng lưu trữ. Bản ghi lịch sử và Audit Log vẫn được giữ lại.
              </div>
            </div>
            <div className="text-xs">
              <label className="block font-semibold text-slate-700 mb-1">Lý do xóa file (bắt buộc) *</label>
              <textarea
                rows={3}
                required
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Nhập lý do xóa file Import..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={deleting}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                {deleting ? 'Đang xóa...' : 'Xác nhận xóa file'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
