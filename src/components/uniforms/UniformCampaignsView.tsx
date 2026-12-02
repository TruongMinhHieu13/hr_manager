import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Layers,
  Plus,
  Search,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  PackageCheck,
  AlertTriangle,
  Printer,
  Download,
  Upload,
  Trash2,
  X,
  Ban,
  Edit2,
  Eye,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { fileToBase64, rbacApi } from '../../rbacApi';
import {
  UniformAllocation,
  UniformCampaign,
  UniformIssuance,
  UniformItem,
  UniformSize,
} from '../../uniformTypes';
import { Department, Employee, SubDepartment } from '../../types';
import { useNoticeModal } from './useNoticeModal';
import { PaginationBar } from './PaginationBar';

interface UniformCampaignsViewProps {
  employees: Employee[];
  departments: Department[];
  subDepartments?: SubDepartment[];
}

const CAMPAIGN_TYPE_LABELS: Record<string, string> = {
  periodic: 'Cấp phát định kỳ',
  new_hire: 'Cấp phát nhân viên mới',
  supplement: 'Cấp phát bổ sung',
  replacement: 'Cấp phát thay thế',
  special: 'Cấp phát đặc biệt',
};

const SCOPE_LABELS: Record<string, string> = {
  company: 'Toàn công ty',
  branch: 'Chi nhánh / Đơn vị',
  department: 'Phòng ban',
  group: 'Nhóm nhân viên',
  selected: 'Nhân viên được chọn',
};

