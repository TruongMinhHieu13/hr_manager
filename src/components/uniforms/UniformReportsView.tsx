import React, { useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { UniformCampaign, UniformItem, UniformReportsData, UniformSize } from '../../uniformTypes';
import { Department } from '../../types';
import { exportStyledMultiSheetExcel } from '../../utils/excelExport';

interface UniformReportsViewProps {
  departments: Department[];
}

export const UniformReportsView: React.FC<UniformReportsViewProps> = ({ departments }) => {
  const [reportTab, setReportTab] = useState<'by_item' | 'by_unit' | 'by_size'>('by_item');
  const [data, setData] = useState<UniformReportsData>({ byItem: [], bySize: [], byUnit: [] });
  const [campaigns, setCampaigns] = useState<UniformCampaign[]>([]);
  const [items, setItems] = useState<UniformItem[]>([]);
  const [sizes, setSizes] = useState<UniformSize[]>([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    campaignId: '',
    department: '',
    itemId: '',
    sizeName: '',
    status: '',
    fromDate: '',
    toDate: '',
  });

  const loadMeta = async () => {
    try {
      const [cRes, iRes, sRes] = await Promise.all([
        uniformApi.getCampaigns(),
        uniformApi.getItems(),
        uniformApi.getSizes(),
      ]);
      setCampaigns(cRes);
      setItems(iRes);
      setSizes(sRes);
    } catch (err) {
      console.error(err);
    }
  };

  const loadReports = async () => {
    setLoading(true);
    try {
      const res = await uniformApi.getReports(filters);
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    loadReports();
  }, [filters]);

  const handleExportExcel = async () => {
    const sumByItem = data.byItem.reduce(
      (acc, r) => ({
        planned: acc.planned + r.plannedQty,
        issued: acc.issued + r.issuedQty,
        shortage: acc.shortage + r.shortageQty,
        supplement: acc.supplement + r.supplementQty,
        replacement: acc.replacement + r.replacementQty,
      }),
      { planned: 0, issued: 0, shortage: 0, supplement: 0, replacement: 0 }
    );

    const sumByUnit = data.byUnit.reduce(
      (acc, r) => ({
        emp: acc.emp + r.employeeCount,
        planned: acc.planned + r.plannedQty,
        issued: acc.issued + r.issuedQty,
        shortage: acc.shortage + r.shortageQty,
      }),
      { emp: 0, planned: 0, issued: 0, shortage: 0 }
    );

    const sumBySize = data.bySize.reduce(
      (acc, r) => ({
        planned: acc.planned + r.plannedQty,
        issued: acc.issued + r.issuedQty,
        shortage: acc.shortage + r.shortageQty,
      }),
      { planned: 0, issued: 0, shortage: 0 }
    );

    await exportStyledMultiSheetExcel({
      fileName: `Bao_Cao_Dong_Phuc_${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets: [
        {
          sheetName: 'TheoLoaiDongPhuc',
          title: 'BÁO CÁO TỔNG HỢP ĐỒNG PHỤC THEO LOẠI',
          columns: [
            { header: 'STT', width: 7, align: 'center' },
            { header: 'Mã ĐP', width: 16, align: 'center' },
            { header: 'Tên đồng phục', width: 32, align: 'left' },
            { header: 'ĐVT', width: 10, align: 'center' },
            { header: 'Dự kiến', width: 14, align: 'center' },
            { header: 'Đã cấp', width: 14, align: 'center' },
            { header: 'Còn thiếu', width: 14, align: 'center' },
            { header: 'Cấp bổ sung', width: 14, align: 'center' },
            { header: 'Cấp thay thế', width: 14, align: 'center' },
          ],
          rows: data.byItem.map((r, i) => [
            i + 1,
            r.itemCode,
            r.itemName,
            r.unit,
            r.plannedQty,
            r.issuedQty,
            r.shortageQty,
            r.supplementQty,
            r.replacementQty,
          ]),
          summaryRow: [
            '',
            '',
            'TỔNG CỘNG',
            '',
            sumByItem.planned,
            sumByItem.issued,
            sumByItem.shortage,
            sumByItem.supplement,
            sumByItem.replacement,
          ],
        },
        {
          sheetName: 'TheoDonVi',
          title: 'BÁO CÁO TỔNG HỢP ĐỒNG PHỤC THEO ĐƠN VỊ',
          columns: [
            { header: 'STT', width: 7, align: 'center' },
            { header: 'Công ty / Đơn vị', width: 20, align: 'left' },
            { header: 'Khối', width: 16, align: 'left' },
            { header: 'Phòng ban', width: 28, align: 'left' },
            { header: 'Chức danh', width: 22, align: 'left' },
            { header: 'Số NV', width: 12, align: 'center' },
            { header: 'Dự kiến', width: 14, align: 'center' },
            { header: 'Đã cấp', width: 14, align: 'center' },
            { header: 'Còn thiếu', width: 14, align: 'center' },
          ],
          rows: data.byUnit.map((r, i) => [
            i + 1,
            r.donVi,
            r.khoi,
            r.department,
            r.jobTitle,
            r.employeeCount,
            r.plannedQty,
            r.issuedQty,
            r.shortageQty,
          ]),
          summaryRow: [
            '',
            '',
            '',
            'TỔNG CỘNG',
            '',
            sumByUnit.emp,
            sumByUnit.planned,
            sumByUnit.issued,
            sumByUnit.shortage,
          ],
        },
        {
          sheetName: 'TheoSize',
          title: 'BÁO CÁO TỔNG HỢP ĐỒNG PHỤC THEO SIZE',
          columns: [
            { header: 'STT', width: 7, align: 'center' },
            { header: 'Loại đồng phục', width: 34, align: 'left' },
            { header: 'Size', width: 14, align: 'center' },
            { header: 'Dự kiến', width: 14, align: 'center' },
            { header: 'Đã cấp', width: 14, align: 'center' },
            { header: 'Còn thiếu', width: 14, align: 'center' },
          ],
          rows: data.bySize.map((r, i) => [
            i + 1,
            r.itemName,
            r.sizeName,
            r.plannedQty,
            r.issuedQty,
            r.shortageQty,
          ]),
          summaryRow: [
            '',
            'TỔNG CỘNG',
            '',
            sumBySize.planned,
            sumBySize.issued,
            sumBySize.shortage,
          ],
        },
      ],
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-700" />
            Báo cáo Tổng hợp Đồng phục
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Thống kê chi tiết theo loại đồng phục, đơn vị/phòng ban/chức danh và kích cỡ (Size)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> In báo cáo
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Xuất Excel (3 Sheet)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <select
          value={filters.campaignId}
          onChange={(e) => setFilters({ ...filters, campaignId: e.target.value })}
          className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả đợt cấp phát</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>
        <select
          value={filters.department}
          onChange={(e) => setFilters({ ...filters, department: e.target.value })}
          className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả phòng ban</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={filters.itemId}
          onChange={(e) => setFilters({ ...filters, itemId: e.target.value })}
          className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả loại đồng phục</option>
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.name}
            </option>
          ))}
        </select>
        <select
          value={filters.sizeName}
          onChange={(e) => setFilters({ ...filters, sizeName: e.target.value })}
          className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả Size</option>
          {Array.from(new Set(sizes.map((s) => s.name))).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="not_issued">Chưa cấp</option>
          <option value="partial">Cấp một phần</option>
          <option value="completed">Đã cấp đủ</option>
        </select>
        <div className="flex items-center gap-1">
          <input
            type="date"
            value={filters.fromDate}
            onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })}
            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
            title="Từ ngày"
          />
          <input
            type="date"
            value={filters.toDate}
            onChange={(e) => setFilters({ ...filters, toDate: e.target.value })}
            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
            title="Đến ngày"
          />
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs w-fit">
        <button
          type="button"
          onClick={() => setReportTab('by_item')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
            reportTab === 'by_item' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          1. Theo loại đồng phục
        </button>
        <button
          type="button"
          onClick={() => setReportTab('by_unit')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
            reportTab === 'by_unit' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          2. Theo Đơn vị / Phòng ban / Chức danh
        </button>
        <button
          type="button"
          onClick={() => setReportTab('by_size')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
            reportTab === 'by_size' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          3. Thống kê theo Size
        </button>
      </div>

      {/* Report Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Đang tổng hợp dữ liệu báo cáo...</div>
        ) : reportTab === 'by_item' ? (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Mã ĐP</th>
                <th className="py-3 px-4">Loại đồng phục</th>
                <th className="py-3 px-4">ĐVT</th>
                <th className="py-3 px-4 text-center">Dự kiến cấp</th>
                <th className="py-3 px-4 text-center">Đã cấp</th>
                <th className="py-3 px-4 text-center">Còn thiếu</th>
                <th className="py-3 px-4 text-center">Cấp bổ sung</th>
                <th className="py-3 px-4 text-center">Cấp thay thế</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.byItem.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Không có dữ liệu phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                data.byItem.map((r) => (
                  <tr key={r.itemId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-slate-800">{r.itemCode}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.itemName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.unit}</td>
                    <td className="py-2.5 px-4 text-center font-bold">{r.plannedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-emerald-700">{r.issuedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-rose-600">{r.shortageQty}</td>
                    <td className="py-2.5 px-4 text-center font-semibold text-blue-700">{r.supplementQty}</td>
                    <td className="py-2.5 px-4 text-center font-semibold text-amber-700">{r.replacementQty}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : reportTab === 'by_unit' ? (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Đơn vị / Chi nhánh</th>
                <th className="py-3 px-4">Khối</th>
                <th className="py-3 px-4">Phòng ban</th>
                <th className="py-3 px-4">Chức danh</th>
                <th className="py-3 px-4 text-center">Số NV</th>
                <th className="py-3 px-4 text-center">Dự kiến</th>
                <th className="py-3 px-4 text-center">Đã cấp</th>
                <th className="py-3 px-4 text-center">Còn thiếu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.byUnit.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Không có dữ liệu phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                data.byUnit.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 text-slate-700">{r.donVi}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.khoi}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.department}</td>
                    <td className="py-2.5 px-4 text-slate-700">{r.jobTitle}</td>
                    <td className="py-2.5 px-4 text-center font-bold">{r.employeeCount}</td>
                    <td className="py-2.5 px-4 text-center font-bold">{r.plannedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-emerald-700">{r.issuedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-rose-600">{r.shortageQty}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Loại đồng phục</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-4 text-center">Dự kiến</th>
                <th className="py-3 px-4 text-center">Đã cấp</th>
                <th className="py-3 px-4 text-center">Còn thiếu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.bySize.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Không có dữ liệu phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                data.bySize.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.itemName}</td>
                    <td className="py-2.5 px-4 font-bold text-blue-700">{r.sizeName}</td>
                    <td className="py-2.5 px-4 text-center font-bold">{r.plannedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-emerald-700">{r.issuedQty}</td>
                    <td className="py-2.5 px-4 text-center font-bold text-rose-600">{r.shortageQty}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
