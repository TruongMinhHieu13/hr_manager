import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Save,
  Upload,
  FileText,
  Trash2,
  Search,
  AlertCircle,
  Calendar,
  Building2,
  UserCheck,
  Briefcase,
  ArrowRightLeft,
  UserMinus,
  Send,
  CheckCircle2,
} from 'lucide-react';
import {
  AppointmentDecision,
  DecisionType,
  Department,
  Division,
  Employee,
  SubDepartment,
  UserRole,
} from '../types';
import { api } from '../api';

interface AppointmentFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialDecisionType?: DecisionType;
  initialDecision?: AppointmentDecision | null;
  employees: Employee[];
  divisions: Division[];
  departments: Department[];
  subDepartments: SubDepartment[];
  userRole: UserRole;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB

const STANDARD_POSITION_TITLES = [
  'Công nhân',
  'Nhân viên',
  'Tổ phó',
  'Tổ trưởng',
  'Nhóm trưởng',
  'Trưởng nhóm',
  'Thủ kho',
  'Phó phòng',
  'Trưởng phòng',
  'Phó Quản đốc',
  'Quản đốc',
  'Trưởng Bộ phận',
  'Giám đốc',
];

const MOVEMENT_TYPE_META: Record<
  DecisionType,
  { label: string; desc: string; colorClass: string }
> = {
  thuyen_chuyen: {
    label: 'Thuyên chuyển nhân viên',
    desc: 'Chuyển nhân viên sang phòng ban, chi nhánh hoặc vị trí công tác khác',
    colorClass: 'bg-indigo-100 text-indigo-700',
  },
  bo_nhiem: {
    label: 'Bổ nhiệm chức vụ',
    desc: 'Giao chức vụ mới và cập nhật đủ 3 cấp đơn vị, công việc, chức vụ',
    colorClass: 'bg-blue-100 text-blue-700',
  },
  mien_nhiem: {
    label: 'Miễn nhiệm chức vụ',
    desc: 'Chấm dứt việc đảm nhiệm chức vụ quản lý hoặc chức vụ được giao',
    colorClass: 'bg-rose-100 text-rose-700',
  },
  dieu_dong: {
    label: 'Điều động nhân viên',
    desc: 'Điều động nhân viên đến đơn vị/chi nhánh/vị trí khác theo yêu cầu doanh nghiệp',
    colorClass: 'bg-amber-100 text-amber-800',
  },
};