const CAMPAIGN_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Nháp', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  in_progress: { label: 'Đang thực hiện', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  completed: { label: 'Hoàn thành', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Đã hủy', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const ALLOC_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  not_issued: { label: 'Chưa cấp', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  partial: { label: 'Cấp một phần', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  completed: { label: 'Đã cấp đủ', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  declined: { label: 'Không nhận', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function getSizesForItem(sizes: UniformSize[], itemId: string, categoryId?: string | null): UniformSize[] {
  const itemSizes = sizes.filter((s) => s.itemId === itemId);
  if (itemSizes.length > 0) return itemSizes;
  return sizes.filter((s) => !s.itemId && (!categoryId || !s.categoryId || s.categoryId === categoryId));
}

export const UniformCampaignsView: React.FC<UniformCampaignsViewProps> = ({
  employees,
  departments,
  subDepartments = [],
}) => {
  const { showAlert, showConfirm, NoticeModal } = useNoticeModal();
  const [campaigns, setCampaigns] = useState<UniformCampaign[]>([]);
  const [items, setItems] = useState<UniformItem[]>([]);
  const [sizes, setSizes] = useState<UniformSize[]>([]);
  const [loading, setLoading] = useState(true);

  // List filters & pagination
  const [searchCamp, setSearchCamp] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [campPage, setCampPage] = useState(1);
  const [campPageSize, setCampPageSize] = useState(10);

  // Create campaign modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    year: new Date().getFullYear(),
    campaignType: 'periodic',
    scopeType: 'company',
    branch: '',
    departmentId: '',
    departmentName: '',
    subDepartmentId: '',
    subDepartmentName: '',
    jobTitle: '',
    employeeGroup: 'office',
    selectedEmployeeIds: [] as string[],
    excludedEmployeeIds: [] as string[],
    includeResigned: false,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    expectedDate: new Date().toISOString().slice(0, 10),
    picName: 'Phòng Hành chính - Nhân sự',
    note: '',
    status: 'in_progress' as UniformCampaign['status'],
    autoGenerate: true,
  });

  // Preview employees in Create Campaign modal
  const [previewEmployees, setPreviewEmployees] = useState<Array<{
    employeeId: string;
    msnv: string;
    fullName: string;
    department: string;
    subDepartment?: string;
    jobTitle: string;
    normCode: string;
    normName: string;
    items: string;
  }> | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');

  // Detail state
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [detailCampaign, setDetailCampaign] = useState<UniformCampaign | null>(null);
  const [detailAllocations, setDetailAllocations] = useState<UniformAllocation[]>([]);
  const [detailIssuances, setDetailIssuances] = useState<UniformIssuance[]>([]);
  const [detailTab, setDetailTab] = useState<'allocations' | 'issuances'>('allocations');
  const [detailLoading, setDetailLoading] = useState(false);

  // Detail filters & pagination
  const [allocSearch, setAllocSearch] = useState('');
  const [allocDept, setAllocDept] = useState('');
  const [allocItem, setAllocItem] = useState('');
  const [allocStatus, setAllocStatus] = useState('');
  const [onlyMissingSize, setOnlyMissingSize] = useState(false);
  const [selectedAllocIds, setSelectedAllocIds] = useState<string[]>([]);
  const [allocPage, setAllocPage] = useState(1);
  const [allocPageSize, setAllocPageSize] = useState(20);
  const [issPage, setIssPage] = useState(1);
  const [issPageSize, setIssPageSize] = useState(20);

  // Issue Modal (single)
  const [issuingAlloc, setIssuingAlloc] = useState<UniformAllocation | null>(null);
  const [issueQty, setIssueQty] = useState(1);
  const [issueSizeName, setIssueSizeName] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [issueReceiver, setIssueReceiver] = useState('');
  const [issueReason, setIssueReason] = useState('');
  const [issueNote, setIssueNote] = useState('');
  const [issuingSaving, setIssuingSaving] = useState(false);

  // Batch Issue Modal
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchValidAllocs, setBatchValidAllocs] = useState<UniformAllocation[]>([]);
  const [batchDefaultSizeName, setBatchDefaultSizeName] = useState('');
  const [batchOverrideAllSizes, setBatchOverrideAllSizes] = useState(false);
  const [batchDate, setBatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [batchNote, setBatchNote] = useState('');
  const [batchSaving, setBatchSaving] = useState(false);

  // Bulk Size Update Modal
  const [isBulkSizeModalOpen, setIsBulkSizeModalOpen] = useState(false);
  const [bulkSizeName, setBulkSizeName] = useState('');
  const [bulkSizeSaving, setBulkSizeSaving] = useState(false);

  // Manual Allocation Modal
  const [isAddAllocOpen, setIsAddAllocOpen] = useState(false);
  const [manualAllocForm, setManualAllocForm] = useState({
    employeeId: '',
    itemId: '',
    sizeName: '',
    plannedQty: 1,
    note: '',
  });

  // Edit plannedQty modal
  const [editingAlloc, setEditingAlloc] = useState<UniformAllocation | null>(null);
  const [editPlannedQty, setEditPlannedQty] = useState(1);
  const [editSizeName, setEditSizeName] = useState('');
  const [editNote, setEditNote] = useState('');

  const importAllocRef = useRef<HTMLInputElement>(null);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const [campsRes, itmsRes, szRes] = await Promise.all([
        uniformApi.getCampaigns(),
        uniformApi.getItems({ status: 'active' }),
        uniformApi.getSizes({ status: 'active' }),
      ]);
      setCampaigns(campsRes);
      setItems(itmsRes);
      setSizes(szRes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await uniformApi.getCampaignDetail(id);
      setDetailCampaign(res.campaign);
      setDetailAllocations(res.allocations);
      setDetailIssuances(res.issuances);
      setSelectedAllocIds([]);
    } catch (err) {
      showAlert({
        title: 'Lỗi tải chi tiết đợt cấp phát',
        message: err instanceof Error ? err.message : 'Lỗi tải chi tiết đợt cấp phát',
        type: 'error',
      });
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
  }, []);

  useEffect(() => {
    if (selectedCampaignId) {
      loadDetail(selectedCampaignId);
    }
  }, [selectedCampaignId]);

  const filteredCampaigns = useMemo(() => {
    const q = searchCamp.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false;
      if (filterStatus && c.status !== filterStatus) return false;
      return true;
    });
  }, [campaigns, searchCamp, filterStatus]);

  const filteredAllocations = useMemo(() => {
    const q = allocSearch.trim().toLowerCase();
    return detailAllocations.filter((a) => {
      if (q && !a.msnv.toLowerCase().includes(q) && !a.fullName.toLowerCase().includes(q)) return false;
      if (allocDept && a.department !== allocDept) return false;
      if (allocItem && a.itemId !== allocItem) return false;
      if (allocStatus && a.status !== allocStatus) return false;
      if (onlyMissingSize && a.sizeName) return false;
      return true;
    });
  }, [detailAllocations, allocSearch, allocDept, allocItem, allocStatus, onlyMissingSize]);

  useEffect(() => {
    setAllocPage(1);
  }, [allocSearch, allocDept, allocItem, allocStatus, onlyMissingSize, selectedCampaignId]);

  useEffect(() => {
    setCampPage(1);
  }, [searchCamp, filterStatus]);

  useEffect(() => {
    setIssPage(1);
  }, [selectedCampaignId]);

  const pagedCampaigns = useMemo(
    () => filteredCampaigns.slice((campPage - 1) * campPageSize, campPage * campPageSize),
    [filteredCampaigns, campPage, campPageSize]
  );

  const pagedAllocations = useMemo(
    () => filteredAllocations.slice((allocPage - 1) * allocPageSize, allocPage * allocPageSize),
    [filteredAllocations, allocPage, allocPageSize]
  );

  const pagedIssuances = useMemo(
    () => detailIssuances.slice((issPage - 1) * issPageSize, issPage * issPageSize),
    [detailIssuances, issPage, issPageSize]
  );

  const jobTitleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      if (emp.chucVu?.trim()) set.add(emp.chucVu.trim());
      if (emp.congViec?.trim()) set.add(emp.congViec.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [employees]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim()) return;
    setCreating(true);
    try {
      const res = await uniformApi.createCampaign({
        name: createForm.name,
        year: createForm.year,
        campaignType: createForm.campaignType,
        scopeType: createForm.scopeType,
        scopeConfig: {
          branch: createForm.branch,
          departmentId: createForm.departmentId,
          departmentName: createForm.departmentName,
          subDepartmentId: createForm.subDepartmentId,
          subDepartmentName: createForm.subDepartmentName,
          jobTitle: createForm.jobTitle.trim(),
          employeeGroup: createForm.employeeGroup,
          employeeIds: createForm.selectedEmployeeIds,
          excludedEmployeeIds: createForm.excludedEmployeeIds,
          includeResigned: createForm.includeResigned,
        },
        startDate: createForm.startDate,
        endDate: createForm.endDate || null,
        expectedDate: createForm.expectedDate || null,
        picName: createForm.picName,
        note: createForm.note,
        status: createForm.status,
        autoGenerate: createForm.autoGenerate,
      });
      setIsCreateOpen(false);
      setPreviewEmployees(null);
      await loadCampaigns();
      setSelectedCampaignId(res.campaignId);
    } catch (err) {
      showAlert({
        title: 'Lỗi tạo đợt cấp phát',
        message: err instanceof Error ? err.message : 'Lỗi tạo đợt cấp phát',
        type: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handlePreviewCampaignEmployees = async () => {
    setPreviewLoading(true);
    try {
      const res = await uniformApi.previewCampaignEmployees({
        campaignType: createForm.campaignType,
        scopeType: createForm.scopeType,
        scopeConfig: {
          branch: createForm.branch,
          departmentId: createForm.departmentId,
          departmentName: createForm.departmentName,
          subDepartmentId: createForm.subDepartmentId,
          subDepartmentName: createForm.subDepartmentName,
          jobTitle: createForm.jobTitle.trim(),
          employeeGroup: createForm.employeeGroup,
          employeeIds: createForm.selectedEmployeeIds,
          includeResigned: createForm.includeResigned,
        },
        startDate: createForm.startDate,
      });
      setPreviewEmployees(res.employees);
      setCreateForm((prev) => ({ ...prev, excludedEmployeeIds: [] }));
    } catch (err) {
      showAlert({
        title: 'Lỗi xem trước danh sách',
        message: err instanceof Error ? err.message : 'Không thể xem trước danh sách nhân viên',
        type: 'error',
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleChangeCampaignStatus = (status: UniformCampaign['status']) => {
    if (!detailCampaign) return;
    const msg =
      status === 'cancelled'
        ? 'Xác nhận HỦY đợt cấp phát này? Các giao dịch đã cấp thực tế trước đó vẫn được bảo toàn trong lịch sử.'
        : `Xác nhận chuyển trạng thái đợt sang "${CAMPAIGN_STATUS_MAP[status]?.label}"?`;
    showConfirm({
      title: status === 'cancelled' ? 'Xác nhận hủy đợt cấp phát' : 'Cập nhật trạng thái đợt',
      message: msg,
      type: status === 'cancelled' ? 'error' : 'warning',
      confirmText: status === 'cancelled' ? 'Hủy đợt' : 'Xác nhận',
      onConfirm: async () => {
        try {
          await uniformApi.updateCampaignStatus(detailCampaign.id, status);
          await loadDetail(detailCampaign.id);
          await loadCampaigns();
        } catch (err) {
          showAlert({
            title: 'Lỗi cập nhật trạng thái',
            message: err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái',
            type: 'error',
          });
        }
      },
    });
  };

  const handleDeleteCampaign = (camp: UniformCampaign) => {
    const issued = camp.totalIssued || 0;
    const message =
      issued > 0
        ? `Đợt cấp phát "${camp.code} - ${camp.name}" đã cấp ${issued} sản phẩm. Khi xóa, toàn bộ giao dịch trong đợt sẽ bị xóa và ${issued} sản phẩm sẽ được hoàn trả về hàng tồn từng size. Bạn có chắc chắn muốn xóa?`
        : `Xác nhận xóa vĩnh viễn đợt cấp phát "${camp.code} - ${camp.name}" cùng toàn bộ danh sách phân bổ?`;
    showConfirm({
      title: 'Xác nhận xóa đợt cấp phát',
      message,
      type: 'error',
      confirmText: 'Xóa đợt',
      onConfirm: async () => {
        try {
          const res = await uniformApi.deleteCampaign(camp.id);
          if (selectedCampaignId === camp.id) {
            setSelectedCampaignId(null);
            setDetailCampaign(null);
          }
          await loadCampaigns();
          showAlert({
            title: 'Đã xóa đợt cấp phát',
            message:
              (res.returnedQty || 0) > 0
                ? `Đã xóa đợt ${camp.code} và hoàn trả ${res.returnedQty} sản phẩm về tồn kho từng size.`
                : `Đã xóa đợt ${camp.code} thành công.`,
            type: 'success',
          });
        } catch (err) {
          showAlert({
            title: 'Lỗi xóa đợt cấp phát',
            message: err instanceof Error ? err.message : 'Lỗi xóa đợt cấp phát',
            type: 'error',
          });
        }
      },
    });
  };

  const handleRegenerate = () => {
    if (!detailCampaign) return;
    showConfirm({
      title: 'Tính lại định mức đợt cấp phát',
      message: 'Hệ thống sẽ tính lại định mức và bổ sung nhân viên/mặt hàng còn thiếu (không ghi đè các dòng đã cấp thực tế). Tiếp tục?',
      type: 'info',
      confirmText: 'Tính lại',
      onConfirm: async () => {
        try {
          const res = await uniformApi.generateCampaignAllocations(detailCampaign.id);
          showAlert({
            title: 'Tính lại định mức hoàn tất',
            message: `Đã cập nhật: +${res.addedEmployees} nhân viên, +${res.addedAllocations} dòng phân bổ mới.`,
            type: 'success',
          });
          await loadDetail(detailCampaign.id);
        } catch (err) {
          showAlert({
            title: 'Lỗi tính toán định mức',
            message: err instanceof Error ? err.message : 'Lỗi tính toán định mức',
            type: 'error',
          });
        }
      },
    });
  };

  const openIssueModal = (alloc: UniformAllocation) => {
    setIssuingAlloc(alloc);
    setIssueQty(Math.max(1, alloc.shortageQty || 1));
    setIssueSizeName(alloc.sizeName || '');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setIssueReceiver(alloc.fullName);
    setIssueReason('');
    setIssueNote('');
  };

  const handleConfirmIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issuingAlloc) return;
    const isOver = issuingAlloc.issuedQty + issueQty > issuingAlloc.plannedQty;
    if (isOver && !issueReason.trim()) {
      showAlert({
        title: 'Thiếu lý do vượt định mức',
        message: 'Số lượng cấp vượt dự kiến/định mức. Vui lòng nhập lý do cấp!',
        type: 'warning',
      });
      return;
    }
    setIssuingSaving(true);
    try {
      await uniformApi.createIssuance({
        allocationId: issuingAlloc.id,
        issuedQty: issueQty,
        sizeName: issueSizeName,
        issuanceDate: issueDate,
        receiverName: issueReceiver,
        reason: issueReason,
        note: issueNote,
        transactionType: 'campaign',
      });
      setIssuingAlloc(null);
      if (detailCampaign) await loadDetail(detailCampaign.id);
      uniformApi.getSizes({ status: 'active' }).then(setSizes).catch(() => {});
    } catch (err) {
      showAlert({
        title: 'Lỗi ghi nhận cấp phát',
        message: err instanceof Error ? err.message : 'Lỗi ghi nhận cấp phát',
        type: 'error',
      });
    } finally {
      setIssuingSaving(false);
    }
  };

  const handleBatchIssueSelected = () => {
    const valid = detailAllocations.filter(
      (a) => selectedAllocIds.includes(a.id) && a.status !== 'completed' && a.status !== 'declined' && a.shortageQty > 0
    );
    if (valid.length === 0) {
      showAlert({
        title: 'Không có dòng cần cấp',
        message: 'Không có dòng phân bổ nào còn thiếu trong danh sách đã chọn.',
        type: 'warning',
      });
      return;
    }
    setBatchValidAllocs(valid);
    setBatchDefaultSizeName('');
    setBatchOverrideAllSizes(false);
    setBatchDate(new Date().toISOString().slice(0, 10));
    setBatchNote('');
    setIsBatchModalOpen(true);
  };

  const handleConfirmBatchIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const missingCount = batchValidAllocs.filter((a) => !a.sizeName).length;
    if (missingCount > 0 && !batchDefaultSizeName.trim()) {
      showAlert({
        title: 'Chưa chọn Size',
        message: `Có ${missingCount} nhân viên đang thiếu size. Vui lòng chọn Size mặc định để ghi nhận và trừ tồn kho chính xác.`,
        type: 'warning',
      });
      return;
    }
    setBatchSaving(true);
    try {
      const res = await uniformApi.batchIssue({
        items: batchValidAllocs.map((a) => ({
          allocationId: a.id,
          qty: a.shortageQty,
          sizeName: batchOverrideAllSizes ? batchDefaultSizeName : a.sizeName || batchDefaultSizeName,
        })),
        issuanceDate: batchDate,
        note: batchNote,
      });
      setIsBatchModalOpen(false);
      const skippedCount = res.skippedCount || 0;
      const partialCount = res.partialCount || 0;
      const combinedDetails = [...(res.partialDetails || []), ...(res.skippedDetails || [])];
      const hasNotice = skippedCount > 0 || partialCount > 0;
      showAlert({
        title: hasNotice ? 'Cấp phát hàng loạt hoàn tất (theo tồn kho thực tế)' : 'Cấp phát hàng loạt thành công',
        message: hasNotice
          ? `Đã cấp phát ${res.processed} dòng (trong đó ${partialCount} dòng cấp một phần theo số tồn kho còn lại, ${skippedCount} dòng hết hàng nên giữ nguyên Còn thiếu):`
          : `Đã cấp phát hàng loạt thành công ${res.processed} dòng và cập nhật tồn kho theo size.`,
        details: combinedDetails.length > 0 ? combinedDetails : undefined,
        type: hasNotice ? 'warning' : 'success',
      });
      if (detailCampaign) await loadDetail(detailCampaign.id);
      uniformApi.getSizes({ status: 'active' }).then(setSizes).catch(() => {});
    } catch (err) {
      showAlert({
        title: 'Lỗi cấp phát hàng loạt',
        message: err instanceof Error ? err.message : 'Lỗi cấp phát hàng loạt',
        type: 'error',
      });
    } finally {
      setBatchSaving(false);
    }
  };

  const handleConfirmBulkSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAllocIds.length === 0 || !bulkSizeName.trim()) return;
    setBulkSizeSaving(true);
    try {
      const res = await uniformApi.bulkUpdateAllocationSize(selectedAllocIds, bulkSizeName.trim());
      setIsBulkSizeModalOpen(false);
      showAlert({
        title: 'Cập nhật Size hàng loạt thành công',
        message: `Đã cập nhật Size "${bulkSizeName}" cho ${res.updated} dòng phân bổ (và đồng bộ lại giao dịch thiếu size & tồn kho).`,
        type: 'success',
      });
      if (detailCampaign) await loadDetail(detailCampaign.id);
      uniformApi.getSizes({ status: 'active' }).then(setSizes).catch(() => {});
    } catch (err) {
      showAlert({
        title: 'Lỗi cập nhật Size hàng loạt',
        message: err instanceof Error ? err.message : 'Lỗi cập nhật Size hàng loạt',
        type: 'error',
      });
    } finally {
      setBulkSizeSaving(false);
    }
  };

  const handleMarkDeclined = (alloc: UniformAllocation) => {
    if (alloc.issuedQty > 0) {
      showAlert({
        title: 'Không thể đánh dấu',
        message: 'Không thể đánh dấu Không nhận khi đã có số lượng cấp phát.',
        type: 'warning',
      });
      return;
    }
    showConfirm({
      title: 'Xác nhận không nhận đồng phục',
      message: `Xác nhận đánh dấu "${alloc.fullName}" KHÔNG NHẬN "${alloc.itemName}"?`,
      type: 'warning',
      confirmText: 'Xác nhận',
      onConfirm: async () => {
        try {
          await uniformApi.updateAllocation(alloc.id, { status: 'declined' });
          if (detailCampaign) await loadDetail(detailCampaign.id);
        } catch (err) {
          showAlert({
            title: 'Lỗi cập nhật',
            message: err instanceof Error ? err.message : 'Lỗi cập nhật',
            type: 'error',
          });
        }
      },
    });
  };

  const handleDeleteAllocation = (alloc: UniformAllocation) => {
    if (alloc.issuedQty > 0) {
      showAlert({
        title: 'Không thể hủy phân bổ',
        message: 'Không thể hủy dòng phân bổ đã phát sinh giao dịch cấp phát.',
        type: 'warning',
      });
      return;
    }
    showConfirm({
      title: 'Xác nhận hủy phân bổ',
      message: `Xác nhận hủy phân bổ "${alloc.itemName}" của ${alloc.fullName}?`,
      type: 'error',
      confirmText: 'Hủy phân bổ',
      onConfirm: async () => {
        try {
          await uniformApi.deleteAllocation(alloc.id);
          if (detailCampaign) await loadDetail(detailCampaign.id);
        } catch (err) {
          showAlert({
            title: 'Lỗi hủy phân bổ',
            message: err instanceof Error ? err.message : 'Lỗi hủy phân bổ',
            type: 'error',
          });
        }
      },
    });
  };

  const handleAddManualAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailCampaign || !manualAllocForm.employeeId || !manualAllocForm.itemId) return;
    try {
      await uniformApi.addManualAllocation(detailCampaign.id, manualAllocForm);
      setIsAddAllocOpen(false);
      await loadDetail(detailCampaign.id);
    } catch (err) {
      showAlert({
        title: 'Lỗi thêm phân bổ',
        message: err instanceof Error ? err.message : 'Lỗi thêm phân bổ',
        type: 'error',
      });
    }
  };

  const handleSaveEditAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAlloc) return;
    try {
      await uniformApi.updateAllocation(editingAlloc.id, {
        plannedQty: editPlannedQty,
        sizeName: editSizeName,
        note: editNote,
      });
      setEditingAlloc(null);
      if (detailCampaign) await loadDetail(detailCampaign.id);
    } catch (err) {
      showAlert({
        title: 'Lỗi cập nhật phân bổ',
        message: err instanceof Error ? err.message : 'Lỗi cập nhật phân bổ',
        type: 'error',
      });
    }
  };

  const handleExportAllocations = () => {
    if (!detailCampaign) return;
    const rows = filteredAllocations.map((a, idx) => ({
      STT: idx + 1,
      MSNV: a.msnv,
      'Họ tên': a.fullName,
      'Phòng ban': a.department,
      'Chức danh': a.jobTitle,
      'Ngày vào làm': a.joinDate,
      'Mã ĐP': a.itemCode,
      'Loại đồng phục': a.itemName,
      Size: a.sizeName || 'Chưa có',
      'Định mức': a.normQuantity,
      'Đã cấp trước đó': a.previouslyIssuedQty,
      'Còn được cấp': a.remainingAllowanceQty,
      'Dự kiến cấp': a.plannedQty,
      'Thực tế đã cấp': a.issuedQty,
      'Còn thiếu': a.shortageQty,
      'Trạng thái': ALLOC_STATUS_MAP[a.status]?.label || a.status,
      'Ghi chú': a.note || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PhanBoDongPhuc');
    XLSX.writeFile(wb, `${detailCampaign.code}_DanhSachCapPhat.xlsx`);
  };

  const handleImportAllocations = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detailCampaign) return;
    const startedAt = new Date().toISOString();
    let totalRows = 0;
    let successRows = 0;
    let failedRows = 0;
    let errSummary = '';
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      totalRows = jsonRows.length;
      const rows = jsonRows.map((r) => ({
        msnv: String(r['MSNV'] || r['msnv'] || ''),
        itemCode: String(r['Mã ĐP'] || r['Mã đồng phục'] || r['itemCode'] || ''),
        plannedQty: Number(r['Dự kiến cấp'] || r['plannedQty'] || 1),
        sizeName: String(r['Size'] || r['sizeName'] || ''),
        note: String(r['Ghi chú'] || r['note'] || ''),
      }));
      const res = await uniformApi.importCampaignAllocations(detailCampaign.id, rows);
      successRows = res.imported || 0;
      failedRows = res.errors?.length || 0;
      errSummary = res.errors?.join('; ') || '';
      showAlert({
        title: 'Import phân bổ hoàn tất',
        message: `Import thành công ${res.imported} dòng.`,
        details: res.errors.length ? res.errors : undefined,
        type: res.errors.length ? 'warning' : 'success',
      });
      await loadDetail(detailCampaign.id);
    } catch (err) {
      errSummary = err instanceof Error ? err.message : 'Lỗi import Excel';
      failedRows = totalRows || 1;
      showAlert({
        title: 'Lỗi import Excel',
        message: errSummary,
        type: 'error',
      });
    } finally {
      try {
        const fileBase64 = await fileToBase64(file);
        await rbacApi.recordImportHistory({
          moduleCode: 'uniforms',
          moduleName: `Quản lý đồng phục (Đợt ${detailCampaign.code})`,
          originalFileName: file.name,
          fileBase64,
          fileMimeType: file.type,
          startedAt,
          completedAt: new Date().toISOString(),
          totalRows,
          successRows,
          failedRows,
          errorSummary: errSummary,
        });
      } catch {}
      e.target.value = '';
    }
  };

  const handlePrintSignOffSheet = (singleAlloc?: UniformAllocation) => {
    if (!detailCampaign) return;
    const rowsToPrint = singleAlloc ? [singleAlloc] : filteredAllocations;
    const html = `
      <html>
        <head>
          <title>${singleAlloc ? 'Phiếu cấp phát đồng phục' : 'Danh sách ký nhận đồng phục'} - ${detailCampaign.code}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; color: #111; }
            h2 { text-align: center; margin-bottom: 4px; text-transform: uppercase; }
            .sub { text-align: center; margin-bottom: 16px; color: #444; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { border: 1px solid #333; padding: 6px 8px; text-align: left; }
            th { background: #f3f4f6; }
            .num { text-align: center; }
            .sign { margin-top: 30px; display: flex; justify-content: space-between; }
            .sign div { text-align: center; width: 30%; }
          </style>
        </head>
        <body>
          <h2>${singleAlloc ? 'PHIẾU CẤP PHÁT ĐỒNG PHỤC CÁ NHÂN' : 'DANH SÁCH KÝ NHẬN CẤP PHÁT ĐỒNG PHỤC'}</h2>
          <div class="sub">Đợt: <strong>${detailCampaign.code} - ${detailCampaign.name}</strong> | Ngày in: ${new Date().toLocaleDateString('vi-VN')}</div>
          <table>
            <thead>
              <tr>
                <th class="num">STT</th>
                <th>MSNV</th>
                <th>Họ tên</th>
                <th>Phòng ban</th>
                <th>Loại đồng phục</th>
                <th class="num">Size</th>
                <th class="num">Dự kiến</th>
                <th class="num">Đã cấp</th>
                <th>Ký nhận</th>
              </tr>
            </thead>
            <tbody>
              ${rowsToPrint
                .map(
                  (a, idx) => `
                <tr>
                  <td class="num">${idx + 1}</td>
                  <td>${a.msnv}</td>
                  <td>${a.fullName}</td>
                  <td>${a.department}</td>
                  <td>${a.itemName}</td>
                  <td class="num">${a.sizeName || '—'}</td>
                  <td class="num">${a.plannedQty} ${a.unit}</td>
                  <td class="num">${a.issuedQty} ${a.unit}</td>
                  <td style="width: 110px;"></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
          <div class="sign">
            <div><strong>Người lập biểu</strong><br/><br/><br/>(Ký, ghi rõ họ tên)</div>
            <div><strong>Phụ trách cấp phát</strong><br/><br/><br/>(Ký, ghi rõ họ tên)</div>
            <div><strong>${singleAlloc ? 'Người nhận đồng phục' : 'Xác nhận HCNS'}</strong><br/><br/><br/>(Ký, ghi rõ họ tên)</div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `;
    const w = window.open('', '_blank', 'width=960,height=700');
    if (w) {
      w.document.write(html);
      w.document.close();
    }
  };

  // ========================================================================
  // VIEW: CHI TIẾT ĐỢT CẤP PHÁT
  // ========================================================================
  if (selectedCampaignId && detailCampaign) {
    const totalPlanned = detailAllocations.reduce((s, a) => s + (a.status === 'declined' ? 0 : a.plannedQty), 0);
    const totalIssued = detailAllocations.reduce((s, a) => s + a.issuedQty, 0);
    const totalShortage = detailAllocations.reduce((s, a) => s + a.shortageQty, 0);
    const pct = totalPlanned > 0 ? Math.round((totalIssued / totalPlanned) * 100) : 0;
    const isCancelled = detailCampaign.status === 'cancelled';

    return (
      <div className="space-y-4">
        {/* Top bar */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedCampaignId(null);
                  setDetailCampaign(null);
                  loadCampaigns();
                }}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-xs">{detailCampaign.code}</span>
                  <h2 className="text-lg font-bold text-slate-900">{detailCampaign.name}</h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${CAMPAIGN_STATUS_MAP[detailCampaign.status]?.cls}`}>
                    {CAMPAIGN_STATUS_MAP[detailCampaign.status]?.label}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  <span>Loại: <strong>{CAMPAIGN_TYPE_LABELS[detailCampaign.campaignType]}</strong></span>
                  <span>Phạm vi: <strong>{SCOPE_LABELS[detailCampaign.scopeType]}</strong></span>
                  <span>Thời gian: <strong>{detailCampaign.startDate}</strong> → <strong>{detailCampaign.endDate || '—'}</strong></span>
                  <span>Phụ trách: <strong>{detailCampaign.picName || 'HR'}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {detailCampaign.status === 'draft' && (
                <button
                  type="button"
                  onClick={() => handleChangeCampaignStatus('in_progress')}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  Bắt đầu thực hiện
                </button>
              )}
              {detailCampaign.status === 'in_progress' && (
                <button
                  type="button"
                  onClick={() => handleChangeCampaignStatus('completed')}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                >
                  Hoàn thành đợt
                </button>
              )}
              {!isCancelled && (
                <button
                  type="button"
                  onClick={() => handleChangeCampaignStatus('cancelled')}
                  className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                >
                  Hủy đợt
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteCampaign({ ...detailCampaign, totalIssued })}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-white border border-rose-300 rounded-lg hover:bg-rose-50 cursor-pointer"
                title="Xóa đợt cấp phát"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa đợt
              </button>
            </div>
          </div>

          {/* Progress */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-3 border-t border-slate-100 items-center">
            <div className="col-span-2">
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-600">Tiến độ cấp phát đợt</span>
                <span className="font-bold text-blue-700">{pct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-blue-600 transition-all" style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
            </div>
            <div className="text-center p-2 bg-slate-50 rounded-lg">
              <div className="text-[11px] text-slate-500">Dự kiến cấp</div>
              <div className="text-sm font-bold text-slate-900">{totalPlanned}</div>
            </div>
            <div className="text-center p-2 bg-emerald-50 rounded-lg">
              <div className="text-[11px] text-emerald-700">Đã cấp thực tế</div>
              <div className="text-sm font-bold text-emerald-700">{totalIssued}</div>
            </div>
            <div className="text-center p-2 bg-rose-50 rounded-lg">
              <div className="text-[11px] text-rose-700">Còn thiếu</div>
              <div className="text-sm font-bold text-rose-700">{totalShortage}</div>
            </div>
          </div>
        </div>

        {/* Sub-tabs & Action toolbar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setDetailTab('allocations')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  detailTab === 'allocations' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Danh sách phân bổ & Cấp phát ({detailAllocations.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('issuances')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  detailTab === 'issuances' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Lịch sử giao dịch thực tế ({detailIssuances.length})
              </button>
            </div>

            {!isCancelled && detailTab === 'allocations' && (
              <div className="flex flex-wrap items-center gap-2">
                <input ref={importAllocRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportAllocations} />
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Tính lại định mức
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualAllocForm({
                      employeeId: employees[0]?.id || '',
                      itemId: items[0]?.id || '',
                      sizeName: '',
                      plannedQty: 1,
                      note: '',
                    });
                    setIsAddAllocOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm phân bổ
                </button>
                <button
                  type="button"
                  onClick={() => importAllocRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportAllocations}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Xuất Excel
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSignOffSheet()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> In DS ký nhận
                </button>
                {selectedAllocIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkSizeName('');
                        setIsBulkSizeModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Cập nhật Size ({selectedAllocIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchIssueSelected}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shadow-xs"
                    >
                      <PackageCheck className="w-4 h-4" />
                      Cấp phát hàng loạt ({selectedAllocIds.length})
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {detailTab === 'allocations' && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={allocSearch}
                  onChange={(e) => setAllocSearch(e.target.value)}
                  placeholder="Tìm MSNV hoặc họ tên..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={allocDept}
                onChange={(e) => setAllocDept(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Tất cả phòng ban</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={allocItem}
                onChange={(e) => setAllocItem(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Tất cả loại đồng phục</option>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
              <select
                value={allocStatus}
                onChange={(e) => setAllocStatus(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="not_issued">Chưa cấp</option>
                <option value="partial">Cấp một phần</option>
                <option value="completed">Đã cấp đủ</option>
                <option value="declined">Không nhận</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={onlyMissingSize}
                  onChange={(e) => setOnlyMissingSize(e.target.checked)}
                />
                Thiếu size
              </label>
            </div>
          )}
        </div>

        {/* Table content */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          {detailTab === 'allocations' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={filteredAllocations.length > 0 && selectedAllocIds.length === filteredAllocations.length}
                        onChange={(e) =>
                          setSelectedAllocIds(e.target.checked ? filteredAllocations.map((a) => a.id) : [])
                        }
                      />
                    </th>
                    <th className="py-2.5 px-3">MSNV</th>
                    <th className="py-2.5 px-3">Họ tên / Phòng ban</th>
                    <th className="py-2.5 px-3">Loại đồng phục</th>
                    <th className="py-2.5 px-3">Size</th>
                    <th className="py-2.5 px-3 text-center">Định mức</th>
                    <th className="py-2.5 px-3 text-center">Đã cấp trước</th>
                    <th className="py-2.5 px-3 text-center">Dự kiến</th>
                    <th className="py-2.5 px-3 text-center">Đã cấp</th>
                    <th className="py-2.5 px-3 text-center">Còn thiếu</th>
                    <th className="py-2.5 px-3">Trạng thái</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailLoading ? (
                    <tr>
                      <td colSpan={12} className="py-10 text-center text-slate-400">
                        Đang tải danh sách phân bổ...
                      </td>
                    </tr>
                  ) : filteredAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-10 text-center text-slate-400">
                        Chưa có dòng phân bổ nào. Hãy nhấn "Tính lại định mức" hoặc "Thêm phân bổ".
                      </td>
                    </tr>
                  ) : (
                    pagedAllocations.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={selectedAllocIds.includes(a.id)}
                            onChange={(e) =>
                              setSelectedAllocIds((prev) =>
                                e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                              )
                            }
                          />
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-800">{a.msnv}</td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{a.fullName}</div>
                          <div className="text-[11px] text-slate-500">
                            {a.department} {a.jobTitle ? `• ${a.jobTitle}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-800">{a.itemName}</div>
                          <div className="text-[10px] text-slate-400">{a.itemCode}</div>
                        </td>
                        <td className="py-2 px-3">
                          {a.sizeName ? (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold border border-blue-200">
                              {a.sizeName}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold border border-amber-200 text-[11px]">
                              <AlertTriangle className="w-3 h-3" /> Thiếu size
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center text-slate-600">{a.normQuantity}</td>
                        <td className="py-2 px-3 text-center text-slate-500">{a.previouslyIssuedQty}</td>
                        <td className="py-2 px-3 text-center font-bold text-slate-900">{a.plannedQty}</td>
                        <td className="py-2 px-3 text-center font-bold text-emerald-700">{a.issuedQty}</td>
                        <td className="py-2 px-3 text-center font-bold text-rose-600">{a.shortageQty}</td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${ALLOC_STATUS_MAP[a.status]?.cls}`}>
                            {ALLOC_STATUS_MAP[a.status]?.label}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {!isCancelled && a.status !== 'declined' && (
                              <button
                                type="button"
                                onClick={() => openIssueModal(a)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer"
                              >
                                Cấp phát
                              </button>
                            )}
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAlloc(a);
                                  setEditPlannedQty(a.plannedQty);
                                  setEditSizeName(a.sizeName);
                                  setEditNote(a.note || '');
                                }}
                                className="p-1 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                                title="Sửa dự kiến / Size"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePrintSignOffSheet(a)}
                              className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                              title="In phiếu cá nhân"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {!isCancelled && a.issuedQty === 0 && a.status !== 'declined' && (
                              <button
                                type="button"
                                onClick={() => handleMarkDeclined(a)}
                                className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                title="Không nhận"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!isCancelled && a.issuedQty === 0 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAllocation(a)}
                                className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                title="Hủy phân bổ"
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
              <PaginationBar
                page={allocPage}
                pageSize={allocPageSize}
                totalItems={filteredAllocations.length}
                onPageChange={setAllocPage}
                onPageSizeChange={setAllocPageSize}
                itemLabel="phân bổ"
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Mã GD</th>
                    <th className="py-2.5 px-4">Ngày cấp</th>
                    <th className="py-2.5 px-4">MSNV</th>
                    <th className="py-2.5 px-4">Nhân viên</th>
                    <th className="py-2.5 px-4">Đồng phục</th>
                    <th className="py-2.5 px-4">Size</th>
                    <th className="py-2.5 px-4 text-center">Số lượng cấp</th>
                    <th className="py-2.5 px-4">Người cấp</th>
                    <th className="py-2.5 px-4">Ghi chú / Lý do</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailIssuances.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        Chưa có giao dịch cấp phát thực tế nào trong đợt này.
                      </td>
                    </tr>
                  ) : (
                    pagedIssuances.map((iss) => (
                      <tr key={iss.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-bold text-slate-800">{iss.issuanceCode}</td>
                        <td className="py-2.5 px-4">{iss.issuanceDate}</td>
                        <td className="py-2.5 px-4 font-semibold">{iss.msnv}</td>
                        <td className="py-2.5 px-4">{iss.fullName}</td>
                        <td className="py-2.5 px-4">{iss.itemName}</td>
                        <td className="py-2.5 px-4 font-bold text-blue-700">{iss.sizeName || '—'}</td>
                        <td className="py-2.5 px-4 text-center font-bold text-emerald-700">
                          {iss.issuedQty} {iss.unit}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{iss.issuedBy}</td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {iss.isOverNorm && <span className="text-amber-700 font-semibold mr-1">[Vượt định mức]</span>}
                          {iss.reason || iss.note || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <PaginationBar
                page={issPage}
                pageSize={issPageSize}
                totalItems={detailIssuances.length}
                onPageChange={setIssPage}
                onPageSizeChange={setIssPageSize}
                itemLabel="giao dịch"
              />
            </div>
          )}
        </div>

        {/* Bulk Size Update Modal */}
        {isBulkSizeModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  Cập nhật Size hàng loạt ({selectedAllocIds.length} dòng đã chọn)
                </h3>
                <button type="button" onClick={() => setIsBulkSizeModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleConfirmBulkSize} className="p-6 space-y-4 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-700">
                  Hệ thống sẽ cập nhật Size cho <strong>{selectedAllocIds.length}</strong> dòng phân bổ đang chọn, đồng thời bổ sung Size cho các giao dịch đã cấp trước đó đang bị thiếu Size để trừ tồn kho chính xác.
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chọn Size cần áp dụng *</label>
                  <select
                    required
                    value={bulkSizeName}
                    onChange={(e) => setBulkSizeName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- Chọn size --</option>
                    {(() => {
                      const selectedAllocs = detailAllocations.filter((a) => selectedAllocIds.includes(a.id));
                      const itemIds = Array.from(new Set(selectedAllocs.map((a) => a.itemId)));
                      const catIds = Array.from(new Set(selectedAllocs.map((a) => a.categoryId).filter(Boolean)));
                      const itemSpecific = sizes.filter((s) => s.itemId && itemIds.includes(s.itemId));
                      const list =
                        itemSpecific.length > 0
                          ? itemSpecific
                          : sizes.filter((s) => !s.itemId && (catIds.length === 0 || !s.categoryId || catIds.includes(s.categoryId)));
                      return list.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {s.itemName ? ` - ${s.itemName}` : ''}
                          {(s.stockQty ?? 0) > 0 ? ` (Còn ${s.remainingQty ?? s.stockQty})` : ''}
                        </option>
                      ));
                    })()}
                  </select>
                </div>
                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsBulkSizeModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={bulkSizeSaving}
                    className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {bulkSizeSaving ? 'Đang cập nhật...' : 'Xác nhận cập nhật Size'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Batch Issue Modal */}
        {isBatchModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Cấp phát hàng loạt ({batchValidAllocs.length} dòng)</h3>
                <button type="button" onClick={() => setIsBatchModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleConfirmBatchIssue} className="p-6 space-y-4 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                  <div>
                    Số dòng sẽ cấp đủ phần còn thiếu: <strong className="text-blue-700">{batchValidAllocs.length}</strong> dòng
                    (Tổng SL: <strong>{batchValidAllocs.reduce((s, a) => s + a.shortageQty, 0)}</strong>)
                  </div>
                  {batchValidAllocs.some((a) => !a.sizeName) && (
                    <div className="text-amber-700 font-medium">
                      Có <strong>{batchValidAllocs.filter((a) => !a.sizeName).length}</strong> nhân viên chưa có size. Vui lòng chọn Size bên dưới để lưu và trừ tồn kho chính xác.
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Chọn Size áp dụng {batchValidAllocs.some((a) => !a.sizeName) ? '*' : '(tùy chọn)'}
                    </label>
                    <select
                      value={batchDefaultSizeName}
                      onChange={(e) => setBatchDefaultSizeName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">-- Giữ nguyên size từng nhân viên --</option>
                      {(() => {
                        const itemIds = Array.from(new Set(batchValidAllocs.map((a) => a.itemId)));
                        const catIds = Array.from(new Set(batchValidAllocs.map((a) => a.categoryId).filter(Boolean)));
                        const itemSpecific = sizes.filter((s) => s.itemId && itemIds.includes(s.itemId));
                        const list =
                          itemSpecific.length > 0
                            ? itemSpecific
                            : sizes.filter((s) => !s.itemId && (catIds.length === 0 || !s.categoryId || catIds.includes(s.categoryId)));
                        return list.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                            {s.itemName ? ` - ${s.itemName}` : ''}
                            {(s.stockQty ?? 0) > 0 ? ` (Còn ${s.remainingQty ?? s.stockQty})` : ''}
                          </option>
                        ));
                      })()}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ngày cấp phát *</label>
                    <input
                      type="date"
                      required
                      value={batchDate}
                      onChange={(e) => setBatchDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {batchDefaultSizeName && (
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={batchOverrideAllSizes}
                      onChange={(e) => setBatchOverrideAllSizes(e.target.checked)}
                    />
                    Áp dụng Size <strong>{batchDefaultSizeName}</strong> cho tất cả {batchValidAllocs.length} dòng đã chọn (kể cả người đã có size trước đó)
                  </label>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                  <input
                    type="text"
                    value={batchNote}
                    onChange={(e) => setBatchNote(e.target.value)}
                    placeholder="Ghi chú đợt cấp hàng loạt..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsBatchModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={batchSaving}
                    className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {batchSaving ? 'Đang cấp phát...' : 'Xác nhận cấp phát hàng loạt'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Issue Modal */}
        {issuingAlloc && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Ghi nhận cấp phát thực tế</h3>
                <button type="button" onClick={() => setIssuingAlloc(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleConfirmIssue} className="p-6 space-y-4 text-xs">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                  <div>Nhân viên: <strong>{issuingAlloc.msnv} - {issuingAlloc.fullName}</strong></div>
                  <div>Đồng phục: <strong>{issuingAlloc.itemName}</strong></div>
                  <div className="flex gap-4">
                    <span>Dự kiến: <strong>{issuingAlloc.plannedQty}</strong></span>
                    <span>Đã cấp: <strong className="text-emerald-700">{issuingAlloc.issuedQty}</strong></span>
                    <span>Còn thiếu: <strong className="text-rose-600">{issuingAlloc.shortageQty}</strong></span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số lượng thực cấp *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={issueQty}
                      onChange={(e) => setIssueQty(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Size cấp thực tế</label>
                    <select
                      value={issueSizeName}
                      onChange={(e) => setIssueSizeName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">-- Chọn size --</option>
                      {getSizesForItem(sizes, issuingAlloc.itemId, issuingAlloc.categoryId).map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {(s.stockQty ?? 0) > 0 ? ` (Còn ${s.remainingQty ?? s.stockQty})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Ngày cấp phát *</label>
                    <input
                      type="date"
                      required
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Người nhận</label>
                    <input
                      type="text"
                      value={issueReceiver}
                      onChange={(e) => setIssueReceiver(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                {issuingAlloc.issuedQty + issueQty > issuingAlloc.plannedQty && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-amber-800">
                    <strong>Cảnh báo:</strong> Số lượng thực cấp vượt quá số lượng dự kiến ({issuingAlloc.plannedQty}). Vui lòng nhập lý do cấp bên dưới.
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Lý do {issuingAlloc.issuedQty + issueQty > issuingAlloc.plannedQty ? '*' : '(tùy chọn)'}
                  </label>
                  <input
                    type="text"
                    required={issuingAlloc.issuedQty + issueQty > issuingAlloc.plannedQty}
                    value={issueReason}
                    onChange={(e) => setIssueReason(e.target.value)}
                    placeholder="VD: Cấp bổ sung theo yêu cầu công việc..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                  <input
                    type="text"
                    value={issueNote}
                    onChange={(e) => setIssueNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button type="button" onClick={() => setIssuingAlloc(null)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={issuingSaving}
                    className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {issuingSaving ? 'Đang lưu...' : 'Xác nhận cấp phát'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Manual Allocation Modal */}
        {isAddAllocOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Thêm phân bổ thủ công</h3>
                <button type="button" onClick={() => setIsAddAllocOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleAddManualAllocation} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhân viên *</label>
                  <select
                    required
                    value={manualAllocForm.employeeId}
                    onChange={(e) => setManualAllocForm({ ...manualAllocForm, employeeId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.msnv} - {emp.fullName} ({emp.phongBan || emp.department})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại đồng phục *</label>
                  <select
                    required
                    value={manualAllocForm.itemId}
                    onChange={(e) => setManualAllocForm({ ...manualAllocForm, itemId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.code} - {it.name} ({it.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số lượng dự kiến *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={manualAllocForm.plannedQty}
                      onChange={(e) => setManualAllocForm({ ...manualAllocForm, plannedQty: Math.max(1, Number(e.target.value)) })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Size (tùy chọn)</label>
                    <input
                      type="text"
                      value={manualAllocForm.sizeName}
                      onChange={(e) => setManualAllocForm({ ...manualAllocForm, sizeName: e.target.value })}
                      placeholder="Tự lấy size cá nhân nếu trống"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                  <input
                    type="text"
                    value={manualAllocForm.note}
                    onChange={(e) => setManualAllocForm({ ...manualAllocForm, note: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button type="button" onClick={() => setIsAddAllocOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                    Hủy
                  </button>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer">
                    Thêm vào đợt
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Allocation Modal */}
        {editingAlloc && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Điều chỉnh phân bổ</h3>
                <button type="button" onClick={() => setEditingAlloc(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveEditAllocation} className="p-6 space-y-4 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <strong>{editingAlloc.msnv} - {editingAlloc.fullName}</strong> • {editingAlloc.itemName}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Số lượng dự kiến</label>
                    <input
                      type="number"
                      min={editingAlloc.issuedQty}
                      value={editPlannedQty}
                      onChange={(e) => setEditPlannedQty(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Size</label>
                    <select
                      value={editSizeName}
                      onChange={(e) => setEditSizeName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">-- Chưa chọn --</option>
                      {getSizesForItem(sizes, editingAlloc.itemId, editingAlloc.categoryId).map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {(s.stockQty ?? 0) > 0 ? ` (Còn ${s.remainingQty ?? s.stockQty})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                  <button type="button" onClick={() => setEditingAlloc(null)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                    Hủy
                  </button>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer">
                    Lưu điều chỉnh
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {NoticeModal}
      </div>
    );
  }

  // ========================================================================
  // VIEW: DANH SÁCH ĐỢT CẤP PHÁT
  // ========================================================================
  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-700" />
            Quản lý Đợt Cấp phát Đồng phục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tạo đợt cấp phát định kỳ, nhân viên mới, bổ sung; tự động tính định mức, size cá nhân và ghi nhận thực tế
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Tạo đợt cấp phát
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchCamp}
            onChange={(e) => setSearchCamp(e.target.value)}
            placeholder="Tìm theo mã đợt hoặc tên đợt..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="draft">Nháp</option>
          <option value="in_progress">Đang thực hiện</option>
          <option value="completed">Hoàn thành</option>
          <option value="cancelled">Đã hủy</option>
        </select>
      </div>

      {/* Campaign cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-2 bg-white p-10 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
            Đang tải danh sách đợt cấp phát...
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div className="col-span-2 bg-white p-10 rounded-xl border border-slate-200 text-center text-xs text-slate-400">
            Chưa có đợt cấp phát nào. Nhấn "Tạo đợt cấp phát" để bắt đầu.
          </div>
        ) : (
          pagedCampaigns.map((c) => {
            const planned = c.totalPlanned || 0;
            const issued = c.totalIssued || 0;
            const pct = planned > 0 ? Math.round((issued / planned) * 100) : 0;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedCampaignId(c.id)}
                className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs hover:border-blue-400 transition-all cursor-pointer space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-xs">{c.code}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${CAMPAIGN_STATUS_MAP[c.status]?.cls}`}>
                        {CAMPAIGN_STATUS_MAP[c.status]?.label}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">{c.name}</h3>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {CAMPAIGN_TYPE_LABELS[c.campaignType]} • {SCOPE_LABELS[c.scopeType]} • Năm {c.year}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-extrabold text-blue-700">{pct}%</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCampaign(c);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                      title="Xóa đợt cấp phát"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-600" style={{ width: `${Math.min(100, pct)}%` }} />
                </div>

                <div className="grid grid-cols-4 gap-2 text-center text-[11px] pt-1">
                  <div className="p-2 bg-slate-50 rounded-lg">
                    <div className="text-slate-400">Nhân viên</div>
                    <div className="font-bold text-slate-800">{c.employeeCount || 0}</div>
                  </div>
                  <div className="p-2 bg-slate-50 rounded-lg">
                    <div className="text-slate-400">Dự kiến</div>
                    <div className="font-bold text-slate-800">{planned}</div>
                  </div>
                  <div className="p-2 bg-emerald-50 rounded-lg">
                    <div className="text-emerald-700">Đã cấp</div>
                    <div className="font-bold text-emerald-700">{issued}</div>
                  </div>
                  <div className="p-2 bg-rose-50 rounded-lg">
                    <div className="text-rose-700">Còn thiếu</div>
                    <div className="font-bold text-rose-700">{c.totalShortage || 0}</div>
                  </div>
                </div>

                {(c.missingSizeEmployees || 0) > 0 && (
                  <div className="text-[11px] text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Có {c.missingSizeEmployees} nhân viên chưa khai báo size cá nhân
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {filteredCampaigns.length > campPageSize && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <PaginationBar
            page={campPage}
            pageSize={campPageSize}
            totalItems={filteredCampaigns.length}
            onPageChange={setCampPage}
            onPageSizeChange={setCampPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="đợt cấp phát"
          />
        </div>
      )}

      {/* Create Campaign Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">Tạo đợt cấp phát đồng phục mới</h3>
              <button type="button" onClick={() => setIsCreateOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCampaign} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Tên đợt cấp phát *</label>
                  <input
                    type="text"
                    required
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="VD: Cấp phát đồng phục định kỳ năm 2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Năm cấp phát *</label>
                  <input
                    type="number"
                    required
                    value={createForm.year}
                    onChange={(e) => setCreateForm({ ...createForm, year: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại đợt cấp phát</label>
                  <select
                    value={createForm.campaignType}
                    onChange={(e) => setCreateForm({ ...createForm, campaignType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="periodic">Cấp phát định kỳ</option>
                    <option value="new_hire">Cấp phát nhân viên mới</option>
                    <option value="supplement">Cấp phát bổ sung</option>
                    <option value="replacement">Cấp phát thay thế</option>
                    <option value="special">Cấp phát đặc biệt</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phạm vi áp dụng</label>
                  <select
                    value={createForm.scopeType}
                    onChange={(e) => setCreateForm({ ...createForm, scopeType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="company">Toàn công ty</option>
                    <option value="branch">Chi nhánh / Đơn vị</option>
                    <option value="department">Phòng ban</option>
                    <option value="group">Nhóm nhân viên</option>
                    <option value="selected">Nhân viên được chọn</option>
                  </select>
                </div>
              </div>

              {createForm.scopeType === 'branch' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên chi nhánh / Đơn vị</label>
                  <input
                    type="text"
                    value={createForm.branch}
                    onChange={(e) => setCreateForm({ ...createForm, branch: e.target.value })}
                    placeholder="VD: XMAY 03"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              {createForm.scopeType === 'department' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Chọn phòng ban</label>
                    <select
                      value={createForm.departmentId}
                      onChange={(e) => {
                        const d = departments.find((x) => x.id === e.target.value);
                        setCreateForm({
                          ...createForm,
                          departmentId: e.target.value,
                          departmentName: d?.name || '',
                          subDepartmentId: '',
                          subDepartmentName: '',
                          excludedEmployeeIds: [],
                        });
                        setPreviewEmployees(null);
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">-- Chọn phòng ban --</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Phòng ban con / Bộ phận (tùy chọn)</label>
                    <select
                      value={createForm.subDepartmentId}
                      onChange={(e) => {
                        const s = subDepartments.find((x) => x.id === e.target.value);
                        setCreateForm({
                          ...createForm,
                          subDepartmentId: e.target.value,
                          subDepartmentName: s?.name || '',
                          excludedEmployeeIds: [],
                        });
                        setPreviewEmployees(null);
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Tất cả phòng ban con</option>
                      {subDepartments
                        .filter((s) => !createForm.departmentId || s.departmentId === createForm.departmentId)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              {createForm.scopeType === 'selected' && (
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">
                      Chọn nhân viên ({createForm.selectedEmployeeIds.length} đã chọn)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCreateForm((prev) => ({
                          ...prev,
                          selectedEmployeeIds: [],
                        }))
                      }
                      className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                    >
                      Bỏ chọn tất cả
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {employees
                      .filter((e) => createForm.includeResigned || (e.tinhTrang || '').toLowerCase() !== 'hết hiệu lực')
                      .slice(0, 200)
                      .map((emp) => {
                        const checked = createForm.selectedEmployeeIds.includes(emp.id);
                        return (
                          <label key={emp.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setCreateForm((prev) => ({
                                  ...prev,
                                  selectedEmployeeIds: e.target.checked
                                    ? [...prev.selectedEmployeeIds, emp.id]
                                    : prev.selectedEmployeeIds.filter((id) => id !== emp.id),
                                }));
                                setPreviewEmployees(null);
                              }}
                            />
                            <span className="font-bold text-slate-800">{emp.msnv}</span>
                            <span className="text-slate-900">{emp.fullName}</span>
                            <span className="text-slate-400 ml-auto">{emp.phongBan || emp.department}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              {createForm.scopeType === 'group' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhóm nhân viên</label>
                  <select
                    value={createForm.employeeGroup}
                    onChange={(e) => setCreateForm({ ...createForm, employeeGroup: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="office">Khối Văn phòng</option>
                    <option value="production">Khối Sản xuất</option>
                    <option value="new_hire">Nhân viên mới (&le; 90 ngày)</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức danh / Vị trí lọc thêm (tùy chọn)</label>
                  <input
                    type="text"
                    list="uniform-campaign-job-titles"
                    value={createForm.jobTitle}
                    onChange={(e) => {
                      setCreateForm({ ...createForm, jobTitle: e.target.value, excludedEmployeeIds: [] });
                      setPreviewEmployees(null);
                    }}
                    placeholder="VD: Tổ trưởng, Công nhân, Nhân viên... (để trống = tất cả)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <datalist id="uniform-campaign-job-titles">
                    {jobTitleOptions.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </div>
                <div className="flex items-end">
                  {createForm.jobTitle && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreateForm({ ...createForm, jobTitle: '', excludedEmployeeIds: [] });
                        setPreviewEmployees(null);
                      }}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Xóa lọc chức danh
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày bắt đầu *</label>
                  <input
                    type="date"
                    required
                    value={createForm.startDate}
                    onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày kết thúc</label>
                  <input
                    type="date"
                    value={createForm.endDate}
                    onChange={(e) => setCreateForm({ ...createForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày dự kiến cấp</label>
                  <input
                    type="date"
                    value={createForm.expectedDate}
                    onChange={(e) => setCreateForm({ ...createForm, expectedDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Người phụ trách</label>
                  <input
                    type="text"
                    value={createForm.picName}
                    onChange={(e) => setCreateForm({ ...createForm, picName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trạng thái khởi tạo</label>
                  <select
                    value={createForm.status}
                    onChange={(e) => setCreateForm({ ...createForm, status: e.target.value as UniformCampaign['status'] })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="in_progress">Đang thực hiện (Cấp phát ngay)</option>
                    <option value="draft">Nháp</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={createForm.autoGenerate}
                    onChange={(e) => setCreateForm({ ...createForm, autoGenerate: e.target.checked })}
                  />
                  Tự động xác định nhân viên đủ điều kiện, tính định mức & lấy size cá nhân ngay khi tạo
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-600">
                  <input
                    type="checkbox"
                    checked={createForm.includeResigned}
                    onChange={(e) => {
                      setCreateForm({ ...createForm, includeResigned: e.target.checked, excludedEmployeeIds: [] });
                      setPreviewEmployees(null);
                    }}
                  />
                  Bao gồm cả nhân viên đã nghỉ việc (nếu chính sách đợt yêu cầu)
                </label>
              </div>

              {/* Preview nhân viên được cấp & cho phép bỏ bớt */}
              {createForm.autoGenerate && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handlePreviewCampaignEmployees}
                      disabled={previewLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {previewLoading ? 'Đang tải danh sách...' : 'Xem trước danh sách nhân viên được cấp'}
                    </button>
                    {previewEmployees !== null && (
                      <span className="text-xs text-slate-600">
                        Sẽ cấp: <strong className="text-blue-700">{previewEmployees.length - createForm.excludedEmployeeIds.length}</strong> / {previewEmployees.length} NV
                        {createForm.excludedEmployeeIds.length > 0 && (
                          <span className="text-rose-600 ml-1">(đã bỏ {createForm.excludedEmployeeIds.length})</span>
                        )}
                      </span>
                    )}
                  </div>

                  {previewEmployees !== null && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                      <div className="p-2 bg-white border-b border-slate-200 flex items-center gap-2">
                        <Search className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={previewSearch}
                          onChange={(e) => setPreviewSearch(e.target.value)}
                          placeholder="Tìm nhanh MSNV, họ tên, phòng ban..."
                          className="w-full text-xs focus:outline-none"
                        />
                        {createForm.excludedEmployeeIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCreateForm((prev) => ({ ...prev, excludedEmployeeIds: [] }))}
                            className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0 cursor-pointer"
                          >
                            Chọn lại tất cả
                          </button>
                        )}
                      </div>
                      <div className="max-h-56 overflow-y-auto bg-white">
                        {previewEmployees.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            Không có nhân viên nào khớp phạm vi & định mức hiện hành.
                          </div>
                        ) : (
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                              <tr>
                                <th className="py-2 px-2.5 w-8">Cấp</th>
                                <th className="py-2 px-2.5">MSNV</th>
                                <th className="py-2 px-2.5">Họ tên</th>
                                <th className="py-2 px-2.5">Phòng ban / Bộ phận</th>
                                <th className="py-2 px-2.5">Định mức & Đồng phục</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {previewEmployees
                                .filter((e) => {
                                  const q = previewSearch.trim().toLowerCase();
                                  if (!q) return true;
                                  return (
                                    e.msnv.toLowerCase().includes(q) ||
                                    e.fullName.toLowerCase().includes(q) ||
                                    e.department.toLowerCase().includes(q) ||
                                    (e.subDepartment || '').toLowerCase().includes(q)
                                  );
                                })
                                .map((emp) => {
                                  const isExcluded = createForm.excludedEmployeeIds.includes(emp.employeeId);
                                  return (
                                    <tr key={emp.employeeId} className={isExcluded ? 'bg-rose-50/40 opacity-60' : 'hover:bg-slate-50'}>
                                      <td className="py-1.5 px-2.5">
                                        <input
                                          type="checkbox"
                                          checked={!isExcluded}
                                          onChange={(e) => {
                                            setCreateForm((prev) => ({
                                              ...prev,
                                              excludedEmployeeIds: e.target.checked
                                                ? prev.excludedEmployeeIds.filter((id) => id !== emp.employeeId)
                                                : [...prev.excludedEmployeeIds, emp.employeeId],
                                            }));
                                          }}
                                          title={isExcluded ? 'Tick để thêm lại vào đợt' : 'Bỏ tick để loại khỏi đợt'}
                                        />
                                      </td>
                                      <td className="py-1.5 px-2.5 font-bold text-slate-800">{emp.msnv}</td>
                                      <td className="py-1.5 px-2.5 font-medium text-slate-900">{emp.fullName}</td>
                                      <td className="py-1.5 px-2.5 text-slate-600">
                                        {emp.department}
                                        {emp.subDepartment ? ` • ${emp.subDepartment}` : ''}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        <span className="font-semibold text-blue-700">{emp.normCode}:</span> {emp.items}
                                      </td>
                                    </tr>
                                  );
                                })}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'Đang khởi tạo...' : 'Tạo đợt cấp phát'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {NoticeModal}
    </div>
  );
};
