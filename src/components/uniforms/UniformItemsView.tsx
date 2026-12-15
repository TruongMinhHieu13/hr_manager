import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Shirt,
  Plus,
  Search,
  Edit2,
  Eye,
  Power,
  Trash2,
  Download,
  Upload,
  X,
  Image as ImageIcon,
  CheckCircle2,
  Ban,
  MoreVertical,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { fileToBase64, rbacApi } from '../../rbacApi';
import { UniformCategory, UniformItem } from '../../uniformTypes';
import { AppSettings } from '../../types';
import { exportUniformCatalogExcel } from '../../utils/uniformCatalogExcel';
import { useNoticeModal } from './useNoticeModal';

const ITEM_TYPES = ['Áo', 'Quần', 'Váy', 'Bộ đồng phục', 'Giày', 'Mũ', 'Phụ kiện'];
const UNITS = ['Chiếc', 'Bộ', 'Đôi', 'Cái'];

interface UniformItemsViewProps {
  companySettings?: AppSettings | null;
}

export const UniformItemsView: React.FC<UniformItemsViewProps> = ({ companySettings = null }) => {
  const { showAlert, showConfirm, NoticeModal } = useNoticeModal();
  const [items, setItems] = useState<UniformItem[]>([]);
  const [categories, setCategories] = useState<UniformCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<UniformItem | null>(null);
  const [viewingItem, setViewingItem] = useState<UniformItem | null>(null);
  const [openMenu, setOpenMenu] = useState<{ id: string; top: number; left: number; openUp: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    categoryId: '',
    itemType: 'Áo',
    unit: 'Chiếc',
    description: '',
    imageUrl: '',
    status: 'active' as 'active' | 'inactive',
    note: '',
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemsRes, catsRes] = await Promise.all([uniformApi.getItems(), uniformApi.getCategories()]);
      setItems(itemsRes);
      setCategories(catsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải danh mục đồng phục');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (q && !item.code.toLowerCase().includes(q) && !item.name.toLowerCase().includes(q)) return false;
      if (filterCategory && item.categoryId !== filterCategory) return false;
      if (filterStatus && item.status !== filterStatus) return false;
      return true;
    });
  }, [items, search, filterCategory, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm({
      code: '',
      name: '',
      categoryId: categories[0]?.id || '',
      itemType: 'Áo',
      unit: 'Chiếc',
      description: '',
      imageUrl: '',
      status: 'active',
      note: '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: UniformItem) => {
    setEditingItem(item);
    setForm({
      code: item.code,
      name: item.name,
      categoryId: item.categoryId || '',
      itemType: item.itemType,
      unit: item.unit,
      description: item.description || '',
      imageUrl: item.imageUrl || '',
      status: item.status,
      note: item.note || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Kích thước ảnh tối đa 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, imageUrl: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.code.trim() || !form.name.trim()) {
      setFormError('Vui lòng nhập Mã đồng phục và Tên đồng phục.');
      return;
    }
    setSaving(true);
    try {
      if (editingItem) {
        await uniformApi.updateItem(editingItem.id, form);
      } else {
        await uniformApi.createItem(form);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi lưu đồng phục');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = (item: UniformItem) => {
    const next = item.status === 'active' ? 'inactive' : 'active';
    showConfirm({
      title: next === 'inactive' ? 'Ngừng sử dụng đồng phục' : 'Kích hoạt lại đồng phục',
      message: `Xác nhận ${next === 'inactive' ? 'ngừng sử dụng' : 'kích hoạt lại'} đồng phục "${item.name}"?`,
      type: 'warning',
      confirmText: next === 'inactive' ? 'Ngừng sử dụng' : 'Kích hoạt',
      onConfirm: async () => {
        try {
          await uniformApi.toggleItemStatus(item.id, next);
          await loadData();
        } catch (err) {
          showAlert({
            title: 'Lỗi cập nhật trạng thái',
            message: err instanceof Error ? err.message : 'Lỗi đổi trạng thái',
            type: 'error',
          });
        }
      },
    });
  };

  const handleDelete = (item: UniformItem) => {
    if ((item.usageCount || 0) > 0) {
      showAlert({
        title: 'Không thể xóa đồng phục này',
        message: `Đồng phục "${item.code} - ${item.name}" đã phát sinh ${item.usageCount} lượt sử dụng trong định mức, phân bổ hoặc giao dịch cấp phát. Để bảo toàn dữ liệu lịch sử, bạn vui lòng dùng chức năng "Ngừng sử dụng" thay vì xóa.`,
        type: 'warning',
      });
      return;
    }
    showConfirm({
      title: 'Xác nhận xóa đồng phục',
      message: `Xác nhận xóa vĩnh viễn đồng phục "${item.code} - ${item.name}"?`,
      type: 'error',
      confirmText: 'Xóa',
      onConfirm: async () => {
        try {
          await uniformApi.deleteItem(item.id);
          await loadData();
        } catch (err) {
          showAlert({
            title: 'Lỗi xóa đồng phục',
            message: err instanceof Error ? err.message : 'Lỗi xóa đồng phục',
            type: 'error',
          });
        }
      },
    });
  };

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const selectedCatName = filterCategory
        ? categories.find((c) => c.id === filterCategory)?.name || ''
        : '';
      const statusLabel =
        filterStatus === 'active'
          ? 'Đang sử dụng'
          : filterStatus === 'inactive'
          ? 'Ngừng sử dụng'
          : '';
      await exportUniformCatalogExcel({
        items: filtered,
        categories,
        companySettings,
        filterSummary: {
          search: search.trim() || undefined,
          categoryName: selectedCatName || undefined,
          statusLabel: statusLabel || undefined,
        },
      });
    } catch (err) {
      showAlert({
        title: 'Lỗi xuất file Excel',
        message: err instanceof Error ? err.message : 'Không thể xuất file Excel danh mục đồng phục.',
        type: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
      let headerRowIdx = 0;
      for (let i = 0; i < Math.min(rawMatrix.length, 15); i++) {
        const rowVals = (rawMatrix[i] || []).map((v) => String(v ?? '').trim().toLowerCase());
        if (rowVals.some((v) => v === 'mã đồng phục' || v === 'code' || v === 'ma')) {
          headerRowIdx = i;
          break;
        }
      }
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
        range: headerRowIdx,
      });
      const mapped = jsonRows
        .map((r) => ({
          code: String(r['Mã đồng phục'] || r['code'] || r['Ma'] || '').trim(),
          name: String(r['Tên đồng phục'] || r['name'] || r['Ten'] || '').trim(),
          categoryName: String(r['Nhóm đồng phục'] || r['categoryName'] || '').trim(),
          itemType: String(r['Loại đồng phục'] || r['itemType'] || 'Áo').trim(),
          unit: String(r['Đơn vị tính'] || r['unit'] || 'Chiếc').trim(),
          description: String(r['Mô tả'] || r['description'] || '').trim(),
          note: String(r['Ghi chú'] || r['note'] || '').trim(),
        }))
        .filter((r) => r.code && r.name && !r.code.toUpperCase().startsWith('TỔNG CỘNG'));
      totalRows = mapped.length;
      const res = await uniformApi.importItems(mapped);
      successRows = (res.inserted || 0) + (res.updated || 0);
      failedRows = res.errors?.length || 0;
      errSummary = res.errors?.join('; ') || '';
      showAlert({
        title: 'Import danh mục đồng phục hoàn tất',
        message: `Thêm mới ${res.inserted} mặt hàng, cập nhật ${res.updated} mặt hàng.`,
        details: res.errors.length ? res.errors : undefined,
        type: res.errors.length ? 'warning' : 'success',
      });
      await loadData();
    } catch (err) {
      errSummary = err instanceof Error ? err.message : 'Lỗi đọc file Excel';
      failedRows = totalRows || 1;
      showAlert({
        title: 'Lỗi đọc file Excel',
        message: errSummary,
        type: 'error',
      });
    } finally {
      try {
        const fileBase64 = await fileToBase64(file);
        await rbacApi.recordImportHistory({
          moduleCode: 'uniforms',
          moduleName: 'Quản lý đồng phục (Danh mục)',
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
      {/* Header & Actions */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Shirt className="w-5 h-5 text-blue-700" />
            Danh mục Đồng phục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Khai báo, quản lý các loại đồng phục, đơn vị tính và trạng thái sử dụng trong doanh nghiệp
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportExcel} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Excel
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Đang xuất Excel...' : 'Export Excel'}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Thêm đồng phục
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo mã hoặc tên đồng phục..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={filterCategory}
          onChange={(e) => {
            setFilterCategory(e.target.value);
            setPage(1);
          }}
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
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang sử dụng</option>
          <option value="inactive">Ngừng sử dụng</option>
        </select>
        <div className="text-xs text-slate-500 ml-auto">
          Tổng: <strong className="text-slate-800">{filtered.length}</strong> mặt hàng
        </div>
      </div>

      {error && <div className="p-4 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200">{error}</div>}

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Ảnh</th>
                <th className="py-3 px-4">Mã ĐP</th>
                <th className="py-3 px-4">Tên đồng phục</th>
                <th className="py-3 px-4">Nhóm đồng phục</th>
                <th className="py-3 px-4">Loại</th>
                <th className="py-3 px-4">ĐVT</th>
                <th className="py-3 px-4">Trạng thái</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Đang tải danh mục đồng phục...
                  </td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Chưa có dữ liệu đồng phục phù hợp. Hãy nhấn "Thêm đồng phục" để khai báo.
                  </td>
                </tr>
              ) : (
                paged.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.name} className="w-9 h-9 rounded-lg object-cover border border-slate-200" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-slate-800">{item.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{item.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{item.categoryName || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-600">{item.itemType}</td>
                    <td className="py-2.5 px-4 text-slate-700 font-medium">{item.unit}</td>
                    <td className="py-2.5 px-4">
                      {item.status === 'active' ? (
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
                            if (openMenu?.id === item.id) {
                              setOpenMenu(null);
                              return;
                            }
                            const rect = e.currentTarget.getBoundingClientRect();
                            const openUp = window.innerHeight - rect.bottom < 190;
                            setOpenMenu({
                              id: item.id,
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

                        {openMenu?.id === item.id && (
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
                                setViewingItem(item);
                              }}
                              className="w-full px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Xem chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                openEditModal(item);
                              }}
                              className="w-full px-3.5 py-2 text-xs font-medium text-amber-700 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Chỉnh sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                handleToggleStatus(item);
                              }}
                              className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                item.status === 'active'
                                  ? 'text-indigo-700 hover:bg-indigo-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              {item.status === 'active' ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
                            </button>
                            <div className="my-1 border-t border-slate-100" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                handleDelete(item);
                              }}
                              className={`w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                (item.usageCount || 0) > 0
                                  ? 'text-slate-400 bg-slate-50/60 hover:bg-slate-100'
                                  : 'text-rose-600 hover:bg-rose-50'
                              }`}
                              title={
                                (item.usageCount || 0) > 0
                                  ? 'Đã phát sinh dữ liệu, bấm để xem lý do không thể xóa'
                                  : 'Xóa vĩnh viễn đồng phục'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Xóa đồng phục</span>
                              {(item.usageCount || 0) > 0 && (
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
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Trang {page} / {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'Cập nhật đồng phục' : 'Thêm mới đồng phục'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {formError && <div className="p-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">{formError}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã đồng phục *</label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="VD: AO-VP-NAM"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhóm đồng phục</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- Chọn nhóm --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên đồng phục *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Áo sơ mi văn phòng ngắn tay"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại đồng phục *</label>
                  <select
                    value={form.itemType}
                    onChange={(e) => setForm({ ...form, itemType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {ITEM_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Đơn vị tính *</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trạng thái</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="active">Đang sử dụng</option>
                    <option value="inactive">Ngừng sử dụng</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Hình ảnh đồng phục (tùy chọn)</label>
                <div className="flex items-center gap-3">
                  {form.imageUrl && (
                    <img src={form.imageUrl} alt="Preview" className="w-12 h-12 rounded-lg object-cover border border-slate-200" />
                  )}
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="text-xs text-slate-600" />
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, imageUrl: '' })}
                      className="text-rose-600 hover:underline cursor-pointer"
                    >
                      Xóa ảnh
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mô tả</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Detail Modal */}
      {viewingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Chi tiết đồng phục</h3>
              <button type="button" onClick={() => setViewingItem(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {viewingItem.imageUrl && (
                <img src={viewingItem.imageUrl} alt={viewingItem.name} className="w-full h-44 object-contain bg-slate-50 rounded-xl border border-slate-200" />
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 block">Mã đồng phục</span>
                  <span className="font-bold text-slate-900">{viewingItem.code}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Tên đồng phục</span>
                  <span className="font-bold text-slate-900">{viewingItem.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Nhóm</span>
                  <span className="font-semibold text-slate-800">{viewingItem.categoryName || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Loại / ĐVT</span>
                  <span className="font-semibold text-slate-800">
                    {viewingItem.itemType} ({viewingItem.unit})
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Trạng thái</span>
                  <span className="font-semibold text-slate-800">
                    {viewingItem.status === 'active' ? 'Đang sử dụng' : 'Ngừng sử dụng'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Lượt sử dụng</span>
                  <span className="font-semibold text-slate-800">{viewingItem.usageCount || 0}</span>
                </div>
              </div>
              <div>
                <span className="text-slate-400 block">Mô tả</span>
                <p className="text-slate-700 mt-0.5">{viewingItem.description || '—'}</p>
              </div>
              <div>
                <span className="text-slate-400 block">Ghi chú</span>
                <p className="text-slate-700 mt-0.5">{viewingItem.note || '—'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {NoticeModal}
    </div>
  );
};
