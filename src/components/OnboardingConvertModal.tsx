import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  UserCheck,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  FileWarning,
  Users,
} from 'lucide-react';
import { api } from '../api';
import {
  Department,
  Division,
  Employee,
  OnboardingCandidate,
  SubDepartment,
  UserRole,
} from '../types';

interface OnboardingConvertModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: OnboardingCandidate | null;
  divisions: Division[];
  departments: Department[];
  subDepartments: SubDepartment[];
  onConverted: (result: { candidate: OnboardingCandidate; employee: Employee; message: string }) => void;
  userRole?: UserRole;
}

function getTodayDDMMYYYY(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export const OnboardingConvertModal: React.FC<OnboardingConvertModalProps> = ({
  isOpen,
  onClose,
  candidate,
  divisions,
  departments,
  subDepartments,
  onConverted,
  userRole = 'admin',
}) => {
  const [msnv, setMsnv] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [subDepartmentId, setSubDepartmentId] = useState('');
  const [chucVu, setChucVu] = useState('Nhân viên');
  const [congViec, setCongViec] = useState('');
  const [joinDate, setJoinDate] = useState(getTodayDDMMYYYY());
  const [donVi, setDonVi] = useState('XMAY 03');
  const [loaiHd, setLoaiHd] = useState('HĐXĐTH');
  const [headcount, setHeadcount] = useState<Array<{ department: string; activeCount: number }>>([]);
  const [loadingInit, setLoadingInit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !candidate) return;
    setError(null);
    setCongViec(candidate.viTriMongMuon || '');
    setJoinDate(getTodayDDMMYYYY());
    setChucVu('Nhân viên');
    setDonVi('XMAY 03');
    setLoaiHd('HĐXĐTH');

    const activeDiv = divisions.find((d) => d.status !== 'inactive') || divisions[0];
    const divId = activeDiv?.id || '';
    const activeDept =
      departments.find((d) => (divId ? d.divisionId === divId : true) && d.status !== 'inactive') ||
      departments[0];
    const deptId = activeDept?.id || '';
    const activeSub =
      subDepartments.find((s) => (deptId ? s.departmentId === deptId : true) && s.status !== 'inactive') ||
      subDepartments[0];

    setDivisionId(divId);
    setDepartmentId(deptId);
    setSubDepartmentId(activeSub?.id || '');

    setLoadingInit(true);
    Promise.all([api.getNextMsnv(), api.getOnboardingHeadcountSummary()])
      .then(([nextNum, hc]) => {
        setMsnv(nextNum);
        setHeadcount(hc);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => setLoadingInit(false));
  }, [isOpen, candidate, divisions, departments, subDepartments]);

  const filteredDepartments = useMemo(() => {
    if (!divisionId) return departments;
    const list = departments.filter((d) => d.divisionId === divisionId);
    return list.length > 0 ? list : departments;
  }, [divisionId, departments]);

  const filteredSubDepartments = useMemo(() => {
    if (!departmentId) return subDepartments;
    return subDepartments.filter((s) => s.departmentId === departmentId);
  }, [departmentId, subDepartments]);

  if (!isOpen || !candidate) return null;

  const selectedDiv = divisions.find((d) => d.id === divisionId);
  const selectedDept = departments.find((d) => d.id === departmentId);
  const selectedSub = subDepartments.find((s) => s.id === subDepartmentId);

  const selectedDeptHeadcount = selectedDept
    ? headcount.find((h) => h.department === selectedDept.name)?.activeCount ?? 0
    : 0;

  const handleDivisionChange = (newDivId: string) => {
    setDivisionId(newDivId);
    const nextDept = departments.find((d) => d.divisionId === newDivId) || departments[0];
    setDepartmentId(nextDept?.id || '');
    const nextSub = subDepartments.find((s) => s.departmentId === nextDept?.id);
    setSubDepartmentId(nextSub?.id || '');
  };

  const handleDepartmentChange = (newDeptId: string) => {
    setDepartmentId(newDeptId);
    const nextSub = subDepartments.find((s) => s.departmentId === newDeptId);
    setSubDepartmentId(nextSub?.id || '');
  };

  const handleConfirmConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!msnv.trim()) {
      setError('Vui lòng nhập Mã nhân viên (MSNV).');
      return;
    }
    if (!selectedDept) {
      setError('Vui lòng chọn Phòng ban chính thức.');
      return;
    }
    if (!chucVu.trim() || !congViec.trim()) {
      setError('Vui lòng nhập Chức danh và Vị trí công việc thực tế.');
      return;
    }
    if (!joinDate.trim()) {
      setError('Vui lòng nhập Ngày bắt đầu làm việc.');
      return;
    }

    setSubmitting(true);
    try {
      const deptName = selectedDept.name;
      const subName = selectedSub?.name || deptName;

      const res = await api.convertOnboardingToEmployee(
        candidate.id,
        {
          msnv: msnv.trim(),
          divisionId: selectedDiv?.id || '',
          khoi: selectedDiv?.name || '',
          departmentId: selectedDept.id,
          phongBan: deptName,
          kyHieuPb: selectedDept.code || '',
          subDepartmentId: selectedSub?.id || '',
          phongBanCon: subName,
          department: subName,
          chucVu: chucVu.trim(),
          congViec: congViec.trim(),
          joinDate: joinDate.trim(),
          donVi: donVi.trim() || 'XMAY 03',
          tinhTrang: 'LV',
          loaiHd: loaiHd.trim() || 'HĐXĐTH',
          convertedBy: userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)',
        },
        userRole
      );
      onConverted(res);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Lỗi khi tiếp nhận nhân sự chính thức.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-blue-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">TIẾP NHẬN NHÂN SỰ CHÍNH THỨC</h3>
              <p className="text-xs text-blue-100">
                Chuyển ứng viên sang danh sách nhân viên chính thức & cấp MSNV
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmConvert} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Bước 1 & 2: Kiểm tra lại thông tin & giấy tờ */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Bước 1 & 2: Kiểm tra hồ sơ & giấy tờ ứng viên
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">Họ và tên</span>
                <strong className="text-slate-900">{candidate.fullName}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Số CCCD</span>
                <strong className="font-mono text-slate-900">{candidate.cccd}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Số điện thoại</span>
                <strong>{candidate.soDienThoai || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Vị trí mong muốn</span>
                <strong className="text-blue-700">{candidate.viTriMongMuon || '—'}</strong>
              </div>
            </div>

            {candidate.docStatus === 'Đã đủ hồ sơ' ? (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Hồ sơ giấy tờ: <strong>Đã đủ hồ sơ</strong> (sẽ được kế thừa sang hồ sơ nhân viên).</span>
              </div>
            ) : (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <FileWarning className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Lưu ý: Hồ sơ hiện tại chưa đủ giấy tờ bắt buộc.</strong>
                  {candidate.missingDocs && candidate.missingDocs.length > 0 && (
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Còn thiếu: {candidate.missingDocs.join(', ')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Bước 3: Tình trạng biên chế phòng ban */}
          <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-blue-600" />
                Bước 3: Kiểm tra biên chế hiện tại theo phòng ban
              </h4>
              {selectedDept && (
                <span className="text-xs font-semibold text-blue-800 bg-white px-2.5 py-1 rounded-lg border border-blue-200">
                  {selectedDept.name}: <strong>{selectedDeptHeadcount}</strong> nhân sự đang làm việc
                </span>
              )}
            </div>
            {loadingInit ? (
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tải dữ liệu biên chế...
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                {headcount.slice(0, 10).map((h) => (
                  <span
                    key={h.department}
                    className="px-2 py-0.5 text-[11px] rounded-md bg-white border border-slate-200 text-slate-700"
                  >
                    {h.department}: <strong>{h.activeCount}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Bước 4: Chọn thông tin công việc chính thức */}
          <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-blue-600" />
              Bước 4: Chọn thông tin nhân sự chính thức
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mã nhân viên (MSNV) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={msnv}
                  onChange={(e) => setMsnv(e.target.value)}
                  placeholder="VD: 91001"
                  className="w-full px-3 py-2 text-sm font-mono font-bold text-blue-700 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày bắt đầu làm việc <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={joinDate}
                  onChange={(e) => setJoinDate(e.target.value)}
                  placeholder="dd/mm/yyyy"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Đơn vị / Xưởng
                </label>
                <input
                  type="text"
                  value={donVi}
                  onChange={(e) => setDonVi(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Khối
                </label>
                <select
                  value={divisionId}
                  onChange={(e) => handleDivisionChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {divisions.map((div) => (
                    <option key={div.id} value={div.id}>
                      {div.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Phòng ban <span className="text-rose-500">*</span>
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                >
                  {filteredDepartments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bộ phận / Phòng ban con
                </label>
                <select
                  value={subDepartmentId}
                  onChange={(e) => setSubDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Theo phòng ban --</option>
                  {filteredSubDepartments.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chức danh <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={chucVu}
                  onChange={(e) => setChucVu(e.target.value)}
                  placeholder="VD: Công nhân, Nhân viên, Tổ trưởng..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Vị trí công việc thực tế <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={congViec}
                  onChange={(e) => setCongViec(e.target.value)}
                  placeholder="VD: Công nhân may chuyền 1..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Loại hợp đồng dự kiến
                </label>
                <select
                  value={loaiHd}
                  onChange={(e) => setLoaiHd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="HĐTV">HĐTV (Thử việc)</option>
                  <option value="HĐĐT">HĐĐT (Đào tạo nghề)</option>
                  <option value="HĐXĐTH">HĐXĐTH (12 tháng)</option>
                  <option value="HĐKXĐ">HĐKXĐ (Không xác định thời hạn)</option>
                </select>
              </div>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirmConvert}
            disabled={submitting || loadingInit}
            className="px-5 py-2 text-xs font-bold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-50 flex items-center gap-2 cursor-pointer shadow-xs"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            Xác nhận tiếp nhận nhân sự
          </button>
        </div>
      </div>
    </div>
  );
};
