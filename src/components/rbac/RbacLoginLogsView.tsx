import React, { useEffect, useState } from 'react';
import { History, Search, RefreshCw } from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { LoginLogItem } from '../../rbacTypes';

export const RbacLoginLogsView: React.FC = () => {
  const [items, setItems] = useState<LoginLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadData = async (p = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await rbacApi.getLoginLogs({ search, status, fromDate, toDate, page: p, limit: 25 });
      setItems(res.items);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải lịch sử đăng nhập.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(1);
  }, [status, fromDate, toDate]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-700" />
            Lịch Sử Đăng Nhập Hệ Thống
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi thời gian đăng nhập, đăng xuất, IP, trình duyệt và các lần đăng nhập thất bại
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
            placeholder="Tìm theo tên đăng nhập hoặc IP..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">Tất cả trạng thái</option>
          <option value="success">Đăng nhập thành công</option>
          <option value="failed">Đăng nhập thất bại</option>
          <option value="locked">Tài khoản bị khóa</option>
          <option value="logout">Đăng xuất</option>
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
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3">Thiết bị / Trình duyệt</th>
                <th className="px-4 py-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">Đang tải lịch sử...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">Chưa có dữ liệu.</td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{new Date(item.createdAt).toLocaleString('vi-VN')}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{item.username}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.status === 'success'
                            ? 'bg-emerald-100 text-emerald-700'
                            : item.status === 'logout'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {item.status === 'success'
                          ? 'Thành công'
                          : item.status === 'logout'
                          ? 'Đăng xuất'
                          : item.status === 'locked'
                          ? 'Bị khóa'
                          : 'Thất bại'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">{item.ipAddress || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate" title={item.userAgent}>
                      {item.userAgent || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{item.failureReason || '—'}</td>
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
    </div>
  );
};
