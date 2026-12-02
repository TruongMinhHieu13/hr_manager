import React, { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  Search,
  Filter,
  PhoneCall,
  CheckCircle2,
  Eye,
  Edit3,
  FileText,
  Calendar,
  UserCheck,
  Trash2,
  BellRing,
  AlertTriangle,
  Clock,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  Department,
  Division,
  Employee,
  OnboardingCandidate,
  OnboardingDocumentType,
  OnboardingSummary,
  ONBOARDING_STATUSES,
  SubDepartment,
  TrainingPlan,
  UserRole,
} from '../types';
import { OnboardingFormModal } from './OnboardingFormModal';
import { OnboardingCallModal } from './OnboardingCallModal';
import { OnboardingDetailModal } from './OnboardingDetailModal';
import { OnboardingConvertModal } from './OnboardingConvertModal';
import { NotificationModal } from './NotificationModal';

interface OnboardingViewProps {
  divisions: Division[];
  departments: Department[];
  subDepartments: SubDepartment[];
  onEmployeeConverted?: (employee: Employee) => void;
  onSummaryChange?: (summary: OnboardingSummary) => void;
  userRole?: UserRole;
}

function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateVN(iso?: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Mới tiếp nhận':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'Chờ biên chế':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Đang liên hệ':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'Chờ phản hồi ứng viên':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    case 'Chờ bổ sung hồ sơ':
      return 'bg-orange-100 text-orange-800 border-orange-200';
    case 'Đủ điều kiện nhận việc':
      return 'bg-teal-100 text-teal-800 border-teal-200';
    case 'Đã nhận việc':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Không còn nhu cầu':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    case 'Không phù hợp':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  divisions,
  departments,
  subDepartments,
  onEmployeeConverted,
  onSummaryChange,
  userRole = 'admin',
}) => {
  const [candidates, setCandidates] = useState<OnboardingCandidate[]>([]);
  const [documentTypes, setDocumentTypes] = useState<OnboardingDocumentType[]>([]);
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [summary, setSummary] = useState<OnboardingSummary>({
    totalCount: 0,
    waitingCount: 0,
    convertedCount: 0,
    dueTodayCount: 0,
    overdueCount: 0,
    missingDocsCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState('');
  const [viTriFilter, setViTriFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState('');

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCandidate, setEditingCandidate] = useState<OnboardingCandidate | null>(null);
  const [callCandidate, setCallCandidate] = useState<OnboardingCandidate | null>(null);
  const [detailCandidateId, setDetailCandidateId] = useState<string | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'profile' | 'documents' | 'calls' | 'history'>('profile');
  const [convertCandidate, setConvertCandidate] = useState<OnboardingCandidate | null>(null);
  const [scheduleCandidate, setScheduleCandidate] = useState<OnboardingCandidate | null>(null);
  const [scheduleDateInput, setScheduleDateInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<OnboardingCandidate | null>(null);

  const canManage = userRole === 'admin' || userRole === 'hr';
  const todayISO = getTodayISO();

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, docTypesRes, plansRes] = await Promise.all([
        api.getOnboardingCandidates({
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          docStatus: docStatusFilter || undefined,
          viTri: viTriFilter.trim() || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          scheduleFilter: scheduleFilter || undefined,
        }),
        documentTypes.length === 0 ? api.getOnboardingDocumentTypes() : Promise.resolve(documentTypes),
        api.getTrainingPlans().catch(() => ({ plans: [] as TrainingPlan[] })),
      ]);
      setCandidates(listRes.candidates);
      setSummary(listRes.summary);
      setTrainingPlans(plansRes.plans || []);
      onSummaryChange?.(listRes.summary);
      if (documentTypes.length === 0) {
        setDocumentTypes(docTypesRes);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi tải danh sách chờ hội nhập');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, docStatusFilter, viTriFilter, fromDate, toDate, scheduleFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchData();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchData]);

  const handleDelete = (c: OnboardingCandidate) => {
    if (!canManage) return;
    setDeleteTarget(c);
  };

  const confirmDeleteCandidate = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await api.deleteOnboardingCandidate(target.id, userRole);
      showToast('success', `Đã xóa hồ sơ của ${target.fullName}.`);
      fetchData();
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể xóa hồ sơ.');
    }
  };

  const handleSaveQuickSchedule = async (dateVal: string | null) => {
    if (!scheduleCandidate) return;
    try {
      await api.updateOnboardingSchedule(
        scheduleCandidate.id,
        dateVal,
        userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        userRole
      );
      showToast('success', `Đã cập nhật lịch liên hệ cho ${scheduleCandidate.fullName}.`);
      setScheduleCandidate(null);
      fetchData();
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi cập nhật lịch liên hệ.');
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setDocStatusFilter('');
    setViTriFilter('');
    setFromDate('');
    setToDate('');
    setScheduleFilter('');
  };

  const hasActiveFilters = Boolean(
    search || statusFilter || docStatusFilter || viTriFilter || fromDate || toDate || scheduleFilter
  );

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-700'
              : 'bg-rose-600 text-white border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
            DANH SÁCH CHỜ HỘI NHẬP
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý hồ sơ ứng viên chờ biên chế, theo dõi giấy tờ, lịch sử gọi điện & tiếp nhận chính thức
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchData}
            className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingCandidate(null);
                setIsFormOpen(true);
              }}
              className="px-4 py-2 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Tiếp nhận hồ sơ mới
            </button>
          )}
        </div>
      </div>

      {/* Alert Banner for Due / Overdue Calls */}
      {(summary.dueTodayCount > 0 || summary.overdueCount > 0) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                Nhắc lịch liên hệ ứng viên
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Có <strong>{summary.dueTodayCount}</strong> hồ sơ đến hạn gọi hôm nay và{' '}
                <strong className="text-rose-700">{summary.overdueCount}</strong> hồ sơ đã quá hạn gọi lại.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setScheduleFilter((prev) => (prev === 'due_or_overdue' ? '' : 'due_or_overdue'))
              }
              className={`px-3.5 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
                scheduleFilter === 'due_or_overdue'
                  ? 'bg-amber-700 text-white'
                  : 'bg-white border border-amber-400 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {scheduleFilter === 'due_or_overdue'
                ? 'Đang lọc: Cần gọi ngay'
                : 'Xem danh sách cần gọi ngay'}
            </button>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => setScheduleFilter('')}
          className="bg-white rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:border-blue-300 transition-colors"
        >
          <span className="text-[11px] font-semibold text-slate-500">Đang chờ hội nhập</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.waitingCount}</div>
        </div>
        <div
          onClick={() => setScheduleFilter('due_today')}
          className="bg-white rounded-xl border border-amber-200 p-3.5 cursor-pointer hover:border-amber-400 transition-colors"
        >
          <span className="text-[11px] font-semibold text-amber-700">Đến hạn gọi hôm nay</span>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">{summary.dueTodayCount}</div>
        </div>
        <div
          onClick={() => setScheduleFilter('overdue')}
          className="bg-white rounded-xl border border-rose-200 p-3.5 cursor-pointer hover:border-rose-400 transition-colors"
        >
          <span className="text-[11px] font-semibold text-rose-700">Quá hạn liên hệ</span>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{summary.overdueCount}</div>
        </div>
        <div
          onClick={() => setDocStatusFilter((p) => (p === 'Chưa đủ hồ sơ' ? '' : 'Chưa đủ hồ sơ'))}
          className="bg-white rounded-xl border border-orange-200 p-3.5 cursor-pointer hover:border-orange-400 transition-colors"
        >
          <span className="text-[11px] font-semibold text-orange-700">Thiếu giấy tờ</span>
          <div className="text-2xl font-extrabold text-orange-600 mt-1">{summary.missingDocsCount}</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm họ tên, CCCD, SĐT..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <input
            type="text"
            value={viTriFilter}
            onChange={(e) => setViTriFilter(e.target.value)}
            placeholder="Lọc vị trí mong muốn..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <select
            value={docStatusFilter}
            onChange={(e) => setDocStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">-- Tất cả tình trạng hồ sơ --</option>
            <option value="Đã đủ hồ sơ">Đã đủ hồ sơ</option>
            <option value="Chưa đủ hồ sơ">Chưa đủ hồ sơ</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">-- Tất cả trạng thái đang chờ --</option>
            {ONBOARDING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Lịch liên hệ:</span>
            <select
              value={scheduleFilter}
              onChange={(e) => setScheduleFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Tất cả</option>
              <option value="due_or_overdue">Cần gọi (Hôm nay + Quá hạn)</option>
              <option value="due_today">Đến hạn hôm nay</option>
              <option value="overdue">Quá hạn gọi</option>
              <option value="upcoming">Sắp tới</option>
              <option value="unscheduled">Chưa đặt lịch</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Ngày tiếp nhận từ:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <span>đến:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[11px]">
              <tr>
                <th className="px-3 py-3 text-center w-12">STT</th>
                <th className="px-3 py-3">Họ tên</th>
                <th className="px-3 py-3">CCCD</th>
                <th className="px-3 py-3">Số điện thoại</th>
                <th className="px-3 py-3">Vị trí mong muốn</th>
                <th className="px-3 py-3">Hồ sơ</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="px-3 py-3">Lịch liên hệ</th>
                <th className="px-3 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && candidates.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    Đang tải danh sách chờ hội nhập...
                  </td>
                </tr>
              ) : candidates.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    Không có hồ sơ ứng viên nào phù hợp.
                  </td>
                </tr>
              ) : (
                candidates.map((c, idx) => {
                  const isConverted = Boolean(c.convertedEmployeeId || c.status === 'Đã nhận việc');
                  const isOverdue = Boolean(
                    c.nextContactDate &&
                      c.nextContactDate < todayISO &&
                      !['Đã nhận việc', 'Không còn nhu cầu', 'Không phù hợp'].includes(c.status)
                  );
                  const isDueToday = Boolean(
                    c.nextContactDate &&
                      c.nextContactDate === todayISO &&
                      !['Đã nhận việc', 'Không còn nhu cầu', 'Không phù hợp'].includes(c.status)
                  );

                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isOverdue ? 'bg-rose-50/30' : isDueToday ? 'bg-amber-50/30' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailInitialTab('profile');
                            setDetailCandidateId(c.id);
                          }}
                          className="font-bold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                        >
                          {c.fullName}
                        </button>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>Nhận: {formatDateVN(c.receivedDate)}</span>
                          {c.convertedMsnv && (
                            <span className="font-mono font-bold text-emerald-700">
                              • MSNV: {c.convertedMsnv}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {c.cccd}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-700 whitespace-nowrap">
                        {c.soDienThoai || '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <div>{c.viTriMongMuon || <span className="text-slate-400 italic">Chưa ghi nhận</span>}</div>
                        {c.trainingPlanName && (
                          <div className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded mt-1 inline-block">
                            KHHN: {c.trainingPlanName}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailInitialTab('documents');
                            setDetailCandidateId(c.id);
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            c.docStatus === 'Đã đủ hồ sơ'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                          title={
                            c.missingDocs && c.missingDocs.length > 0
                              ? `Còn thiếu: ${c.missingDocs.join(', ')}`
                              : 'Xem chi tiết giấy tờ'
                          }
                        >
                          {c.docStatus}
                          {typeof c.submittedCount === 'number' &&
                            typeof c.totalDocsCount === 'number' &&
                            c.totalDocsCount > 0 && (
                              <span className="ml-1 opacity-75">
                                ({c.submittedCount}/{c.totalDocsCount})
                              </span>
                            )}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${getStatusBadgeClass(
                            c.status
                          )}`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="space-y-1">
                          {c.nextContactDate ? (
                            <div
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                isOverdue
                                  ? 'bg-rose-100 text-rose-800'
                                  : isDueToday
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-blue-50 text-blue-800'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              {formatDateVN(c.nextContactDate)}
                              {isOverdue && ' (Quá hạn)'}
                              {isDueToday && ' (Hôm nay)'}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Chưa đặt lịch</span>
                          )}
                          <div className="text-[11px] text-slate-500">
                            {c.callCount && c.callCount > 0 ? (
                              <span className="text-emerald-700 font-medium">
                                Đã gọi {c.callCount} lần
                              </span>
                            ) : (
                              <span>Chưa gọi</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {canManage && !isConverted && (
                            <button
                              type="button"
                              onClick={() => setCallCandidate(c)}
                              className="px-2.5 py-1.5 text-[11px] font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1 cursor-pointer shadow-xs"
                              title="CHECK xác nhận đã gọi & ghi kết quả"
                            >
                              <PhoneCall className="w-3 h-3" />
                              CHECK
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setDetailInitialTab('profile');
                              setDetailCandidateId(c.id);
                            }}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                            title="Xem chi tiết hồ sơ"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canManage && !isConverted && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCandidate(c);
                                  setIsFormOpen(true);
                                }}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                title="Chỉnh sửa thông tin"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDetailInitialTab('documents');
                                  setDetailCandidateId(c.id);
                                }}
                                className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                                title="Bổ sung giấy tờ"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setScheduleCandidate(c);
                                  setScheduleDateInput(c.nextContactDate || addDaysISO(7));
                                }}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                                title="Đặt lịch liên hệ tiếp theo"
                              >
                                <Calendar className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConvertCandidate(c)}
                                className="px-2.5 py-1.5 text-[11px] font-bold bg-blue-700 text-white rounded-lg hover:bg-blue-800 flex items-center gap-1 cursor-pointer shadow-xs"
                                title="Tiếp nhận nhân sự chính thức"
                              >
                                <UserCheck className="w-3 h-3" />
                                Tiếp nhận
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(c)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                title="Xóa hồ sơ"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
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

      {/* Quick Schedule Modal */}
      {scheduleCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Đặt lịch liên hệ lại — {scheduleCandidate.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setScheduleCandidate(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setScheduleDateInput(addDaysISO(7))}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-blue-50 rounded-lg cursor-pointer"
              >
                Sau 7 ngày
              </button>
              <button
                type="button"
                onClick={() => setScheduleDateInput(addDaysISO(15))}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-blue-50 rounded-lg cursor-pointer"
              >
                Sau 15 ngày
              </button>
              <button
                type="button"
                onClick={() => setScheduleDateInput(addDaysISO(30))}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-blue-50 rounded-lg cursor-pointer"
              >
                Sau 30 ngày
              </button>
            </div>
            <input
              type="date"
              value={scheduleDateInput}
              onChange={(e) => setScheduleDateInput(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleSaveQuickSchedule(null)}
                className="px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
              >
                Xóa lịch
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuickSchedule(scheduleDateInput || null)}
                className="px-4 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-xl hover:bg-blue-700 cursor-pointer"
              >
                Lưu lịch hẹn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <OnboardingFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSaved={(saved) => {
          showToast(
            'success',
            editingCandidate
              ? `Đã cập nhật hồ sơ của ${saved.fullName}.`
              : `Đã lưu hồ sơ chờ hội nhập của ${saved.fullName}.`
          );
          fetchData();
        }}
        editingCandidate={editingCandidate}
        documentTypes={documentTypes}
        trainingPlans={trainingPlans}
        userRole={userRole}
      />

      <OnboardingCallModal
        isOpen={Boolean(callCandidate)}
        onClose={() => setCallCandidate(null)}
        candidate={callCandidate}
        onSaved={(updated) => {
          showToast('success', `Đã ghi nhận cuộc gọi cho ${updated.fullName}.`);
          fetchData();
        }}
        userRole={userRole}
      />

      <OnboardingDetailModal
        isOpen={Boolean(detailCandidateId)}
        onClose={() => setDetailCandidateId(null)}
        candidateId={detailCandidateId}
        initialTab={detailInitialTab}
        onOpenCallModal={(cand) => {
          setCallCandidate(cand);
        }}
        onOpenEditModal={(cand) => {
          setEditingCandidate(cand);
          setIsFormOpen(true);
        }}
        onOpenConvertModal={(cand) => {
          setConvertCandidate(cand);
        }}
        onUpdated={fetchData}
        userRole={userRole}
      />

      <OnboardingConvertModal
        isOpen={Boolean(convertCandidate)}
        onClose={() => setConvertCandidate(null)}
        candidate={convertCandidate}
        divisions={divisions}
        departments={departments}
        subDepartments={subDepartments}
        onConverted={(res) => {
          showToast('success', res.message);
          fetchData();
          onEmployeeConverted?.(res.employee);
        }}
        userRole={userRole}
      />

      <NotificationModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        type="error"
        title="Xác nhận xóa hồ sơ ứng viên"
        message={
          deleteTarget
            ? `Bạn có chắc chắn muốn xóa hồ sơ chờ hội nhập của "${deleteTarget.fullName}" (CCCD: ${deleteTarget.cccd})?`
            : ''
        }
        confirmText="Xóa hồ sơ"
        cancelText="Hủy bỏ"
        onConfirm={confirmDeleteCandidate}
      />
    </div>
  );
};
