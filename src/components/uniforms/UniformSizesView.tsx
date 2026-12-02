import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Ruler,
  Plus,
  Search,
  Edit2,
  Power,
  Trash2,
  X,
  CheckCircle2,
  Ban,
  Users,
  AlertTriangle,
  Upload,
  Download,
  MoreVertical,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { fileToBase64, rbacApi } from '../../rbacApi';
import { EmployeeUniformSize, UniformCategory, UniformItem, UniformSize } from '../../uniformTypes';
import { Department, Employee } from '../../types';
import { useNoticeModal } from './useNoticeModal';
import { PaginationBar } from './PaginationBar';

interface UniformSizesViewProps {
  employees: Employee[];
  departments: Department[];
}

export const UniformSizesView: React.FC<UniformSizesViewProps> = ({ employees, departments }) => {
  const { showAlert, showConfirm, NoticeModal } = useNoticeModal();
  const [subTab, setSubTab] = useState<'sizes' | 'employee_sizes'>('sizes');
  const [sizes, setSizes] = useState<UniformSize[]>([]);
  const [categories, setCategories] = useState<UniformCategory[]>([]);
  const [items, setItems] = useState<UniformItem[]>([]);
  const [employeeSizes, setEmployeeSizes] = useState<EmployeeUniformSize[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination for Tab 1
  const [filterItem, setFilterItem] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedSizeIds, setSelectedSizeIds] = useState<string[]>([]);
  const [sizePage, setSizePage] = useState(1);
  const [sizePageSize, setSizePageSize] = useState(15);

  // Modal for Size CRUD
  const [isSizeModalOpen, setIsSizeModalOpen] = useState(false);
  const [editingSize, setEditingSize] = useState<UniformSize | null>(null);
  const [openMenu, setOpenMenu] = useState<{ id: string; top: number; left: number; openUp: boolean } | null>(null);
  const [sizeForm, setSizeForm] = useState({
    code: '',
    name: '',
    itemId: '',
    categoryId: '',
    stockQty: 0,
    orderIndex: 1,
    description: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [sizeError, setSizeError] = useState<string | null>(null);

  // Filters & State for Tab 2 (Employee Personal Sizes)
  const [empSearch, setEmpSearch] = useState('');
  const [empDept, setEmpDept] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [empPage, setEmpPage] = useState(1);
  const empPageSize = 15;

  const [editingEmpSize, setEditingEmpSize] = useState<{
    employee: Employee;
    item: UniformItem;
    currentSizeId: string;
    currentSizeName: string;
    note: string;
  } | null>(null);

  const importRef = useRef<HTMLInputElement>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [szRes, catRes, itmRes, empSzRes] = await Promise.all([
        uniformApi.getSizes(),
        uniformApi.getCategories(),
        uniformApi.getItems({ status: 'active' }),
        uniformApi.getEmployeeSizes(),
      ]);
      setSizes(szRes);
      setCategories(catRes);
      setItems(itmRes);
      setEmployeeSizes(empSzRes);
      if (!selectedItemId && itmRes.length > 0) {
        setSelectedItemId(itmRes[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = () => setOpenMenu(null);
    document.addEventListener('click', handleOutside);
    window.addEventListener('scroll', handleOutside, true);
    return () => {
      document.removeEventListener('click', handleOutside);
      window.removeEventListener('scroll', handleOutside, true);
    };
  }, [openMenu]);

  const filteredSizes = useMemo(() => {
    return sizes.filter((s) => {
      if (filterItem && s.itemId !== filterItem) return false;
      if (filterCat && s.categoryId !== filterCat) return false;
      if (filterStatus && s.status !== filterStatus) return false;
      return true;
    });
  }, [sizes, filterItem, filterCat, filterStatus]);

  useEffect(() => {
    setSizePage(1);
  }, [filterItem, filterCat, filterStatus]);

  const pagedSizes = useMemo(
    () => filteredSizes.slice((sizePage - 1) * sizePageSize, sizePage * sizePageSize),
    [filteredSizes, sizePage, sizePageSize]
  );

  const empSizeMap = useMemo(() => {
    const map = new Map<string, EmployeeUniformSize>();
    for (const es of employeeSizes) {
      map.set(`${es.employeeId}__${es.itemId}`, es);
    }
    return map;
  }, [employeeSizes]);

  const selectedItem = useMemo(() => items.find((i) => i.id === selectedItemId) || null, [items, selectedItemId]);

  const activeEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if ((e.tinhTrang || '').toLowerCase() === 'hết hiệu lực') return false;
      if (q && !e.msnv.toLowerCase().includes(q) && !e.fullName.toLowerCase().includes(q)) return false;
      const deptName = e.phongBan || e.department;
      if (empDept && deptName !== empDept) return false;
      if (missingOnly && selectedItem) {
        if (empSizeMap.has(`${e.id}__${selectedItem.id}`)) return false;
      }
      return true;
    });
  }, [employees, empSearch, empDept, missingOnly, selectedItem, empSizeMap]);

  const totalEmpPages = Math.max(1, Math.ceil(activeEmployees.length / empPageSize));
  const pagedEmployees = activeEmployees.slice((empPage - 1) * empPageSize, empPage * empPageSize);

  const openCreateSize = () => {
    setEditingSize(null);
    const defaultItem = items.find((i) => i.id === filterItem) || items[0];
    setSizeForm({
      code: '',
      name: '',
      itemId: defaultItem?.id || '',
      categoryId: defaultItem?.categoryId || categories[0]?.id || '',
      stockQty: 0,
      orderIndex: sizes.length + 1,
      description: '',
      status: 'active',
    });
    setSizeError(null);
    setIsSizeModalOpen(true);
  };

  const openEditSize = (sz: UniformSize) => {
    setEditingSize(sz);
    setSizeForm({
      code: sz.code,
      name: sz.name,
      itemId: sz.itemId || '',
      categoryId: sz.categoryId || '',
      stockQty: sz.stockQty ?? 0,
      orderIndex: sz.orderIndex,
      description: sz.description || '',
      status: sz.status,
    });
    setSizeError(null);
    setIsSizeModalOpen(true);
  };

  const handleSaveSize = async (e: React.FormEvent) => {
    e.preventDefault();
    setSizeError(null);
    try {
      if (editingSize) {
        await uniformApi.updateSize(editingSize.id, sizeForm);
      } else {
        await uniformApi.createSize(sizeForm);
      }
      setIsSizeModalOpen(false);
      await loadAll();
    } catch (err) {
      setSizeError(err instanceof Error ? err.message : 'Lỗi lưu size');
    }
  };

  const handleToggleSizeStatus = async (sz: UniformSize) => {
    const next = sz.status === 'active' ? 'inactive' : 'active';
    await uniformApi.toggleSizeStatus(sz.id, next);
    await loadAll();
  };

  const handleDeleteSize = (sz: UniformSize) => {
    if ((sz.usageCount || 0) > 0) {
      showAlert({
        title: 'Không thể xóa size này',
        message: `Size "${sz.name}" đã phát sinh ${sz.usageCount} lượt sử dụng (gắn size cá nhân nhân viên, phân bổ hoặc giao dịch cấp phát). Để bảo toàn lịch sử, bạn vui lòng dùng chức năng "Ngừng sử dụng" thay vì xóa.`,
        type: 'warning',
      });
      return;
    }
    showConfirm({
      title: 'Xác nhận xóa size',
      message: `Xác nhận xóa size "${sz.name}"?`,
      type: 'error',
      confirmText: 'Xóa',
      onConfirm: async () => {
        try {
          await uniformApi.deleteSize(sz.id);
          setSelectedSizeIds((prev) => prev.filter((id) => id !== sz.id));
          await loadAll();
        } catch (err) {
          showAlert({
            title: 'Lỗi xóa size',
            message: err instanceof Error ? err.message : 'Lỗi xóa size',
            type: 'error',
          });
        }
      },
    });
  };

  const handleBulkDeleteSizes = () => {
    if (selectedSizeIds.length === 0) return;
    showConfirm({
      title: 'Xóa nhiều size đã chọn',
      message: `Xác nhận xóa ${selectedSizeIds.length} size đã chọn? (Các size đã phát sinh dữ liệu sẽ tự động được giữ lại để bảo toàn lịch sử).`,
      type: 'error',
      confirmText: `Xóa (${selectedSizeIds.length})`,
      onConfirm: async () => {
        try {
          const res = await uniformApi.bulkDeleteSizes(selectedSizeIds);
          setSelectedSizeIds([]);
          await loadAll();
          showAlert({
            title: 'Kết quả xóa nhiều size',
            message: `Đã xóa thành công ${res.deletedCount} size.${
              res.skippedCount > 0
                ? ` Đã giữ lại ${res.skippedCount} size do đã phát sinh dữ liệu: ${res.skippedNames.join(', ')}.`
                : ''
            }`,
            type: res.skippedCount > 0 ? 'warning' : 'success',
          });
        } catch (err) {
          showAlert({
            title: 'Lỗi xóa nhiều size',
            message: err instanceof Error ? err.message : 'Lỗi xóa nhiều size',
            type: 'error',
          });
        }
      },
    });
  };

  const handleSaveEmployeeSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmpSize) return;
    try {
      await uniformApi.upsertEmployeeSize({
        employeeId: editingEmpSize.employee.id,
        itemId: editingEmpSize.item.id,
        sizeId: editingEmpSize.currentSizeId || null,
        sizeName: editingEmpSize.currentSizeName,
        note: editingEmpSize.note,
      });
      setEditingEmpSize(null);
      await loadAll();
    } catch (err) {
      showAlert({
        title: 'Lỗi cập nhật size cá nhân',
        message: err instanceof Error ? err.message : 'Lỗi cập nhật size cá nhân',
        type: 'error',
      });
    }
  };

  const handleExportEmpSizes = () => {
    if (!selectedItem) return;
    const rows = activeEmployees.map((emp, idx) => {
      const saved = empSizeMap.get(`${emp.id}__${selectedItem.id}`);
      return {
        STT: idx + 1,
        MSNV: emp.msnv,
        'Họ tên': emp.fullName,
        'Phòng ban': emp.phongBan || emp.department,
        'Mã đồng phục': selectedItem.code,
        'Loại đồng phục': selectedItem.name,
        Size: saved?.sizeName || '',
        'Ghi chú': saved?.note || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SizeCaNhan');
    XLSX.writeFile(wb, `Size_Ca_Nhan_${selectedItem.code}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleImportEmpSizes = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const startedAt = new Date().toISOString();
    let totalRows = 0;
    let successRows = 0;
    let failedRows = 0;
    let errSummary = '';
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
      totalRows = rows.length;
      const entries: Array<{ employeeId: string; itemId: string; sizeId?: string | null; sizeName: string; note?: string }> = [];
      for (const r of rows) {
        const msnv = String(r['MSNV'] || r['msnv'] || '').trim();
        const itemCode = String(r['Mã đồng phục'] || r['itemCode'] || selectedItem?.code || '').trim().toUpperCase();
        const sizeName = String(r['Size'] || r['sizeName'] || '').trim();
        if (!msnv || !itemCode || !sizeName) continue;
        const emp = employees.find((x) => x.msnv === msnv);
        const itm = items.find((x) => x.code.toUpperCase() === itemCode);
        if (!emp || !itm) continue;
        const sz = sizes.find((s) => s.name.toLowerCase() === sizeName.toLowerCase() && (!itm.categoryId || s.categoryId === itm.categoryId));
        entries.push({
          employeeId: emp.id,
          itemId: itm.id,
          sizeId: sz?.id || null,
          sizeName: sz?.name || sizeName,
          note: String(r['Ghi chú'] || ''),
        });
      }
      if (entries.length === 0) {
        failedRows = totalRows;
        errSummary = 'Không có dòng dữ liệu hợp lệ để import.';
        showAlert({
          title: 'Không có dữ liệu hợp lệ',
          message: errSummary,
          type: 'warning',
        });
      } else {
        const res = await uniformApi.bulkUpsertEmployeeSizes(entries);
        successRows = res.savedCount || entries.length;
        failedRows = Math.max(0, totalRows - successRows);
        showAlert({
          title: 'Import size cá nhân hoàn tất',
          message: `Đã cập nhật size cho ${res.savedCount} lượt nhân viên.`,
          type: 'success',
        });
        await loadAll();
      }
    } catch (err) {
      errSummary = err instanceof Error ? err.message : 'Lỗi import size';
      failedRows = totalRows || 1;
      showAlert({
        title: 'Lỗi import size',
        message: errSummary,
        type: 'error',
      });
    } finally {
      try {
        const fileBase64 = await fileToBase64(file);
        await rbacApi.recordImportHistory({
          moduleCode: 'uniforms',
          moduleName: 'Quản lý đồng phục (Size nhân viên)',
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

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Ruler className="w-5 h-5 text-blue-700" />
            Danh mục Size & Size cá nhân nhân viên
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Thiết lập danh sách kích cỡ theo nhóm đồng phục và quản lý size cá nhân từng nhân viên
          </p>
        </div>
        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('sizes')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-all ${
              subTab === 'sizes' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            1. Danh mục Size chuẩn
          </button>
          <button
            type="button"
            onClick={() => setSubTab('employee_sizes')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-all flex items-center gap-1.5 ${
              subTab === 'employee_sizes' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            2. Size cá nhân nhân viên
          </button>
        </div>
      </div>

      {subTab === 'sizes' ? (
        <>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterItem}
                onChange={(e) => setFilterItem(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-medium"
              >
                <option value="">Tất cả đồng phục</option>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.code} - {it.name}
                  </option>
                ))}
              </select>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Tất cả nhóm đồng phục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang sử dụng</option>
                <option value="inactive">Ngừng sử dụng</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              {selectedSizeIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleBulkDeleteSizes}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa đã chọn ({selectedSizeIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={openCreateSize}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Thêm size mới
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={pagedSizes.length > 0 && pagedSizes.every((s) => selectedSizeIds.includes(s.id))}
                      onChange={(e) => {
                        const pageIds = pagedSizes.map((s) => s.id);
                        if (e.target.checked) {
                          setSelectedSizeIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                        } else {
                          setSelectedSizeIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        }
                      }}
                    />
                  </th>
                  <th className="py-3 px-4">Thứ tự</th>
                  <th className="py-3 px-4">Tên size</th>
                  <th className="py-3 px-4">Đồng phục / Nhóm áp dụng</th>
                  <th className="py-3 px-4 text-center">Tổng nhập</th>
                  <th className="py-3 px-4 text-center">Đã cấp</th>
                  <th className="py-3 px-4 text-center">Còn lại</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Đang tải...
                    </td>
                  </tr>
                ) : pagedSizes.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Chưa có size nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  pagedSizes.map((sz) => {
                    const stock = sz.stockQty ?? 0;
                    const issued = sz.issuedQty ?? 0;
                    const remaining = sz.remainingQty ?? stock - issued;
                    return (
                    <tr key={sz.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={selectedSizeIds.includes(sz.id)}
                          onChange={(e) =>
                            setSelectedSizeIds((prev) =>
                              e.target.checked ? [...prev, sz.id] : prev.filter((id) => id !== sz.id)
                            )
                          }
                        />
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">{sz.orderIndex}</td>
                      <td className="py-2.5 px-4 font-semibold text-blue-700">{sz.name}</td>
                      <td className="py-2.5 px-4">
                        {sz.itemName ? (
                          <div>
                            <span className="font-semibold text-slate-900">{sz.itemName}</span>
                            {sz.categoryName && <span className="text-[11px] text-slate-400 block">{sz.categoryName}</span>}
                          </div>
                        ) : (
                          <span className="text-slate-500">{sz.categoryName || 'Tất cả nhóm'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center font-bold text-slate-800">{stock}</td>
                      <td className="py-2.5 px-4 text-center font-bold text-blue-700">{issued}</td>
                      <td className="py-2.5 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            stock > 0 && remaining <= 0
                              ? 'bg-rose-50 text-rose-700'
                              : remaining > 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {remaining}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        {sz.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> Đang sử dụng
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            <Ban className="w-3 h-3" /> Ngừng sử dụng
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-block text-left" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => {
                              if (openMenu?.id === sz.id) {
                                setOpenMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const openUp = window.innerHeight - rect.bottom < 160;
                              setOpenMenu({
                                id: sz.id,
                                top: openUp ? rect.top - 4 : rect.bottom + 4,
                                left: Math.max(8, rect.right - 208),
                                openUp,
                              });
                            }}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors"
                            title="Thao tác"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMenu?.id === sz.id && (
                            <div
                              style={{
                                position: 'fixed',
                                top: openMenu.top,
                                left: openMenu.left,
                                transform: openMenu.openUp ? 'translateY(-100%)' : undefined,
                              }}
                              className="w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-50 py-1.5 text-left"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  openEditSize(sz);
                                }}
                                className="w-full px-3.5 py-2 text-xs font-medium text-amber-700 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Chỉnh sửa / Nhập kho
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  handleToggleSizeStatus(sz);
                                }}
                                className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                  sz.status === 'active'
                                    ? 'text-indigo-700 hover:bg-indigo-50'
                                    : 'text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                                {sz.status === 'active' ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
                              </button>
                              <div className="my-1 border-t border-slate-100" />
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  handleDeleteSize(sz);
                                }}
                                className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                  (sz.usageCount || 0) > 0
                                    ? 'text-slate-400 bg-slate-50/60 hover:bg-slate-100'
                                    : 'text-rose-600 hover:bg-rose-50'
                                }`}
                                title={
                                  (sz.usageCount || 0) > 0
                                    ? 'Đã phát sinh dữ liệu, bấm để xem lý do không thể xóa'
                                    : 'Xóa vĩnh viễn size'
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa size</span>
                                {(sz.usageCount || 0) > 0 && (
                                  <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-500">
                                    Khóa
                                  </span>
                                )}
                              </button>
                            </div>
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
            <PaginationBar
              page={sizePage}
              pageSize={sizePageSize}
              totalItems={filteredSizes.length}
              onPageChange={setSizePage}
              onPageSizeChange={setSizePageSize}
              pageSizeOptions={[15, 30, 50]}
              itemLabel="size"
            />
          </div>
        </>
      ) : (
        /* TAB 2: SIZE CÁ NHÂN NHÂN VIÊN */
        <>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-[220px]">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Loại đồng phục đang xem</label>
                <select
                  value={selectedItemId}
                  onChange={(e) => {
                    setSelectedItemId(e.target.value);
                    setEmpPage(1);
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-semibold text-slate-800"
                >
                  {items.length === 0 ? (
                    <option value="">-- Chưa có đồng phục --</option>
                  ) : (
                    items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.code} - {it.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Tìm nhân viên</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => {
                      setEmpSearch(e.target.value);
                      setEmpPage(1);
                    }}
                    placeholder="MSNV hoặc Họ tên..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phòng ban</label>
                <select
                  value={empDept}
                  onChange={(e) => {
                    setEmpDept(e.target.value);
                    setEmpPage(1);
                  }}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Tất cả phòng ban</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-4">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={missingOnly}
                    onChange={(e) => {
                      setMissingOnly(e.target.checked);
                      setEmpPage(1);
                    }}
                  />
                  Chỉ hiện NV chưa có size
                </label>
              </div>
              <div className="pt-4 flex items-center gap-2 ml-auto">
                <input ref={importRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportEmpSizes} />
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Size
                </button>
                <button
                  type="button"
                  onClick={handleExportEmpSizes}
                  disabled={!selectedItem}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> Xuất Excel
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Lưu ý: Thay đổi size cá nhân chỉ áp dụng cho các đợt cấp phát mới, không làm thay đổi lịch sử các lần cấp phát trước đó.
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">MSNV</th>
                  <th className="py-3 px-4">Họ tên</th>
                  <th className="py-3 px-4">Phòng ban</th>
                  <th className="py-3 px-4">Loại đồng phục</th>
                  <th className="py-3 px-4">Size cá nhân</th>
                  <th className="py-3 px-4">Ngày cập nhật</th>
                  <th className="py-3 px-4">Ghi chú</th>
                  <th className="py-3 px-4 text-right">Cập nhật</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!selectedItem ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Vui lòng tạo ít nhất 1 mặt hàng trong Danh mục đồng phục trước khi khai báo size cá nhân.
                    </td>
                  </tr>
                ) : pagedEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Không có nhân viên phù hợp.
                    </td>
                  </tr>
                ) : (
                  pagedEmployees.map((emp) => {
                    const saved = empSizeMap.get(`${emp.id}__${selectedItem.id}`);
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-bold text-slate-800">{emp.msnv}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{emp.fullName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{emp.phongBan || emp.department}</td>
                        <td className="py-2.5 px-4 text-slate-700">{selectedItem.name}</td>
                        <td className="py-2.5 px-4">
                          {saved ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold border border-blue-200">
                              {saved.sizeName}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold border border-amber-200 text-[11px]">
                              <AlertTriangle className="w-3 h-3" /> Chưa có size
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {saved?.updatedAt ? new Date(saved.updatedAt).toLocaleDateString('vi-VN') : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">{saved?.note || '—'}</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingEmpSize({
                                employee: emp,
                                item: selectedItem,
                                currentSizeId: saved?.sizeId || '',
                                currentSizeName: saved?.sizeName || '',
                                note: saved?.note || '',
                              })
                            }
                            className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                          >
                            {saved ? 'Đổi size' : 'Khai báo'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {totalEmpPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Trang {empPage} / {totalEmpPages} ({activeEmployees.length} nhân viên)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={empPage <= 1}
                    onClick={() => setEmpPage((p) => p - 1)}
                    className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={empPage >= totalEmpPages}
                    onClick={() => setEmpPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal Add/Edit Size */}
      {isSizeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">{editingSize ? 'Cập nhật size' : 'Thêm size mới'}</h3>
              <button type="button" onClick={() => setIsSizeModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSize} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {sizeError && <div className="p-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">{sizeError}</div>}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Đồng phục (từ Danh mục đồng phục)</label>
                <select
                  value={sizeForm.itemId}
                  onChange={(e) => {
                    const itm = items.find((i) => i.id === e.target.value);
                    setSizeForm({
                      ...sizeForm,
                      itemId: e.target.value,
                      categoryId: itm?.categoryId || sizeForm.categoryId,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-medium"
                >
                  <option value="">-- Áp dụng chung theo nhóm (không gắn mặt hàng) --</option>
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.code} - {it.name} ({it.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên size *</label>
                <input
                  type="text"
                  required
                  value={sizeForm.name}
                  onChange={(e) => setSizeForm({ ...sizeForm, name: e.target.value, code: e.target.value.trim().toUpperCase() })}
                  placeholder="VD: S, M, L, XL, 32, 40..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số lượng tồn / nhập *</label>
                  <input
                    type="number"
                    min={0}
                    value={sizeForm.stockQty}
                    onChange={(e) => setSizeForm({ ...sizeForm, stockQty: Math.max(0, Number(e.target.value)) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold text-blue-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhóm đồng phục</label>
                  <select
                    value={sizeForm.categoryId}
                    onChange={(e) => setSizeForm({ ...sizeForm, categoryId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Tất cả nhóm</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Thứ tự</label>
                  <input
                    type="number"
                    value={sizeForm.orderIndex}
                    onChange={(e) => setSizeForm({ ...sizeForm, orderIndex: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mô tả</label>
                <input
                  type="text"
                  value={sizeForm.description}
                  onChange={(e) => setSizeForm({ ...sizeForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setIsSizeModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer">
                  Lưu size
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Employee Personal Size */}
      {editingEmpSize && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cập nhật size cá nhân</h3>
              <button type="button" onClick={() => setEditingEmpSize(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployeeSize} className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                <div>
                  Nhân viên: <strong>{editingEmpSize.employee.msnv} - {editingEmpSize.employee.fullName}</strong>
                </div>
                <div>
                  Đồng phục: <strong>{editingEmpSize.item.name}</strong>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Chọn Size chuẩn *</label>
                <select
                  required
                  value={editingEmpSize.currentSizeId}
                  onChange={(e) => {
                    const sz = sizes.find((s) => s.id === e.target.value);
                    setEditingEmpSize({
                      ...editingEmpSize,
                      currentSizeId: e.target.value,
                      currentSizeName: sz?.name || '',
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Chọn size --</option>
                  {(() => {
                    const itemSizes = sizes.filter((s) => s.status === 'active' && s.itemId === editingEmpSize.item.id);
                    const list =
                      itemSizes.length > 0
                        ? itemSizes
                        : sizes.filter(
                            (s) =>
                              s.status === 'active' &&
                              !s.itemId &&
                              (!editingEmpSize.item.categoryId || !s.categoryId || s.categoryId === editingEmpSize.item.categoryId)
                          );
                    return list.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.itemName ? `- ${s.itemName}` : s.categoryName ? `(${s.categoryName})` : ''}
                      </option>
                    ));
                  })()}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={editingEmpSize.note}
                  onChange={(e) => setEditingEmpSize({ ...editingEmpSize, note: e.target.value })}
                  placeholder="VD: Đo lại tháng 12, mặc rộng..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setEditingEmpSize(null)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer">
                  Lưu size cá nhân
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
