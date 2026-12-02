import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileCheck,
  Search,
  Filter,
  RefreshCw,
  Download,
  Edit3,
  Trash2,
  Printer,
  History,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
  Save,
  FileSignature,
  Calendar,
  Building2,
  DollarSign,
  AlertTriangle,
  Pin,
  MoreHorizontal,
  FilePlus2,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { exportStyledExcelTable } from '../utils/excelExport';
import { ContractRecord, Employee } from '../types';
import { api } from '../api';
import { DocumentGeneratorModal } from './DocumentGeneratorModal';
import { ContractHistoryModal } from './ContractHistoryModal';
import { NotificationModal } from './NotificationModal';
import { ErrorBoundary } from './ErrorBoundary';

interface CreatedContractsViewProps {
  employees: Employee[];
  onRefreshData?: () => Promise<void>;
  onBatchUpdateEmployees?: (updatedList: Employee[]) => void;
}

const STATUS_OPTIONS = [
  'Hiệu lực',
  'Phụ lục',
  'Đã tái ký',
  'Đã thay thế',
  'Hết hiệu lực',
  'Đã chấm dứt',
];

const CONTRACT_TYPE_OPTIONS = [
  { code: 'HĐTV', name: 'Hợp đồng thử việc' },
  { code: 'HĐĐT', name: 'Hợp đồng đào tạo' },
  { code: 'HĐXĐTH', name: 'HĐLĐ xác định thời hạn' },
  { code: 'HĐKXĐ', name: 'HĐLĐ không xác định thời hạn' },
  { code: 'PLHĐ', name: 'Phụ lục hợp đồng' },
];

