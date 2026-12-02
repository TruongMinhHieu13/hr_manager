import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  RefreshCw,
  Eye,
  Edit3,
  Trash2,
  Users,
  UserPlus,
  UserMinus,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  Calendar,
  Rocket,
} from 'lucide-react';
import { api } from '../api';
import {
  Department,
  Division,
  OnboardingCandidate,
  SubDepartment,
  TrainingPlan,
  TrainingPlanSummary,
  UserRole,
} from '../types';
import { NotificationModal } from './NotificationModal';

interface TrainingPlanViewProps {
  divisions?: Division[];
  departments: Department[];
  subDepartments?: SubDepartment[];
  userRole?: UserRole;
  onNavigateToOnboarding?: () => void;
  onEmployeesDeployed?: () => void;
}

function formatDateVN(iso?: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

function getPlanStatusBadge(status: string): string {
  switch (status) {
    case 'Đang triển khai':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'Hoàn thành':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Tạm dừng':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Đã hủy':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const TrainingPlanView: React.FC<TrainingPlanViewProps> = ({
  divisions = [],
  departments,
  subDepartments = [],
  userRole = 'admin',
  onNavigateToOnboarding,
  onEmployeesDeployed,
}) => {
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [summary, setSummary] = useState<TrainingPlanSummary>({
    totalPlans: 0,
    totalTarget: 0,
    totalRecruited: 0,
    totalShortage: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<TrainingPlan | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formDivisionId, setFormDivisionId] = useState('');
  const [formDivisionName, setFormDivisionName] = useState('');
  const [formDeptId, setFormDeptId] = useState('');
  const [formDeptName, setFormDeptName] = useState('');
  const [formSubDeptId, setFormSubDeptId] = useState('');
  const [formSubDeptName, setFormSubDeptName] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formPosition, setFormPosition] = useState('');
  const [formTargetQty, setFormTargetQty] = useState<number>(30);
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formStatus, setFormStatus] = useState<string>('Đang triển khai');
  const [formNote, setFormNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail Modal
  const [detailPlan, setDetailPlan] = useState<TrainingPlan | null>(null);
  const [detailCandidates, setDetailCandidates] = useState<
    Array<OnboardingCandidate & { isCounted: boolean }>
  >([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Assign Candidates Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [availableCandidates, setAvailableCandidates] = useState<OnboardingCandidate[]>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState(false);

  // Deploy Plan Modal & Shortage Confirmation
  const [confirmShortagePlan, setConfirmShortagePlan] = useState<TrainingPlan | null>(null);
  const [deployPlan, setDeployPlan] = useState<TrainingPlan | null>(null);
  const [deployLoaiHd, setDeployLoaiHd] = useState('HĐTV');
  const [deployJoinDate, setDeployJoinDate] = useState(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  });
  const [deployDonVi, setDeployDonVi] = useState('XMAY 03');
  const [deployDeptId, setDeployDeptId] = useState('');
  const [deploying, setDeploying] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    type?: 'warning' | 'error' | 'info' | 'success';
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  const canManage = userRole === 'admin' || userRole === 'hr';

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTrainingPlans({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      });
      setPlans(res.plans);
      setSummary(res.summary);
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi tải danh sách kế hoạch hội nhập.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchPlans();
    }, 200);
    return () => clearTimeout(t);
  }, [fetchPlans]);

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormCode(`KHHN-${new Date().getFullYear()}-${String(plans.length + 1).padStart(2, '0')}`);
    setFormName('');
    setFormDivisionId('');
    setFormDivisionName('');
    setFormDeptId('');
    setFormDeptName('');
    setFormSubDeptId('');
    setFormSubDeptName('');
    setFormTitle('');
    setFormPosition('');
    setFormTargetQty(30);
    setFormStartDate('');
    setFormEndDate('');
    setFormStatus('Đang triển khai');
    setFormNote('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (plan: TrainingPlan) => {
    setEditingPlan(plan);
    setFormCode(plan.code || '');
    setFormName(plan.name || '');
    setFormDivisionId(plan.divisionId || '');
    setFormDivisionName(plan.divisionName || '');
    setFormDeptId(plan.departmentId || '');
    setFormDeptName(plan.departmentName || '');
    setFormSubDeptId(plan.subDepartmentId || '');
    setFormSubDeptName(plan.subDepartmentName || '');
    setFormTitle(plan.titleName || '');
    setFormPosition(plan.positionName || '');
    setFormTargetQty(plan.targetQuantity ?? 0);
    setFormStartDate(plan.startDate || '');
    setFormEndDate(plan.endDate || '');
    setFormStatus(plan.status || 'Đang triển khai');
    setFormNote(plan.note || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const filteredModalDepts = useMemo(() => {
    if (!formDivisionId) return departments;
    const list = departments.filter((d) => d.divisionId === formDivisionId);
    return list.length > 0 ? list : departments;
  }, [formDivisionId, departments]);

  const filteredModalSubDepts = useMemo(() => {
    if (!formDeptId) return subDepartments;
    return subDepartments.filter((s) => s.departmentId === formDeptId);
  }, [formDeptId, subDepartments]);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formName.trim()) {
      setFormError('Vui lòng nhập tên kế hoạch hội nhập.');
      return;
    }
    if (formTargetQty < 0 || Number.isNaN(formTargetQty)) {
      setFormError('Số lượng cần tuyển phải >= 0.');
      return;
    }

    const selectedDiv = divisions.find((d) => d.id === formDivisionId);
    const selectedDept = departments.find((d) => d.id === formDeptId);
    const selectedSub = subDepartments.find((s) => s.id === formSubDeptId);
    setSubmitting(true);
    try {
      const payload: Partial<TrainingPlan> = {
        code: formCode.trim(),
        name: formName.trim(),
        divisionId: formDivisionId,
        divisionName: selectedDiv?.name || formDivisionName.trim(),
        departmentId: formDeptId,
        departmentName: selectedDept?.name || formDeptName.trim(),
        subDepartmentId: formSubDeptId,
        subDepartmentName: selectedSub?.name || formSubDeptName.trim(),
        titleName: formTitle.trim(),
        positionName: formPosition.trim(),
        targetQuantity: formTargetQty,
        startDate: formStartDate || null,
        endDate: formEndDate || null,
        status: formStatus,
        note: formNote.trim(),
      };
      if (editingPlan) {
        await api.updateTrainingPlan(editingPlan.id, payload, userRole);
        showToast('success', `Đã cập nhật kế hoạch "${formName.trim()}".`);
      } else {
        await api.createTrainingPlan(payload, userRole);
        showToast('success', `Đã tạo kế hoạch "${formName.trim()}".`);
      }
      setIsFormOpen(false);
      fetchPlans();
    } catch (err: any) {
      setFormError(err?.message || 'Lỗi lưu kế hoạch hội nhập.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePlan = (plan: TrainingPlan) => {
    if (!canManage) return;
    setConfirmDialog({
      isOpen: true,
      type: 'error',
      title: 'Xác nhận xóa kế hoạch hội nhập',
      message: `Xóa kế hoạch hội nhập "${plan.name}"? Các ứng viên Hội nhập liên kết sẽ được gỡ khỏi kế hoạch này (không bị xóa hồ sơ).`,
      confirmText: 'Xóa kế hoạch',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.deleteTrainingPlan(plan.id, userRole);
          showToast('success', `Đã xóa kế hoạch "${plan.name}".`);
          fetchPlans();
        } catch (err: any) {
          showToast('error', err?.message || 'Lỗi xóa kế hoạch.');
        }
      },
    });
  };

  const openDetailModal = async (planId: string) => {
    setLoadingDetail(true);
    setDetailPlan(null);
    setDetailCandidates([]);
    try {
      const res = await api.getTrainingPlanDetail(planId);
      setDetailPlan(res.plan);
      setDetailCandidates(res.candidates);
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi tải chi tiết kế hoạch.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const openAssignModal = async () => {
    if (!detailPlan) return;
    setSelectedCandidateIds(new Set());
    setIsAssignModalOpen(true);
    try {
      const res = await api.getOnboardingCandidates();
      // Hiển thị các ứng viên chưa thuộc kế hoạch này
      setAvailableCandidates(
        res.candidates.filter(
          (c) =>
            c.trainingPlanId !== detailPlan.id &&
            !['Không còn nhu cầu', 'Không phù hợp', 'Đã hủy'].includes(c.status)
        )
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi tải danh sách ứng viên hội nhập.');
    }
  };

  const handleAssignCandidates = async () => {
    if (!detailPlan || selectedCandidateIds.size === 0) return;
    setAssigning(true);
    try {
      await api.assignCandidatesToTrainingPlan(
        detailPlan.id,
        Array.from(selectedCandidateIds),
        userRole
      );
      showToast('success', `Đã thêm ${selectedCandidateIds.size} ứng viên vào kế hoạch.`);
      setIsAssignModalOpen(false);
      await openDetailModal(detailPlan.id);
      fetchPlans();
    } catch (err: any) {
      showToast('error', err?.message || 'Lỗi thêm ứng viên vào kế hoạch.');
    } finally {
      setAssigning(false);
    }
  };

  const handleRemoveCandidate = (candidateId: string, fullName: string) => {
    if (!detailPlan || !canManage) return;
    const planSnapshot = detailPlan;
    setConfirmDialog({
      isOpen: true,
      type: 'warning',
      title: 'Loại bỏ ứng viên khỏi kế hoạch',
      message: `Bạn có chắc chắn muốn loại bỏ ứng viên "${fullName}" khỏi kế hoạch "${planSnapshot.name}"?`,
      confirmText: 'Loại bỏ',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        try {
          await api.removeCandidateFromTrainingPlan(planSnapshot.id, candidateId, userRole);
          showToast('success', `Đã loại bỏ ${fullName} khỏi kế hoạch.`);
          await openDetailModal(planSnapshot.id);
          fetchPlans();
        } catch (err: any) {
          showToast('error', err?.message || 'Lỗi loại bỏ ứng viên.');
        }
      },
    });
  };

  const openDeployModalDirectly = (plan: TrainingPlan) => {
    setDeployPlan(plan);
    setDeployLoaiHd('HĐTV');
    const d = new Date();
    setDeployJoinDate(
      `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
    );
    setDeployDonVi('XMAY 03');
    setDeployDeptId(plan.departmentId || '');
    setDeployError(null);
  };

  const handleClickDeploy = (plan: TrainingPlan) => {
    if ((plan.waitingCount ?? 0) === 0) {
      showToast('error', 'Kế hoạch này chưa có ứng viên chờ hội nhập nào để triển khai.');
      return;
    }
    if (plan.shortageCount > 0 || plan.recruitedCount < plan.targetQuantity) {
      setConfirmShortagePlan(plan);
    } else {
      openDeployModalDirectly(plan);
    }
  };

  const handleConfirmDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deployPlan) return;
    setDeployError(null);
    if (!deployJoinDate.trim()) {
      setDeployError('Vui lòng nhập ngày bắt đầu làm việc.');
      return;
    }
    const chosenDept = departments.find((d) => d.id === (deployDeptId || deployPlan.departmentId));
    if (!chosenDept && !deployPlan.departmentName && !deployPlan.subDepartmentName) {
      setDeployError('Vui lòng chọn Phòng ban tiếp nhận trước khi triển khai.');
      return;
    }

    setDeploying(true);
    try {
      const res = await api.deployTrainingPlan(
        deployPlan.id,
        {
          loaiHd: deployLoaiHd,
          joinDate: deployJoinDate.trim(),
          donVi: deployDonVi.trim() || 'XMAY 03',
          departmentId: chosenDept?.id || deployPlan.departmentId || '',
          phongBan: chosenDept?.name || deployPlan.departmentName || '',
          deployedBy: userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        },
        userRole
      );
      showToast('success', res.message);
      setDeployPlan(null);
      if (detailPlan?.id === deployPlan.id) {
        await openDetailModal(deployPlan.id);
      }
      fetchPlans();
      onEmployeesDeployed?.();
    } catch (err: any) {
      setDeployError(err?.message || 'Lỗi triển khai kế hoạch.');
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="space-y-5">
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
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-blue-700" />
            KẾ HOẠCH HỘI NHẬP & CHỈ TIÊU TUYỂN DỤNG
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Thống kê tự động từ danh sách <strong>Hội nhập nhân sự</strong> — mỗi ứng viên thuộc kế hoạch được tính đúng 1 lần (không đếm trùng khi chuyển chính thức)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchPlans}
            className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo kế hoạch hội nhập
            </button>
          )}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <span className="text-[11px] font-semibold text-slate-500">Tổng số kế hoạch</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{summary.totalPlans}</div>
        </div>
        <div className="bg-white rounded-xl border border-blue-200 p-4">
          <span className="text-[11px] font-semibold text-blue-700">Tổng chỉ tiêu cần tuyển</span>
          <div className="text-2xl font-extrabold text-blue-700 mt-1">{summary.totalTarget}</div>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-4">
          <span className="text-[11px] font-semibold text-emerald-700">Đã tuyển (từ Hội nhập)</span>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.totalRecruited}</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <span className="text-[11px] font-semibold text-amber-700">Số lượng còn thiếu</span>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">{summary.totalShortage}</div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã kế hoạch, tên kế hoạch, vị trí, phòng ban..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-52 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
        >
          <option value="">-- Tất cả trạng thái --</option>
          <option value="Đang triển khai">Đang triển khai</option>
          <option value="Hoàn thành">Hoàn thành</option>
          <option value="Tạm dừng">Tạm dừng</option>
          <option value="Đã hủy">Đã hủy</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[11px]">
              <tr>
                <th className="px-3 py-3 text-center w-12">STT</th>
                <th className="px-3 py-3">Kế hoạch hội nhập</th>
                <th className="px-3 py-3">Vị trí / Phòng ban</th>
                <th className="px-3 py-3">Thời gian</th>
                <th className="px-3 py-3 text-center">Cần tuyển</th>
                <th className="px-3 py-3 text-center">Đã tuyển</th>
                <th className="px-3 py-3 text-center">Còn thiếu</th>
                <th className="px-3 py-3 w-36">Tiến độ</th>
                <th className="px-3 py-3">Trạng thái</th>
                <th className="px-3 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && plans.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    Đang tải danh sách kế hoạch hội nhập...
                  </td>
                </tr>
              ) : plans.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    Chưa có kế hoạch hội nhập nào. Nhấn <strong>Tạo kế hoạch hội nhập</strong> để bắt đầu.
                  </td>
                </tr>
              ) : (
                plans.map((p, idx) => {
                  const pct =
                    p.targetQuantity > 0
                      ? Math.min(100, Math.round((p.recruitedCount / p.targetQuantity) * 100))
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-3 text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openDetailModal(p.id)}
                          className="font-bold text-slate-900 hover:text-blue-700 text-left cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">{p.code}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">
                          {[p.titleName, p.positionName].filter(Boolean).join(' • ') || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {[p.divisionName, p.departmentName, p.subDepartmentName]
                            .filter(Boolean)
                            .join(' • ') || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        {p.startDate || p.endDate
                          ? `${formatDateVN(p.startDate)} → ${formatDateVN(p.endDate)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="text-sm font-extrabold text-slate-900">
                          {p.targetQuantity}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className="text-sm font-extrabold text-emerald-600"
                          title={`Đang chờ: ${p.waitingCount ?? 0} | Đã nhận việc: ${p.convertedCount ?? 0} (tính mỗi ứng viên 1 lần)`}
                        >
                          {p.recruitedCount}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          ({p.waitingCount ?? 0} chờ + {p.convertedCount ?? 0} chính thức)
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`text-sm font-extrabold ${
                            p.shortageCount > 0 ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                        >
                          {p.shortageCount}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-bold text-slate-600 w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${getPlanStatusBadge(
                            p.status
                          )}`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {canManage && (p.waitingCount ?? 0) > 0 && p.status !== 'Đã hủy' && (
                            <button
                              type="button"
                              onClick={() => handleClickDeploy(p)}
                              className="px-2.5 py-1.5 text-[11px] font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1 cursor-pointer shadow-xs"
                              title="Triển khai kế hoạch & thêm ứng viên vào nhân viên chính thức"
                            >
                              <Rocket className="w-3 h-3" />
                              Triển khai
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetailModal(p.id)}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                            title="Xem chi tiết & danh sách ứng viên"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                title="Chỉnh sửa chỉ tiêu / thông tin"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePlan(p)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                title="Xóa kế hoạch"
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

      {/* Create/Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingPlan ? 'Chỉnh sửa kế hoạch hội nhập' : 'Tạo kế hoạch hội nhập mới'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="p-5 space-y-3.5">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Mã kế hoạch <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên kế hoạch hội nhập <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="VD: Đào tạo Công nhân May T12/2026"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số lượng cần tuyển (Chỉ tiêu) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formTargetQty}
                    onChange={(e) => setFormTargetQty(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    className="w-full px-3 py-2 text-sm font-bold text-blue-700 border border-slate-300 rounded-xl"
                    required
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Số lượng đã tuyển & còn thiếu sẽ tự động tính từ Hội nhập nhân sự.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="Đang triển khai">Đang triển khai</option>
                    <option value="Hoàn thành">Hoàn thành</option>
                    <option value="Tạm dừng">Tạm dừng</option>
                    <option value="Đã hủy">Đã hủy</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Thông tin vị trí & cơ cấu phòng ban tiếp nhận
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Chức danh
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="VD: Công nhân, Nhân viên, Tổ trưởng..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Vị trí công việc tuyển dụng
                    </label>
                    <input
                      type="text"
                      value={formPosition}
                      onChange={(e) => setFormPosition(e.target.value)}
                      placeholder="VD: Công nhân may công nghiệp, Nhân viên QC..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Khối
                    </label>
                    <select
                      value={formDivisionId}
                      onChange={(e) => {
                        const divId = e.target.value;
                        const div = divisions.find((x) => x.id === divId);
                        setFormDivisionId(divId);
                        setFormDivisionName(div?.name || '');
                        setFormDeptId('');
                        setFormDeptName('');
                        setFormSubDeptId('');
                        setFormSubDeptName('');
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">-- Chọn Khối --</option>
                      {divisions.map((div) => (
                        <option key={div.id} value={div.id}>
                          {div.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phòng ban
                    </label>
                    <select
                      value={formDeptId}
                      onChange={(e) => {
                        const dId = e.target.value;
                        const dept = departments.find((x) => x.id === dId);
                        setFormDeptId(dId);
                        setFormDeptName(dept?.name || '');
                        if (dept?.divisionId && !formDivisionId) {
                          const div = divisions.find((x) => x.id === dept.divisionId);
                          setFormDivisionId(dept.divisionId);
                          setFormDivisionName(div?.name || dept.divisionName || '');
                        }
                        setFormSubDeptId('');
                        setFormSubDeptName('');
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">-- Chọn Phòng ban --</option>
                      {filteredModalDepts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code ? `[${d.code}] ` : ''}{d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Bộ phận / Phòng ban con (Chuyền, Tổ, BP...)
                    </label>
                    <select
                      value={formSubDeptId}
                      onChange={(e) => {
                        const sId = e.target.value;
                        const sub = subDepartments.find((x) => x.id === sId);
                        setFormSubDeptId(sId);
                        setFormSubDeptName(sub?.name || '');
                        if (sub?.departmentId && !formDeptId) {
                          const dept = departments.find((x) => x.id === sub.departmentId);
                          setFormDeptId(sub.departmentId);
                          setFormDeptName(dept?.name || sub.departmentName || '');
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">-- Chọn Bộ phận / Phòng ban con --</option>
                      {filteredModalSubDepts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Từ ngày
                  </label>
                  <input
                    type="date"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đến ngày
                  </label>
                  <input
                    type="date"
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingPlan ? 'Lưu thay đổi' : 'Tạo kế hoạch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {(loadingDetail || detailPlan) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {detailPlan ? detailPlan.name : 'Đang tải chi tiết kế hoạch...'}
                </h3>
                {detailPlan && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mã: <span className="font-mono font-semibold">{detailPlan.code}</span> • Vị trí:{' '}
                    <strong>{detailPlan.positionName || '—'}</strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailPlan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {loadingDetail ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  Đang tải dữ liệu...
                </div>
              ) : detailPlan ? (
                <>
                  {/* Thống kê chuẩn */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-center">
                      <div className="text-[11px] font-semibold text-blue-800">Số lượng cần tuyển</div>
                      <div className="text-2xl font-extrabold text-blue-700 mt-1">
                        {detailPlan.targetQuantity}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                      <div className="text-[11px] font-semibold text-emerald-800">
                        Số lượng đã tuyển (Hội nhập)
                      </div>
                      <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                        {detailPlan.recruitedCount}
                      </div>
                      <div className="text-[11px] text-emerald-700 mt-0.5">
                        {detailPlan.waitingCount ?? 0} chờ hội nhập + {detailPlan.convertedCount ?? 0} đã nhận việc
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                      <div className="text-[11px] font-semibold text-amber-800">Số lượng còn thiếu</div>
                      <div className="text-2xl font-extrabold text-amber-700 mt-1">
                        {detailPlan.shortageCount}
                      </div>
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        = max({detailPlan.targetQuantity} - {detailPlan.recruitedCount}, 0)
                      </div>
                    </div>
                  </div>

                  {/* Toolbar ứng viên trong kế hoạch */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-blue-600" />
                      Ứng viên Hội nhập thuộc kế hoạch ({detailCandidates.length})
                    </h4>
                    <div className="flex items-center gap-2">
                      {onNavigateToOnboarding && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPlan(null);
                            onNavigateToOnboarding();
                          }}
                          className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 cursor-pointer"
                        >
                          Mở Hội nhập nhân sự
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={openAssignModal}
                          className="px-3 py-1.5 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Thêm ứng viên từ Hội nhập
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Candidates Table */}
                  {detailCandidates.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                      Chưa có ứng viên nào được gán vào kế hoạch này.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2.5 text-center w-10">STT</th>
                            <th className="px-3 py-2.5">Họ tên</th>
                            <th className="px-3 py-2.5">CCCD</th>
                            <th className="px-3 py-2.5">SĐT</th>
                            <th className="px-3 py-2.5">Trạng thái Hội nhập</th>
                            <th className="px-3 py-2.5 text-center">Tính chỉ tiêu</th>
                            {canManage && <th className="px-3 py-2.5 text-right">Loại bỏ</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {detailCandidates.map((c, idx) => (
                            <tr key={c.id} className={!c.isCounted ? 'bg-slate-50 opacity-70' : ''}>
                              <td className="px-3 py-2.5 text-center text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-2.5 font-bold text-slate-900">
                                {c.fullName}
                                {c.convertedMsnv && (
                                  <span className="ml-2 font-mono text-[11px] text-emerald-700">
                                    (MSNV: {c.convertedMsnv})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-slate-700">{c.cccd}</td>
                              <td className="px-3 py-2.5 font-mono text-slate-700">
                                {c.soDienThoai || '—'}
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                                  {c.status}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                {c.isCounted ? (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                                    Tính 1 lần
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-semibold text-[11px]">
                                    Không tính
                                  </span>
                                )}
                              </td>
                              {canManage && (
                                <td className="px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveCandidate(c.id, c.fullName)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                                    title="Loại bỏ khỏi kế hoạch"
                                  >
                                    <UserMinus className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Assign Candidates Modal */}
      {isAssignModalOpen && detailPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Chọn ứng viên Hội nhập thêm vào kế hoạch "{detailPlan.name}"
              </h3>
              <button
                type="button"
                onClick={() => setIsAssignModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {availableCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Không còn ứng viên Hội nhập khả dụng để thêm vào kế hoạch này.
                </div>
              ) : (
                availableCandidates.map((c) => {
                  const checked = selectedCandidateIds.has(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs cursor-pointer ${
                        checked
                          ? 'bg-blue-50 border-blue-400'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedCandidateIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.id)) next.delete(c.id);
                              else next.add(c.id);
                              return next;
                            });
                          }}
                          className="w-4 h-4 rounded text-blue-600"
                        />
                        <div>
                          <div className="font-bold text-slate-900">{c.fullName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            CCCD: {c.cccd} • SĐT: {c.soDienThoai || '—'} • Vị trí:{' '}
                            {c.viTriMongMuon || '—'}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                        {c.status}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAssignModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleAssignCandidates}
                disabled={assigning || selectedCandidateIds.size === 0}
                className="px-4 py-2 text-xs font-bold bg-blue-700 text-white rounded-xl hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                Thêm ({selectedCandidateIds.size}) ứng viên
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận khi chưa đủ số lượng */}
      {confirmShortagePlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-amber-300">
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Kế hoạch chưa đủ số lượng chỉ tiêu
                </h3>
                <p className="text-xs text-amber-800">{confirmShortagePlan.name}</p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p>
                Kế hoạch hiện mới tuyển được{' '}
                <strong className="text-blue-700">
                  {confirmShortagePlan.recruitedCount}/{confirmShortagePlan.targetQuantity}
                </strong>{' '}
                người (còn thiếu{' '}
                <strong className="text-rose-600">{confirmShortagePlan.shortageCount}</strong> người).
              </p>
              <p className="font-medium text-slate-900">
                Bạn có chắc chắn muốn triển khai ngay{' '}
                <strong>{confirmShortagePlan.waitingCount ?? 0}</strong> ứng viên đang chờ hội nhập thành nhân viên chính thức không?
              </p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmShortagePlan(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                Hủy, chờ thêm
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmShortagePlan;
                  setConfirmShortagePlan(null);
                  openDeployModalDirectly(target);
                }}
                className="px-4 py-2 text-xs font-bold bg-amber-600 text-white rounded-xl hover:bg-amber-700 cursor-pointer"
              >
                Chắc chắn, tiếp tục triển khai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Triển khai: Chọn loại hợp đồng & Thêm vào nhân viên */}
      {deployPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-emerald-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Rocket className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold">Triển khai Kế hoạch hội nhập</h3>
                  <p className="text-[11px] text-emerald-100">
                    Chuyển {deployPlan.waitingCount ?? 0} ứng viên chờ sang danh sách nhân viên & tạo hợp đồng
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeployPlan(null)}
                className="p-1 text-emerald-100 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDeploy} className="p-5 space-y-4">
              {deployError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{deployError}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div>
                  <span className="text-slate-500">Kế hoạch:</span>{' '}
                  <strong className="text-slate-900">{deployPlan.name}</strong> ({deployPlan.code})
                </div>
                <div>
                  <span className="text-slate-500">Chức danh / Vị trí:</span>{' '}
                  <strong>
                    {[deployPlan.titleName, deployPlan.positionName].filter(Boolean).join(' • ') || 'Theo hồ sơ'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Phòng ban / Bộ phận:</span>{' '}
                  <strong>
                    {[deployPlan.divisionName, deployPlan.departmentName, deployPlan.subDepartmentName]
                      .filter(Boolean)
                      .join(' • ') || 'Chưa chọn'}
                  </strong>
                </div>
              </div>

              {!deployPlan.departmentName && !deployPlan.subDepartmentName && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Chọn Phòng ban tiếp nhận <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={deployDeptId}
                    onChange={(e) => setDeployDeptId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    required
                  >
                    <option value="">-- Chọn Phòng ban --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Loại hợp đồng <span className="text-rose-500">*</span>
                </label>
                <select
                  value={deployLoaiHd}
                  onChange={(e) => setDeployLoaiHd(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                >
                  <option value="HĐTV">HĐTV — Hợp đồng thử việc</option>
                  <option value="HĐĐT">HĐĐT — Hợp đồng đào tạo nghề</option>
                  <option value="HĐXĐTH">HĐXĐTH — Hợp đồng xác định thời hạn</option>
                  <option value="HĐKXĐ">HĐKXĐ — Hợp đồng không xác định thời hạn</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ngày bắt đầu làm việc <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={deployJoinDate}
                    onChange={(e) => setDeployJoinDate(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Đơn vị / Xưởng
                  </label>
                  <input
                    type="text"
                    value={deployDonVi}
                    onChange={(e) => setDeployDonVi(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeployPlan(null)}
                  className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={deploying}
                  className="px-5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {deploying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Rocket className="w-4 h-4" />
                  )}
                  Xác nhận triển khai & Thêm vào nhân viên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <NotificationModal
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        type={confirmDialog.type || 'warning'}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText || 'Xác nhận'}
        cancelText="Hủy bỏ"
        onConfirm={confirmDialog.onConfirm}
      />
    </div>
  );
};
