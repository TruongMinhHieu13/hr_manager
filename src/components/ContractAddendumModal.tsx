import React, { useEffect, useState } from 'react';
import { FilePlus2, Printer, X } from 'lucide-react';
import { ContractRecord, Employee } from '../types';
import { getContractNumberFromMsnv } from '../utils/documentVariables';

interface AddendumDraft {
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
}

interface ContractAddendumModalProps {
  contracts: ContractRecord[];
  allContracts?: ContractRecord[];
  employeeMap: Map<string, Employee>;
  buildEmployeeForContract: (contract: ContractRecord) => Employee;
  onClose: () => void;
  onProceed: (preparedEmployees: Employee[]) => void;
}

function formatMoneyInput(val?: string): string {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

/**
 * Modal nhập thông tin phụ lục hợp đồng (Số phụ lục, Ngày hiệu lực, Lương/Bậc/Ngạch/Công việc cũ -> mới)
 * trước khi chuyển sang chọn mẫu văn bản & in phụ lục.
 */
export const ContractAddendumModal: React.FC<ContractAddendumModalProps> = ({
  contracts,
  allContracts = [],
  employeeMap,
  buildEmployeeForContract,
  onClose,
  onProceed,
}) => {
  const [drafts, setDrafts] = useState<AddendumDraft[]>([]);

  useEffect(() => {
    if (contracts.length === 0) {
      setDrafts([]);
      return;
    }
    const todayStr = new Date().toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    setDrafts(
      contracts.map((c) => {
        const emp = employeeMap.get(c.employeeId);
        const currentSalary = formatMoneyInput(
          emp?.luongChinhThuc || c.salary || c.probationSalary || emp?.luongThuViec || ''
        );
        const currentJob = emp?.congViec || c.position || emp?.chucVu || '';
        const currentBac = emp?.bacLuong || c.bacLuong || '';
        const currentNgach = emp?.ngachLuong || c.ngachLuong || '';
        const rawBaseNum =
          String(c.contractNumber || '').trim() || getContractNumberFromMsnv(c.msnv || emp?.msnv);
        const baseNum = rawBaseNum.replace(/^(?:PL-)+/i, '').trim();
        const existingAddendumCount = allContracts.filter(
          (x) => x.employeeId === c.employeeId && (x.contractType === 'PLHĐ' || x.status === 'Phụ lục')
        ).length;
        const defaultSoPhuLuc = baseNum
          ? existingAddendumCount > 0
            ? `PL-${baseNum}-${existingAddendumCount + 1}`
            : `PL-${baseNum}`
          : existingAddendumCount > 0
            ? `PL-0${existingAddendumCount + 1}`
            : 'PL-01';
        return {
          contract: c,
          soPhuLuc: defaultSoPhuLuc,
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
      })
    );
  }, [contracts, allContracts, employeeMap]);

  if (contracts.length === 0 || drafts.length === 0) return null;

  const updateDraft = (idx: number, patch: Partial<AddendumDraft>) => {
    setDrafts((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (drafts.length === 0) return;
    const preparedEmployees = drafts.map((d) => {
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
          parentContractId: d.contract.id,
          parentContractNumber: d.contract.contractNumber || baseEmp.soHd || '',
          parentContractType: d.contract.contractType || '',
          parentContractTypeName: d.contract.contractTypeName || d.contract.contractType || '',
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
    onProceed(preparedEmployees);
  };

  return (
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
                Đang chọn {drafts.length} hợp đồng • Sau khi xác nhận sẽ chuyển sang chọn mẫu văn bản & in phụ lục
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-violet-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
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
                {drafts.map((d, idx) => (
                  <tr key={d.contract.id} className="hover:bg-slate-50/60 align-top">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{d.contract.fullName || '—'}</div>
                      <div className="text-[11px] text-slate-500">
                        {d.contract.msnv || '—'} • HĐ:{' '}
                        {d.contract.contractNumber || getContractNumberFromMsnv(d.contract.msnv) || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        value={d.soPhuLuc}
                        onChange={(e) => updateDraft(idx, { soPhuLuc: e.target.value })}
                        className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-violet-500"
                        required
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        value={d.ngayHieuLuc}
                        onChange={(e) => updateDraft(idx, { ngayHieuLuc: e.target.value })}
                        placeholder="dd/mm/yyyy"
                        className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-violet-500"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={d.luongCu}
                        onChange={(e) => updateDraft(idx, { luongCu: formatMoneyInput(e.target.value) })}
                        placeholder="Lương cũ"
                        className="w-32 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 font-mono focus:bg-white focus:outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={d.luongMoi}
                        onChange={(e) => updateDraft(idx, { luongMoi: formatMoneyInput(e.target.value) })}
                        placeholder="Lương mới"
                        className="w-32 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold font-mono text-slate-900 focus:outline-none focus:border-violet-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <input
                        type="text"
                        value={d.bacCu}
                        onChange={(e) => updateDraft(idx, { bacCu: e.target.value })}
                        placeholder="Bậc cũ"
                        className="w-24 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={d.bacMoi}
                        onChange={(e) => updateDraft(idx, { bacMoi: e.target.value })}
                        placeholder="Bậc mới"
                        className="w-24 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-violet-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <input
                        type="text"
                        value={d.ngachCu}
                        onChange={(e) => updateDraft(idx, { ngachCu: e.target.value })}
                        placeholder="Ngạch cũ"
                        className="w-24 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={d.ngachMoi}
                        onChange={(e) => updateDraft(idx, { ngachMoi: e.target.value })}
                        placeholder="Ngạch mới"
                        className="w-24 px-2.5 py-1 border border-violet-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-violet-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <input
                        type="text"
                        value={d.congViecCu}
                        onChange={(e) => updateDraft(idx, { congViecCu: e.target.value })}
                        placeholder="Công việc cũ"
                        className="w-48 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-slate-600 focus:bg-white focus:outline-none focus:border-violet-500"
                      />
                      <input
                        type="text"
                        value={d.congViecMoi}
                        onChange={(e) => updateDraft(idx, { congViecMoi: e.target.value })}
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
              onClick={onClose}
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
  );
};
