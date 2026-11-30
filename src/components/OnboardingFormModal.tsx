import React, { useState, useEffect } from 'react';
import {
  X,
  UserPlus,
  Search,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  FileText,
  Calendar,
  Loader2,
  PhoneCall,
} from 'lucide-react';
import { api } from '../api';
import {
  OnboardingCandidate,
  OnboardingCccdCheckResult,
  OnboardingDocumentType,
  ONBOARDING_STATUSES,
  TrainingPlan,
  UserRole,
} from '../types';

interface OnboardingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (candidate: OnboardingCandidate) => void;
  editingCandidate?: OnboardingCandidate | null;
  documentTypes: OnboardingDocumentType[];
  trainingPlans?: TrainingPlan[];
  userRole?: UserRole;
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const OnboardingFormModal: React.FC<OnboardingFormModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  editingCandidate,
  documentTypes,
  trainingPlans = [],
  userRole = 'admin',
}) => {
  const isEditing = Boolean(editingCandidate);

  const [fullName, setFullName] = useState('');
  const [cccd, setCccd] = useState('');
  const [ngayCapCccd, setNgayCapCccd] = useState('');
  const [noiCapCccd, setNoiCapCccd] = useState('');
  const [ngaySinh, setNgaySinh] = useState('');
  const [gioiTinh, setGioiTinh] = useState('Nam');
  const [soDienThoai, setSoDienThoai] = useState('');
  const [email, setEmail] = useState('');
  const [diaChiThuongTru, setDiaChiThuongTru] = useState('');
  const [diaChiHienTai, setDiaChiHienTai] = useState('');
  const [trinhDoHocVan, setTrinhDoHocVan] = useState('');
  const [trinhDoChuyenMon, setTrinhDoChuyenMon] = useState('');
  const [kinhNghiemLamViec, setKinhNghiemLamViec] = useState('');
  const [danToc, setDanToc] = useState('Kinh');
  const [tonGiao, setTonGiao] = useState('Không');
  const [tinhTrangHonNhan, setTinhTrangHonNhan] = useState('Độc thân');
  const [viTriMongMuon, setViTriMongMuon] = useState('');
  const [ghiChuHr, setGhiChuHr] = useState('');
  const [status, setStatus] = useState<string>('Mới tiếp nhận');
  const [nextContactDate, setNextContactDate] = useState<string>('');
  const [trainingPlanId, setTrainingPlanId] = useState<string>('');
  const [checkedDocIds, setCheckedDocIds] = useState<Set<string>>(new Set());

  const [cccdChecking, setCccdChecking] = useState(false);
  const [cccdResult, setCccdResult] = useState<OnboardingCccdCheckResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCccdResult(null);

    if (editingCandidate) {
      setFullName(editingCandidate.fullName || '');
      setCccd(editingCandidate.cccd || '');
      setNgayCapCccd(editingCandidate.ngayCapCccd || '');
      setNoiCapCccd(editingCandidate.noiCapCccd || '');
      setNgaySinh(editingCandidate.ngaySinh || '');
      setGioiTinh(editingCandidate.gioiTinh || 'Nam');
      setSoDienThoai(editingCandidate.soDienThoai || '');
      setEmail(editingCandidate.email || '');
      setDiaChiThuongTru(editingCandidate.diaChiThuongTru || '');
      setDiaChiHienTai(editingCandidate.diaChiHienTai || '');
      setTrinhDoHocVan(editingCandidate.trinhDoHocVan || '');
      setTrinhDoChuyenMon(editingCandidate.trinhDoChuyenMon || '');
      setKinhNghiemLamViec(editingCandidate.kinhNghiemLamViec || '');
      setDanToc(editingCandidate.danToc || 'Kinh');
      setTonGiao(editingCandidate.tonGiao || 'Không');
      setTinhTrangHonNhan(editingCandidate.tinhTrangHonNhan || 'Độc thân');
      setViTriMongMuon(editingCandidate.viTriMongMuon || '');
      setGhiChuHr(editingCandidate.ghiChuHr || '');
      setStatus(editingCandidate.status || 'Mới tiếp nhận');
      setNextContactDate(editingCandidate.nextContactDate || '');
      setTrainingPlanId(editingCandidate.trainingPlanId || '');
      const submitted = new Set<string>();
      (editingCandidate.documents || []).forEach((d) => {
        if (d.isSubmitted) submitted.add(d.docTypeId);
      });
      setCheckedDocIds(submitted);
    } else {
      setFullName('');
      setCccd('');
      setNgayCapCccd('');
      setNoiCapCccd('');
      setNgaySinh('');
      setGioiTinh('Nam');
      setSoDienThoai('');
      setEmail('');
      setDiaChiThuongTru('');
      setDiaChiHienTai('');
      setTrinhDoHocVan('');
      setTrinhDoChuyenMon('');
      setKinhNghiemLamViec('');
      setDanToc('Kinh');
      setTonGiao('Không');
      setTinhTrangHonNhan('Độc thân');
      setViTriMongMuon('');
      setGhiChuHr('');
      setStatus('Mới tiếp nhận');
      setNextContactDate('');
      setTrainingPlanId('');
      setCheckedDocIds(new Set());
    }
  }, [isOpen, editingCandidate]);

  if (!isOpen) return null;

  const handleCheckCccd = async (val?: string): Promise<OnboardingCccdCheckResult | null> => {
    const clean = (val ?? cccd).trim();
    if (clean.length < 9) {
      setCccdResult(null);
      return null;
    }
    setCccdChecking(true);
    try {
      const res = await api.checkOnboardingCccd(clean, editingCandidate?.id);
      setCccdResult(res);
      return res;
    } catch (err) {
      console.error('Lỗi kiểm tra CCCD:', err);
      return null;
    } finally {
      setCccdChecking(false);
    }
  };

  const toggleDoc = (docTypeId: string) => {
    setCheckedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(docTypeId)) next.delete(docTypeId);
      else next.add(docTypeId);
      return next;
    });
  };

  const isDuplicateBlocked = Boolean(cccdResult && cccdResult.exists);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Vui lòng nhập họ và tên ứng viên.');
      return;
    }
    if (!cccd.trim()) {
      setError('Vui lòng nhập số CCCD.');
      return;
    }

    // Luôn kiểm tra CCCD trước khi lưu
    const checkRes = await handleCheckCccd(cccd);
    if (checkRes && checkRes.exists) {
      setError(checkRes.message);
      return;
    }

    setSubmitting(true);
    try {
      const payload: Omit<Partial<OnboardingCandidate>, 'documents'> & {
        documents?: Array<{ docTypeId: string; isSubmitted: boolean }>;
      } = {
        fullName: fullName.trim(),
        cccd: cccd.trim(),
        ngayCapCccd: ngayCapCccd.trim(),
        noiCapCccd: noiCapCccd.trim(),
        ngaySinh: ngaySinh.trim(),
        gioiTinh,
        soDienThoai: soDienThoai.trim(),
        email: email.trim(),
        diaChiThuongTru: diaChiThuongTru.trim(),
        diaChiHienTai: diaChiHienTai.trim(),
        trinhDoHocVan: trinhDoHocVan.trim(),
        trinhDoChuyenMon: trinhDoChuyenMon.trim(),
        kinhNghiemLamViec: kinhNghiemLamViec.trim(),
        danToc: danToc.trim(),
        tonGiao: tonGiao.trim(),
        tinhTrangHonNhan,
        viTriMongMuon: viTriMongMuon.trim(),
        ghiChuHr: ghiChuHr.trim(),
        status,
        nextContactDate: nextContactDate || null,
        trainingPlanId: trainingPlanId || null,
      };

      let saved: OnboardingCandidate;
      if (isEditing && editingCandidate) {
        const { documents: _ignored, ...updatePayload } = payload;
        saved = await api.updateOnboardingCandidate(editingCandidate.id, updatePayload, userRole);
      } else {
        payload.documents = documentTypes.map((dt) => ({
          docTypeId: dt.id,
          isSubmitted: checkedDocIds.has(dt.id),
        }));
        saved = await api.createOnboardingCandidate(payload, userRole);
      }

      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Có lỗi xảy ra khi lưu hồ sơ.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? 'Chỉnh sửa hồ sơ chờ hội nhập' : 'Tiếp nhận hồ sơ chờ hội nhập mới'}
              </h3>
              <p className="text-xs text-slate-500">
                Lưu hồ sơ ứng viên độc lập — Chưa phát sinh MSNV và chưa gán biên chế chính thức
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Kiểm tra CCCD */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số CCCD <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cccd}
                    onChange={(e) => {
                      setCccd(e.target.value);
                      if (cccdResult) setCccdResult(null);
                    }}
                    onBlur={() => handleCheckCccd()}
                    placeholder="Nhập 12 số CCCD..."
                    className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => handleCheckCccd()}
                    disabled={cccdChecking || cccd.trim().length < 9}
                    className="px-3.5 py-2 text-xs font-semibold bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {cccdChecking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    Kiểm tra CCCD
                  </button>
                </div>
              </div>
              <div className="sm:w-44">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày cấp CCCD
                </label>
                <input
                  type="text"
                  value={ngayCapCccd}
                  onChange={(e) => setNgayCapCccd(e.target.value)}
                  placeholder="dd/mm/yyyy"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="sm:w-48">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nơi cấp CCCD
                </label>
                <input
                  type="text"
                  value={noiCapCccd}
                  onChange={(e) => setNoiCapCccd(e.target.value)}
                  placeholder="Cục CSQLHCVTTXH / Bộ CA"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Kết quả kiểm tra CCCD */}
            {cccdResult && cccdResult.status === 'new' && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-medium">{cccdResult.message}</span>
              </div>
            )}

            {cccdResult && cccdResult.status === 'exists_in_employees' && cccdResult.employee && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs space-y-2">
                <div className="flex items-start gap-2 font-bold">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>CẢNH BÁO TRÙNG CCCD TRONG HỆ THỐNG NHÂN SỰ</span>
                </div>
                <p>{cccdResult.message}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white/80 p-2.5 rounded-lg border border-rose-200">
                  <div>
                    <span className="text-slate-500 block">Họ tên</span>
                    <strong className="text-slate-900">{cccdResult.employee.fullName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">MSNV</span>
                    <strong className="font-mono text-blue-700">{cccdResult.employee.msnv}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Phòng ban</span>
                    <strong>{cccdResult.employee.department || cccdResult.employee.phongBan || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Tình trạng</span>
                    <strong>{cccdResult.employee.tinhTrang || 'Đang làm việc'}</strong>
                  </div>
                </div>
              </div>
            )}

            {cccdResult && cccdResult.status === 'exists_in_onboarding' && cccdResult.candidate && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>CẢNH BÁO: ỨNG VIÊN ĐÃ TỒN TẠI TRONG DANH SÁCH CHỜ HỘI NHẬP</span>
                </div>
                <p>{cccdResult.message}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white/80 p-2.5 rounded-lg border border-amber-200">
                  <div>
                    <span className="text-slate-500 block">Họ tên</span>
                    <strong>{cccdResult.candidate.fullName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Trạng thái</span>
                    <strong className="text-amber-800">{cccdResult.candidate.status}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Vị trí mong muốn</span>
                    <strong>{cccdResult.candidate.viTriMongMuon || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">SĐT</span>
                    <strong>{cccdResult.candidate.soDienThoai || '—'}</strong>
                  </div>
                </div>
                {cccdResult.callLogs && cccdResult.callLogs.length > 0 && (
                  <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200 space-y-1">
                    <div className="font-semibold flex items-center gap-1 text-amber-900">
                      <PhoneCall className="w-3.5 h-3.5" />
                      Lịch sử liên hệ gần đây ({cccdResult.callLogs.length} lần):
                    </div>
                    {cccdResult.callLogs.slice(0, 3).map((log) => (
                      <div key={log.id} className="text-[11px] text-slate-700 flex flex-wrap gap-2">
                        <span className="font-mono text-slate-500">
                          {new Date(log.calledAt).toLocaleString('vi-VN')}
                        </span>
                        <span className="font-semibold">{log.callerName}:</span>
                        <span className="text-blue-700 font-medium">{log.callResult}</span>
                        {log.note && <span className="text-slate-600">({log.note})</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 1. Thông tin cá nhân */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              1. Thông tin cá nhân
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Văn An"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giới tính
                </label>
                <select
                  value={gioiTinh}
                  onChange={(e) => setGioiTinh(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày sinh
                </label>
                <input
                  type="text"
                  value={ngaySinh}
                  onChange={(e) => setNgaySinh(e.target.value)}
                  placeholder="dd/mm/yyyy"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số điện thoại
                </label>
                <input
                  type="text"
                  value={soDienThoai}
                  onChange={(e) => setSoDienThoai(e.target.value)}
                  placeholder="09xxxxxxxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ thường trú
                </label>
                <input
                  type="text"
                  value={diaChiThuongTru}
                  onChange={(e) => setDiaChiThuongTru(e.target.value)}
                  placeholder="Số nhà, Ấp/Khu phố, Xã/Phường, Tỉnh/TP..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ hiện tại
                </label>
                <input
                  type="text"
                  value={diaChiHienTai}
                  onChange={(e) => setDiaChiHienTai(e.target.value)}
                  placeholder="Địa chỉ tạm trú / nơi ở hiện tại..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trình độ học vấn
                </label>
                <input
                  type="text"
                  value={trinhDoHocVan}
                  onChange={(e) => setTrinhDoHocVan(e.target.value)}
                  placeholder="VD: 12/12, Cao đẳng, Đại học..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chuyên môn / Ngành nghề
                </label>
                <input
                  type="text"
                  value={trinhDoChuyenMon}
                  onChange={(e) => setTrinhDoChuyenMon(e.target.value)}
                  placeholder="VD: May công nghiệp, Cơ khí, Kế toán..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tình trạng hôn nhân
                </label>
                <select
                  value={tinhTrangHonNhan}
                  onChange={(e) => setTinhTrangHonNhan(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Độc thân">Độc thân</option>
                  <option value="Đã kết hôn">Đã kết hôn</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kinh nghiệm làm việc
                </label>
                <textarea
                  rows={2}
                  value={kinhNghiemLamViec}
                  onChange={(e) => setKinhNghiemLamViec(e.target.value)}
                  placeholder="Tóm tắt kinh nghiệm làm việc trước đây của ứng viên..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* 2. Thông tin tuyển dụng & Lịch liên hệ */}
          <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-800">
              2. Thông tin tuyển dụng & Theo dõi chờ hội nhập
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vị trí công việc mong muốn (Tham khảo)
                </label>
                <input
                  type="text"
                  value={viTriMongMuon}
                  onChange={(e) => setViTriMongMuon(e.target.value)}
                  placeholder="VD: Công nhân may, Nhân viên QC, Bảo trì..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Chỉ dùng tham khảo nhu cầu. Không bắt buộc chọn phòng ban/chức danh chính thức lúc này.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trạng thái ứng viên
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ONBOARDING_STATUSES.filter((s) => s !== 'Đã nhận việc').map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Thuộc Kế hoạch hội nhập (tính chỉ tiêu tuyển dụng)
                </label>
                <select
                  value={trainingPlanId}
                  onChange={(e) => setTrainingPlanId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Chưa gắn kế hoạch hội nhập --</option>
                  {trainingPlans.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.code} — {tp.name} (Đã tuyển: {tp.recruitedCount}/{tp.targetQuantity})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lịch liên hệ tiếp theo
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNextContactDate(addDaysISO(7))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-400 text-slate-700 cursor-pointer flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Sau 7 ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setNextContactDate(addDaysISO(15))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-400 text-slate-700 cursor-pointer flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Sau 15 ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setNextContactDate(addDaysISO(30))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-400 text-slate-700 cursor-pointer flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Sau 30 ngày
                  </button>
                  <input
                    type="date"
                    value={nextContactDate}
                    onChange={(e) => setNextContactDate(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {nextContactDate && (
                    <button
                      type="button"
                      onClick={() => setNextContactDate('')}
                      className="text-xs text-slate-500 hover:text-rose-600 underline cursor-pointer"
                    >
                      Xóa lịch
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ghi chú của HR
                </label>
                <textarea
                  rows={2}
                  value={ghiChuHr}
                  onChange={(e) => setGhiChuHr(e.target.value)}
                  placeholder="Ghi chú đánh giá ban đầu, thời điểm ứng viên sẵn sàng đi làm..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* 3. Giấy tờ đã nộp ban đầu (khi tạo mới) */}
          {!isEditing && documentTypes.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-blue-600" />
                  3. Kiểm tra giấy tờ hồ sơ tiếp nhận ban đầu
                </h4>
                <span className="text-[11px] text-slate-500">
                  Có thể bổ sung giấy tờ sau khi lưu
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {documentTypes.map((dt) => {
                  const checked = checkedDocIds.has(dt.id);
                  return (
                    <label
                      key={dt.id}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDoc(dt.id)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="flex-1 font-medium">{dt.name}</span>
                      {dt.isRequired ? (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-700">
                          Bắt buộc
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 text-slate-500">
                          Tùy chọn
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || isDuplicateBlocked}
            className="px-5 py-2 text-xs font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer shadow-xs"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isEditing ? 'Lưu thay đổi' : 'Lưu hồ sơ chờ hội nhập'}
          </button>
        </div>
      </div>
    </div>
  );
};
