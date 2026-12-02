import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Lock,
  KeyRound,
  FileSpreadsheet,
  AlertTriangle,
  Activity,
  UserX,
  RefreshCw,
} from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { RbacDashboardData } from '../../rbacTypes';
import { ActiveTab } from '../../types';

interface RbacDashboardViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export const RbacDashboardView: React.FC<RbacDashboardViewProps> = ({ onNavigate }) => {
  const [data, setData] = useState<RbacDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await rbacApi.getDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải Dashboard phân quyền.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Đang tải dữ liệu tổng quan phân quyền...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-700 flex items-center justify-between">
        <span>{error || 'Không có dữ liệu'}</span>
        <button
          type="button"
          onClick={loadData}
          className="px-3 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-semibold hover:bg-rose-100 cursor-pointer"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const statCards = [
    {
      label: 'Tổng số tài khoản',
      value: data.users.total,
      sub: `${data.users.active} đang hoạt động • ${data.users.superAdmins} ADMIN CHÍNH`,
      icon: Users,
      color: 'bg-blue-50 text-blue-700 border-blue-200',
      tab: 'rbac_users' as ActiveTab,
    },
    {
      label: 'Tài khoản bị khóa',
      value: data.users.locked,
      sub: `${data.unassignedUsersCount} tài khoản chưa gán nhóm quyền`,
      icon: Lock,
      color: data.users.locked > 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-700 border-slate-200',
      tab: 'rbac_users' as ActiveTab,
    },
    {
      label: 'Nhóm quyền & Quyền',
      value: data.roles.total,
      sub: `${data.roles.active} nhóm hoạt động • ${data.permissions.total} quyền chức năng`,
      icon: KeyRound,
      color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      tab: 'rbac_roles' as ActiveTab,
    },
    {
      label: 'Lịch sử Import file',
      value: data.imports.total,
      sub: `${data.imports.last7Days} lần trong 7 ngày • ${data.imports.failed} thất bại`,
      icon: FileSpreadsheet,
      color: data.imports.failed > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
      tab: 'rbac_import_history' as ActiveTab,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            Dashboard Quản Trị Phân Quyền &amp; Kiểm Soát Hệ Thống
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng quan tài khoản, nhóm quyền RBAC, lịch sử Import file và nhật ký hoạt động trên VietSun HRM
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Làm mới
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 hover:shadow-sm transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{card.label}</span>
                <span className={`p-2 rounded-lg border ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">{card.value}</div>
              <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {data.unassignedUsersCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <UserX className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Có <strong>{data.unassignedUsersCount}</strong> tài khoản chưa được gán nhóm quyền nào (mặc định bị từ chối truy cập mọi module).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rbac_users')}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
          >
            Kiểm tra tài khoản
          </button>
        </div>
      )}

      {/* Recent Imports & Recent Audits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Lần Import gần đây
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('rbac_import_history')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Xem tất cả
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentImports.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Chưa có lịch sử Import nào.</div>
            ) : (
              data.recentImports.map((imp) => (
                <div key={imp.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{imp.originalFileName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {imp.importCode} &bull; {imp.moduleName} &bull; {imp.importedByName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        imp.isDeleted
                          ? 'bg-slate-100 text-slate-600'
                          : imp.status === 'success'
                          ? 'bg-emerald-100 text-emerald-700'
                          : imp.status === 'partial'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {imp.isDeleted
                        ? 'Đã xóa file'
                        : imp.status === 'success'
                        ? 'Thành công'
                        : imp.status === 'partial'
                        ? 'Một phần'
                        : 'Thất bại'}
                    </span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {imp.successRows}/{imp.totalRows} dòng
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              Hoạt động quản trị gần đây
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('rbac_audit_logs')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Xem nhật ký
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recentAudits.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Chưa có nhật ký hoạt động nào.</div>
            ) : (
              data.recentAudits.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {log.fullName || log.username}{' '}
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                        {log.action}
                      </span>
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(log.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{log.description}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