function normalizeText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export const AppointmentFormModal: React.FC<AppointmentFormModalProps> = ({
  isOpen,
  mode,
  initialDecisionType = 'thuyen_chuyen',
  initialDecision,
  employees,
  divisions,
  departments,
  subDepartments,
  userRole,
  onClose,
  onSaved,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [decisionType, setDecisionType] = useState<DecisionType>(initialDecisionType);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [showEmpDropdown, setShowEmpDropdown] = useState(false);

  const [positionTitle, setPositionTitle] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [subDepartmentId, setSubDepartmentId] = useState('');
  const [subDepartmentName, setSubDepartmentName] = useState('');
  const [newBranch, setNewBranch] = useState('');

  const [decisionNumber, setDecisionNumber] = useState('');
  const [signDate, setSignDate] = useState(todayStr);
  const [effectiveDate, setEffectiveDate] = useState(todayStr);
  const [endDate, setEndDate] = useState('');
  const [dispatchEndDate, setDispatchEndDate] = useState('');
  const [durationText, setDurationText] = useState('');
  const [approverName, setApproverName] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');

  const [attachmentFile, setAttachmentFile] = useState<{
    name: string;
    mime: string;
    base64: string;
    size: number;
  } | null>(null);
  const [existingAttachmentName, setExistingAttachmentName] = useState('');
  const [removeAttachment, setRemoveAttachment] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Gợi ý danh sách Chức vụ (tách riêng với Công việc)
  const existingPositionTitles = useMemo(() => {
    const set = new Set<string>(STANDARD_POSITION_TITLES);
    employees.forEach((e) => {
      const chucVu = (e.chucVu || '').trim();
      if (chucVu) set.add(chucVu);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [employees]);

  // Gợi ý danh sách Công việc hiện có từ hồ sơ nhân viên
  const existingJobTitles = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      const job = (e.congViec || e.jobTitle || '').trim();
      if (job) set.add(job);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [employees]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || null,
    [employees, selectedEmployeeId]
  );

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    return employees
      .filter((e) => {
        if (!q) return true;
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.msnv.toLowerCase().includes(q) ||
          (e.department || '').toLowerCase().includes(q) ||
          (e.phongBan || '').toLowerCase().includes(q) ||
          (e.congViec || '').toLowerCase().includes(q) ||
          (e.chucVu || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [employees, employeeSearch]);

  const filteredDepartments = useMemo(() => {
    if (!divisionId) return departments;
    return departments.filter((d) => d.divisionId === divisionId);
  }, [departments, divisionId]);

  const filteredSubDepartments = useMemo(() => {
    if (!departmentId) return [];
    return subDepartments.filter((s) => s.departmentId === departmentId);
  }, [subDepartments, departmentId]);

  // Khi chọn chức vụ mới (Bổ nhiệm hoặc có nhập Chức vụ/Công việc ở Thuyên chuyển/Điều động)
  // thì yêu cầu đủ 3 cấp đơn vị + Công việc + Chức vụ
  const requiresCompletePositionAnd3Levels =
    decisionType !== 'mien_nhiem' &&
    (decisionType === 'bo_nhiem' || Boolean(positionTitle.trim()) || Boolean(jobTitle.trim()));

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setAttachmentFile(null);
    setRemoveAttachment(false);

    if (mode === 'edit' && initialDecision) {
      setDecisionType(initialDecision.decisionType);
      setSelectedEmployeeId(initialDecision.employeeId);
      setEmployeeSearch(`${initialDecision.msnv} - ${initialDecision.fullName}`);
      setPositionTitle(initialDecision.positionTitle || '');
      setJobTitle(initialDecision.jobTitle || '');

      let resolvedDept =
        departments.find((d) => d.id === initialDecision.departmentId) ||
        departments.find((d) => normalizeText(d.name) === normalizeText(initialDecision.departmentName));

      let resolvedDiv =
        divisions.find((div) => div.id === (initialDecision.divisionId || resolvedDept?.divisionId)) ||
        divisions.find((div) => normalizeText(div.name) === normalizeText(initialDecision.divisionName));

      const deptIdForSub = resolvedDept?.id || initialDecision.departmentId || '';
      const subNameCandidate = initialDecision.subDepartmentName || initialDecision.newSubDepartment || '';
      let resolvedSub =
        subDepartments.find((s) => s.id === initialDecision.subDepartmentId) ||
        subDepartments.find(
          (s) =>
            (!deptIdForSub || s.departmentId === deptIdForSub) &&
            normalizeText(s.name) === normalizeText(subNameCandidate)
        );

      if (!resolvedDept && resolvedSub) {
        resolvedDept = departments.find((d) => d.id === resolvedSub?.departmentId);
        if (!resolvedDiv && resolvedDept?.divisionId) {
          resolvedDiv = divisions.find((div) => div.id === resolvedDept?.divisionId);
        }
      }

      setDivisionId(resolvedDiv?.id || initialDecision.divisionId || '');
      setDepartmentId(resolvedDept?.id || initialDecision.departmentId || '');
      setDepartmentName(resolvedDept?.name || initialDecision.departmentName || '');
      setSubDepartmentId(resolvedSub?.id || initialDecision.subDepartmentId || '');
      setSubDepartmentName(resolvedSub?.name || subNameCandidate || '');
      setNewBranch(initialDecision.newBranch || '');
      setDecisionNumber(initialDecision.decisionNumber || '');
      setSignDate(initialDecision.signDate || todayStr);
      setEffectiveDate(initialDecision.effectiveDate || todayStr);
      setEndDate(initialDecision.endDate || '');
      setDispatchEndDate(initialDecision.dispatchEndDate || '');
      setDurationText(initialDecision.durationText || '');
      setApproverName(initialDecision.approverName || initialDecision.signerName || '');
      setReason(initialDecision.reason || '');
      setNotes(initialDecision.notes || '');
      setExistingAttachmentName(initialDecision.attachmentName || '');
    } else {
      setDecisionType(initialDecisionType);
      setSelectedEmployeeId('');
      setEmployeeSearch('');
      setPositionTitle('');
      setJobTitle('');
      setDivisionId('');
      setDepartmentId('');
      setDepartmentName('');
      setSubDepartmentId('');
      setSubDepartmentName('');
      setNewBranch('');
      setDecisionNumber('');
      setSignDate(todayStr);
      setEffectiveDate(todayStr);
      setEndDate('');
      setDispatchEndDate('');
      setDurationText('');
      setApproverName('');
      setReason('');
      setNotes('');
      setExistingAttachmentName('');
    }
  }, [isOpen, mode, initialDecision, initialDecisionType, todayStr, divisions, departments, subDepartments]);

  const applyEmployeeDefaults = (emp: Employee, targetType: DecisionType) => {
    const matchedSubById = emp.subDepartmentId
      ? subDepartments.find((s) => s.id === emp.subDepartmentId)
      : undefined;

    const matchedDept =
      departments.find((d) => d.id === emp.departmentId) ||
      (matchedSubById ? departments.find((d) => d.id === matchedSubById.departmentId) : undefined) ||
      departments.find(
        (d) =>
          (emp.kyHieuPb && normalizeText(d.code) === normalizeText(emp.kyHieuPb)) ||
          (emp.phongBan && normalizeText(d.name) === normalizeText(emp.phongBan)) ||
          (emp.department && normalizeText(d.name) === normalizeText(emp.department))
      );

    const matchedDiv =
      divisions.find((div) => div.id === (emp.divisionId || matchedDept?.divisionId)) ||
      divisions.find((div) => emp.khoi && normalizeText(div.name) === normalizeText(emp.khoi));

    const subCandidates = matchedDept
      ? subDepartments.filter((s) => s.departmentId === matchedDept.id)
      : subDepartments;
    const empSubText = emp.phongBanCon || emp.boPhan || emp.department || '';
    const matchedSub =
      matchedSubById ||
      subCandidates.find((s) => empSubText && normalizeText(s.name) === normalizeText(empSubText));

    setDivisionId(matchedDiv?.id || matchedDept?.divisionId || '');
    setDepartmentId(matchedDept?.id || '');
    setDepartmentName(matchedDept?.name || emp.phongBan || emp.department || '');
    setSubDepartmentId(matchedSub?.id || '');
    setSubDepartmentName(matchedSub?.name || (matchedDept && empSubText ? empSubText : ''));

    const empChucVu = (emp.chucVu || '').trim();
    const empCongViec = (emp.congViec || emp.jobTitle || '').trim();

    if (targetType === 'mien_nhiem') {
      setPositionTitle(empChucVu || empCongViec);
      setJobTitle('');
    } else if (targetType === 'thuyen_chuyen' || targetType === 'dieu_dong') {
      setPositionTitle(empChucVu);
      setJobTitle(empCongViec);
    } else {
      // Bổ nhiệm: để trống để người dùng chọn/nhập chức vụ & công việc mới rõ ràng
      setPositionTitle('');
      setJobTitle('');
    }
  };

  const handleSelectEmployee = (emp: Employee) => {
    setSelectedEmployeeId(emp.id);
    setEmployeeSearch(`${emp.msnv} - ${emp.fullName}`);
    setShowEmpDropdown(false);
    applyEmployeeDefaults(emp, decisionType);
  };

  const handleChangeDecisionType = (nextType: DecisionType) => {
    setDecisionType(nextType);
    setError(null);
    if (selectedEmployee && mode === 'create') {
      applyEmployeeDefaults(selectedEmployee, nextType);
    }
  };

  const handleDivisionChange = (nextDivId: string) => {
    setDivisionId(nextDivId);
    setDepartmentId('');
    setDepartmentName('');
    setSubDepartmentId('');
    setSubDepartmentName('');
  };

  const handleDepartmentChange = (deptId: string) => {
    setDepartmentId(deptId);
    setSubDepartmentId('');
    setSubDepartmentName('');
    const dept = departments.find((d) => d.id === deptId);
    if (dept) {
      setDepartmentName(dept.name);
      if (dept.divisionId) setDivisionId(dept.divisionId);
    } else {
      setDepartmentName('');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'doc', 'docx'].includes(ext)) {
      setError('Chỉ hỗ trợ tải lên file quyết định định dạng PDF hoặc Word (.pdf, .doc, .docx).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError('Dung lượng file đính kèm không được vượt quá 15MB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentFile({
        name: file.name,
        mime: file.type || 'application/octet-stream',
        base64: String(reader.result || ''),
        size: file.size,
      });
      setRemoveAttachment(false);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const submitWithStatus = async (initialStatus: 'draft' | 'pending_approval' | 'approved') => {
    setError(null);

    if (!selectedEmployeeId) {
      setError('Vui lòng chọn nhân viên.');
      return;
    }

    if (decisionType === 'mien_nhiem') {
      if (!positionTitle.trim()) {
        setError('Vui lòng nhập chức vụ bị miễn nhiệm.');
        return;
      }
      if (!reason.trim()) {
        setError('Vui lòng nhập lý do miễn nhiệm.');
        return;
      }
    } else if (requiresCompletePositionAnd3Levels) {
      if (!positionTitle.trim()) {
        setError(
          decisionType === 'bo_nhiem'
            ? 'Vui lòng chọn hoặc nhập Chức vụ được bổ nhiệm.'
            : 'Vui lòng chọn hoặc nhập Chức vụ mới.'
        );
        return;
      }
      if (!jobTitle.trim()) {
        setError('Vui lòng nhập đầy đủ Công việc mới (cùng với Chức vụ mới).');
        return;
      }
      if (!divisionId) {
        setError('Vui lòng chọn đầy đủ Cấp 1 (Khối).');
        return;
      }
      if (!departmentId) {
        setError('Vui lòng chọn đầy đủ Cấp 2 (Phòng ban).');
        return;
      }
      if (filteredSubDepartments.length > 0 && !subDepartmentId) {
        setError('Vui lòng chọn đầy đủ Cấp 3 (Phòng ban con / Bộ phận con).');
        return;
      }
    }

    if (decisionType === 'dieu_dong' && !reason.trim()) {
      setError('Vui lòng nhập lý do điều động.');
      return;
    }
    if (!signDate || !effectiveDate) {
      setError('Vui lòng nhập đầy đủ ngày quyết định và ngày hiệu lực.');
      return;
    }
    if (decisionType === 'bo_nhiem' && endDate && endDate < effectiveDate) {
      setError('Ngày kết thúc nhiệm kỳ phải lớn hơn hoặc bằng ngày hiệu lực.');
      return;
    }
    if (decisionType === 'dieu_dong' && dispatchEndDate && dispatchEndDate < effectiveDate) {
      setError('Ngày kết thúc điều động phải lớn hơn hoặc bằng ngày bắt đầu hiệu lực.');
      return;
    }

    const selectedDiv = divisions.find((d) => d.id === divisionId);
    const selectedDept = departments.find((d) => d.id === departmentId);
    const selectedSub = subDepartments.find((s) => s.id === subDepartmentId);

    const payload: Record<string, unknown> = {
      decisionType,
      employeeId: selectedEmployeeId,
      positionTitle: positionTitle.trim(),
      jobTitle: jobTitle.trim(),
      divisionId,
      divisionName: selectedDiv?.name || '',
      departmentId,
      departmentName: selectedDept?.name || departmentName.trim(),
      subDepartmentId,
      subDepartmentName: selectedSub?.name || subDepartmentName.trim(),
      newBranch: newBranch.trim(),
      decisionNumber: decisionNumber.trim(),
      signDate,
      effectiveDate,
      endDate: decisionType === 'bo_nhiem' ? endDate || null : null,
      dispatchEndDate: decisionType === 'dieu_dong' ? dispatchEndDate || null : null,
      durationText: decisionType === 'dieu_dong' ? durationText.trim() : '',
      signerName: approverName.trim(),
      approverName: approverName.trim(),
      reason: reason.trim(),
      notes: notes.trim(),
      initialStatus,
      removeAttachment,
    };

    if (attachmentFile) {
      payload.attachmentBase64 = attachmentFile.base64;
      payload.attachmentName = attachmentFile.name;
      payload.attachmentMime = attachmentFile.mime;
    }

    try {
      setSubmitting(true);
      if (mode === 'create') {
        const res = await api.createAppointment(payload, userRole);
        onSaved(res.message);
      } else if (initialDecision) {
        const res = await api.updateAppointment(initialDecision.id, payload, userRole);
        onSaved(res.message);
      }
    } catch (err: any) {
      setError(err.message || 'Có lỗi xảy ra khi lưu biến động nhân sự.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const meta = MOVEMENT_TYPE_META[decisionType];
  const isFutureEffective = effectiveDate > todayStr;
  const subDeptRequired = requiresCompletePositionAnd3Levels && filteredSubDepartments.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${meta.colorClass}`}>
              {decisionType === 'thuyen_chuyen' && <ArrowRightLeft className="w-5 h-5" />}
              {decisionType === 'bo_nhiem' && <Briefcase className="w-5 h-5" />}
              {decisionType === 'mien_nhiem' && <UserMinus className="w-5 h-5" />}
              {decisionType === 'dieu_dong' && <Send className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {mode === 'create' ? `Thêm mới: ${meta.label}` : `Chỉnh sửa: ${meta.label}`}
              </h3>
              <p className="text-xs text-slate-500">{meta.desc}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Chọn loại biến động (khi tạo mới) */}
          {mode === 'create' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Loại biến động nhân sự <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(MOVEMENT_TYPE_META) as DecisionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleChangeDecisionType(t)}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer text-left ${
                      decisionType === t
                        ? 'border-blue-600 bg-blue-50 text-blue-800 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {MOVEMENT_TYPE_META[t].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isFutureEffective && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              <Calendar className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Ngày hiệu lực nằm trong tương lai ({effectiveDate}). Khi được phê duyệt, hệ thống sẽ tự động cập nhật hồ sơ nhân viên vào đúng ngày hiệu lực.
              </span>
            </div>
          )}

          {/* Chọn nhân viên */}
          <div className="relative">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nhân viên <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={employeeSearch}
                disabled={mode === 'edit'}
                onFocus={() => mode === 'create' && setShowEmpDropdown(true)}
                onChange={(e) => {
                  setEmployeeSearch(e.target.value);
                  setShowEmpDropdown(true);
                  if (selectedEmployeeId) setSelectedEmployeeId('');
                }}
                placeholder="Tìm theo MSNV, Họ và tên, Phòng ban, Công việc..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>

            {showEmpDropdown && mode === 'create' && (
              <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto">
                {filteredEmployees.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500 text-center">Không tìm thấy nhân viên phù hợp</div>
                ) : (
                  filteredEmployees.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => handleSelectEmployee(emp)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 border-b border-slate-100 last:border-0 cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-800">
                          {emp.msnv} - {emp.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {[emp.khoi, emp.phongBan, emp.phongBanCon || emp.boPhan || emp.department]
                            .filter(Boolean)
                            .join(' → ') || 'Chưa phân bổ đơn vị'}{' '}
                          • Công việc: {emp.congViec || emp.jobTitle || 'Chưa có'} • Chức vụ:{' '}
                          {emp.chucVu || 'Chưa có'}
                        </div>
                      </div>
                      <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
                    </button>
                  ))
                )}
              </div>
            )}

            {selectedEmployee && (
              <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  MSNV: <strong className="text-slate-800">{selectedEmployee.msnv}</strong>
                </span>
                <span>
                  Cơ cấu hiện tại:{' '}
                  <strong className="text-slate-800">
                    {[
                      selectedEmployee.khoi,
                      selectedEmployee.phongBan,
                      selectedEmployee.phongBanCon || selectedEmployee.boPhan || selectedEmployee.department,
                    ]
                      .filter(Boolean)
                      .join(' → ') || 'Chưa có'}
                  </strong>
                </span>
                <span>
                  Công việc hiện tại:{' '}
                  <strong className="text-slate-800">
                    {selectedEmployee.congViec || selectedEmployee.jobTitle || 'Chưa có'}
                  </strong>
                </span>
                <span>
                  Chức vụ hiện tại:{' '}
                  <strong className="text-blue-700">{selectedEmployee.chucVu || 'Chưa có'}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Cơ cấu tổ chức 3 cấp */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>
                  {decisionType === 'dieu_dong'
                    ? 'Cơ cấu 3 cấp & Chi nhánh được điều động đến'
                    : decisionType === 'thuyen_chuyen'
                      ? 'Cơ cấu 3 cấp & Chi nhánh mới'
                      : 'Cơ cấu tổ chức 3 cấp áp dụng'}
                </span>
              </div>
              {requiresCompletePositionAnd3Levels && (
                <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                  Bắt buộc đủ 3 cấp + Công việc + Chức vụ
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  1. Khối (Cấp 1){requiresCompletePositionAnd3Levels ? ' *' : ''}
                </label>
                <select
                  value={divisionId}
                  onChange={(e) => handleDivisionChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Chọn Khối (Cấp 1) --</option>
                  {divisions.map((div) => (
                    <option key={div.id} value={div.id}>
                      {div.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  2. Phòng ban (Cấp 2){requiresCompletePositionAnd3Levels ? ' *' : ''}
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Chọn Phòng ban (Cấp 2) --</option>
                  {filteredDepartments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  3. Phòng ban con (Cấp 3){subDeptRequired ? ' *' : ''}
                </label>
                <select
                  value={subDepartmentId}
                  disabled={filteredSubDepartments.length === 0}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSubDepartmentId(id);
                    const sub = filteredSubDepartments.find((s) => s.id === id);
                    setSubDepartmentName(sub?.name || '');
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                >
                  <option value="">
                    {departmentId && filteredSubDepartments.length === 0
                      ? '-- Không có bộ phận con --'
                      : '-- Chọn Bộ phận con (Cấp 3) --'}
                  </option>
                  {filteredSubDepartments.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(decisionType === 'thuyen_chuyen' || decisionType === 'dieu_dong') && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Chi nhánh / Công ty mới (nhập tự do nếu chuyển sang chi nhánh ngoài)
                </label>
                <input
                  type="text"
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                  placeholder="VD: Chi nhánh Bình Dương, Công ty TNHH MTV Mặt Trời Việt..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>

          {/* Chức vụ mới, Công việc mới & Số quyết định */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {decisionType === 'bo_nhiem'
                  ? 'Chức vụ mới *'
                  : decisionType === 'mien_nhiem'
                    ? 'Chức vụ bị miễn nhiệm *'
                    : `Chức vụ mới${requiresCompletePositionAnd3Levels ? ' *' : ''}`}
              </label>
              <input
                type="text"
                list="movement-position-title-suggestions"
                value={positionTitle}
                onChange={(e) => setPositionTitle(e.target.value)}
                placeholder="VD: Tổ trưởng, Phó phòng, Trưởng phòng..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <datalist id="movement-position-title-suggestions">
                {existingPositionTitles.map((pos) => (
                  <option key={pos} value={pos} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {decisionType === 'mien_nhiem'
                  ? 'Công việc sau miễn nhiệm'
                  : `Công việc mới${requiresCompletePositionAnd3Levels ? ' *' : ''}`}
              </label>
              <input
                type="text"
                list="movement-job-title-suggestions"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={
                  decisionType === 'mien_nhiem'
                    ? 'VD: Nhân viên, Công nhân may...'
                    : 'VD: Tổ trưởng chuyền may, Nhân viên IT...'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <datalist id="movement-job-title-suggestions">
                {existingJobTitles.map((job) => (
                  <option key={job} value={job} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Số quyết định <span className="text-slate-400 font-normal">(Không bắt buộc)</span>
              </label>
              <input
                type="text"
                value={decisionNumber}
                onChange={(e) => setDecisionNumber(e.target.value)}
                placeholder="Nhập số quyết định nếu có..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Các mốc thời gian & Người phê duyệt */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Ngày quyết định <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={signDate}
                onChange={(e) => setSignDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Ngày hiệu lực <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {decisionType === 'bo_nhiem' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Ngày kết thúc nhiệm kỳ
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {decisionType === 'dieu_dong' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ngày kết thúc điều động
                  </label>
                  <input
                    type="date"
                    value={dispatchEndDate}
                    onChange={(e) => setDispatchEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Thời hạn điều động
                  </label>
                  <input
                    type="text"
                    value={durationText}
                    onChange={(e) => setDurationText(e.target.value)}
                    placeholder="VD: 3 tháng, 6 tháng..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </>
            )}

            <div className={decisionType === 'dieu_dong' ? 'sm:col-span-2 lg:col-span-4' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Người phê duyệt</label>
              <input
                type="text"
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                placeholder="VD: Giám đốc / Tổng Giám đốc"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Lý do */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {decisionType === 'thuyen_chuyen'
                ? 'Lý do thuyên chuyển'
                : decisionType === 'mien_nhiem'
                  ? 'Lý do miễn nhiệm *'
                  : decisionType === 'dieu_dong'
                    ? 'Lý do điều động *'
                    : 'Lý do / Căn cứ bổ nhiệm'}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do chi tiết..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* File đính kèm */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              File quyết định đính kèm (PDF, Word - Tối đa 15MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-600" />
                <span>Chọn file PDF / Word</span>
              </button>

              {attachmentFile ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                  <FileText className="w-4 h-4" />
                  <span className="max-w-[240px] truncate">{attachmentFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachmentFile(null)}
                    className="text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : existingAttachmentName && !removeAttachment ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700">
                  <FileText className="w-4 h-4 text-slate-600" />
                  <span className="max-w-[240px] truncate">{existingAttachmentName}</span>
                  <button
                    type="button"
                    onClick={() => setRemoveAttachment(true)}
                    className="text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400">Chưa có file đính kèm</span>
              )}
            </div>
          </div>

          {/* Ghi chú */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ghi chú</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú bổ sung (nếu có)..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Đóng
          </button>

          {mode === 'create' ? (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitWithStatus('draft')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>Lưu bản nháp</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitWithStatus('pending_approval')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>Gửi chờ duyệt</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitWithStatus('approved')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Phê duyệt & Áp dụng</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitWithStatus('pending_approval')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{submitting ? 'Đang lưu...' : 'Cập nhật biến động'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
