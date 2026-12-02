import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit3,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  X,
  UserCheck,
} from 'lucide-react';
import { rbacApi } from '../../rbacApi';
import { AuthUser, RbacRoleSummary } from '../../rbacTypes';
import { Employee } from '../../types';
import { useAuth } from '../../auth/AuthContext';

interface RbacUsersViewProps {
  employees: Employee[];
}

export const RbacUsersView: React.FC<RbacUsersViewProps> = ({ employees }) => {
  const { hasPermission, isSuperAdmin: currentIsSuperAdmin, user: currentUser } = useAuth();
  const canCreate = hasPermission('rbac.user.create');
  const canUpdate = hasPermission('rbac.user.update');

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [roles, setRoles] = useState<RbacRoleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [form, setForm] = useState({
    username: '',
    password: '',
    fullName: '',
    email: '',
    phone: '',
    employeeId: '',
    roleIds: [] as string[],
    isSuperAdmin: false,
  });
  const [saving, setSaving] = useState(false);
  const [empSearchQuery, setEmpSearchQuery] = useState('');
  const [empDropdownOpen, setEmpDropdownOpen] = useState(false);

  // Detail modal (with effective permissions)
  const [detailUser, setDetailUser] = useState<AuthUser | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Reset Password modal
  const [resetUser, setResetUser] = useState<AuthUser | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [uList, rList] = await Promise.all([
        rbacApi.getUsers({ search: searchTerm, status: statusFilter, roleId: roleFilter }),
        rbacApi.getRoles(),
      ]);
      setUsers(uList);
      setRoles(rList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [statusFilter, roleFilter]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const openCreate = () => {
    setEditingUser(null);
    setForm({
      username: '',
      password: '',
      fullName: '',
      email: '',
      phone: '',
      employeeId: '',
      roleIds: [],
      isSuperAdmin: false,
    });
    setEmpSearchQuery('');
    setEmpDropdownOpen(false);
    setFormOpen(true);
  };

  const openEdit = (u: AuthUser) => {
    setEditingUser(u);
    setForm({
      username: u.username,
      password: '',
      fullName: u.fullName,
      email: u.email || '',
      phone: u.phone || '',
      employeeId: u.employeeId || '',
      roleIds: (u.roles || []).map((r) => r.id),
      isSuperAdmin: u.isSuperAdmin,
    });
    setEmpSearchQuery('');
    setEmpDropdownOpen(false);
    setFormOpen(true);
  };

  const toggleRoleInForm = (roleId: string) => {
    setForm((prev) => {
      const exists = prev.roleIds.includes(roleId);
      return {
        ...prev,
        roleIds: exists ? prev.roleIds.filter((id) => id !== roleId) : [...prev.roleIds, roleId],
      };
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingUser) {
        await rbacApi.updateUser(editingUser.id, {
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          employeeId: form.employeeId || null,
          isSuperAdmin: currentIsSuperAdmin ? form.isSuperAdmin : undefined,
        });
        await rbacApi.assignUserRoles(editingUser.id, form.roleIds);
        showNotice(`Đã cập nhật tài khoản "${editingUser.username}".`);
      } else {
        await rbacApi.createUser({
          username: form.username,
          password: form.password,
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          employeeId: form.employeeId || null,
          roleIds: form.roleIds,
          isSuperAdmin: currentIsSuperAdmin ? form.isSuperAdmin : false,
        });
        showNotice(`Đã tạo tài khoản "${form.username}".`);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi lưu tài khoản.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async (u: AuthUser) => {
    const nextStatus = u.status === 'active' ? 'locked' : 'active';
    const label = nextStatus === 'locked' ? 'khóa' : 'mở khóa';
    if (!window.confirm(`Bạn có chắc muốn ${label} tài khoản "${u.username}"?`)) return;
    try {
      await rbacApi.updateUserStatus(u.id, nextStatus);
      showNotice(`Đã ${label} tài khoản "${u.username}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thay đổi trạng thái tài khoản.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    try {
      await rbacApi.resetUserPassword(resetUser.id, newPassword);
      showNotice(`Đã đặt lại mật khẩu cho "${resetUser.username}".`);
      setResetUser(null);
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu.');
    }
  };

  const openDetail = async (u: AuthUser) => {
    setDetailLoading(true);
    setDetailUser(u);
    try {
      const full = await rbacApi.getUserDetail(u.id);
      setDetailUser(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải chi tiết tài khoản.');
    } finally {
      setDetailLoading(false);
    }
  };

  const availableRoles = useMemo(() => {
    return roles.filter((r) => currentIsSuperAdmin || r.code !== 'SUPER_ADMIN');
  }, [roles, currentIsSuperAdmin]);

  const selectedLinkedEmployee = useMemo(() => {
    if (!form.employeeId) return null;
    return employees.find((e) => e.id === form.employeeId) || null;
  }, [employees, form.employeeId]);

  const filteredEmployeesForLink = useMemo(() => {
    const stripAccents = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();

    const hrEmployees = employees.filter((emp) => {
      const deptText = stripAccents(
        `${emp.department || ''} ${emp.phongBan || ''} ${emp.phongBanCon || ''} ${emp.boPhan || ''} ${emp.khoi || ''}`
      );
      return deptText.includes('nhan luc');
    });

    const q = stripAccents(empSearchQuery);
    if (!q) return hrEmployees.slice(0, 30);
    return hrEmployees
      .filter((emp) => {
        const msnv = stripAccents(emp.msnv || '');
        const name = stripAccents(emp.fullName || '');
        const dept = stripAccents(emp.department || '');
        return msnv.includes(q) || name.includes(q) || dept.includes(q);
      })
      .slice(0, 30);
  }, [employees, empSearchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-700" />
            Quản Lý Tài Khoản Người Dùng
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản lý tài khoản đăng nhập, liên kết hồ sơ nhân viên, gán nhiều nhóm quyền và kiểm tra quyền hiệu lực
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tạo tài khoản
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

      {/* Filter bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
            placeholder="Tìm theo tên đăng nhập, họ tên, email..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả nhóm quyền</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="locked">Đã khóa</option>
          <option value="inactive">Ngừng kích hoạt</option>
        </select>
        <button
          type="button"
          onClick={loadData}
          className="px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
        >
          Tìm kiếm
        </button>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Nhân viên liên kết</th>
                <th className="px-4 py-3">Liên hệ</th>
                <th className="px-4 py-3">Nhóm quyền</th>
                <th className="px-4 py-3">Đăng nhập gần nhất</th>
                <th className="px-4 py-3 text-center">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Đang tải danh sách tài khoản...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Không có tài khoản nào phù hợp.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span>{u.fullName}</span>
                        {u.isSuperAdmin && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-0.5">
                            <ShieldAlert className="w-3 h-3" />
                            ADMIN CHÍNH
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">@{u.username}</div>
                    </td>
                    <td className="px-4 py-3">
                      {u.employeeMsnv ? (
                        <div>
                          <span className="font-semibold text-slate-700">{u.employeeMsnv}</span> - {u.employeeFullName}
                          <div className="text-[10px] text-slate-400">{u.employeeDepartment}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{u.email || '—'}</div>
                      <div className="text-[10px] text-slate-400">{u.phone || ''}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roles && u.roles.length > 0 ? (
                          u.roles.map((r) => (
                            <span
                              key={r.id}
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                            >
                              {r.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-amber-600 font-semibold">Chưa gán nhóm</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('vi-VN') : 'Chưa đăng nhập'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.status === 'active'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {u.status === 'active' ? 'Hoạt động' : u.status === 'locked' ? 'Đã khóa' : 'Ngừng'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(u)}
                          title="Xem chi tiết & quyền hiệu lực"
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canUpdate && (!u.isSuperAdmin || currentIsSuperAdmin) && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              title="Sửa & Gán nhóm quyền"
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetUser(u);
                                setNewPassword('');
                              }}
                              title="Đặt lại mật khẩu"
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            {u.id !== currentUser?.id && (
                              <button
                                type="button"
                                onClick={() => handleToggleLock(u)}
                                title={u.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                className={`p-1.5 rounded-lg cursor-pointer ${
                                  u.status === 'active'
                                    ? 'text-slate-500 hover:text-rose-700 hover:bg-rose-50'
                                    : 'text-emerald-600 hover:bg-emerald-50'
                                }`}
                              >
                                {u.status === 'active' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </>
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

      {/* Modal Tạo / Sửa tài khoản */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUser}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? `Cập nhật tài khoản: ${editingUser.username}` : 'Tạo tài khoản mới'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên đăng nhập *</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingUser)}
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
              {!editingUser && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mật khẩu (≥ 6 ký tự) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div className={editingUser ? '' : 'sm:col-span-2'}>
                <label className="block font-semibold text-slate-700 mb-1">Họ và tên *</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Số điện thoại</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2 relative">
                <label className="block font-semibold text-slate-700 mb-1">Liên kết hồ sơ nhân viên</label>
                {selectedLinkedEmployee ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-blue-800">{selectedLinkedEmployee.msnv}</span>
                      <span className="mx-1.5 text-slate-400">-</span>
                      <span className="font-semibold text-slate-900">{selectedLinkedEmployee.fullName}</span>
                      <span className="ml-1.5 text-[11px] text-slate-500">({selectedLinkedEmployee.department})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, employeeId: '' });
                        setEmpSearchQuery('');
                        setEmpDropdownOpen(true);
                      }}
                      title="Bỏ liên kết / Chọn nhân viên khác"
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={empSearchQuery}
                      onFocus={() => setEmpDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setEmpDropdownOpen(false), 180)}
                      onChange={(e) => {
                        setEmpSearchQuery(e.target.value);
                        setEmpDropdownOpen(true);
                      }}
                      placeholder="Tìm nhân sự phòng Nhân lực (theo tên hoặc MSNV)..."
                      className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    {empDropdownOpen && (
                      <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                        <button
                          type="button"
                          onMouseDown={() => {
                            setForm({ ...form, employeeId: '' });
                            setEmpSearchQuery('');
                            setEmpDropdownOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-slate-500 hover:bg-slate-50 cursor-pointer"
                        >
                          -- Không liên kết --
                        </button>
                        {filteredEmployeesForLink.length === 0 ? (
                          <div className="px-3 py-3 text-center text-slate-400">
                            Không tìm thấy nhân viên phù hợp.
                          </div>
                        ) : (
                          filteredEmployeesForLink.map((emp) => (
                            <button
                              key={emp.id}
                              type="button"
                              onMouseDown={() => {
                                setForm({ ...form, employeeId: emp.id });
                                setEmpSearchQuery('');
                                setEmpDropdownOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-blue-50 cursor-pointer flex items-center justify-between gap-2"
                            >
                              <div className="truncate">
                                <span className="font-mono font-bold text-blue-700">{emp.msnv}</span>
                                <span className="mx-1.5 text-slate-400">-</span>
                                <span className="font-semibold text-slate-900">{emp.fullName}</span>
                              </div>
                              <span className="text-[10px] text-slate-500 shrink-0">{emp.department}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-700">Gán nhóm quyền (có thể chọn nhiều nhóm)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 border border-slate-200 rounded-lg">
                {availableRoles.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.roleIds.includes(r.id)}
                      onChange={() => toggleRoleInForm(r.id)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="font-medium text-slate-800">{r.name}</span>
                  </label>
                ))}
              </div>
            </div>

            {currentIsSuperAdmin && (
              <label className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isSuperAdmin}
                  onChange={(e) => setForm({ ...form, isSuperAdmin: e.target.checked })}
                  className="rounded border-rose-400 text-rose-700"
                />
                <span className="font-semibold">
                  Cấp đặc quyền ADMIN CHÍNH (Toàn quyền hệ thống &amp; xóa file Import gốc)
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer"
              >
                {saving ? 'Đang lưu...' : 'Lưu tài khoản'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Chi tiết tài khoản & Quyền hiệu lực */}
      {detailUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Chi tiết tài khoản &amp; Quyền hiệu lực: {detailUser.fullName}
                </h3>
              </div>
              <button type="button" onClick={() => setDetailUser(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div><span className="text-slate-500">Tên đăng nhập:</span> <strong className="font-mono">{detailUser.username}</strong></div>
                <div><span className="text-slate-500">Trạng thái:</span> <strong>{detailUser.status === 'active' ? 'Đang hoạt động' : 'Đã khóa'}</strong></div>
                <div><span className="text-slate-500">Email:</span> <strong>{detailUser.email || '—'}</strong></div>
                <div>
                  <span className="text-slate-500">Nhân viên liên kết:</span>{' '}
                  <strong>{detailUser.linkedEmployee ? `${detailUser.linkedEmployee.msnv} - ${detailUser.linkedEmployee.fullName}` : '—'}</strong>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2">Nhóm quyền được gán ({detailUser.roles?.length || 0})</h4>
                <div className="space-y-1.5">
                  {detailUser.roles?.map((r) => (
                    <div key={r.id} className="flex items-center justify-between px-3 py-2 bg-blue-50/60 border border-blue-200 rounded-lg">
                      <span className="font-semibold text-blue-900">{r.name} ({r.code})</span>
                      <span className="text-[11px] text-slate-500">
                        Gán bởi {r.assignedBy || 'system'} {r.assignedAt ? `lúc ${new Date(r.assignedAt).toLocaleString('vi-VN')}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2">
                  Quyền hiệu lực tổng hợp ({detailLoading ? '...' : detailUser.permissionDetails?.length || 0})
                </h4>
                {detailLoading ? (
                  <div className="text-slate-400 py-4 text-center">Đang tổng hợp quyền hiệu lực...</div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <tr>
                          <th className="px-3 py-2">Module</th>
                          <th className="px-3 py-2">Chức năng</th>
                          <th className="px-3 py-2">Nguồn cấp quyền</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detailUser.permissionDetails || []).map((p) => (
                          <tr key={p.code}>
                            <td className="px-3 py-2 font-semibold text-slate-700">{p.moduleCode}</td>
                            <td className="px-3 py-2">
                              <div>{p.name}</div>
                              <div className="font-mono text-[10px] text-slate-400">{p.code}</div>
                            </td>
                            <td className="px-3 py-2 text-blue-700 font-medium">{(p.sources || []).join(', ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Đặt lại mật khẩu */}
      {resetUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleResetPassword} className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Đặt lại mật khẩu: {resetUser.username}</h3>
            <div className="text-xs">
              <label className="block font-semibold text-slate-700 mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetUser(null)} className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg cursor-pointer">
                Hủy
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer">
                Xác nhận đặt lại
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
