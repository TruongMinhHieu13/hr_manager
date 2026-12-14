import React, { useState } from 'react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  LogIn,
  Users,
  Zap,
  Sun,
  Shield,
  Info,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { OFFICIAL_VIETSUN_LOGO } from '../types';

const REMEMBER_USER_KEY = 'vietsun_hrm_remember_username';

export const LoginView: React.FC = () => {
  const { login, authNotice, clearAuthNotice } = useAuth();
  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem(REMEMBER_USER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem(REMEMBER_USER_KEY));
    } catch {
      return true;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setShowForgotNote(false);
    clearAuthNotice();
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Vui lòng nhập đầy đủ tài khoản và mật khẩu.');
      return;
    }
    setSubmitting(true);
    try {
      if (rememberMe) {
        try {
          localStorage.setItem(REMEMBER_USER_KEY, cleanUser);
        } catch {}
      } else {
        try {
          localStorage.removeItem(REMEMBER_USER_KEY);
        } catch {}
      }
      await login(cleanUser, password, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error || authNotice;

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[#FAF8F4]"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(226, 219, 208, 0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(226, 219, 208, 0.25) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      }}
    >
      <div className="w-full max-w-[920px] bg-white rounded-3xl shadow-2xl shadow-slate-900/8 border border-slate-200/80 overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Cột trái: Thương hiệu & Giá trị hệ thống HRM */}
        <div className="md:col-span-6 relative bg-gradient-to-br from-[#FFF9F1] via-[#FFF4E5] to-[#FFECD6] p-7 sm:p-9 flex flex-col justify-between border-b md:border-b-0 md:border-r border-amber-100/80 overflow-hidden">
          {/* Vòng tròn trang trí nền */}
          <div className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 rounded-full border border-amber-300/25" />
          <div className="pointer-events-none absolute -bottom-12 -right-12 w-48 h-48 rounded-full border border-amber-300/20" />

          <div className="relative z-10 space-y-6">
            {/* Pill badge */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCECD8] border border-[#F5D6B3] text-[#B86314] text-[10px] font-bold tracking-wider uppercase">
              <Sun className="w-3 h-3 text-[#E87D1E]" />
              <span>CỔNG NHÂN SỰ VIETSUN</span>
            </div>

            {/* Logo */}
            <div>
              <img
                src={OFFICIAL_VIETSUN_LOGO}
                alt="VIETSUN Logo"
                className="h-14 sm:h-16 w-auto object-contain"
              />
            </div>

            {/* Headline & Intro */}
            <div>
              <h1 className="text-xl sm:text-[22px] font-extrabold text-slate-800 leading-snug">
                Hệ Thống Quản Trị{' '}
                <span className="text-[#E87D1E]">Nhân Sự Toàn Diện</span>
              </h1>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Nền tảng quản trị nhân sự số dành riêng cho VIETSUN. Quản lý hồ sơ,
                hợp đồng, biến động nhân sự và kiểm soát phân quyền an toàn.
              </p>
            </div>

            {/* 3 Feature Items */}
            <div className="space-y-3.5 pt-1">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/90 border border-amber-200/70 shadow-2xs flex items-center justify-center shrink-0 text-[#E87D1E]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Phân quyền đa tầng &amp; Bảo mật
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Kiểm soát truy cập chặt chẽ theo nhóm quyền và chức năng
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/90 border border-amber-200/70 shadow-2xs flex items-center justify-center shrink-0 text-[#E87D1E]">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Quản lý hồ sơ &amp; Hợp đồng tập trung
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Xử lý nghiệp vụ nhân sự, đồng phục, hội nhập nhanh chóng
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/90 border border-amber-200/70 shadow-2xs flex items-center justify-center shrink-0 text-[#E87D1E]">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Nhật ký minh bạch &amp; Đồng bộ tức thì
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Lưu trữ file Import gốc bất biến và lịch sử thao tác rõ ràng
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-4 border-t border-amber-200/60 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <Sun className="w-3.5 h-3.5 text-[#E87D1E]" />
            <span>VIETSUN HRM &bull; Warming Your Life &bull; 2026</span>
          </div>
        </div>

        {/* Cột phải: Form Đăng nhập */}
        <div className="md:col-span-6 p-7 sm:p-10 flex flex-col justify-center bg-white">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-[#E87D1E] mb-1.5">
                <Lock className="w-3 h-3" />
                <span>XÁC THỰC TÀI KHOẢN</span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">
                Đăng nhập hệ thống
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Vui lòng nhập tài khoản nhân sự được cấp để tiếp tục
              </p>
            </div>

            {displayError && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}

            {showForgotNote && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Vui lòng liên hệ Quản trị viên hệ thống (<strong>ADMIN CHÍNH</strong>) hoặc bộ phận Nhân sự để được đặt lại mật khẩu.
                </span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tài khoản / Tên đăng nhập
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập tên đăng nhập..."
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E87D1E]/30 focus:border-[#E87D1E] transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu..."
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E87D1E]/30 focus:border-[#E87D1E] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                    title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#E87D1E] focus:ring-[#E87D1E]"
                />
                <span>Ghi nhớ đăng nhập</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotNote((prev) => !prev)}
                className="font-semibold text-[#E87D1E] hover:text-[#C86710] hover:underline cursor-pointer"
              >
                Quên mật khẩu?
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-[#F29129] to-[#E57C16] hover:from-[#E5831D] hover:to-[#D46B0B] disabled:opacity-60 text-white text-sm font-bold rounded-xl shadow-md shadow-orange-500/25 transition-all cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <Shield className="w-3.5 h-3.5 text-[#E87D1E]" />
              <span>Kết nối xác thực phiên bảo mật nội bộ VIETSUN HRM</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
