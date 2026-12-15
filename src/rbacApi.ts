import { apiFetch } from './auth/fetchInterceptor';
import {
  AuditLogItem,
  AuthUser,
  ImportHistoryDetailRow,
  ImportHistoryItem,
  LoginLogItem,
  RbacDashboardData,
  RbacPermissionItem,
  RbacRoleSummary,
  SystemMenuItem,
} from './rbacTypes';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await apiFetch(`${API_BASE}${url}`, options);
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Phản hồi không hợp lệ từ máy chủ (HTTP ${res.status}).`);
  }
  if (!res.ok || !json.success) {
    throw new Error((json.error as string) || `Lỗi máy chủ (HTTP ${res.status})`);
  }
  return json as T;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc nội dung file.'));
    reader.readAsDataURL(file);
  });
}

export const rbacApi = {
  // Auth
  async login(
    username: string,
    password: string,
    rememberMe = false
  ): Promise<{ token: string; user: AuthUser; rememberMe?: boolean; expiresAt?: string }> {
    return apiJson('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, rememberMe }),
    });
  },
  async syncFirebaseUser(): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>('/auth/firebase-sync', {
      method: 'POST',
    });
    return res.user;
  },
  async logout(): Promise<void> {
    await apiJson('/auth/logout', { method: 'POST' });
  },
  async getMe(): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>('/auth/me');
    return res.user;
  },
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await apiJson('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  // Dashboard
  async getDashboard(): Promise<RbacDashboardData> {
    const res = await apiJson<{ data: RbacDashboardData }>('/rbac/dashboard');
    return res.data;
  },

  // Users
  async getUsers(params?: { search?: string; status?: string; roleId?: string }): Promise<AuthUser[]> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.roleId) qs.set('roleId', params.roleId);
    const res = await apiJson<{ users: AuthUser[] }>(`/rbac/users?${qs.toString()}`);
    return res.users;
  },
  async getUserDetail(id: string): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>(`/rbac/users/${encodeURIComponent(id)}`);
    return res.user;
  },
  async createUser(payload: {
    username: string;
    password: string;
    fullName: string;
    email?: string;
    phone?: string;
    employeeId?: string | null;
    roleIds?: string[];
    isSuperAdmin?: boolean;
  }): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>('/rbac/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.user;
  },
  async updateUser(
    id: string,
    payload: { fullName: string; email?: string; phone?: string; employeeId?: string | null; isSuperAdmin?: boolean }
  ): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>(`/rbac/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.user;
  },
  async assignUserRoles(id: string, roleIds: string[]): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>(`/rbac/users/${encodeURIComponent(id)}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleIds }),
    });
    return res.user;
  },
  async updateUserStatus(id: string, status: 'active' | 'locked' | 'inactive'): Promise<void> {
    await apiJson(`/rbac/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
  },
  async resetUserPassword(id: string, newPassword: string): Promise<void> {
    await apiJson(`/rbac/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
  },

  // Roles
  async getRoles(): Promise<RbacRoleSummary[]> {
    const res = await apiJson<{ roles: RbacRoleSummary[] }>('/rbac/roles');
    return res.roles;
  },
  async getRoleDetail(id: string): Promise<{ role: RbacRoleSummary; permissionIds: string[]; permissionCodes: string[] }> {
    return apiJson(`/rbac/roles/${encodeURIComponent(id)}`);
  },
  async createRole(payload: { code: string; name: string; description?: string; status?: string }): Promise<{ id: string }> {
    return apiJson('/rbac/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async copyRole(id: string, payload?: { code?: string; name?: string }): Promise<{ id: string }> {
    return apiJson(`/rbac/roles/${encodeURIComponent(id)}/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
  },
  async updateRole(id: string, payload: { name: string; description?: string; status?: string }): Promise<void> {
    await apiJson(`/rbac/roles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async updateRolePermissions(id: string, permissionIds: string[]): Promise<void> {
    await apiJson(`/rbac/roles/${encodeURIComponent(id)}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissionIds }),
    });
  },
  async deleteRole(id: string): Promise<void> {
    await apiJson(`/rbac/roles/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Permissions Catalog
  async getPermissions(): Promise<{
    permissions: RbacPermissionItem[];
    menus: SystemMenuItem[];
    menuPermissions: Array<{ menuCode: string; permissionCode: string }>;
    moduleLabels: Record<string, string>;
  }> {
    return apiJson('/rbac/permissions');
  },
  async syncPermissions(): Promise<{ menuCount: number; permissionCount: number }> {
    return apiJson('/rbac/permissions/sync', { method: 'POST' });
  },

  // Import Histories (Centralized)
  async getImportHistories(params?: {
    moduleCode?: string;
    status?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: ImportHistoryItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    if (params?.moduleCode) qs.set('moduleCode', params.moduleCode);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiJson(`/import-histories?${qs.toString()}`);
  },
  async getImportHistoryDetail(
    id: string,
    detailStatus?: 'all' | 'success' | 'failed'
  ): Promise<{ item: ImportHistoryItem; details: ImportHistoryDetailRow[] }> {
    const qs = detailStatus && detailStatus !== 'all' ? `?detailStatus=${detailStatus}` : '';
    return apiJson(`/import-histories/${encodeURIComponent(id)}${qs}`);
  },
  async recordImportHistory(payload: {
    moduleCode: string;
    moduleName?: string;
    originalFileName: string;
    fileBase64?: string;
    fileMimeType?: string;
    startedAt?: string;
    completedAt?: string;
    totalRows: number;
    successRows: number;
    failedRows: number;
    status?: 'success' | 'partial' | 'failed';
    errorSummary?: string;
    details?: Array<{
      rowNumber: number;
      recordIdentifier?: string;
      status: 'success' | 'failed';
      errorMessage?: string;
    }>;
    errorFileBase64?: string;
    errorFileName?: string;
  }): Promise<void> {
    await apiJson('/import-histories/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  async downloadImportFile(id: string, originalFileName: string): Promise<void> {
    const res = await apiFetch(`${API_BASE}/import-histories/${encodeURIComponent(id)}/download`);
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error((errJson as { error?: string }).error || 'Không thể tải file Import gốc.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = originalFileName || 'import_file.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  async downloadImportErrorFile(id: string, originalFileName: string): Promise<void> {
    const res = await apiFetch(`${API_BASE}/import-histories/${encodeURIComponent(id)}/download-error`);
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error((errJson as { error?: string }).error || 'Không thể tải file lỗi Import.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ERRORS_${originalFileName || 'import_file.xlsx'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  async deleteImportFileAdmin(id: string, reason: string): Promise<void> {
    await apiJson(`/import-histories/${encodeURIComponent(id)}/file`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
  },

  // Audit & Login Logs
  async getAuditLogs(params?: {
    search?: string;
    moduleCode?: string;
    action?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: AuditLogItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.moduleCode) qs.set('moduleCode', params.moduleCode);
    if (params?.action) qs.set('action', params.action);
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiJson(`/rbac/audit-logs?${qs.toString()}`);
  },
  async getLoginLogs(params?: {
    search?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: LoginLogItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.fromDate) qs.set('fromDate', params.fromDate);
    if (params?.toDate) qs.set('toDate', params.toDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiJson(`/rbac/login-logs?${qs.toString()}`);
  },
};
