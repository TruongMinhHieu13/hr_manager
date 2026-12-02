import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ClipboardCheck,
  Plus,
  Search,
  Download,
  RotateCcw,
  X,
  AlertTriangle,
} from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { UniformCampaign, UniformIssuance, UniformItem, UniformSize } from '../../uniformTypes';
import { Department, Employee } from '../../types';
import { useNoticeModal } from './useNoticeModal';
import { PaginationBar } from './PaginationBar';

interface UniformTrackingViewProps {
  employees: Employee[];
  departments: Department[];
}

const TX_TYPE_LABELS: Record<string, string> = {
  campaign: 'Theo đợt định kỳ',
  new_hire: 'Nhân viên mới',
  lost: 'Cấp thay thế (Mất)',
  damaged: 'Cấp thay thế (Hỏng)',
  size_change: 'Đổi size',
  supplement: 'Cấp bổ sung',
  special: 'Cấp đặc biệt',
};

export const UniformTrackingView: React.FC<UniformTrackingViewProps> = ({ employees, departments }) => {
  const { showAlert, NoticeModal } = useNoticeModal();
  const [issuances, setIssuances] = useState<UniformIssuance[]>([]);
  const [campaigns, setCampaigns] = useState<UniformCampaign[]>([]);
  const [items, setItems] = useState<UniformItem[]>([]);
  const [sizes, setSizes] = useState<UniformSize[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCampaign, setFilterCampaign] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Modal Cấp bổ sung / Thay thế
  const [isExtraOpen, setIsExtraOpen] = useState(false);
  const [extraSaving, setExtraSaving] = useState(false);
  const [extraForm, setExtraForm] = useState({
    employeeId: '',
    itemId: '',
    sizeName: '',
    issuedQty: 1,
    transactionType: 'supplement',
    issuanceDate: new Date().toISOString().slice(0, 10),
    reason: '',
    note: '',
  });

  // Modal Điều chỉnh / Hoàn trả
  const [adjustingIss, setAdjustingIss] = useState<UniformIssuance | null>(null);
  const [adjType, setAdjType] = useState<'return' | 'correction_decrease' | 'correction_increase'>('return');
  const [adjQty, setAdjQty] = useState(1);
  const [adjReason, setAdjReason] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [issRes, campRes, itemRes, szRes] = await Promise.all([
        uniformApi.getIssuances({
          search,
          department: filterDept,
          itemId: filterItem,
          transactionType: filterType,
          campaignId: filterCampaign,
          fromDate,
          toDate,
        }),
        uniformApi.getCampaigns(),
        uniformApi.getItems({ status: 'active' }),
        uniformApi.getSizes({ status: 'active' }),
      ]);
      setIssuances(issRes);
      setPage(1);
      setCampaigns(campRes);
      setItems(itemRes);
      setSizes(szRes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [filterDept, filterItem, filterType, filterCampaign, fromDate, toDate]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadAll();
  };

  const handleCreateExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraForm.employeeId || !extraForm.itemId || !extraForm.reason.trim()) {
      showAlert({
        title: 'Thiếu thông tin bắt buộc',
        message: 'Vui lòng chọn nhân viên, loại đồng phục và nhập Lý do cấp.',
        type: 'warning',
      });
      return;
    }
    setExtraSaving(true);
    try {
      await uniformApi.createIssuance({
        employeeId: extraForm.employeeId,
        itemId: extraForm.itemId,
        sizeName: extraForm.sizeName,
        issuedQty: extraForm.issuedQty,
        transactionType: extraForm.transactionType,
        issuanceDate: extraForm.issuanceDate,
        reason: extraForm.reason,
        note: extraForm.note,
      });
      setIsExtraOpen(false);
      await loadAll();
    } catch (err) {
      showAlert({
        title: 'Lỗi ghi nhận cấp phát bổ sung',
        message: err instanceof Error ? err.message : 'Lỗi ghi nhận cấp phát bổ sung',
        type: 'error',
      });
    } finally {
      setExtraSaving(false);
    }
  };

  const handleConfirmAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingIss || !adjReason.trim()) return;
    try {
      await uniformApi.createAdjustment({
        issuanceId: adjustingIss.id,
        adjustmentType: adjType,
        quantityDelta: adjQty,
        reason: adjReason,
      });
      setAdjustingIss(null);
      await loadAll();
    } catch (err) {
      showAlert({
        title: 'Lỗi điều chỉnh giao dịch',
        message: err instanceof Error ? err.message : 'Lỗi điều chỉnh giao dịch',
        type: 'error',
      });
    }
  };

  const handleExportExcel = () => {
    const rows = issuances.map((iss, idx) => ({
      STT: idx + 1,
      'Mã giao dịch': iss.issuanceCode,
      'Ngày cấp': iss.issuanceDate,
      'Đợt cấp phát': iss.campaignName || 'Ngoài đợt',
      MSNV: iss.msnv,
      'Họ tên': iss.fullName,
      'Phòng ban': iss.department,
      'Mã ĐP': iss.itemCode,
      'Loại đồng phục': iss.itemName,
      Size: iss.sizeName || '—',
      'Số lượng': iss.issuedQty,
      ĐVT: iss.unit,
      'Loại giao dịch': TX_TYPE_LABELS[iss.transactionType] || iss.transactionType,
      'Vượt định mức': iss.isOverNorm ? 'Có' : 'Không',
      'Lý do': iss.reason || '',
      'Người cấp': iss.issuedBy,
      'Người nhận': iss.receiverName,
      'Ghi chú': iss.note || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TheoDoiCapPhat');
    XLSX.writeFile(wb, `Theo_Doi_Cap_Phat_Dong_Phuc_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-blue-700" />
            Theo dõi Cấp phát & Cấp bổ sung / Thay thế
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tra cứu toàn bộ giao dịch cấp phát thực tế, cấp bổ sung/thay thế ngoài đợt và điều chỉnh/hoàn trả có lưu vết
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Xuất Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setExtraForm({
                employeeId: employees[0]?.id || '',
                itemId: items[0]?.id || '',
                sizeName: '',
                issuedQty: 1,
                transactionType: 'supplement',
                issuanceDate: new Date().toISOString().slice(0, 10),
                reason: '',
                note: '',
              });
              setIsExtraOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Cấp bổ sung / Thay thế ngoài đợt
          </button>
        </div>
      </div>

      {/* Filters */}
      <form onSubmit={handleSearchSubmit} className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm MSNV, Họ tên, Mã GD..."
            className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <select value={filterCampaign} onChange={(e) => setFilterCampaign(e.target.value)} className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">Tất cả đợt cấp phát</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>
        <select value={filterDept} onChange={(e) => setFilterDept(e.target.value)} className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">Tất cả phòng ban</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
        <select value={filterItem} onChange={(e) => setFilterItem(e.target.value)} className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">Tất cả đồng phục</option>
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.name}
            </option>
          ))}
        </select>
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">Tất cả loại GD</option>
          {Object.entries(TX_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 lg:col-span-2">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg" />
          <span className="text-slate-400">→</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg" />
        </div>
        <button type="submit" className="px-3 py-1.5 bg-slate-800 text-white rounded-lg font-semibold cursor-pointer">
          Tìm kiếm
        </button>
      </form>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Mã GD</th>
                <th className="py-3 px-4">Ngày cấp</th>
                <th className="py-3 px-4">Nhân viên</th>
                <th className="py-3 px-4">Đợt / Loại GD</th>
                <th className="py-3 px-4">Đồng phục</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-4 text-center">SL cấp</th>
                <th className="py-3 px-4">Lý do / Ghi chú</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Đang tải lịch sử cấp phát...
                  </td>
                </tr>
              ) : issuances.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    Chưa có giao dịch cấp phát nào.
                  </td>
                </tr>
              ) : (
                issuances.slice((page - 1) * pageSize, page * pageSize).map((iss) => (
                  <tr key={iss.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-800">{iss.issuanceCode}</td>
                    <td className="py-2.5 px-4">{iss.issuanceDate}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{iss.msnv} - {iss.fullName}</div>
                      <div className="text-[11px] text-slate-500">{iss.department}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-blue-700">{TX_TYPE_LABELS[iss.transactionType] || iss.transactionType}</div>
                      <div className="text-[11px] text-slate-500">{iss.campaignCode || 'Ngoài đợt'}</div>
                    </td>
                    <td className="py-2.5 px-4 font-medium">{iss.itemName}</td>
                    <td className="py-2.5 px-4 font-bold text-blue-700">{iss.sizeName || '—'}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-emerald-700">
                      {iss.issuedQty} {iss.unit}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-[220px]">
                      {iss.isOverNorm && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold mr-1">
                          <AlertTriangle className="w-2.5 h-2.5" /> Ngoại lệ
                        </span>
                      )}
                      {iss.reason || iss.note || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingIss(iss);
                          setAdjType('return');
                          setAdjQty(1);
                          setAdjReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        title="Điều chỉnh / Hoàn trả"
                      >
                        <RotateCcw className="w-3 h-3" /> Điều chỉnh
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          pageSize={pageSize}
          totalItems={issuances.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="giao dịch"
        />
      </div>

      {/* Modal Cấp bổ sung / Thay thế */}
      {isExtraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">Cấp phát bổ sung / Thay thế ngoài đợt</h3>
              <button type="button" onClick={() => setIsExtraOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateExtra} className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nhân viên nhận *</label>
                <select
                  required
                  value={extraForm.employeeId}
                  onChange={(e) => setExtraForm({ ...extraForm, employeeId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.msnv} - {emp.fullName} ({emp.phongBan || emp.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại giao dịch *</label>
                  <select
                    value={extraForm.transactionType}
                    onChange={(e) => setExtraForm({ ...extraForm, transactionType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="new_hire">Nhân viên mới vào làm</option>
                    <option value="lost">Bị mất đồng phục</option>
                    <option value="damaged">Đồng phục bị hỏng</option>
                    <option value="size_change">Nhân viên thay đổi size</option>
                    <option value="supplement">Cấp bổ sung theo công việc</option>
                    <option value="special">Cấp phát đặc biệt</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày cấp *</label>
                  <input
                    type="date"
                    required
                    value={extraForm.issuanceDate}
                    onChange={(e) => setExtraForm({ ...extraForm, issuanceDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Loại đồng phục *</label>
                  <select
                    required
                    value={extraForm.itemId}
                    onChange={(e) => setExtraForm({ ...extraForm, itemId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.code} - {it.name} ({it.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Size</label>
                  <select
                    value={extraForm.sizeName}
                    onChange={(e) => setExtraForm({ ...extraForm, sizeName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- Chọn --</option>
                    {(() => {
                      const selectedItm = items.find((i) => i.id === extraForm.itemId);
                      const itemSizes = sizes.filter((s) => s.itemId === extraForm.itemId);
                      const list =
                        itemSizes.length > 0
                          ? itemSizes
                          : sizes.filter(
                              (s) =>
                                !s.itemId &&
                                (!selectedItm?.categoryId || !s.categoryId || s.categoryId === selectedItm.categoryId)
                            );
                      return list.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {(s.stockQty ?? 0) > 0 ? ` (Còn ${s.remainingQty ?? s.stockQty})` : ''}
                        </option>
                      ));
                    })()}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số lượng *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={extraForm.issuedQty}
                    onChange={(e) => setExtraForm({ ...extraForm, issuedQty: Math.max(1, Number(e.target.value)) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Lý do cấp (Bắt buộc) *</label>
                  <input
                    type="text"
                    required
                    value={extraForm.reason}
                    onChange={(e) => setExtraForm({ ...extraForm, reason: e.target.value })}
                    placeholder="Ghi rõ lý do cấp bổ sung / thay thế..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={extraForm.note}
                  onChange={(e) => setExtraForm({ ...extraForm, note: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setIsExtraOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={extraSaving}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {extraSaving ? 'Đang lưu...' : 'Xác nhận cấp phát'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Điều chỉnh / Hoàn trả */}
      {adjustingIss && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Điều chỉnh / Hoàn trả giao dịch {adjustingIss.issuanceCode}</h3>
              <button type="button" onClick={() => setAdjustingIss(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmAdjustment} className="p-6 space-y-4 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                Giao dịch gốc: <strong>{adjustingIss.issuedQty} {adjustingIss.unit} {adjustingIss.itemName}</strong> cho <strong>{adjustingIss.fullName}</strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Loại điều chỉnh</label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as 'return' | 'correction_decrease' | 'correction_increase')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="return">Hoàn trả đồng phục (-)</option>
                    <option value="correction_decrease">Điều chỉnh giảm (-)</option>
                    <option value="correction_increase">Điều chỉnh tăng (+)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số lượng điều chỉnh</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lý do điều chỉnh (Bắt buộc) *</label>
                <textarea
                  rows={2}
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Ghi rõ lý do hoàn trả hoặc điều chỉnh..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button type="button" onClick={() => setAdjustingIss(null)} className="px-4 py-2 rounded-lg border border-slate-200 cursor-pointer">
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
};
