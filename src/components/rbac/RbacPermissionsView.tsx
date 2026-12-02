import React, { useEffect, useMemo, useState } from 'react';
import { ListChecks, RefreshCw, Search, ShieldAlert, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { RbacPermissionItem } from '../../rbacTypes';
import { useAuth } from '../../auth/AuthContext';

export const RbacPermissionsView: React.FC = () => {
  const { hasPermission } = useAuth();
  const canSync = hasPermission('rbac.permission.sync');

  const [permissions, setPermissions] = useState<RbacPermissionItem[]>([]);
  const [moduleLabels, setModuleLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'unassigned' | 'orphaned' | 'sensitive'>('all');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await rbacApi.getPermissions();
      setPermissions(res.permissions);
      setModuleLabels(res.moduleLabels || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh mục quyền.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setError('');
    try {
      const res = await rbacApi.syncPermissions();
      setNotice(`Đồng bộ thành công: ${res.permissionCount} quyền & ${res.menuCount} menu.`);
      setTimeout(() => setNotice(''), 4000);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đồng bộ quyền.');
    } finally {
      setSyncing(false);
    }
  };

  const filtered = useMemo(() => {
    return permissions.filter((p) => {
      if (moduleFilter && p.moduleCode !== moduleFilter) return false;
      if (stateFilter === 'unassigned' && !p.isUnassigned) return false;
      if (stateFilter === 'orphaned' && !p.isOrphaned) return false;
      if (stateFilter === 'sensitive' && !p.isSensitive) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.code.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [permissions, moduleFilter, stateFilter, search]);

  const unassignedCount = useMemo(() => permissions.filter((p) => p.isUnassigned).length, [permissions]);
  const orphanedCount = useMemo(() => permissions.filter((p) => p.isOrphaned).length, [permissions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-blue-700" />
            Danh Mục Quyền Hệ Thống &amp; Đồng Bộ Quyền
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng số <strong>{permissions.length}</strong> quyền &bull; {unassignedCount} quyền chưa gán nhóm &bull; {orphanedCount} quyền không còn trong source code
          </p>
        </div>
        {canSync && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleSync}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Đang đồng bộ...' : 'Đồng bộ danh mục quyền'}
          </button>
        )}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo Permission Code hoặc tên quyền..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả module</option>
          {Object.entries(moduleLabels).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value as 'all' | 'unassigned' | 'orphaned' | 'sensitive')}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="unassigned">Chưa gán nhóm nào ({unassignedCount})</option>
          <option value="orphaned">Không còn tương ứng ({orphanedCount})</option>
          <option value="sensitive">Dữ liệu nhạy cảm</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="px-4 py-3">Permission Code</th>
                <th className="px-4 py-3">Tên quyền</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Phân loại</th>
                <th className="px-4 py-3 text-center">Số nhóm đã gán</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Đang tải danh mục quyền...
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-700">{p.code}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{p.description}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{p.moduleName || p.moduleCode}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {p.isAdminOnly && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold inline-flex items-center gap-0.5">
                            <ShieldAlert className="w-3 h-3" />
                            ADMIN CHÍNH
                          </span>
                        )}
                        {p.isSensitive && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Nhạy cảm
                          </span>
                        )}
                        {p.isOrphaned && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            Lỗi thời
                          </span>
                        )}
                        {!p.isAdminOnly && !p.isSensitive && !p.isOrphaned && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">Tiêu chuẩn</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.isUnassigned ? 'bg-amber-100 text-amber-700' : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {p.assignedRoleCount ?? 0} nhóm
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
