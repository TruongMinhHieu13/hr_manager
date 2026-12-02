import React, { useEffect, useState } from 'react';
import {
  Shirt,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  Package,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { UniformDashboardData } from '../../uniformTypes';
import { ActiveTab } from '../../types';

interface UniformDashboardViewProps {
  onNavigateTab: (tab: ActiveTab) => void;
}

export const UniformDashboardView: React.FC<UniformDashboardViewProps> = ({ onNavigateTab }) => {
  const [data, setData] = useState<UniformDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await uniformApi.getDashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu tổng quan đồng phục');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
        Đang tải số liệu tổng quan đồng phục...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-rose-700 text-sm flex items-center justify-between">
        <span>{error}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-semibold hover:bg-rose-100 cursor-pointer"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const kpi = data?.kpi || {
    totalCampaigns: 0,
    activeCampaigns: 0,
    completedCampaigns: 0,
    totalPlanned: 0,
    totalIssued: 0,
    totalShortage: 0,
    eligibleEmployees: 0,
    receivedFullEmployees: 0,
    receivedPartialEmployees: 0,
    notReceivedEmployees: 0,
    completionRate: 0,
  };
  const charts = data?.charts || { byTime: [], byItem: [], byDept: [], bySize: [] };

  const maxItemQty = Math.max(1, ...charts.byItem.map((i) => i.plannedQty));
  const maxDeptQty = Math.max(1, ...charts.byDept.map((d) => d.plannedQty));
  const maxSizeQty = Math.max(1, ...charts.bySize.map((s) => s.plannedQty));
  const maxTimeQty = Math.max(1, ...charts.byTime.map((t) => t.issuedQty));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Shirt className="w-5 h-5 text-blue-700" />
            Tổng quan Quản lý Cấp phát Đồng phục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi tiến độ cấp phát, định mức và tình hình sử dụng đồng phục toàn doanh nghiệp
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('uniform_campaigns')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shadow-xs"
          >
            <Layers className="w-3.5 h-3.5" />
            Quản lý đợt cấp phát
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Cards - Nhân sự */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">NV thuộc diện cấp phát</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{kpi.eligibleEmployees.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Tổng số đợt: <span className="font-semibold text-slate-700">{kpi.totalCampaigns}</span> ({kpi.activeCampaigns} đang thực hiện)
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Đã nhận đủ đồng phục</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2">{kpi.receivedFullEmployees.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Đợt đã hoàn thành: <span className="font-semibold text-emerald-700">{kpi.completedCampaigns}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Nhận chưa đủ (Một phần)</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-2">{kpi.receivedPartialEmployees.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-1">Cần cấp tiếp phần còn thiếu</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Chưa nhận đồng phục</span>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-rose-600 mt-2">{kpi.notReceivedEmployees.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-1">Chưa phát sinh giao dịch nhận</div>
        </div>
      </div>

      {/* KPI Số lượng & Tiến độ hoàn thành */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-700" />
                Tổng hợp số lượng & Tỷ lệ hoàn thành
              </h3>
              <p className="text-xs text-slate-500">Tổng hợp trên các đợt cấp phát đang hoạt động & hoàn thành</p>
            </div>
            <span className="text-xl font-extrabold text-blue-700">{kpi.completionRate}%</span>
          </div>

          <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, kpi.completionRate)}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div className="text-[11px] text-slate-500">Số lượng dự kiến</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">{kpi.totalPlanned.toLocaleString()}</div>
            </div>
            <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-100">
              <div className="text-[11px] text-emerald-700">Đã cấp thực tế</div>
              <div className="text-lg font-bold text-emerald-700 mt-0.5">{kpi.totalIssued.toLocaleString()}</div>
            </div>
            <div className="p-3 bg-rose-50 rounded-lg border border-rose-100">
              <div className="text-[11px] text-rose-700">Số lượng còn thiếu</div>
              <div className="text-lg font-bold text-rose-700 mt-0.5">{kpi.totalShortage.toLocaleString()}</div>
            </div>
          </div>
        </div>

        {/* Tình hình cấp phát theo thời gian */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-blue-700" />
            Cấp phát theo thời gian (Tháng)
          </h3>
          {charts.byTime.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">Chưa có dữ liệu giao dịch cấp phát</div>
          ) : (
            <div className="space-y-2.5">
              {charts.byTime.map((t) => (
                <div key={t.month} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{t.month}</span>
                    <span className="font-semibold text-blue-700">
                      {t.issuedQty.toLocaleString()} SP ({t.txCount} lượt)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${Math.round((t.issuedQty / maxTimeQty) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts: Theo loại đồng phục, phòng ban, size */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Cấp phát theo loại đồng phục</h3>
          {charts.byItem.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">Chưa có dữ liệu phân bổ</div>
          ) : (
            <div className="space-y-3">
              {charts.byItem.map((item) => (
                <div key={item.itemName} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate pr-2">{item.itemName}</span>
                    <span className="text-slate-600 shrink-0">
                      <strong className="text-emerald-700">{item.issuedQty}</strong> / {item.plannedQty}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${Math.round((item.issuedQty / maxItemQty) * 100)}%` }}
                    />
                    <div
                      className="h-full bg-rose-300"
                      style={{ width: `${Math.round((item.shortageQty / maxItemQty) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Cấp phát theo phòng ban</h3>
          {charts.byDept.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">Chưa có dữ liệu phòng ban</div>
          ) : (
            <div className="space-y-3">
              {charts.byDept.map((d) => (
                <div key={d.department} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate pr-2">{d.department}</span>
                    <span className="text-slate-600 shrink-0">
                      <strong className="text-blue-700">{d.issuedQty}</strong> / {d.plannedQty}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${Math.round((d.issuedQty / maxDeptQty) * 100)}%` }}
                    />
                    <div
                      className="h-full bg-amber-300"
                      style={{ width: `${Math.round((d.shortageQty / maxDeptQty) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Cấp phát theo Size</h3>
          {charts.bySize.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">Chưa có dữ liệu size</div>
          ) : (
            <div className="space-y-2.5">
              {charts.bySize.map((s) => (
                <div key={s.sizeName} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">{s.sizeName}</span>
                    <span className="text-slate-600">
                      {s.issuedQty} / {s.plannedQty}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{ width: `${Math.round((s.plannedQty / maxSizeQty) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
