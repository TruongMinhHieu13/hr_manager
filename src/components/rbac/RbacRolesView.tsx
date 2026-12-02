import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Plus,
  Copy,
  Edit3,
  Trash2,
  Search,
  CheckSquare,
  Square,
  ShieldAlert,
  Save,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  Lock,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { RbacPermissionItem, RbacRoleSummary } from '../../rbacTypes';
import { useAuth } from '../../auth/AuthContext';

export const RbacRolesView: React.FC = () => {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('rbac.role.create');
  const canUpdate = hasPermission('rbac.role.update');
  const canDelete = hasPermission('rbac.role.delete');

  const [roles, setRoles] = useState<RbacRoleSummary[]>([]);
  const [permissions, setPermissions] = useState<RbacPermissionItem[]>([]);
  const [moduleLabels, setModuleLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Create / Edit Role Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RbacRoleSummary | null>(null);
  const [roleForm, setRoleForm] = useState({ code: '', name: '', description: '', status: 'active' });
  const [savingRole, setSavingRole] = useState(false);

  // Permission Matrix Configurator State
  const [configuringRole, setConfiguringRole] = useState<RbacRoleSummary | null>(null);
  const [selectedPermIds, setSelectedPermIds] = useState<Set<string>>(new Set());
  const [initialPermIds, setInitialPermIds] = useState<Set<string>>(new Set());
  const [selectedModuleCode, setSelectedModuleCode] = useState<string>('ALL');
  const [moduleSearch, setModuleSearch] = useState('');
  const [permSearch, setPermSearch] = useState('');
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set());
  const [savingPerms, setSavingPerms] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesData, permData] = await Promise.all([rbacApi.getRoles(), rbacApi.getPermissions()]);
      setRoles(rolesData);
      setPermissions(permData.permissions);
      setModuleLabels(permData.moduleLabels || {});
      setExpandedModules(new Set(Object.keys(permData.moduleLabels || {})));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhóm quyền.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const filteredRoles = useMemo(() => {
    return roles.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          r.code.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [roles, searchTerm, statusFilter]);

  const moduleGroups = useMemo(() => {
    const map = new Map<string, RbacPermissionItem[]>();
    for (const p of permissions) {
      if (!map.has(p.moduleCode)) map.set(p.moduleCode, []);
      map.get(p.moduleCode)!.push(p);
    }
    return Array.from(map.entries()).map(([moduleCode, items]) => ({
      moduleCode,
      moduleName: moduleLabels[moduleCode] || items[0]?.moduleName || moduleCode,
      items,
    }));
  }, [permissions, moduleLabels]);

  const openCreateModal = () => {
    setEditingRole(null);
    setRoleForm({ code: '', name: '', description: '', status: 'active' });
    setRoleModalOpen(true);
  };

  const openEditModal = (role: RbacRoleSummary) => {
    setEditingRole(role);
    setRoleForm({
      code: role.code,
      name: role.name,
      description: role.description || '',
      status: role.status,
    });
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRole(true);
    setError('');
    try {
      if (editingRole) {
        await rbacApi.updateRole(editingRole.id, {
          name: roleForm.name,
          description: roleForm.description,
          status: roleForm.status,
        });
        showNotice(`Đã cập nhật nhóm quyền "${roleForm.name}".`);
      } else {
        await rbacApi.createRole({
          code: roleForm.code,
          name: roleForm.name,
          description: roleForm.description,
          status: roleForm.status,
        });
        showNotice(`Đã tạo nhóm quyền mới "${roleForm.name}".`);
      }
      setRoleModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi lưu nhóm quyền.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleCopyRole = async (role: RbacRoleSummary) => {
    try {
      await rbacApi.copyRole(role.id);
      showNotice(`Đã sao chép nhóm quyền "${role.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi sao chép nhóm quyền.');
    }
  };

  const handleDeleteRole = async (role: RbacRoleSummary) => {
    if (!window.confirm(`Bạn có chắc muốn xóa nhóm quyền "${role.name}" (${role.code})?`)) return;
    try {
      await rbacApi.deleteRole(role.id);
      showNotice(`Đã xóa nhóm quyền "${role.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa nhóm quyền.');
    }
  };

  const openConfigurePermissions = async (role: RbacRoleSummary) => {
    setError('');
    try {
      const detail = await rbacApi.getRoleDetail(role.id);
      const idSet = new Set(detail.permissionIds);
      setConfiguringRole(detail.role);
      setSelectedPermIds(idSet);
      setInitialPermIds(new Set(idSet));
      setSelectedModuleCode('ALL');
      setModuleSearch('');
      setPermSearch('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải quyền của nhóm.');
    }
  };

  const isDirty = useMemo(() => {
    if (selectedPermIds.size !== initialPermIds.size) return true;
    for (const id of selectedPermIds) {
      if (!initialPermIds.has(id)) return true;
    }
    return false;
  }, [selectedPermIds, initialPermIds]);

  const togglePermission = (perm: RbacPermissionItem) => {
    if (!canUpdate || configuringRole?.code === 'SUPER_ADMIN' || perm.isAdminOnly) return;
    setSelectedPermIds((prev) => {
      const next = new Set(prev);
      if (next.has(perm.id)) next.delete(perm.id);
      else next.add(perm.id);
      return next;
    });
  };

  const toggleModuleAll = (items: RbacPermissionItem[], select: boolean) => {
    if (!canUpdate || configuringRole?.code === 'SUPER_ADMIN') return;
    setSelectedPermIds((prev) => {
      const next = new Set(prev);
      for (const p of items) {
        if (p.isAdminOnly) continue;
        if (select) next.add(p.id);
        else next.delete(p.id);
      }
      return next;
    });
  };

  const selectAllSystem = (select: boolean) => {
    if (!canUpdate || configuringRole?.code === 'SUPER_ADMIN') return;
    if (!select) {
      setSelectedPermIds(new Set());
      return;
    }
    setSelectedPermIds(new Set(permissions.filter((p) => !p.isAdminOnly).map((p) => p.id)));
  };

  const handleSavePermissions = async () => {
    if (!configuringRole) return;
    setSavingPerms(true);
    setError('');
    try {
      await rbacApi.updateRolePermissions(configuringRole.id, Array.from(selectedPermIds));
      setInitialPermIds(new Set(selectedPermIds));
      showNotice(`Đã lưu ${selectedPermIds.size} quyền cho nhóm "${configuringRole.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi lưu cấu hình quyền.');
    } finally {
      setSavingPerms(false);
    }
  };

  // Màn hình Thiết lập quyền dạng cây
  if (configuringRole) {
    const isSuperRole = configuringRole.code === 'SUPER_ADMIN';
    const filteredModules = moduleGroups.filter(
      (m) => !moduleSearch.trim() || m.moduleName.toLowerCase().includes(moduleSearch.toLowerCase())
    );
    const activeModules =
      selectedModuleCode === 'ALL'
        ? filteredModules
        : filteredModules.filter((m) => m.moduleCode === selectedModuleCode);

    return (
      <div className="space-y-4">
        {/* Top bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (isDirty && !window.confirm('Bạn có thay đổi chưa lưu. Bạn chắc chắn muốn quay lại?')) return;
                setConfiguringRole(null);
              }}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">
                  Thiết lập quyền: {configuringRole.name}
                </h1>
                <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                  {configuringRole.code}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Đã chọn <strong>{selectedPermIds.size}</strong> / {permissions.length} quyền chức năng
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSuperRole && canUpdate && (
              <>
                <button
                  type="button"
                  onClick={() => selectAllSystem(true)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  Chọn toàn bộ (trừ ADMIN CHÍNH)
                </button>
                <button
                  type="button"
                  onClick={() => selectAllSystem(false)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 cursor-pointer"
                >
                  Bỏ chọn tất cả
                </button>
                <button
                  type="button"
                  disabled={!isDirty}
                  onClick={() => setSelectedPermIds(new Set(initialPermIds))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 text-slate-700 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Hủy thay đổi
                </button>
                <button
                  type="button"
                  disabled={savingPerms || !isDirty}
                  onClick={handleSavePermissions}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg shadow-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPerms ? 'Đang lưu...' : 'Lưu cấu hình'}
                </button>
              </>
            )}
          </div>
        </div>

        {isSuperRole && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Nhóm quyền <strong>ADMIN CHÍNH</strong> luôn có toàn quyền hệ thống (bao gồm quyền xóa file Import gốc) và được bảo vệ không thể chỉnh sửa.
            </span>
          </div>
        )}

        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Split Tree Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Module Tree */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  Cây Module Hệ Thống
                </span>
                <div className="flex gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpandedModules(new Set(moduleGroups.map((m) => m.moduleCode)))}
                    className="text-blue-700 hover:underline cursor-pointer"
                  >
                    Mở tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setExpandedModules(new Set())}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Thu gọn
                  </button>
                </div>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Tìm kiếm module..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="max-h-[600px] overflow-y-auto p-2 space-y-1">
              <button
                type="button"
                onClick={() => setSelectedModuleCode('ALL')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  selectedModuleCode === 'ALL' ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>Tất cả module</span>
                <span className="text-[10px] opacity-80">
                  {selectedPermIds.size}/{permissions.length}
                </span>
              </button>

              {filteredModules.map((mod) => {
                const checkedCount = mod.items.filter((p) => selectedPermIds.has(p.id)).length;
                const isSelected = selectedModuleCode === mod.moduleCode;
                const isExpanded = expandedModules.has(mod.moduleCode);
                return (
                  <div key={mod.moduleCode} className="space-y-0.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedModules((prev) => {
                            const next = new Set(prev);
                            if (next.has(mod.moduleCode)) next.delete(mod.moduleCode);
                            else next.add(mod.moduleCode);
                            return next;
                          })
                        }
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedModuleCode(mod.moduleCode)}
                        className={`flex-1 flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          isSelected ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{mod.moduleName}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                            checkedCount > 0 ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {checkedCount}/{mod.items.length}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Permission Detail Checkboxes */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Chi tiết quyền chức năng
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                  placeholder="Tìm tên hoặc mã quyền..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
              {activeModules.map((mod) => {
                const visibleItems = mod.items.filter((p) => {
                  if (!permSearch.trim()) return true;
                  const q = permSearch.toLowerCase();
                  return (
                    p.name.toLowerCase().includes(q) ||
                    p.code.toLowerCase().includes(q) ||
                    (p.description || '').toLowerCase().includes(q)
                  );
                });
                if (visibleItems.length === 0) return null;

                const selectableItems = visibleItems.filter((p) => !p.isAdminOnly);
                const allSelected =
                  selectableItems.length > 0 && selectableItems.every((p) => selectedPermIds.has(p.id));

                return (
                  <div key={mod.moduleCode} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                      <span className="text-xs font-bold text-slate-800">{mod.moduleName}</span>
                      {!isSuperRole && canUpdate && selectableItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleModuleAll(visibleItems, !allSelected)}
                          className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {allSelected ? 'Bỏ chọn module' : 'Chọn tất cả module'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {visibleItems.map((perm) => {
                        const checked = isSuperRole || selectedPermIds.has(perm.id);
                        const disabled = isSuperRole || !canUpdate || perm.isAdminOnly;
                        return (
                          <label
                            key={perm.id}
                            onClick={() => !disabled && togglePermission(perm)}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs transition-colors ${
                              disabled ? 'opacity-65 cursor-not-allowed bg-slate-50/50' : 'cursor-pointer hover:bg-blue-50/40'
                            } ${checked ? 'border-blue-200 bg-blue-50/30' : 'border-slate-200'}`}
                          >
                            <span className="mt-0.5 text-blue-700 shrink-0">
                              {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-800 flex flex-wrap items-center gap-1.5">
                                <span>{perm.name}</span>
                                {perm.isSensitive && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                                    Nhạy cảm
                                  </span>
                                )}
                                {perm.isAdminOnly && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold flex items-center gap-0.5">
                                    <ShieldAlert className="w-3 h-3" />
                                    ADMIN CHÍNH
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5">{perm.code}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Màn hình Danh sách nhóm quyền
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-blue-700" />
            Quản Lý Nhóm Quyền &amp; Thiết Lập Quyền
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tạo không giới hạn nhóm quyền, sao chép và cấu hình chi tiết quyền theo từng module chức năng
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm nhóm quyền
          </button>
        )}
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo mã, tên hoặc mô tả nhóm quyền..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="inactive">Ngừng hoạt động</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="px-4 py-3">Mã nhóm quyền</th>
                <th className="px-4 py-3">Tên nhóm quyền</th>
                <th className="px-4 py-3">Mô tả</th>
                <th className="px-4 py-3 text-center">Tài khoản</th>
                <th className="px-4 py-3 text-center">Số quyền</th>
                <th className="px-4 py-3 text-center">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : filteredRoles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Không tìm thấy nhóm quyền nào.
                  </td>
                </tr>
              ) : (
                filteredRoles.map((role) => (
                  <tr key={role.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">{role.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{role.name}</span>
                        {role.isSystem && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                            Hệ thống
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 max-w-xs truncate">{role.description || '—'}</td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700">{role.userCount ?? 0}</td>
                    <td className="px-4 py-3 text-center font-semibold text-blue-700">{role.permissionCount ?? 0}</td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          role.status === 'active'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {role.status === 'active' ? 'Hoạt động' : 'Ngừng'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openConfigurePermissions(role)}
                          className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-semibold cursor-pointer"
                        >
                          Thiết lập quyền
                        </button>
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => handleCopyRole(role)}
                            title="Sao chép nhóm quyền"
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canUpdate && !role.isSystem && (
                          <button
                            type="button"
                            onClick={() => openEditModal(role)}
                            title="Chỉnh sửa"
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && !role.isSystem && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(role)}
                            title="Xóa nhóm quyền"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Thêm/Sửa Nhóm quyền */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRole}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {editingRole ? 'Chỉnh sửa nhóm quyền' : 'Thêm nhóm quyền mới'}
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mã nhóm quyền *</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingRole)}
                  value={roleForm.code}
                  onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                  placeholder="VD: HR_RECRUITMENT"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên nhóm quyền *</label>
                <input
                  type="text"
                  required
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                  placeholder="VD: Chuyên viên Tuyển dụng"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mô tả</label>
                <textarea
                  rows={3}
                  value={roleForm.description}
                  onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Trạng thái</label>
                <select
                  value={roleForm.status}
                  onChange={(e) => setRoleForm({ ...roleForm, status: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="active">Đang hoạt động</option>
                  <option value="inactive">Ngừng hoạt động</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingRole}
                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer"
              >
                {savingRole ? 'Đang lưu...' : 'Lưu nhóm quyền'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
