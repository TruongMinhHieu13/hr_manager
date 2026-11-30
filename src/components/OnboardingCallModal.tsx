import React, { useState, useEffect } from 'react';
import {
  X,
  PhoneCall,
  CheckCircle2,
  Calendar,
  Loader2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { api } from '../api';
import {
  OnboardingCandidate,
  ONBOARDING_CALL_RESULTS,
  ONBOARDING_STATUSES,
  UserRole,
} from '../types';

interface OnboardingCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: OnboardingCandidate | null;
  onSaved: (updated: OnboardingCandidate) => void;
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

function getLocalDateTimeInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

const NOTE_SUGGESTIONS = [
  'Ứng viên đồng ý chờ công ty có biên chế.',
  'Ứng viên muốn đi làm trong tháng tới.',
  'Ứng viên hiện đã có công việc khác.',
  'Ứng viên yêu cầu gọi lại sau 15 ngày.',
];

export const OnboardingCallModal: React.FC<OnboardingCallModalProps> = ({
  isOpen,
  onClose,
  candidate,
  onSaved,
  userRole = 'admin',
}) => {
  const [calledAt, setCalledAt] = useState(getLocalDateTimeInput());
  const [callerName, setCallerName] = useState('Nhân sự (HR)');
  const [callResult, setCallResult] = useState<string>(ONBOARDING_CALL_RESULTS[0]);
  const [note, setNote] = useState('');
  const [nextContactDate, setNextContactDate] = useState<string>('');
  const [newStatus, setNewStatus] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !candidate) return;
    setCalledAt(getLocalDateTimeInput());
    setCallerName(userRole === 'admin' ? 'Admin HR' : 'Nhân sự (HR)');
    setCallResult(ONBOARDING_CALL_RESULTS[0]);
    setNote('');
    setNextContactDate(addDaysISO(15));
    setNewStatus(candidate.status || 'Đang liên hệ');
    setError(null);
  }, [isOpen, candidate, userRole]);

  if (!isOpen || !candidate) return null;

  const handleSelectResult = (res: string) => {
    setCallResult(res);
    // Gợi ý trạng thái & lịch hẹn thông minh (HR vẫn chủ động chọn/sửa)
    if (res === 'Đã gọi – Ứng viên đồng ý tiếp tục chờ') {
      setNewStatus('Chờ biên chế');
    } else if (res === 'Đã gọi – Ứng viên muốn đi làm ngay') {
      setNewStatus('Đủ điều kiện nhận việc');
    } else if (res === 'Đã gọi – Ứng viên chưa có nhu cầu') {
      setNewStatus('Không còn nhu cầu');
      setNextContactDate('');
    } else if (res === 'Đã gọi – Ứng viên hẹn liên hệ lại') {
      setNewStatus('Chờ phản hồi ứng viên');
    } else if (res === 'Không nghe máy' || res === 'Không liên lạc được') {
      setNewStatus('Đang liên hệ');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callerName.trim()) {
      setError('Vui lòng nhập tên người thực hiện cuộc gọi.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.addOnboardingCallLog(
        candidate.id,
        {
          calledAt: calledAt ? new Date(calledAt).toISOString() : new Date().toISOString(),
          callerName: callerName.trim(),
          callResult,
          note: note.trim(),
          nextContactDate: nextContactDate || null,
          updateNextContactDate: true,
          newStatus: newStatus && newStatus !== candidate.status ? newStatus : undefined,
        },
        userRole
      );
      onSaved(res.candidate);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Lỗi lưu kết quả cuộc gọi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                CHECK Xác nhận đã gọi & Ghi nhận kết quả
              </h3>
              <p className="text-xs text-slate-600">
                Ứng viên: <strong>{candidate.fullName}</strong> • SĐT:{' '}
                <strong className="font-mono text-emerald-700">
                  {candidate.soDienThoai || 'Chưa có'}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-emerald-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Thông tin cuộc gọi gần nhất */}
          {candidate.lastCalledAt && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
              <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-700">
                  Lần gọi trước ({new Date(candidate.lastCalledAt).toLocaleString('vi-VN')}):
                </span>{' '}
                <span className="text-blue-700 font-medium">{candidate.lastCallResult}</span>
                {candidate.lastCallNote && (
                  <p className="text-slate-500 mt-0.5">Ghi chú: {candidate.lastCallNote}</p>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày và giờ gọi <span className="text-rose-500">*</span>
              </label>
              <input
                type="datetime-local"
                value={calledAt}
                onChange={(e) => setCalledAt(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Người thực hiện cuộc gọi <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                placeholder="VD: HR Lan, Nguyễn Văn A..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                required
              />
            </div>
          </div>

          {/* Kết quả cuộc gọi */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Kết quả cuộc gọi <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ONBOARDING_CALL_RESULTS.map((res) => {
                const selected = callResult === res;
                return (
                  <label
                    key={res}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                      selected
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-semibold shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="callResult"
                      checked={selected}
                      onChange={() => handleSelectResult(res)}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>{res}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Ghi chú nội dung trao đổi */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ghi chú nội dung trao đổi
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nhập nội dung ứng viên phản hồi..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {NOTE_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setNote((prev) => (prev ? `${prev} ${s}` : s))}
                  className="px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer transition-colors"
                >
                  + {s}
                </button>
              ))}
            </div>
          </div>

          {/* Đặt lịch gọi lại tiếp theo */}
          <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
            <label className="block text-xs font-bold text-blue-900">
              Đặt lịch liên hệ tiếp theo (Nhắc lịch gọi lại)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setNextContactDate(addDaysISO(7))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:border-blue-500 text-slate-700 cursor-pointer flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Sau 7 ngày
              </button>
              <button
                type="button"
                onClick={() => setNextContactDate(addDaysISO(15))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:border-blue-500 text-slate-700 cursor-pointer flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Sau 15 ngày
              </button>
              <button
                type="button"
                onClick={() => setNextContactDate(addDaysISO(30))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:border-blue-500 text-slate-700 cursor-pointer flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Sau 30 ngày
              </button>
              <input
                type="date"
                value={nextContactDate}
                onChange={(e) => setNextContactDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {nextContactDate && (
                <button
                  type="button"
                  onClick={() => setNextContactDate('')}
                  className="text-xs text-slate-500 hover:text-rose-600 underline cursor-pointer"
                >
                  Không hẹn lại
                </button>
              )}
            </div>

            {candidate.status !== 'Đã nhận việc' && (
              <div className="pt-2 border-t border-blue-200/70 flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-xs font-semibold text-slate-700 shrink-0">
                  Cập nhật trạng thái sau cuộc gọi:
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ONBOARDING_STATUSES.filter((s) => s !== 'Đã nhận việc').map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Mỗi lần lưu sẽ tạo 1 bản ghi lịch sử mới, không ghi đè lịch sử cũ.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Lưu kết quả cuộc gọi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
