import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Briefcase,
  UserMinus,
  History,
  Plus,
  Search,
  Filter,
  Eye,
  Edit3,
  Trash2,
  Printer,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FileText,
  Calendar,
  Building2,
  User,
  ArrowRightLeft,
  Send,
  FileSpreadsheet,
  XCircle,
} from 'lucide-react';
import {
  ActiveTab,
  AppSettings,
  AppointmentDecision,
  DecisionType,
  Department,
  Division,
  Employee,
  ExpiredDispatchAlert,
  PositionHistoryItem,
  SubDepartment,
  UserRole,
} from '../types';
import { api } from '../api';
import { AppointmentFormModal } from './AppointmentFormModal';
import { AppointmentDetailModal, getMovementStatusBadge } from './AppointmentDetailModal';
import { NotificationModal } from './NotificationModal';

interface AppointmentManagementViewProps {
  activeSubMode: 'personnel_movements' | 'movement_histories' | 'appointments' | 'dismissals' | 'position_histories';
  employees: Employee[];
  divisions: Division[];
  departments: Department[];
  subDepartments: SubDepartment[];
  appSettings?: AppSettings | null;
  userRole?: UserRole;
  onNavigate: (tab: ActiveTab) => void;
  onRefreshWorkspace?: () => Promise<void> | void;
}

