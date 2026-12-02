import React, { useEffect, useState } from 'react';
import { Activity, Search, RefreshCw, Eye, X } from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { AuditLogItem } from '../../rbacTypes';

export const RbacAuditLogsView: React.FC = () => {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [moduleCode, setModuleCode] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<AuditLogItem | null>(null);

  const loadData = async (p = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await rbacApi.getAuditLogs({ search, moduleCode, fromDate, toDate, page: p, limit: 25 });
      setItems(res.items);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải nhật ký hoạt động.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(1);
  }, [moduleCode, fromDate, toDate]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-700" />
            Nhật Ký Hoạt Động Hệ Thống (Audit Log)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ghi nhận bất biến các thao tác quản trị phân quyền, tài khoản, Import và xóa file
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

      {error && <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData(1)}
            placeholder="Tìm theo tài khoản, mô tả..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={moduleCode}
          onChange={(e) => setModuleCode(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả module</option>
          <option value="auth">Xác thực (Auth)</option>
          <option value="rbac">Quản trị phân quyền</option>
          <option value="import_history">Lịch sử Import</option>
          <option value="employees">Nhân viên</option>
          <option value="contracts">Hợp đồng</option>
          <option value="resignation">Nghỉ việc</option>
          <option value="uniforms">Đồng phục</option>
        </select>
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Người thực hiện</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Hành động</th>
                <th className="px-4 py-3">Mô tả</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3 text-right">Dữ liệu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Đang tải nhật ký...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Chưa có nhật ký nào.</td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{new Date(item.createdAt).toLocaleString('vi-VN')}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-800">{item.fullName || item.username}</div>
                      <div className="text-[10px] font-mono text-slate-400">@{item.username}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{item.moduleCode}</td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                        {item.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 max-w-md">{item.description}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{item.ipAddress || '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      {(Boolean(item.oldData) || Boolean(item.newData)) && (
                        <button
                          type="button"
                          onClick={() => setSelected(item)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span>Trang {page} / {totalPages}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => { setPage(page - 1); void loadData(page - 1); }} className="px-3 py-1 border rounded-lg disabled:opacity-40 cursor-pointer">Trước</button>
              <button type="button" disabled={page >= totalPages} onClick={() => { setPage(page + 1); void loadData(page + 1); }} className="px-3 py-1 border rounded-lg disabled:opacity-40 cursor-pointer">Sau</button>
            </div>
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Chi tiết thay đổi ({selected.action})</h3>
              <button type="button" onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-bold text-slate-700 mb-1">Dữ liệu trước khi thay đổi</div>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded-xl overflow-x-auto text-[11px]">
                  {selected.oldData ? JSON.stringify(selected.oldData, null, 2) : 'Không có'}
                </pre>
              </div>
              <div>
                <div className="font-bold text-slate-700 mb-1">Dữ liệu sau khi thay đổi</div>
                <pre className="p-3 bg-blue-50/40 border border-blue-200 rounded-xl overflow-x-auto text-[11px]">
                  {selected.newData ? JSON.stringify(selected.newData, null, 2) : 'Không có'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
