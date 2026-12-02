export interface RbacRoleSummary {
  id: string;
  code: string;
  name: string;
  description?: string;
  isSystem: boolean;
  status: 'active' | 'inactive' | string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  userCount?: number;
  permissionCount?: number;
  assignedAt?: string;
  assignedBy?: string;
}

export interface RbacPermissionItem {
  id: string;
  code: string;
  name: string;
  moduleCode: string;
  moduleName?: string;
  groupCode: string;
  description?: string;
  isSensitive: boolean;
  isAdminOnly: boolean;
  status: string;
  assignedRoleCount?: number;
  isUnassigned?: boolean;
  isOrphaned?: boolean;
}

export interface SystemMenuItem {
  id: string;
  code: string;
  parentCode: string;
  name: string;
  orderIndex: number;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email?: string;
  phone?: string;
  employeeId?: string | null;
  isSuperAdmin: boolean;
  status: 'active' | 'locked' | 'inactive' | string;
  lastLoginAt?: string | null;
  createdAt?: string;
  employeeMsnv?: string;
  employeeFullName?: string;
  employeeDepartment?: string;
  roles: RbacRoleSummary[];
  permissions: string[];
  allowedMenus: string[];
  linkedEmployee?: {
    id: string;
    msnv: string;
    fullName: string;
    department: string;
    chucVu?: string;
  } | null;
  permissionDetails?: Array<{
    code: string;
    name: string;
    moduleCode: string;
    groupCode: string;
    isSensitive: boolean;
    isAdminOnly: boolean;
    sources: string[];
  }>;
}

export interface ImportHistoryItem {
  id: string;
  importCode: string;
  moduleCode: string;
  moduleName: string;
  originalFileName: string;
  fileExtension: string;
  fileSize: number;
  fileMimeType?: string;
  fileHash: string;
  importedBy: string;
  importedByName: string;
  startedAt: string;
  completedAt: string;
  totalRows: number;
  successRows: number;
  failedRows: number;
  status: 'success' | 'partial' | 'failed' | string;
  errorSummary?: string;
  hasErrorFile?: boolean;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedByName?: string;
  deletionReason?: string;
  createdAt: string;
}

export interface ImportHistoryDetailRow {
  id: string;
  rowNumber: number;
  recordIdentifier: string;
  status: 'success' | 'failed';
  errorMessage: string;
  resultData?: Record<string, unknown>;
}

export interface AuditLogItem {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  action: string;
  moduleCode: string;
  targetId: string;
  description: string;
  oldData?: unknown;
  newData?: unknown;
  ipAddress: string;
  status: string;
  createdAt: string;
}

export interface LoginLogItem {
  id: string;
  userId: string;
  username: string;
  ipAddress: string;
  userAgent: string;
  status: 'success' | 'failed' | 'logout' | 'locked' | string;
  failureReason: string;
  createdAt: string;
}

export interface RbacDashboardData {
  users: {
    total: number;
    active: number;
    locked: number;
    superAdmins: number;
  };
  roles: {
    total: number;
    active: number;
  };
  permissions: {
    total: number;
  };
  unassignedUsersCount: number;
  imports: {
    total: number;
    failed: number;
    partial: number;
    last7Days: number;
  };
  recentImports: ImportHistoryItem[];
  recentAudits: AuditLogItem[];
}
