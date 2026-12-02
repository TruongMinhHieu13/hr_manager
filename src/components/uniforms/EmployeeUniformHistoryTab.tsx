import React, { useEffect, useState } from 'react';
import { Shirt, Ruler, History, RotateCcw } from 'lucide-react';
import { uniformApi } from '../../uniformApi';
import { UniformAdjustment, UniformIssuance } from '../../uniformTypes';

interface EmployeeUniformHistoryTabProps {
  employeeId: string;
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

export const EmployeeUniformHistoryTab: React.FC<EmployeeUniformHistoryTabProps> = ({ employeeId }) => {
  const [loading, setLoading] = useState(true);
  const [sizes, setSizes] = useState<Array<{ id: string; itemId: string; itemCode: string; itemName: string; itemType: string; sizeName: string; updatedAt: string }>>([]);
  const [issuances, setIssuances] = useState<UniformIssuance[]>([]);
  const [adjustments, setAdjustments] = useState<UniformAdjustment[]>([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await uniformApi.getEmployeeUniformHistory(employeeId);
        if (!mounted) return;
        setSizes(res.sizes || []);
        setIssuances(res.issuances || []);
        setAdjustments(res.adjustments || []);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    if (employeeId) load();
    return () => {
      mounted = false;
    };
  }, [employeeId]);

  if (loading) {
    return <div className="py-10 text-center text-xs text-slate-400">Đang tải lịch sử đồng phục...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Size cá nhân đã lưu */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
        <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Ruler className="w-4 h-4 text-blue-700" />
          Size đồng phục cá nhân hiện tại
        </h4>
        {sizes.length === 0 ? (
          <p className="text-xs text-slate-400">Nhân viên chưa khai báo size đồng phục cá nhân.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <div key={s.id} className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-center gap-2">
                <span className="font-medium text-slate-700">{s.itemName}:</span>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold border border-blue-200">{s.sizeName}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lịch sử giao dịch cấp phát */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <History className="w-4 h-4 text-blue-700" />
          Lịch sử cấp phát đồng phục ({issuances.length} lần)
        </h4>
        {issuances.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400 flex flex-col items-center gap-1.5">
            <Shirt className="w-6 h-6 text-slate-300" />
            <span>Nhân viên chưa phát sinh giao dịch cấp phát đồng phục nào.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-3">Ngày cấp</th>
                  <th className="py-2 px-3">Đợt cấp phát</th>
                  <th className="py-2 px-3">Loại đồng phục</th>
                  <th className="py-2 px-3">Size</th>
                  <th className="py-2 px-3 text-center">Số lượng</th>
                  <th className="py-2 px-3">Loại giao dịch</th>
                  <th className="py-2 px-3">Người cấp</th>
                  <th className="py-2 px-3">Lý do / Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {issuances.map((iss) => (
                  <tr key={iss.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3">{iss.issuanceDate}</td>
                    <td className="py-2 px-3 text-slate-600">{iss.campaignName || 'Ngoài đợt'}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{iss.itemName}</td>
                    <td className="py-2 px-3 font-bold text-blue-700">{iss.sizeName || '—'}</td>
                    <td className="py-2 px-3 text-center font-bold text-emerald-700">
                      {iss.issuedQty} {iss.unit}
                    </td>
                    <td className="py-2 px-3">{TX_TYPE_LABELS[iss.transactionType] || iss.transactionType}</td>
                    <td className="py-2 px-3 text-slate-600">{iss.issuedBy}</td>
                    <td className="py-2 px-3 text-slate-500">{iss.reason || iss.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Điều chỉnh / Hoàn trả */}
      {adjustments.length > 0 && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4 text-amber-600" />
            Lịch sử hoàn trả / Điều chỉnh ({adjustments.length})
          </h4>
          <div className="space-y-1.5 text-xs">
            {adjustments.map((adj) => (
              <div key={adj.id} className="p-2.5 bg-amber-50/50 border border-amber-200 rounded-lg flex justify-between">
                <span>
                  <strong>{adj.adjustmentDate}</strong> • Số lượng: <strong>{adj.quantityDelta}</strong> • Lý do: {adj.reason}
                </span>
                <span className="text-slate-500">{adj.adjustedBy}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