function getStatusBadgeClass(status?: string): string {
  switch (status) {
    case 'Hiệu lực':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Phụ lục':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'Đã tái ký':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Đã thay thế':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Hết hiệu lực':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Đã chấm dứt':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function parseContractNumberValue(contractNumber?: string): number {
  if (!contractNumber) return -1;
  const match = String(contractNumber).match(/(\d+)/);
  if (!match) return -1;
  const num = parseInt(match[1], 10);
  return Number.isNaN(num) ? -1 : num;
}

function parseDateTimestamp(dateStr?: unknown): number {
  if (!dateStr) return -1;
  const s = String(dateStr).trim();
  if (!s) return -1;
  const dmy = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmy) {
    const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return Number.isNaN(d.getTime()) ? -1 : d.getTime();
  }
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return Number.isNaN(d.getTime()) ? -1 : d.getTime();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? -1 : parsed.getTime();
}

function formatCreatedAt(val: unknown): string {
  if (!val) return '—';
  const d = new Date(String(val));
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = [
  'bg-fuchsia-500',
  'bg-blue-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-violet-500',
  'bg-rose-500',
  'bg-cyan-600',
  'bg-indigo-500',
];

function getAvatarColorClass(name?: string): string {
  if (!name) return AVATAR_COLORS[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function getContractTypeLabel(contractType?: string, contractTypeName?: string): string {
  if (contractTypeName && contractTypeName.trim()) return contractTypeName.trim();
  const found = CONTRACT_TYPE_OPTIONS.find((o) => o.code === contractType);
  if (found) return found.name;
  return contractType || '-';
}

function formatMoneyInput(val?: string): string {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

export const CreatedContractsView: React.FC<CreatedContractsViewProps> = ({
  employees,
  onRefreshData,
  onBatchUpdateEmployees,
}) => {
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // View mode: Danh sách chính vs DS trùng mã số HĐ
  const [viewMode, setViewMode] = useState<'list' | 'duplicates'>('list');
  const [duplicateSearch, setDuplicateSearch] = useState('');

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [signedFilter, setSignedFilter] = useState<'all' | 'signed' | 'unsigned'>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Edit Modal State
  const [editingContract, setEditingContract] = useState<ContractRecord | null>(null);
  const [editForm, setEditForm] = useState<Partial<ContractRecord>>({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Confirm Modal State
  const [deletingContract, setDeletingContract] = useState<ContractRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Document Generator & History Modal State
  const [generatorTargetEmployees, setGeneratorTargetEmployees] = useState<Employee[]>([]);
  const [isDocGeneratorOpen, setIsDocGeneratorOpen] = useState(false);
  const [docGeneratorTemplateHint, setDocGeneratorTemplateHint] = useState<string | undefined>(undefined);
  const [historyEmployee, setHistoryEmployee] = useState<Employee | null>(null);

  // Nhập Lương / Công việc / Bậc / Ngạch trước khi tạo phụ lục
  const [addendumDrafts, setAddendumDrafts] = useState<
    Array<{
      contract: ContractRecord;
      soPhuLuc: string;
      ngayHieuLuc: string;
      luongCu: string;
      luongMoi: string;
      bacCu: string;
      bacMoi: string;
      ngachCu: string;
      ngachMoi: string;
      congViecCu: string;
      congViecMoi: string;
    }>
  >([]);

  // Nhập mức tiền Hiệu quả công việc (HQCV) trước khi tạo HĐ HQCV
  const [hqcvDrafts, setHqcvDrafts] = useState<
    Array<{
      contract: ContractRecord;
      soHdHqcv: string;
      ngayHieuLuc: string;
      tienHqcv: string;
      congViec: string;
      ghiChuHqcv: string;
    }>
  >([]);

  // Row Action Menu State (...)
  const [openMenu, setOpenMenu] = useState<{
    contract: ContractRecord;
    top: number;
    left: number;
  } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleClose = () => setOpenMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', handleClose);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClose);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  // Notification Modal
  const [notification, setNotification] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  }>({
    isOpen: false,
    type: 'info',
    title: '',
    message: '',
  });

  const employeeMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const contractCountByEmployee = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of contracts) {
      if (!c.employeeId) continue;
      counts.set(c.employeeId, (counts.get(c.employeeId) || 0) + 1);
    }
    return counts;
  }, [contracts]);

  const duplicateContractData = useMemo(() => {
    const map = new Map<string, ContractRecord[]>();
    for (const c of contracts) {
      const raw = String(c.contractNumber || '').trim();
      if (!raw) continue;
      const norm = raw.replace(/^0+/, '') || '0';
      if (!map.has(norm)) map.set(norm, []);
      map.get(norm)!.push(c);
    }
    const groups: Array<{ normalizedNumber: string; items: ContractRecord[] }> = [];
    let totalEmployees = 0;
    for (const [norm, items] of map.entries()) {
      if (items.length < 2) continue;
      totalEmployees += items.length;
      groups.push({ normalizedNumber: norm, items });
    }
    groups.sort((a, b) => {
      const na = parseInt(a.normalizedNumber, 10);
      const nb = parseInt(b.normalizedNumber, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
      return b.normalizedNumber.localeCompare(a.normalizedNumber, 'vi');
    });
    return { groups, totalEmployees };
  }, [contracts]);

  const filteredDuplicateGroups = useMemo(() => {
    const q = duplicateSearch.trim().toLowerCase();
    if (!q) return duplicateContractData.groups;
    return duplicateContractData.groups.filter((g) => {
      if (g.normalizedNumber.toLowerCase().includes(q)) return true;
      return g.items.some((c) =>
        `${c.contractNumber || ''} ${c.msnv || ''} ${c.fullName || ''} ${c.department || ''} ${c.contractType || ''}`
          .toLowerCase()
          .includes(q)
      );
    });
  }, [duplicateContractData.groups, duplicateSearch]);

  const handleExportDuplicateExcel = () => {
    const rows: Array<Record<string, unknown>> = [];
    let idx = 1;
    for (const g of filteredDuplicateGroups) {
      for (const c of g.items) {
        rows.push({
          STT: idx++,
          'Nhóm số HĐ trùng': g.normalizedNumber,
          'Số HĐ hiện tại': c.contractNumber || '',
          MSNV: c.msnv || '',
          'Họ và tên': c.fullName || '',
          'Loại HĐ': c.contractType || '',
          'Phòng ban': c.department || '',
          'Tình trạng ký': c.isSigned ? 'Đã ký' : 'Chưa ký',
          'Ngày ký': c.signDate || '',
          'Trạng thái': c.status || '',
        });
      }
    }
    if (rows.length === 0) {
      setNotification({
        isOpen: true,
        type: 'warning',
        title: 'Không có dữ liệu',
        message: 'Không có hợp đồng trùng nào để xuất Excel.',
      });
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TrungMaSoHD');
    XLSX.writeFile(wb, `DS_Trung_Ma_So_Hop_Dong_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const loadContracts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await api.getContracts();
      setContracts(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể tải danh sách hợp đồng đã tạo';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);

  const contractTypes = useMemo(() => {
    const set = new Set<string>();
    for (const c of contracts) {
      if (c.contractType) set.add(c.contractType);
    }
    return Array.from(set);
  }, [contracts]);

  const stats = useMemo(() => {
    let active = 0;
    let renewed = 0;
    let expired = 0;
    for (const c of contracts) {
      if (c.status === 'Hiệu lực') active++;
      else if (c.status === 'Đã tái ký' || c.status === 'Đã thay thế') renewed++;
      else if (c.status === 'Hết hiệu lực' || c.status === 'Đã chấm dứt') expired++;
    }
    return {
      total: contracts.length,
      active,
      renewed,
      expired,
    };
  }, [contracts]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = contracts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (typeFilter !== 'all' && c.contractType !== typeFilter) return false;
      if (signedFilter === 'signed' && !c.isSigned) return false;
      if (signedFilter === 'unsigned' && c.isSigned) return false;
      if (!q) return true;
      const haystack = [
        c.contractNumber,
        c.msnv,
        c.fullName,
        c.contractType,
        c.contractTypeName,
        c.department,
        c.position,
        c.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
    return [...list].sort((a, b) => {
      // Ưu tiên bản ghi hợp đồng thực tế trong bảng contracts lên trước bản ghi tổng hợp từ employees
      const isLegacyA = a.id.startsWith('emp_ctr_') ? 1 : 0;
      const isLegacyB = b.id.startsWith('emp_ctr_') ? 1 : 0;
      if (isLegacyA !== isLegacyB) return isLegacyA - isLegacyB;

      // Trong nhóm bản ghi contracts: mới tạo / mới cập nhật nhất lên trước
      if (isLegacyA === 0) {
        const createdA = parseDateTimestamp(a.createdAt || a.updatedAt);
        const createdB = parseDateTimestamp(b.createdAt || b.updatedAt);
        if (createdB !== createdA) return createdB - createdA;
      }

      const signedA = a.isSigned ? 1 : 0;
      const signedB = b.isSigned ? 1 : 0;
      if (signedB !== signedA) return signedB - signedA;

      const signDateA = parseDateTimestamp(a.signDate);
      const signDateB = parseDateTimestamp(b.signDate);
      if (signDateB !== signDateA) return signDateB - signDateA;

      const numA = parseContractNumberValue(a.contractNumber);
      const numB = parseContractNumberValue(b.contractNumber);
      if (numB !== numA) return numB - numA;
      return String(b.contractNumber || '').localeCompare(String(a.contractNumber || ''), 'vi');
    });
  }, [contracts, searchQuery, statusFilter, typeFilter, signedFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredContracts.length / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedContracts = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredContracts.slice(start, start + pageSize);
  }, [filteredContracts, safeCurrentPage, pageSize]);

  const visiblePageNumbers = useMemo(() => {
    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safeCurrentPage > 3) {
      pages.push('ellipsis-start');
    }
    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (safeCurrentPage < totalPages - 2) {
      pages.push('ellipsis-end');
    }
    pages.push(totalPages);
    return pages;
  }, [totalPages, safeCurrentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, typeFilter, signedFilter, pageSize]);

  const toggleSelectAllPage = () => {
    const pageIds = paginatedContracts.map((c) => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const buildEmployeeForContract = (c: ContractRecord): Employee => {
    const existing = employeeMap.get(c.employeeId);
    if (existing) {
      return {
        ...existing,
        soHd: c.contractNumber || existing.soHd,
        loaiHd: c.contractType || existing.loaiHd,
        thoiHan: c.duration || existing.thoiHan,
        tuNgay: c.startDate || existing.tuNgay,
        denNgay: c.endDate ?? existing.denNgay,
        luongChinhThuc: c.salary || existing.luongChinhThuc,
        luongThuViec: c.probationSalary || existing.luongThuViec,
        bacLuong: c.bacLuong || existing.bacLuong,
        ngachLuong: c.ngachLuong || existing.ngachLuong,
        ngayKyHopDong: c.signDate || existing.ngayKyHopDong,
      };
    }
    return {
      id: c.employeeId,
      msnv: c.msnv || '',
      fullName: c.fullName || '',
      department: c.department || '',
      chucVu: c.position || '',
      soHd: c.contractNumber || '',
      loaiHd: c.contractType || '',
      thoiHan: c.duration || '',
      tuNgay: c.startDate || '',
      denNgay: c.endDate || '',
      luongChinhThuc: c.salary || '',
      luongThuViec: c.probationSalary || '',
      bacLuong: c.bacLuong || '',
      ngachLuong: c.ngachLuong || '',
      ngayKyHopDong: c.signDate || '',
      joinDate: c.startDate || '',
      photoUrl: c.photoUrl || '',
      printCount: 0,
      lastPrintedAt: null,
      ownerId: c.ownerId || '',
    };
  };

  const handleOpenEdit = (c: ContractRecord) => {
    setEditingContract(c);
    setEditForm({
      contractNumber: c.contractNumber || '',
      contractType: c.contractType || 'HĐTV',
      contractTypeName: c.contractTypeName || '',
      duration: c.duration || '',
      startDate: c.startDate || '',
      endDate: c.endDate || '',
      signDate: c.signDate || '',
      status: c.status || 'Hiệu lực',
      salary: c.salary || '',
      probationSalary: c.probationSalary || '',
      bacLuong: c.bacLuong || '',
      ngachLuong: c.ngachLuong || '',
      department: c.department || '',
      position: c.position || '',
      note: c.note || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContract) return;
    setIsSavingEdit(true);
    try {
      const res = await api.updateContract(editingContract.id, editForm);
      setContracts((prev) =>
        prev.map((item) =>
          item.id === editingContract.id ? { ...item, ...res.contract } : item
        )
      );
      if (res.employee && onBatchUpdateEmployees) {
        onBatchUpdateEmployees([res.employee]);
      } else if (onRefreshData) {
        await onRefreshData();
      }
      setEditingContract(null);
      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Cập nhật thành công',
        message: `Đã lưu thay đổi cho hợp đồng số ${res.contract.contractNumber || editingContract.contractNumber || ''}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi cập nhật hợp đồng';
      setNotification({
        isOpen: true,
        type: 'error',
        title: 'Cập nhật thất bại',
        message: msg,
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleOpenAddendumGenerator = (targets: ContractRecord[]) => {
    if (targets.length === 0) {
      setNotification({
        isOpen: true,
        type: 'warning',
        title: 'Chưa chọn hợp đồng',
        message: 'Vui lòng chọn ít nhất một hợp đồng để tạo phụ lục hợp đồng.',
      });
      return;
    }
    const todayStr = new Date().toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const drafts = targets.map((c) => {
      const emp = employeeMap.get(c.employeeId);
      const currentSalary = formatMoneyInput(
        c.salary || emp?.luongChinhThuc || c.probationSalary || emp?.luongThuViec || ''
      );
      const currentJob = emp?.congViec || c.position || emp?.chucVu || '';
      const currentBac = c.bacLuong || emp?.bacLuong || '';
      const currentNgach = c.ngachLuong || emp?.ngachLuong || '';
      const baseNum = String(c.contractNumber || '').trim();
      return {
        contract: c,
        soPhuLuc: baseNum ? `PL-${baseNum}` : 'PL-01',
        ngayHieuLuc: todayStr,
        luongCu: currentSalary,
        luongMoi: currentSalary,
        bacCu: currentBac,
        bacMoi: currentBac,
        ngachCu: currentNgach,
        ngachMoi: currentNgach,
        congViecCu: currentJob,
        congViecMoi: currentJob,
      };
    });
    setAddendumDrafts(drafts);
  };

  const handleProceedAddendumToTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (addendumDrafts.length === 0) return;
    const preparedEmployees = addendumDrafts.map((d) => {
      const baseEmp = buildEmployeeForContract(d.contract);
      return {
        ...baseEmp,
        luongChinhThuc: d.luongMoi,
        bacLuong: d.bacMoi,
        ngachLuong: d.ngachMoi,
        congViec: d.congViecMoi,
        chucVu: d.congViecMoi,
        tuNgay: d.ngayHieuLuc || baseEmp.tuNgay,
        extraData: {
          ...(baseEmp.extraData || {}),
          soPhuLuc: d.soPhuLuc,
          ngayHieuLuc: d.ngayHieuLuc,
          luongCu: d.luongCu,
          luongMoi: d.luongMoi,
          bacCu: d.bacCu,
          bacMoi: d.bacMoi,
          ngachCu: d.ngachCu,
          ngachMoi: d.ngachMoi,
          congViecCu: d.congViecCu,
          congViecMoi: d.congViecMoi,
        },
      };
    });
    setAddendumDrafts([]);
    setGeneratorTargetEmployees(preparedEmployees);
    setDocGeneratorTemplateHint('Phụ lục');
    setIsDocGeneratorOpen(true);
  };

  const handleOpenHqcvGenerator = (targets: ContractRecord[]) => {
    if (targets.length === 0) {
      setNotification({
        isOpen: true,
        type: 'warning',
        title: 'Chưa chọn hợp đồng',
        message: 'Vui lòng chọn ít nhất một hợp đồng để tạo HĐ HQCV.',
      });
      return;
    }
    const todayStr = new Date().toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const drafts = targets.map((c) => {
      const emp = employeeMap.get(c.employeeId);
      const baseNum = String(c.contractNumber || '').trim();
      return {
        contract: c,
        soHdHqcv: baseNum ? `HQCV-${baseNum}` : 'HQCV-01',
        ngayHieuLuc: todayStr,
        tienHqcv: '',
        congViec: emp?.congViec || c.position || emp?.chucVu || '',
        ghiChuHqcv: '',
      };
    });
    setHqcvDrafts(drafts);
  };

  const handleProceedHqcvToTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (hqcvDrafts.length === 0) return;
    const preparedEmployees = hqcvDrafts.map((d) => {
      const baseEmp = buildEmployeeForContract(d.contract);
      return {
        ...baseEmp,
        congViec: d.congViec,
        chucVu: d.congViec,
        tuNgay: d.ngayHieuLuc || baseEmp.tuNgay,
        extraData: {
          ...(baseEmp.extraData || {}),
          soHdHqcv: d.soHdHqcv,
          ngayHieuLuc: d.ngayHieuLuc,
          tienHqcv: d.tienHqcv,
          ghiChuHqcv: d.ghiChuHqcv,
        },
      };
    });
    setHqcvDrafts([]);
    setGeneratorTargetEmployees(preparedEmployees);
    setDocGeneratorTemplateHint('HQCV');
    setIsDocGeneratorOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingContract) return;
    setIsDeleting(true);
    try {
      await api.deleteContract(deletingContract.id);
      setContracts((prev) => prev.filter((c) => c.id !== deletingContract.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingContract.id);
        return next;
      });
      setDeletingContract(null);
      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Đã xóa hợp đồng',
        message: `Đã xóa bản ghi hợp đồng số ${deletingContract.contractNumber || deletingContract.id}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể xóa hợp đồng';
      setNotification({
        isOpen: true,
        type: 'error',
        title: 'Xóa thất bại',
        message: msg,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportExcel = async () => {
    const source =
      selectedIds.size > 0
        ? filteredContracts.filter((c) => selectedIds.has(c.id))
        : filteredContracts;

    if (source.length === 0) {
      setNotification({
        isOpen: true,
        type: 'warning',
        title: 'Không có dữ liệu',
        message: 'Không có hợp đồng nào phù hợp để xuất Excel.',
      });
      return;
    }

    const columns = [
      { header: 'STT', width: 7, align: 'center' as const },
      { header: 'Số hợp đồng', width: 15, align: 'center' as const },
      { header: 'MSNV', width: 12, align: 'center' as const },
      { header: 'Họ và tên', width: 25, align: 'left' as const },
      { header: 'Phòng ban', width: 24, align: 'left' as const },
      { header: 'Chức vụ', width: 20, align: 'left' as const },
      { header: 'Mã loại HĐ', width: 14, align: 'center' as const },
      { header: 'Tên loại HĐ', width: 28, align: 'left' as const },
      { header: 'Thời hạn', width: 14, align: 'center' as const },
      { header: 'Từ ngày', width: 14, align: 'center' as const },
      { header: 'Đến ngày', width: 14, align: 'center' as const },
      { header: 'Ngày ký', width: 14, align: 'center' as const },
      { header: 'Lương chính thức', width: 18, align: 'right' as const },
      { header: 'Lương thử việc', width: 18, align: 'right' as const },
      { header: 'Bậc lương', width: 14, align: 'center' as const },
      { header: 'Ngạch lương', width: 16, align: 'center' as const },
      { header: 'Trạng thái', width: 14, align: 'center' as const },
      { header: 'Ghi chú', width: 26, align: 'left' as const },
      { header: 'Ngày tạo', width: 18, align: 'center' as const },
    ];

    const rows = source.map((c, idx) => [
      idx + 1,
      c.contractNumber || '',
      c.msnv || '',
      c.fullName || '',
      c.department || '',
      c.position || '',
      c.contractType || '',
      c.contractTypeName || '',
      c.duration || '',
      c.startDate || '',
      c.endDate || '',
      c.signDate || '',
      c.salary || '',
      c.probationSalary || '',
      c.bacLuong || '',
      c.ngachLuong || '',
      c.status || '',
      c.note || '',
      formatCreatedAt(c.createdAt),
    ]);

    const dateTag = new Date().toISOString().slice(0, 10);
    await exportStyledExcelTable({
      sheetName: 'HopDongDaTao',
      title: 'DANH SÁCH HỢP ĐỒNG ĐÃ TẠO',
      fileName: `Danh_Sach_Hop_Dong_Da_Tao_${dateTag}.xlsx`,
      columns,
      rows,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <FileCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Quản lý hợp đồng đã tạo</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Tra cứu, chỉnh sửa, in lại văn bản và theo dõi trạng thái toàn bộ hợp đồng đã cấp số / tái ký
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadContracts}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() =>
              handleOpenAddendumGenerator(
                filteredContracts.filter((c) => selectedIds.has(c.id))
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-violet-600 text-white hover:bg-violet-700 transition-colors cursor-pointer shadow-xs"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Tạo phụ lục {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
          <button
            type="button"
            onClick={() =>
              handleOpenHqcvGenerator(
                filteredContracts.filter((c) => selectedIds.has(c.id))
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white hover:bg-amber-700 transition-colors cursor-pointer shadow-xs"
          >
            <DollarSign className="w-3.5 h-3.5" />
            Tạo HĐ HQCV {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
        </div>
      </div>

      {/* Page switcher tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-2xs">
        <button
          type="button"
          onClick={() => setViewMode('list')}
          className={`px-4 py-2 text-xs font-bold rounded-xl flex items-center gap-2 transition-colors cursor-pointer ${
            viewMode === 'list'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileCheck className="w-4 h-4" />
          <span>Danh sách hợp đồng đã tạo</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              viewMode === 'list' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {contracts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('duplicates')}
          className={`px-4 py-2 text-xs font-bold rounded-xl flex items-center gap-2 transition-colors cursor-pointer ${
            viewMode === 'duplicates'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-rose-50 hover:text-rose-700'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>DS nhân viên trùng mã số HĐ</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              viewMode === 'duplicates'
                ? 'bg-white/20 text-white'
                : duplicateContractData.totalEmployees > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {duplicateContractData.totalEmployees}
          </span>
        </button>
      </div>

      {viewMode === 'duplicates' ? (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={duplicateSearch}
                onChange={(e) => setDuplicateSearch(e.target.value)}
                placeholder="Tìm theo số HĐ trùng, MSNV, họ tên, phòng ban, loại HĐ..."
                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500"
              />
              {duplicateSearch && (
                <button
                  type="button"
                  onClick={() => setDuplicateSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportDuplicateExcel}
              disabled={filteredDuplicateGroups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel danh sách trùng
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {isLoading ? (
              <div className="p-12 text-center text-slate-500 text-sm">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
                Đang kiểm tra trùng mã số hợp đồng...
              </div>
            ) : filteredDuplicateGroups.length === 0 ? (
              <div className="p-12 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-800">
                  Không có hợp đồng nào bị trùng mã số HĐ!
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Hệ thống đã kiểm tra toàn bộ {contracts.length} hợp đồng (bao gồm cả trường hợp có số 0 ở đầu).
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-rose-50/70 border-b border-rose-200/70 text-[11px] font-bold text-rose-900 uppercase tracking-wider">
                      <th className="py-3 px-3">Số HĐ trùng</th>
                      <th className="py-3 px-3">Số HĐ gốc</th>
                      <th className="py-3 px-3">Nhân viên</th>
                      <th className="py-3 px-3">Loại HĐ</th>
                      <th className="py-3 px-3">Tình trạng ký</th>
                      <th className="py-3 px-3">Trạng thái</th>
                      <th className="py-3 px-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredDuplicateGroups.map((group) =>
                      group.items.map((c, idx) => (
                        <tr key={`${group.normalizedNumber}_${c.id}`} className="hover:bg-rose-50/20">
                          {idx === 0 && (
                            <td
                              rowSpan={group.items.length}
                              className="py-3 px-3 align-top border-r border-slate-100 bg-rose-50/40 whitespace-nowrap"
                            >
                              <span className="font-mono font-bold text-rose-700 bg-white border border-rose-200 px-2.5 py-1 rounded-lg inline-block">
                                #{group.normalizedNumber}
                              </span>
                              <div className="text-[11px] text-rose-600 font-semibold mt-1">
                                {group.items.length} hợp đồng trùng
                              </div>
                            </td>
                          )}
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-md">
                              {c.contractNumber || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{c.fullName || '—'}</div>
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-slate-700">{c.msnv || '—'}</span>
                              {c.department ? ` • ${c.department}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-block font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                              {c.contractType || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {c.isSigned ? (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Đã ký {c.signDate ? `(${c.signDate})` : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                Chưa ký
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(
                                c.status
                              )}`}
                            >
                              {c.status || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(c)}
                                className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                                title="Sửa số hợp đồng"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryEmployee(buildEmployeeForContract(c))}
                                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="Lịch sử hợp đồng"
                              >
                                <History className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingContract(c)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Xóa hợp đồng"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Tổng hợp đồng đã tạo</span>
            <FileSignature className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-num">{stats.total}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200/70 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700">Đang hiệu lực</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5 font-mono-num">{stats.active}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-blue-200/70 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-700">Đã tái ký / thay thế</span>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-blue-700 mt-1.5 font-mono-num">{stats.renewed}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-rose-200/70 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700">Hết hiệu lực / chấm dứt</span>
            <XCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-1.5 font-mono-num">{stats.expired}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo số HĐ, MSNV, họ tên, phòng ban, ghi chú..."
            className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="w-3.5 h-3.5" />
            <span className="font-medium">Lọc:</span>
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả loại HĐ</option>
            {contractTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={signedFilter}
            onChange={(e) => setSignedFilter(e.target.value as 'all' | 'signed' | 'unsigned')}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả tình trạng ký</option>
            <option value="signed">Đã ký hợp đồng</option>
            <option value="unsigned">Chưa ký (đã cấp số)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả trạng thái</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {error ? (
          <div className="p-8 text-center">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-800">{error}</p>
            <button
              type="button"
              onClick={loadContracts}
              className="mt-3 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-xl hover:bg-blue-700 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : isLoading ? (
          <div className="p-12 text-center text-slate-500 text-sm">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
            Đang tải danh sách hợp đồng đã tạo...
          </div>
        ) : filteredContracts.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <FileCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">Chưa có hợp đồng nào phù hợp</p>
            <p className="text-xs text-slate-400 mt-1">
              Hợp đồng sẽ được lưu vào đây khi bạn cấp số / xuất hợp đồng hoặc tái ký hợp đồng.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 divide-x divide-slate-200/70 text-[13px] font-semibold text-slate-700">
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          paginatedContracts.length > 0 &&
                          paginatedContracts.every((c) => selectedIds.has(c.id))
                        }
                        onChange={toggleSelectAllPage}
                        className="rounded border-slate-300 text-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">Ngày ký HĐ</th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Pin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Số hợp đồng</span>
                      </span>
                    </th>
                    <th className="py-3 px-4 whitespace-nowrap">Họ và tên NLĐ</th>
                    <th className="py-3 px-4 whitespace-nowrap">Vị trí công việc</th>
                    <th className="py-3 px-4 whitespace-nowrap">Loại hợp đồng</th>
                    <th className="py-3 px-4 whitespace-nowrap">Thời hạn hợp đồng</th>
                    <th className="py-3 px-3 w-14 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px] text-slate-700">
                  {paginatedContracts.map((c) => {
                    const isSelected = selectedIds.has(c.id);
                    const emp = employeeMap.get(c.employeeId);
                    const signDateDisplay = c.signDate || c.startDate || '-';
                    const positionDisplay = emp?.congViec || c.position || emp?.chucVu || '-';
                    const contractTypeDisplay = getContractTypeLabel(c.contractType, c.contractTypeName);
                    const durationDisplay = c.duration || '-';
                    const isMenuOpen = openMenu?.contract.id === c.id;

                    return (
                      <tr
                        key={c.id}
                        className={`hover:bg-slate-50/90 transition-colors ${
                          isSelected ? 'bg-blue-50/50' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(c.id)}
                            className="rounded border-slate-300 text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                          {signDateDisplay}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-800 font-medium">
                          {c.contractNumber || '-'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 ${getAvatarColorClass(
                                c.fullName
                              )}`}
                            >
                              {getInitials(c.fullName)}
                            </span>
                            <span className="text-slate-800 font-medium truncate max-w-[200px]" title={c.fullName || ''}>
                              {c.fullName || '-'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                          <span className="block truncate max-w-[200px]" title={positionDisplay}>
                            {positionDisplay}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                          <span className="block truncate max-w-[180px]" title={contractTypeDisplay}>
                            {contractTypeDisplay}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                          {durationDisplay}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap text-center">
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isMenuOpen) {
                                setOpenMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const menuWidth = 208;
                              const menuHeight = 244;
                              const left = Math.max(
                                8,
                                Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)
                              );
                              const openUpwards = rect.bottom + menuHeight > window.innerHeight - 12;
                              const top = openUpwards
                                ? Math.max(8, rect.top - menuHeight - 4)
                                : rect.bottom + 4;
                              setOpenMenu({ contract: c, top, left });
                            }}
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors cursor-pointer ${
                              isMenuOpen
                                ? 'bg-slate-200/80 text-slate-800'
                                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                            }`}
                            title="Thao tác"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {openMenu && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                style={{ top: openMenu.top, left: openMenu.left }}
                className="fixed z-50 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 text-xs animate-in fade-in zoom-in-95 duration-100"
              >
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    setGeneratorTargetEmployees([buildEmployeeForContract(target)]);
                    setDocGeneratorTemplateHint(undefined);
                    setIsDocGeneratorOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-blue-600 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="font-medium">In / Xuất văn bản</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    handleOpenAddendumGenerator([target]);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-violet-600 transition-colors cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4 text-violet-600 shrink-0" />
                  <span className="font-medium">Tạo phụ lục hợp đồng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    handleOpenHqcvGenerator([target]);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-amber-600 transition-colors cursor-pointer"
                >
                  <DollarSign className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="font-medium">Tạo HĐ HQCV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    handleOpenEdit(target);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-amber-600 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="font-medium">Chỉnh sửa hợp đồng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    setHistoryEmployee(buildEmployeeForContract(target));
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 hover:text-indigo-600 transition-colors cursor-pointer"
                >
                  <History className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="font-medium">Lịch sử hợp đồng</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    const target = openMenu.contract;
                    setOpenMenu(null);
                    setDeletingContract(target);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="font-medium">Xóa hợp đồng</span>
                </button>
              </div>
            )}

            {/* Footer phân trang của bảng */}
            <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Đang xem{' '}
                  <strong className="font-mono-num text-slate-800">
                    {filteredContracts.length === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1}
                  </strong>{' '}
                  -{' '}
                  <strong className="font-mono-num text-slate-800">
                    {Math.min(safeCurrentPage * pageSize, filteredContracts.length)}
                  </strong>{' '}
                  trong tổng số{' '}
                  <strong className="font-mono-num text-blue-700">
                    {filteredContracts.length}
                  </strong>{' '}
                  hợp đồng
                  {selectedIds.size > 0 && (
                    <span className="ml-2 font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[11px]">
                      Đang chọn: {selectedIds.size}
                    </span>
                  )}
                </span>

                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">Số dòng:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono-num font-semibold text-slate-700 focus:outline-none focus:border-blue-600 cursor-pointer"
                  >
                    <option value={10}>10 / trang</option>
                    <option value={20}>20 / trang</option>
                    <option value={50}>50 / trang</option>
                    <option value={100}>100 / trang</option>
                  </select>
                </div>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => setCurrentPage(1)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    title="Trang đầu"
                  >
                    <ChevronsLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Trước</span>
                  </button>

                  {visiblePageNumbers.map((item) =>
                    typeof item === 'number' ? (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCurrentPage(item)}
                        className={`min-w-[30px] h-7 px-2 rounded-lg font-mono-num font-bold text-xs transition-colors cursor-pointer ${
                          item === safeCurrentPage
                            ? 'bg-blue-700 text-white shadow-2xs'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {item}
                      </button>
                    ) : (
                      <span
                        key={item}
                        className="px-1.5 text-slate-400 font-mono-num select-none"
                      >
                        ...
                      </span>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                  >
                    <span>Sau</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() => setCurrentPage(totalPages)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    title="Trang cuối"
                  >
                    <ChevronsRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
        </>
      )}

      {/* Edit Contract Modal */}
      {editingContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Chỉnh sửa hợp đồng đã tạo</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {editingContract.fullName} ({editingContract.msnv})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingContract(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số hợp đồng</label>
                  <input
                    type="text"
                    value={editForm.contractNumber || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, contractNumber: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trạng thái</label>
                  <select
                    value={editForm.status || 'Hiệu lực'}
                    onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã loại hợp đồng</label>
                  <input
                    type="text"
                    list="contract-type-codes"
                    value={editForm.contractType || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const found = CONTRACT_TYPE_OPTIONS.find((o) => o.code === val);
                      setEditForm((p) => ({
                        ...p,
                        contractType: val,
                        contractTypeName: found ? found.name : p.contractTypeName,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                    required
                  />
                  <datalist id="contract-type-codes">
                    {CONTRACT_TYPE_OPTIONS.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.name}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên loại hợp đồng</label>
                  <input
                    type="text"
                    value={editForm.contractTypeName || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, contractTypeName: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Thời hạn</label>
                  <input
                    type="text"
                    value={editForm.duration || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, duration: e.target.value }))}
                    placeholder="VD: 60 NGÀY, 12 THÁNG..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày ký</label>
                  <input
                    type="text"
                    value={editForm.signDate || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, signDate: e.target.value }))}
                    placeholder="DD/MM/YYYY"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Từ ngày
                  </label>
                  <input
                    type="text"
                    value={editForm.startDate || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, startDate: e.target.value }))}
                    placeholder="DD/MM/YYYY"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Đến ngày
                  </label>
                  <input
                    type="text"
                    value={editForm.endDate || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, endDate: e.target.value }))}
                    placeholder="DD/MM/YYYY hoặc để trống"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                    Lương chính thức
                  </label>
                  <input
                    type="text"
                    value={editForm.salary || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, salary: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                    Lương thử việc
                  </label>
                  <input
                    type="text"
                    value={editForm.probationSalary || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, probationSalary: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngạch lương</label>
                  <input
                    type="text"
                    value={editForm.ngachLuong || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, ngachLuong: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bậc lương</label>
                  <input
                    type="text"
                    value={editForm.bacLuong || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, bacLuong: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    Phòng ban
                  </label>
                  <input
                    type="text"
                    value={editForm.department || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức vụ / Công việc</label>
                  <input
                    type="text"
                    value={editForm.position || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, position: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <textarea
                  rows={2}
                  value={editForm.note || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingContract(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSavingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deletingContract && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác nhận xóa hợp đồng</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Bạn có chắc chắn muốn xóa bản ghi hợp đồng số{' '}
                  <strong className="font-mono text-slate-900">
                    {deletingContract.contractNumber || deletingContract.id}
                  </strong>{' '}
                  của nhân viên <strong>{deletingContract.fullName}</strong>? Hành động này không thể hoàn tác.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setDeletingContract(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? 'Đang xóa...' : 'Xóa hợp đồng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Nhập bảng lương, công việc, bậc ngạch trước khi tạo phụ lục */}
      {addendumDrafts.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-5xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-violet-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    Nhập bảng lương, công việc, bậc ngạch trước khi tạo phụ lục
                  </h3>
                  <p className="text-xs text-violet-200 mt-0.5">
                    Đang chọn {addendumDrafts.length} hợp đồng • Sau khi xác nhận sẽ chuyển sang chọn mẫu văn bản & in phụ lục
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddendumDrafts([])}
                className="p-1.5 rounded-lg text-violet-200 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProceedAddendumToTemplate} className="p-5 space-y-4 text-xs">
              <div className="overflow-x-auto max-h-[62vh] border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] font-bold text-slate-700">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">Nhân viên / Số HĐ</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Số phụ lục</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Ngày hiệu lực</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Lương cũ → Mới</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Bậc cũ → Mới</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Ngạch cũ → Mới</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Công việc cũ → Mới</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {addendumDrafts.map((d, idx) => (
                      <tr key={d.contract.id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{d.contract.fullName || '—'}</div>
                          <div className="text-[11px] text-slate-500">
                            {d.contract.msnv || '—'} • HĐ: {d.contract.contractNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.soPhuLuc}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, soPhuLuc: e.target.value } : item
                                )
                              )
                            }
                            className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-violet-500"
                            required
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.ngayHieuLuc}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ngayHieuLuc: e.target.value } : item
                                )
                              )
                            }
                            placeholder="dd/mm/yyyy"
                            className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-violet-500"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={d.luongCu}
                            onChange={(e) => {
                              const formatted = formatMoneyInput(e.target.value);
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, luongCu: formatted } : item
                                )
                              );
                            }}
                            placeholder="Lương cũ"
                            className="w-32 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 font-mono focus:bg-white focus:outline-none focus:border-violet-500"
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            value={d.luongMoi}
                            onChange={(e) => {
                              const formatted = formatMoneyInput(e.target.value);
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, luongMoi: formatted } : item
                                )
                              );
                            }}
                            placeholder="Lương mới"
                            className="w-32 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold font-mono text-slate-900 focus:outline-none focus:border-violet-600"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1">
                          <input
                            type="text"
                            value={d.bacCu}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, bacCu: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Bậc cũ"
                            className="w-24 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                          />
                          <input
                            type="text"
                            value={d.bacMoi}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, bacMoi: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Bậc mới"
                            className="w-24 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-violet-600"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1">
                          <input
                            type="text"
                            value={d.ngachCu}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ngachCu: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ngạch cũ"
                            className="w-24 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                          />
                          <input
                            type="text"
                            value={d.ngachMoi}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ngachMoi: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ngạch mới"
                            className="w-24 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-violet-600"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1">
                          <input
                            type="text"
                            value={d.congViecCu}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, congViecCu: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Công việc cũ"
                            className="w-48 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                          />
                          <input
                            type="text"
                            value={d.congViecMoi}
                            onChange={(e) =>
                              setAddendumDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, congViecMoi: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Công việc mới"
                            className="w-48 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-violet-600"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddendumDrafts([])}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-violet-600 text-white hover:bg-violet-700 cursor-pointer shadow-xs"
                >
                  <Printer className="w-4 h-4" />
                  Tiếp tục chọn mẫu & In phụ lục
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Nhập mức tiền Hiệu quả công việc (HQCV) trước khi tạo HĐ HQCV */}
      {hqcvDrafts.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-amber-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <DollarSign className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    Nhập mức tiền Hiệu quả công việc (HQCV)
                  </h3>
                  <p className="text-xs text-amber-100 mt-0.5">
                    Đang chọn {hqcvDrafts.length} hợp đồng • Sau khi xác nhận sẽ chuyển sang chọn mẫu văn bản & in HĐ HQCV
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHqcvDrafts([])}
                className="p-1.5 rounded-lg text-amber-100 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProceedHqcvToTemplate} className="p-5 space-y-4 text-xs">
              <div className="overflow-x-auto max-h-[62vh] border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-[11px] font-bold text-slate-700">
                    <tr>
                      <th className="py-2.5 px-3 whitespace-nowrap">Nhân viên / Số HĐ</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Số HĐ HQCV</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Ngày hiệu lực</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Mức tiền HQCV</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Công việc / Vị trí</th>
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Ghi chú HQCV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hqcvDrafts.map((d, idx) => (
                      <tr key={d.contract.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{d.contract.fullName || '—'}</div>
                          <div className="text-[11px] text-slate-500">
                            {d.contract.msnv || '—'} • HĐ: {d.contract.contractNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.soHdHqcv}
                            onChange={(e) =>
                              setHqcvDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, soHdHqcv: e.target.value } : item
                                )
                              )
                            }
                            className="w-32 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-amber-500"
                            required
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.ngayHieuLuc}
                            onChange={(e) =>
                              setHqcvDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ngayHieuLuc: e.target.value } : item
                                )
                              )
                            }
                            placeholder="dd/mm/yyyy"
                            className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={d.tienHqcv}
                            onChange={(e) => {
                              const formatted = formatMoneyInput(e.target.value);
                              setHqcvDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, tienHqcv: formatted } : item
                                )
                              );
                            }}
                            placeholder="VD: 5.000.000"
                            className="w-36 px-2.5 py-1.5 border border-amber-300 rounded-lg font-semibold font-mono text-slate-900 focus:outline-none focus:border-amber-600"
                            required
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.congViec}
                            onChange={(e) =>
                              setHqcvDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, congViec: e.target.value } : item
                                )
                              )
                            }
                            className="w-44 px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <input
                            type="text"
                            value={d.ghiChuHqcv}
                            onChange={(e) =>
                              setHqcvDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ghiChuHqcv: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Ghi chú..."
                            className="w-40 px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setHqcvDrafts([])}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white hover:bg-amber-700 cursor-pointer shadow-xs"
                >
                  <Printer className="w-4 h-4" />
                  Tiếp tục chọn mẫu & In HĐ HQCV
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Generator Modal */}
      {isDocGeneratorOpen && (
        <ErrorBoundary>
          <DocumentGeneratorModal
            isOpen={isDocGeneratorOpen}
            onClose={() => setIsDocGeneratorOpen(false)}
            targetEmployees={generatorTargetEmployees}
            initialTemplateName={docGeneratorTemplateHint}
            onSavedEmployees={(updated) => {
              if (onBatchUpdateEmployees) onBatchUpdateEmployees(updated);
              loadContracts();
            }}
          />
        </ErrorBoundary>
      )}

      {/* Contract History Modal */}
      <ContractHistoryModal
        isOpen={Boolean(historyEmployee)}
        employee={historyEmployee}
        onClose={() => setHistoryEmployee(null)}
        onOpenDocumentGenerator={(emp) => {
          setHistoryEmployee(null);
          setGeneratorTargetEmployees([emp]);
          setIsDocGeneratorOpen(true);
        }}
      />

      {/* Notification Modal */}
      <NotificationModal
        isOpen={notification.isOpen}
        type={notification.type}
        title={notification.title}
        message={notification.message}
        onClose={() => setNotification((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