function formatVnDate(iso?: string) {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const MOVEMENT_BADGE: Record<
  DecisionType,
  { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }
> = {
  thuyen_chuyen: { label: 'Thuyên chuyển', cls: 'bg-indigo-100 text-indigo-800', icon: ArrowRightLeft },
  bo_nhiem: { label: 'Bổ nhiệm', cls: 'bg-blue-100 text-blue-800', icon: Briefcase },
  mien_nhiem: { label: 'Miễn nhiệm', cls: 'bg-rose-100 text-rose-800', icon: UserMinus },
  dieu_dong: { label: 'Điều động', cls: 'bg-amber-100 text-amber-800', icon: Send },
};

export const AppointmentManagementView: React.FC<AppointmentManagementViewProps> = ({
  activeSubMode,
  employees,
  divisions,
  departments,
  subDepartments,
  appSettings,
  userRole = 'admin',
  onNavigate,
  onRefreshWorkspace,
}) => {
  const isHistoryMode =
    activeSubMode === 'movement_histories' || activeSubMode === 'position_histories';

  const [decisions, setDecisions] = useState<AppointmentDecision[]>([]);
  const [expiredDispatches, setExpiredDispatches] = useState<ExpiredDispatchAlert[]>([]);
  const [histories, setHistories] = useState<PositionHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterDepartment, setFilterDepartment] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [selectedHistoryEmployeeId, setSelectedHistoryEmployeeId] = useState('');

  // Modals
  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    decisionType: DecisionType;
    initialDecision: AppointmentDecision | null;
  }>({
    isOpen: false,
    mode: 'create',
    decisionType: 'thuyen_chuyen',
    initialDecision: null,
  });

  const [detailDecision, setDetailDecision] = useState<AppointmentDecision | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const canCreateOrEdit = userRole === 'admin' || userRole === 'hr';
  const canDelete = userRole === 'admin';

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      if (isHistoryMode) {
        const list = await api.getPositionHistories({
          employeeId: selectedHistoryEmployeeId || undefined,
          search: searchText.trim() || undefined,
          movementType: filterType || undefined,
        });
        setHistories(list);
      } else {
        const data = await api.getAppointments({
          type: filterType || undefined,
          search: searchText.trim() || undefined,
          department: filterDepartment || undefined,
          branch: filterBranch.trim() || undefined,
          status: filterStatus || undefined,
          fromDate: filterFromDate || undefined,
          toDate: filterToDate || undefined,
        });
        setDecisions(data.decisions);
        setExpiredDispatches(data.expiredDispatches || []);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Không thể tải dữ liệu biến động nhân sự.');
    } finally {
      setLoading(false);
    }
  }, [
    isHistoryMode,
    searchText,
    filterType,
    filterDepartment,
    filterBranch,
    filterStatus,
    filterFromDate,
    filterToDate,
    selectedHistoryEmployeeId,
    showToast,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaved = async (message: string) => {
    setFormModalState((prev) => ({ ...prev, isOpen: false }));
    showToast('success', message);
    await loadData();
    if (onRefreshWorkspace) {
      await onRefreshWorkspace();
    }
  };

  const handleQuickApprove = async (dec: AppointmentDecision) => {
    try {
      const res = await api.approveAppointment(dec.id, dec.approverName || '', userRole);
      showToast('success', res.message);
      await loadData();
      if (onRefreshWorkspace) await onRefreshWorkspace();
    } catch (err: any) {
      showToast('error', err.message || 'Không thể phê duyệt.');
    }
  };

  const [cancelTarget, setCancelTarget] = useState<AppointmentDecision | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AppointmentDecision | null>(null);

  const handleQuickCancel = (dec: AppointmentDecision) => {
    setCancelReasonInput('');
    setCancelTarget(dec);
  };

  const confirmQuickCancel = async () => {
    if (!cancelTarget) return;
    const dec = cancelTarget;
    const reason = cancelReasonInput;
    setCancelTarget(null);
    try {
      const res = await api.cancelAppointment(dec.id, reason, userRole);
      showToast('success', res.message);
      await loadData();
    } catch (err: any) {
      showToast('error', err.message || 'Không thể hủy quyết định.');
    }
  };

  const handleDelete = (dec: AppointmentDecision) => {
    if (!canDelete) {
      showToast('error', 'Bạn không có quyền xóa biến động nhân sự.');
      return;
    }
    setDeleteTarget(dec);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const dec = deleteTarget;
    setDeleteTarget(null);
    try {
      await api.deleteAppointment(dec.id, userRole);
      showToast('success', 'Đã xóa biến động nhân sự.');
      await loadData();
      if (onRefreshWorkspace) {
        await onRefreshWorkspace();
      }
    } catch (err: any) {
      showToast('error', err.message || 'Không thể xóa biến động.');
    }
  };

  const handleExportExcel = () => {
    const rows = decisions.map((d, idx) => {
      const prevOrg = [d.previousDivisionName, d.previousDepartment, d.previousSubDepartment]
        .filter(Boolean)
        .join(' → ');
      const nextOrg = [
        d.divisionName || d.previousDivisionName,
        d.departmentName || d.previousDepartment,
        d.newSubDepartment || d.subDepartmentName || d.previousSubDepartment,
      ]
        .filter(Boolean)
        .join(' → ');

      return {
        STT: idx + 1,
        'Mã nhân viên': d.msnv,
        'Họ và tên': d.fullName,
        'Loại biến động': MOVEMENT_BADGE[d.decisionType]?.label || d.decisionType,
        'Chi nhánh trước': d.previousBranch || '',
        'Cơ cấu 3 cấp trước': prevOrg || '—',
        'Chức vụ trước': d.previousPosition || '—',
        'Công việc trước': d.previousJobTitle || '—',
        'Chi nhánh sau': d.newBranch || d.previousBranch || '',
        'Cơ cấu 3 cấp sau': nextOrg || '—',
        'Chức vụ sau': d.decisionType === 'mien_nhiem' ? 'Miễn nhiệm' : d.positionTitle || '—',
        'Công việc sau': d.jobTitle || '—',
        'Số quyết định': d.decisionNumber || '',
        'Ngày quyết định': formatVnDate(d.signDate),
        'Ngày hiệu lực': formatVnDate(d.effectiveDate),
        'Người phê duyệt': d.approverName || d.signerName || '',
        'Trạng thái': d.status,
        'Lý do': d.reason || '',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BienDongNhanSu');
    XLSX.writeFile(wb, `BienDongNhanSu_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handlePrintList = () => {
    const win = window.open('', '_blank', 'width=1100,height=800');
    if (!win) return;
    const rowsHtml = decisions
      .map((d, idx) => {
        const prevOrg = [d.previousDivisionName, d.previousDepartment, d.previousSubDepartment]
          .filter(Boolean)
          .join(' → ');
        const nextOrg = [
          d.divisionName || d.previousDivisionName,
          d.departmentName || d.previousDepartment,
          d.newSubDepartment || d.subDepartmentName || d.previousSubDepartment,
        ]
          .filter(Boolean)
          .join(' → ');
        return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${d.msnv}</td>
        <td><strong>${d.fullName}</strong></td>
        <td>${MOVEMENT_BADGE[d.decisionType]?.label || d.decisionType}</td>
        <td>${prevOrg || '—'}<br/><small>Chức vụ: ${d.previousPosition || '—'} | Công việc: ${d.previousJobTitle || '—'}</small></td>
        <td>${nextOrg || '—'}${d.newBranch ? ` (${d.newBranch})` : ''}<br/><small>Chức vụ: ${d.decisionType === 'mien_nhiem' ? 'Miễn nhiệm' : d.positionTitle || '—'} | Công việc: ${d.jobTitle || '—'}</small></td>
        <td>${formatVnDate(d.signDate)}</td>
        <td>${formatVnDate(d.effectiveDate)}</td>
        <td>${d.status}</td>
      </tr>`;
      })
      .join('');

    win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"/><title>Danh sách Biến động Nhân sự</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 12px; margin: 16px; }
  h2 { text-align: center; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; }
</style>
</head>
<body>
  <h2>DANH SÁCH BIẾN ĐỘNG NHÂN SỰ</h2>
  <table>
    <thead>
      <tr>
        <th>STT</th><th>Mã NV</th><th>Họ và tên</th><th>Loại biến động</th>
        <th>Trước thay đổi</th><th>Sau thay đổi</th><th>Ngày QĐ</th><th>Ngày hiệu lực</th><th>Trạng thái</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`);
    win.document.close();
  };

  const selectedHistoryEmployee = useMemo(
    () => employees.find((e) => e.id === selectedHistoryEmployeeId) || null,
    [employees, selectedHistoryEmployeeId]
  );

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-700'
              : 'bg-rose-600 text-white border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-blue-700" />
              <span>Quản lý Biến động Nhân sự</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Thuyên chuyển, Bổ nhiệm, Miễn nhiệm, Điều động — Quy trình phê duyệt & tự động cập nhật hồ sơ theo ngày hiệu lực
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreateOrEdit && (
              <button
                type="button"
                onClick={() =>
                  setFormModalState({
                    isOpen: true,
                    mode: 'create',
                    decisionType: (filterType as DecisionType) || 'thuyen_chuyen',
                    initialDecision: null,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm biến động nhân sự</span>
              </button>
            )}
            {!isHistoryMode && (
              <>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span className="hidden sm:inline">Xuất Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintList}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-blue-600" />
                  <span className="hidden sm:inline">In danh sách</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('personnel_movements')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              !isHistoryMode
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>Danh sách biến động nhân sự</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('movement_histories')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              isHistoryMode
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Lịch sử biến động (Timeline)</span>
          </button>
        </div>
      </div>

      {/* Cảnh báo Điều động hết hạn (không tự động hoàn trả) */}
      {!isHistoryMode && expiredDispatches.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3.5 text-xs text-orange-900 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">
              Cảnh báo: Có {expiredDispatches.length} nhân sự đã hết thời hạn điều động (hệ thống giữ nguyên hiện trạng chờ xử lý):
            </div>
            <div className="flex flex-wrap gap-2">
              {expiredDispatches.map((ex) => (
                <span key={ex.id} className="px-2 py-0.5 rounded-lg bg-white border border-orange-200 font-medium">
                  {ex.msnv} - {ex.fullName} (Hết hạn: {formatVnDate(ex.dispatchEndDate)})
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tên nhân viên, mã NV, số QĐ, chức vụ..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
          >
            <option value="">-- Tất cả loại biến động --</option>
            <option value="thuyen_chuyen">Thuyên chuyển</option>
            <option value="bo_nhiem">Bổ nhiệm</option>
            <option value="mien_nhiem">Miễn nhiệm</option>
            <option value="dieu_dong">Điều động</option>
          </select>

          {isHistoryMode ? (
            <div className="lg:col-span-2">
              <select
                value={selectedHistoryEmployeeId}
                onChange={(e) => setSelectedHistoryEmployeeId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- Chọn nhân viên xem dòng thời gian --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.msnv} - {emp.fullName} ({emp.congViec || emp.chucVu || 'Chưa có'})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <select
                value={filterDepartment}
                onChange={(e) => setFilterDepartment(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- Tất cả phòng ban --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={filterBranch}
                onChange={(e) => setFilterBranch(e.target.value)}
                placeholder="Lọc chi nhánh..."
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl"
              />

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              >
                <option value="">-- Tất cả trạng thái --</option>
                <option value="draft">Bản nháp</option>
                <option value="pending_approval">Chờ phê duyệt</option>
                <option value="approved">Đã phê duyệt</option>
                <option value="executed">Đã thực hiện</option>
                <option value="cancelled">Đã hủy</option>
              </select>
            </>
          )}
        </div>

        {!isHistoryMode && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Hiệu lực từ:</span>
            <input
              type="date"
              value={filterFromDate}
              onChange={(e) => setFilterFromDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <span className="text-[11px] font-semibold text-slate-500">đến:</span>
            <input
              type="date"
              value={filterToDate}
              onChange={(e) => setFilterToDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            {(searchText || filterType || filterDepartment || filterBranch || filterStatus || filterFromDate || filterToDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setFilterType('');
                  setFilterDepartment('');
                  setFilterBranch('');
                  setFilterStatus('');
                  setFilterFromDate('');
                  setFilterToDate('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" /> Xóa bộ lọc
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      {!isHistoryMode ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1100px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="py-3 px-3 text-center w-12">STT</th>
                  <th className="py-3 px-3">Mã NV</th>
                  <th className="py-3 px-3">Họ và tên</th>
                  <th className="py-3 px-3">Loại biến động</th>
                  <th className="py-3 px-3">Phòng ban / Vị trí trước</th>
                  <th className="py-3 px-3">Phòng ban / Vị trí sau</th>
                  <th className="py-3 px-3">Ngày quyết định</th>
                  <th className="py-3 px-3">Ngày hiệu lực</th>
                  <th className="py-3 px-3">Trạng thái</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-500">
                      Đang tải dữ liệu...
                    </td>
                  </tr>
                ) : decisions.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-500">
                      Chưa có dữ liệu biến động nhân sự nào.
                    </td>
                  </tr>
                ) : (
                  decisions.map((dec, idx) => {
                    const badge = MOVEMENT_BADGE[dec.decisionType] || MOVEMENT_BADGE.bo_nhiem;
                    const Icon = badge.icon;
                    return (
                      <tr key={dec.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3 text-center text-slate-500 font-medium">{idx + 1}</td>
                        <td className="py-3 px-3 font-semibold text-blue-700">{dec.msnv}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900">{dec.fullName}</div>
                          {dec.decisionNumber && (
                            <div className="text-[11px] text-slate-500">Số QĐ: {dec.decisionNumber}</div>
                          )}
                          {dec.attachmentName && (
                            <a
                              href={api.getAppointmentAttachmentUrl(dec.id, false)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline mt-0.5"
                            >
                              <FileText className="w-3 h-3" /> File QĐ
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>
                            <Icon className="w-3 h-3" /> {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          <div className="font-medium text-slate-800">
                            {[dec.previousDivisionName, dec.previousDepartment, dec.previousSubDepartment]
                              .filter(Boolean)
                              .join(' → ') || '—'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            CV: {dec.previousPosition || '—'}
                            {dec.previousJobTitle ? ` • Việc: ${dec.previousJobTitle}` : ''}
                            {dec.previousBranch ? ` • ${dec.previousBranch}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">
                            {[
                              dec.divisionName || dec.previousDivisionName,
                              dec.departmentName || dec.previousDepartment,
                              dec.newSubDepartment || dec.subDepartmentName || dec.previousSubDepartment,
                            ]
                              .filter(Boolean)
                              .join(' → ') || '—'}
                          </div>
                          <div className="text-[11px] text-blue-700 font-semibold">
                            {dec.decisionType === 'mien_nhiem'
                              ? `Đã miễn nhiệm${dec.jobTitle ? ` • Việc mới: ${dec.jobTitle}` : ''}`
                              : `CV: ${dec.positionTitle || dec.previousPosition || '—'}${dec.jobTitle ? ` • Việc: ${dec.jobTitle}` : ''}`}
                            {dec.newBranch ? ` • ${dec.newBranch}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{formatVnDate(dec.signDate)}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800">
                          {formatVnDate(dec.effectiveDate)}
                          {dec.isDispatchExpired && (
                            <div className="text-[10px] text-orange-700 font-bold">Hết hạn ĐĐ</div>
                          )}
                        </td>
                        <td className="py-3 px-3">{getMovementStatusBadge(dec.status)}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailDecision(dec)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                              title="Xem chi tiết, In & Xuất Word"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canCreateOrEdit && (dec.status === 'draft' || dec.status === 'pending_approval') && (
                              <button
                                type="button"
                                onClick={() => handleQuickApprove(dec)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                title="Phê duyệt nhanh"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            {canCreateOrEdit && ['draft', 'pending_approval', 'approved'].includes(dec.status) && (
                              <button
                                type="button"
                                onClick={() => handleQuickCancel(dec)}
                                className="p-1.5 rounded-lg text-orange-600 hover:bg-orange-50 cursor-pointer"
                                title="Hủy quyết định"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHistoryEmployeeId(dec.employeeId);
                                onNavigate('movement_histories');
                              }}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                              title="Xem dòng thời gian biến động"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {canCreateOrEdit && dec.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormModalState({
                                    isOpen: true,
                                    mode: 'edit',
                                    decisionType: dec.decisionType,
                                    initialDecision: dec,
                                  })
                                }
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                                title="Chỉnh sửa"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(dec)}
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                                title="Xóa"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Dòng thời gian (Timeline) lịch sử biến động nhân sự */
        <div className="space-y-4">
          {selectedHistoryEmployee && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    {selectedHistoryEmployee.fullName} ({selectedHistoryEmployee.msnv})
                  </div>
                  <div className="text-slate-600">
                    Chi nhánh: <strong>{selectedHistoryEmployee.donVi || 'Chưa có'}</strong> • Phòng ban:{' '}
                    <strong>{selectedHistoryEmployee.department || 'Chưa có'}</strong> • Vị trí hiện tại:{' '}
                    <strong className="text-blue-700">
                      {selectedHistoryEmployee.congViec || selectedHistoryEmployee.chucVu || 'Chưa có'}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">Đang tải dòng thời gian biến động...</div>
            ) : histories.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Chưa có dữ liệu lịch sử biến động nhân sự.
              </div>
            ) : (
              <div className="relative pl-6 border-l-2 border-blue-200 space-y-5">
                {histories.map((h) => {
                  const mType = (h.movementType || 'bo_nhiem') as DecisionType;
                  const badge = MOVEMENT_BADGE[mType] || MOVEMENT_BADGE.bo_nhiem;
                  const Icon = badge.icon;
                  return (
                    <div key={h.id} className="relative bg-slate-50/70 border border-slate-200 rounded-2xl p-4">
                      <div className="absolute -left-[33px] top-4 w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-xs" />

                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                            <Calendar className="w-3.5 h-3.5 text-blue-600" />
                            {formatVnDate(h.startDate)}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>
                            <Icon className="w-3 h-3" /> {badge.label}
                          </span>
                          {!selectedHistoryEmployeeId && (
                            <span className="text-xs font-bold text-slate-900">
                              {h.msnv} - {h.fullName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {h.isCurrent && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              Đang áp dụng hiện tại
                            </span>
                          )}
                          {getMovementStatusBadge(h.decisionStatus || 'executed')}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                          <div className="text-[11px] font-bold text-slate-500 uppercase">Cơ cấu 3 cấp & Chi nhánh</div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-slate-600">
                              {[h.previousDivisionName, h.previousDepartment].filter(Boolean).join(' → ') || '—'}
                              {h.previousBranch ? ` (${h.previousBranch})` : ''}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-slate-900">
                              {[h.divisionName, h.departmentName, h.subDepartmentName].filter(Boolean).join(' → ') || '—'}
                              {h.newBranch ? ` (${h.newBranch})` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                          <div className="text-[11px] font-bold text-slate-500 uppercase">Chức vụ & Công việc</div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-500 line-through">
                              {h.previousPosition || 'Chưa có'}
                              {h.previousJobTitle ? ` (${h.previousJobTitle})` : ''}
                            </span>
                            <span className="text-slate-400">→</span>
                            <span className="font-bold text-blue-700">
                              {mType === 'mien_nhiem'
                                ? `${h.positionTitle} (Đã miễn nhiệm)`
                                : `${h.positionTitle || '—'}${h.jobTitle ? ` • Việc: ${h.jobTitle}` : ''}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <div>
                          {h.decisionNumber && (
                            <span className="mr-3">
                              Số QĐ: <strong className="text-slate-800">{h.decisionNumber}</strong>
                            </span>
                          )}
                          {h.reason && (
                            <span className="mr-3">
                              Nội dung/Lý do: <strong className="text-slate-800">{h.reason}</strong>
                            </span>
                          )}
                          {h.dispatchEndDate && (
                            <span>
                              Kết thúc ĐĐ: <strong className="text-amber-700">{formatVnDate(h.dispatchEndDate)}</strong>
                            </span>
                          )}
                        </div>
                        {h.approverName && (
                          <div>
                            Người phê duyệt: <strong className="text-slate-800">{h.approverName}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <AppointmentFormModal
        isOpen={formModalState.isOpen}
        mode={formModalState.mode}
        initialDecisionType={formModalState.decisionType}
        initialDecision={formModalState.initialDecision}
        employees={employees}
        divisions={divisions}
        departments={departments}
        subDepartments={subDepartments}
        userRole={userRole}
        onClose={() => setFormModalState((prev) => ({ ...prev, isOpen: false }))}
        onSaved={handleSaved}
      />

      <AppointmentDetailModal
        decision={detailDecision}
        appSettings={appSettings}
        userRole={userRole}
        onClose={() => setDetailDecision(null)}
        onActionSuccess={handleSaved}
      />

      <NotificationModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        type="warning"
        title="Xác nhận hủy quyết định"
        message={cancelTarget ? `Nhập lý do hủy quyết định của ${cancelTarget.fullName} (nếu có):` : ''}
        inputLabel="Lý do hủy"
        inputPlaceholder="Nhập lý do hủy quyết định..."
        inputValue={cancelReasonInput}
        onInputChange={setCancelReasonInput}
        confirmText="Xác nhận hủy QĐ"
        cancelText="Đóng"
        onConfirm={confirmQuickCancel}
      />

      <NotificationModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        type="error"
        title="Xác nhận xóa biến động nhân sự"
        message={
          deleteTarget
            ? `Bạn có chắc chắn muốn xóa biến động "${MOVEMENT_BADGE[deleteTarget.decisionType]?.label}" của ${deleteTarget.fullName}? Hệ thống sẽ tự động đồng bộ lại hồ sơ nhân sự.`
            : ''
        }
        confirmText="Xóa biến động"
        cancelText="Hủy bỏ"
        onConfirm={confirmDelete}
      />
    </div>
  );
};
