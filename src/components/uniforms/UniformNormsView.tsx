import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  Plus,
  Edit2,
  Eye,
  History,
  Power,
  Trash2,
  AlertTriangle,
  X,
  CheckCircle2,
  Ban,
  ChevronDown,
  Search,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { UniformItem, UniformNorm, UniformNormDetail, UniformNormPreviewRow } from '../../uniformTypes';
import { Department, Division, SubDepartment } from '../../types';
import { useNoticeModal } from './useNoticeModal';

interface UniformNormsViewProps {
  divisions: Division[];
  departments: Department[];
  subDepartments: SubDepartment[];
}

const GROUP_LABELS: Record<string, string> = {
  all: 'Tất cả nhân viên',
  office: 'Nhân viên văn phòng',
  production: 'Nhân viên sản xuất',
  new_hire: 'Nhân viên mới (<= 90 ngày)',
};

export const UniformNormsView: React.FC<UniformNormsViewProps> = ({ divisions, departments, subDepartments }) => {
  const { showAlert, showConfirm, NoticeModal } = useNoticeModal();
  const [norms, setNorms] = useState<UniformNorm[]>([]);
  const [items, setItems] = useState<UniformItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNorm, setEditingNorm] = useState<UniformNorm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    code: '',
    name: '',
    companyName: '',
    divisionId: '',
    divisionName: '',
    departmentId: '',
    departmentName: '',
    subDepartmentId: '',
    subDepartmentName: '',
    subDepartmentIds: [] as string[],
    subDepartmentNames: [] as string[],
    jobTitle: '',
    employeeGroup: 'all',
    cycleType: 'none',
    cycleMonths: 0,
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: '',
    priority: 10,
    conditionNote: '',
    isExceptionAllowed: true,
    status: 'active' as 'active' | 'inactive',
    details: [] as UniformNormDetail[],
  });

  // Multi-select Phòng ban con
  const [subDeptDropdownOpen, setSubDeptDropdownOpen] = useState(false);
  const [subDeptSearch, setSubDeptSearch] = useState('');
  const subDeptDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!subDeptDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (subDeptDropdownRef.current && !subDeptDropdownRef.current.contains(event.target as Node)) {
        setSubDeptDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [subDeptDropdownOpen]);

  const availableSubDepartments = useMemo(() => {
    return subDepartments.filter(
      (s) =>
        (!form.divisionId || s.divisionId === form.divisionId) &&
        (!form.departmentId || s.departmentId === form.departmentId)
    );
  }, [subDepartments, form.divisionId, form.departmentId]);

  const filteredSubDepartments = useMemo(() => {
    const q = subDeptSearch.trim().toLowerCase();
    if (!q) return availableSubDepartments;
    return availableSubDepartments.filter((s) => s.name.toLowerCase().includes(q));
  }, [availableSubDepartments, subDeptSearch]);

  const toggleSubDepartment = (sub: SubDepartment) => {
    setForm((prev) => {
      const exists = prev.subDepartmentIds.includes(sub.id);
      const nextIds = exists
        ? prev.subDepartmentIds.filter((id) => id !== sub.id)
        : [...prev.subDepartmentIds, sub.id];
      const nextNames = nextIds
        .map((id) => subDepartments.find((s) => s.id === id)?.name || prev.subDepartmentNames[prev.subDepartmentIds.indexOf(id)] || '')
        .filter(Boolean);
      return {
        ...prev,
        subDepartmentIds: nextIds,
        subDepartmentNames: nextNames,
        subDepartmentId: nextIds.join(','),
        subDepartmentName: nextNames.join(', '),
      };
    });
  };

  const selectAllFilteredSubDepartments = () => {
    setForm((prev) => {
      const mergedIds = Array.from(new Set([...prev.subDepartmentIds, ...filteredSubDepartments.map((s) => s.id)]));
      const mergedNames = mergedIds
        .map((id) => subDepartments.find((s) => s.id === id)?.name || '')
        .filter(Boolean);
      return {
        ...prev,
        subDepartmentIds: mergedIds,
        subDepartmentNames: mergedNames,
        subDepartmentId: mergedIds.join(','),
        subDepartmentName: mergedNames.join(', '),
      };
    });
  };

  const clearSubDepartments = () => {
    setForm((prev) => ({
      ...prev,
      subDepartmentIds: [],
      subDepartmentNames: [],
      subDepartmentId: '',
      subDepartmentName: '',
    }));
  };

  // Preview modal
  const [previewRows, setPreviewRows] = useState<UniformNormPreviewRow[] | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  // History modal
  const [historyRows, setHistoryRows] = useState<Array<{ id: string; action: string; actorName: string; summary: string; createdAt: string }> | null>(null);
  const [historyTitle, setHistoryTitle] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [normsRes, itemsRes] = await Promise.all([uniformApi.getNorms(), uniformApi.getItems({ status: 'active' })]);
      setNorms(normsRes);
      setItems(itemsRes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingNorm(null);
    setForm({
      code: '',
      name: '',
      companyName: '',
      divisionId: '',
      divisionName: '',
      departmentId: '',
      departmentName: '',
      subDepartmentId: '',
      subDepartmentName: '',
      subDepartmentIds: [],
      subDepartmentNames: [],
      jobTitle: '',
      employeeGroup: 'all',
      cycleType: 'none',
      cycleMonths: 0,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      effectiveTo: '',
      priority: 10,
      conditionNote: '',
      isExceptionAllowed: true,
      status: 'active',
      details: items.length > 0 ? [{ itemId: items[0].id, quantity: 2, note: '' }] : [],
    });
    setSubDeptSearch('');
    setSubDeptDropdownOpen(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (n: UniformNorm) => {
    setEditingNorm(n);
    const initialSubIds =
      Array.isArray(n.subDepartmentIds) && n.subDepartmentIds.length > 0
        ? n.subDepartmentIds
        : n.subDepartmentId
          ? n.subDepartmentId.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
    const initialSubNames =
      Array.isArray(n.subDepartmentNames) && n.subDepartmentNames.length > 0
        ? n.subDepartmentNames
        : initialSubIds.length > 0
          ? initialSubIds.map((id) => subDepartments.find((s) => s.id === id)?.name || '').filter(Boolean)
          : n.subDepartmentName
            ? [n.subDepartmentName]
            : [];
    setForm({
      code: n.code,
      name: n.name,
      companyName: n.companyName || '',
      divisionId: n.divisionId || '',
      divisionName: n.divisionName || '',
      departmentId: n.departmentId || '',
      departmentName: n.departmentName || '',
      subDepartmentId: initialSubIds.join(','),
      subDepartmentName: initialSubNames.join(', '),
      subDepartmentIds: initialSubIds,
      subDepartmentNames: initialSubNames,
      jobTitle: n.jobTitle || '',
      employeeGroup: n.employeeGroup || 'all',
      cycleType: n.cycleType,
      cycleMonths: n.cycleMonths,
      effectiveFrom: n.effectiveFrom,
      effectiveTo: n.effectiveTo || '',
      priority: n.priority,
      conditionNote: n.conditionNote || '',
      isExceptionAllowed: n.isExceptionAllowed,
      status: n.status,
      details: n.details.map((d) => ({ itemId: d.itemId, quantity: d.quantity, note: d.note || '' })),
    });
    setSubDeptSearch('');
    setSubDeptDropdownOpen(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.code.trim() || !form.name.trim()) {
      setFormError('Vui lòng nhập Mã và Tên bộ định mức.');
      return;
    }
    if (form.details.length === 0) {
      setFormError('Vui lòng thêm ít nhất 1 loại đồng phục vào định mức.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        effectiveTo: form.effectiveTo || null,
      };
      if (editingNorm) {
        await uniformApi.updateNorm(editingNorm.id, payload);
      } else {
        await uniformApi.createNorm(payload);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi lưu định mức');
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (norm?: UniformNorm) => {
    setPreviewLoading(true);
    setPreviewTitle(norm ? `Xem trước nhân viên áp dụng: ${norm.code} - ${norm.name}` : 'Xem trước toàn bộ nhân viên theo định mức hiện hành');
    setPreviewRows([]);
    try {
      const res = await uniformApi.previewNorm({ normId: norm?.id });
      setPreviewRows(res.preview);
    } catch (err) {
      showAlert({
        title: 'Lỗi xem trước',
        message: err instanceof Error ? err.message : 'Lỗi xem trước',
        type: 'error',
      });
      setPreviewRows(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenHistory = async (norm: UniformNorm) => {
    setHistoryTitle(`Lịch sử thay đổi định mức: ${norm.code} - ${norm.name}`);
    try {
      const rows = await uniformApi.getNormHistory(norm.id);
      setHistoryRows(rows);
    } catch (err) {
      showAlert({
        title: 'Lỗi tải lịch sử',
        message: err instanceof Error ? err.message : 'Lỗi tải lịch sử',
        type: 'error',
      });
    }
  };

  const handleToggleStatus = async (norm: UniformNorm) => {
    const next = norm.status === 'active' ? 'inactive' : 'active';
    await uniformApi.toggleNormStatus(norm.id, next);
    await loadData();
  };

  const handleDelete = (norm: UniformNorm) => {
    showConfirm({
      title: 'Xác nhận xóa bộ định mức',
      message: `Xác nhận xóa bộ định mức "${norm.name}"?`,
      type: 'error',
      confirmText: 'Xóa',
      onConfirm: async () => {
        try {
          await uniformApi.deleteNorm(norm.id);
          await loadData();
        } catch (err) {
          showAlert({
            title: 'Không thể xóa định mức',
            message: err instanceof Error ? err.message : 'Không thể xóa định mức',
            type: 'warning',
          });
        }
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-blue-700" />
            Thiết lập Định mức Cấp phát Đồng phục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Xây dựng định mức theo phòng ban, chức danh, nhóm nhân viên, chu kỳ cấp phát và độ ưu tiên áp dụng
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handlePreview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Xem trước toàn bộ NV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tạo bộ định mức
          </button>
        </div>
      </div>

      {/* Norms list */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
            Đang tải danh sách định mức...
          </div>
        ) : norms.length === 0 ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
            Chưa có bộ định mức nào. Hãy nhấn "Tạo bộ định mức" để thiết lập chính sách cấp phát đồng phục.
          </div>
        ) : (
          norms.map((norm) => (
            <div key={norm.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-xs">{norm.code}</span>
                    <h3 className="text-sm font-bold text-slate-900">{norm.name}</h3>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">
                      v{norm.version} • Ưu tiên {norm.priority}
                    </span>
                    {norm.status === 'active' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Đang áp dụng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                        <Ban className="w-3 h-3" /> Ngừng áp dụng
                      </span>
                    )}
                    {norm.conflictWith && norm.conflictWith.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Xung đột với: {norm.conflictWith.join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>
                      Phạm vi:{' '}
                      <strong>
                        {norm.departmentName || norm.divisionName || norm.companyName || 'Toàn công ty'}
                        {norm.subDepartmentNames && norm.subDepartmentNames.length > 0
                          ? ` / ${norm.subDepartmentNames.join(', ')}`
                          : norm.subDepartmentName
                            ? ` / ${norm.subDepartmentName}`
                            : ''}
                      </strong>
                    </span>
                    <span>
                      Chức danh: <strong>{norm.jobTitle || 'Tất cả'}</strong>
                    </span>
                    <span>
                      Nhóm NV: <strong>{GROUP_LABELS[norm.employeeGroup || 'all'] || norm.employeeGroup}</strong>
                    </span>
                    <span>
                      Hiệu lực: <strong>{norm.effectiveFrom}</strong> → <strong>{norm.effectiveTo || 'Không thời hạn'}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePreview(norm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> Xem trước
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenHistory(norm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" /> Lịch sử
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(norm)}
                    className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                    title="Điều chỉnh định mức"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(norm)}
                    className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                    title="Bật/tắt"
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(norm)}
                    className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                    title="Xóa"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Detail items */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                {norm.details.map((d) => (
                  <div
                    key={d.itemId}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-2"
                  >
                    <span className="font-semibold text-slate-800">{d.itemName}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-700 text-white font-bold text-[11px]">
                      {d.quantity} {d.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add/Edit Norm Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {editingNorm ? 'Điều chỉnh bộ định mức cấp phát' : 'Tạo mới bộ định mức cấp phát'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {formError && <div className="p-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">{formError}</div>}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã định mức *</label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="VD: DM-VP-2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Tên bộ định mức *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="VD: Định mức nhân viên khối Văn phòng 2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Công ty / Chi nhánh (Đơn vị)</label>
                  <input
                    type="text"
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    placeholder="Để trống = Tất cả"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Khối</label>
                  <select
                    value={form.divisionId}
                    onChange={(e) => {
                      const div = divisions.find((d) => d.id === e.target.value);
                      setForm({
                        ...form,
                        divisionId: e.target.value,
                        divisionName: div?.name || '',
                        departmentId: '',
                        departmentName: '',
                        subDepartmentId: '',
                        subDepartmentName: '',
                        subDepartmentIds: [],
                        subDepartmentNames: [],
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Tất cả khối</option>
                    {divisions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phòng ban</label>
                  <select
                    value={form.departmentId}
                    onChange={(e) => {
                      const dept = departments.find((d) => d.id === e.target.value);
                      setForm({
                        ...form,
                        departmentId: e.target.value,
                        departmentName: dept?.name || '',
                        subDepartmentId: '',
                        subDepartmentName: '',
                        subDepartmentIds: [],
                        subDepartmentNames: [],
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Tất cả phòng ban</option>
                    {departments
                      .filter((d) => !form.divisionId || d.divisionId === form.divisionId)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="relative" ref={subDeptDropdownRef}>
                  <label className="block font-semibold text-slate-700 mb-1">Phòng ban con / Tổ</label>
                  <button
                    type="button"
                    onClick={() => setSubDeptDropdownOpen((prev) => !prev)}
                    title={form.subDepartmentNames.length > 0 ? form.subDepartmentNames.join(', ') : 'Tất cả bộ phận con'}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white flex items-center justify-between gap-2 text-left hover:border-slate-300 cursor-pointer"
                  >
                    <span className={`truncate ${form.subDepartmentIds.length > 0 ? 'text-slate-900 font-medium' : 'text-slate-700'}`}>
                      {form.subDepartmentIds.length === 0
                        ? 'Tất cả bộ phận con'
                        : form.subDepartmentIds.length === 1
                          ? form.subDepartmentNames[0] || 'Đã chọn 1 bộ phận con'
                          : `Đã chọn ${form.subDepartmentIds.length} bộ phận con`}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${subDeptDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {form.subDepartmentIds.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {form.subDepartmentIds.map((id, idx) => {
                        const label = form.subDepartmentNames[idx] || subDepartments.find((s) => s.id === id)?.name || id;
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium"
                          >
                            <span className="truncate max-w-[180px]">{label}</span>
                            <button
                              type="button"
                              onClick={() => toggleSubDepartment({ id, name: label } as SubDepartment)}
                              className="text-blue-500 hover:text-blue-800 cursor-pointer"
                              aria-label={`Bỏ chọn ${label}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {subDeptDropdownOpen && (
                    <div className="absolute left-0 right-0 min-w-[300px] z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                      <div className="p-2 border-b border-slate-100 space-y-1.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={subDeptSearch}
                            onChange={(e) => setSubDeptSearch(e.target.value)}
                            placeholder="Tìm phòng ban con..."
                            className="w-full pl-7 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-blue-400"
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] px-0.5">
                          <button
                            type="button"
                            onClick={selectAllFilteredSubDepartments}
                            disabled={filteredSubDepartments.length === 0}
                            className="text-blue-600 hover:text-blue-800 font-semibold disabled:opacity-40 cursor-pointer"
                          >
                            Chọn tất cả ({filteredSubDepartments.length})
                          </button>
                          <button
                            type="button"
                            onClick={clearSubDepartments}
                            disabled={form.subDepartmentIds.length === 0}
                            className="text-slate-500 hover:text-slate-800 font-medium disabled:opacity-40 cursor-pointer"
                          >
                            Tất cả (Bỏ chọn)
                          </button>
                        </div>
                      </div>
                      <div className="max-h-60 overflow-y-auto p-1.5">
                        {filteredSubDepartments.length === 0 ? (
                          <div className="px-3 py-4 text-center text-[11px] text-slate-400">
                            Không có phòng ban con phù hợp
                          </div>
                        ) : (
                          filteredSubDepartments.map((s) => {
                            const checked = form.subDepartmentIds.includes(s.id);
                            return (
                              <label
                                key={s.id}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer text-xs ${
                                  checked ? 'bg-blue-50 text-blue-900 font-medium' : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSubDepartment(s)}
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span className="truncate">{s.name}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức danh / Vị trí</label>
                  <input
                    type="text"
                    value={form.jobTitle}
                    onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                    placeholder="VD: Công nhân, Bảo vệ..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhóm nhân viên</label>
                  <select
                    value={form.employeeGroup}
                    onChange={(e) => setForm({ ...form, employeeGroup: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">Tất cả nhân viên</option>
                    <option value="office">Nhân viên văn phòng</option>
                    <option value="production">Nhân viên sản xuất</option>
                    <option value="new_hire">Nhân viên mới (&le; 90 ngày)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Độ ưu tiên (Cao = ưu tiên)</label>
                  <input
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Áp dụng từ ngày *</label>
                  <input
                    type="date"
                    required
                    value={form.effectiveFrom}
                    onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Đến ngày (để trống nếu vô thời hạn)</label>
                  <input
                    type="date"
                    value={form.effectiveTo}
                    onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Detail items */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Chi tiết đồng phục được cấp trong định mức *</span>
                  <button
                    type="button"
                    onClick={() =>
                      items.length > 0 &&
                      setForm({
                        ...form,
                        details: [...form.details, { itemId: items[0].id, quantity: 1, note: '' }],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 font-semibold rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm dòng
                  </button>
                </div>
                {form.details.map((det, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div className="col-span-6">
                      <select
                        value={det.itemId}
                        onChange={(e) => {
                          const next = [...form.details];
                          next[idx] = { ...next[idx], itemId: e.target.value };
                          setForm({ ...form, details: next });
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      >
                        {items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.code} - {it.name} ({it.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={det.quantity}
                        onChange={(e) => {
                          const next = [...form.details];
                          next[idx] = { ...next[idx], quantity: Math.max(1, Number(e.target.value)) };
                          setForm({ ...form, details: next });
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white text-center font-bold"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="text"
                        value={det.note || ''}
                        onChange={(e) => {
                          const next = [...form.details];
                          next[idx] = { ...next[idx], note: e.target.value };
                          setForm({ ...form, details: next });
                        }}
                        placeholder="Ghi chú..."
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                      />
                    </div>
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, details: form.details.filter((_, i) => i !== idx) })}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu bộ định mức'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewRows !== null && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{previewTitle}</h3>
                <p className="text-xs text-slate-500">Tổng số nhân viên khớp định mức: {previewRows.length}</p>
              </div>
              <button type="button" onClick={() => setPreviewRows(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {previewLoading ? (
                <div className="py-10 text-center text-xs text-slate-400">Đang tính toán định mức cho nhân viên...</div>
              ) : previewRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">Không có nhân viên nào khớp định mức này.</div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3">MSNV</th>
                      <th className="py-2.5 px-3">Họ tên</th>
                      <th className="py-2.5 px-3">Phòng ban</th>
                      <th className="py-2.5 px-3">Chức danh</th>
                      <th className="py-2.5 px-3">Định mức áp dụng</th>
                      <th className="py-2.5 px-3">Chi tiết cấp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.slice(0, 200).map((r) => (
                      <tr key={r.employeeId} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold">{r.msnv}</td>
                        <td className="py-2 px-3 font-medium">{r.fullName}</td>
                        <td className="py-2 px-3 text-slate-600">{r.department}</td>
                        <td className="py-2 px-3 text-slate-600">{r.jobTitle || '—'}</td>
                        <td className="py-2 px-3">
                          <span className="font-semibold text-blue-700">{r.normCode}</span>
                          {r.hasConflict && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Trùng: {r.conflictNorms.join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {r.items.map((it) => `${it.itemName} (${it.quantity} ${it.unit})`).join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyRows !== null && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{historyTitle}</h3>
              <button type="button" onClick={() => setHistoryRows(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2 text-xs">
              {historyRows.length === 0 ? (
                <div className="py-8 text-center text-slate-400">Chưa có lịch sử thay đổi.</div>
              ) : (
                historyRows.map((h) => (
                  <div key={h.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{h.actorName}</span>
                      <span>{new Date(h.createdAt).toLocaleString('vi-VN')}</span>
                    </div>
                    <div className="font-medium text-slate-900 mt-1">{h.summary}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {NoticeModal}
    </div>
  );
};
