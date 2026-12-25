import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  User,
  Edit3,
  Printer,
  Search,
  ChevronUp,
  ChevronDown,
  Pencil,
  Check,
  X,
  History,
  Shirt,
  LayoutList,
  LayoutGrid,
  Loader2,
} from 'lucide-react';
import { Employee } from '../types';
import { isContractTerminated } from '../utils/employeeUtils';
import { WorkHistoryTab } from './WorkHistoryTab';
import { EmployeeUniformHistoryTab } from './uniforms/EmployeeUniformHistoryTab';
import { WorkStatusSelect } from './WorkStatusSelect';

export type ProfileSectionId =
  | 'basic'
  | 'contact'
  | 'job'
  | 'education'
  | 'contract'
  | 'work_history'
  | 'uniform_history';

interface FieldDef {
  key: keyof Employee;
  label: string;
  value?: string;
  editable?: boolean;
  openFullEditOnClick?: boolean;
  highlight?: 'blue' | 'emerald' | 'red' | 'indigo' | 'mono';
}

interface FieldGroup {
  title: string;
  fields: FieldDef[];
}

interface SectionConfig {
  id: ProfileSectionId;
  label: string;
  groups: FieldGroup[];
}

interface EmployeeProfilePageProps {
  employee: Employee;
  workStatusOptions?: string[];
  initialSection?: ProfileSectionId;
  onBack: () => void;
  onEditProfile: (emp: Employee) => void;
  onPrintCard: (empId: string) => void;
  onUpdateEmployee: (id: string, updates: Partial<Employee>) => Promise<unknown>;
  onOpenContractHistory: (emp: Employee) => void;
  onOpenTerminateWorkHistory: (emp: Employee) => void;
  onOpenRehireWorkHistory: (emp: Employee) => void;
}

function stripAccentsLower(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export const EmployeeProfilePage: React.FC<EmployeeProfilePageProps> = ({
  employee,
  workStatusOptions = [],
  initialSection = 'job',
  onBack,
  onEditProfile,
  onPrintCard,
  onUpdateEmployee,
  onOpenContractHistory,
  onOpenTerminateWorkHistory,
  onOpenRehireWorkHistory,
}) => {
  const [activeSection, setActiveSection] = useState<ProfileSectionId>(initialSection);
  const [viewMode, setViewMode] = useState<'full' | 'summary'>('full');
  const [showEmptyFields, setShowEmptyFields] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Inline editing state
  const [editingFieldKey, setEditingFieldKey] = useState<keyof Employee | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [isSavingField, setIsSavingField] = useState<boolean>(false);

  const isResigned =
    isContractTerminated(employee) ||
    employee.tinhTrang === 'Hết hiệu lực' ||
    employee.trangThaiHopDong === 'Hết hiệu lực' ||
    employee.tinhTrang === 'Nghỉ việc';

  const sections: SectionConfig[] = useMemo(() => {
    const str = (v: unknown) => (v !== undefined && v !== null ? String(v).trim() : '');
    return [
      {
        id: 'basic',
        label: 'Thông tin cơ bản',
        groups: [
          {
            title: 'Thông tin cá nhân',
            fields: [
              { key: 'msnv', label: 'Mã số nhân viên', value: str(employee.msnv), editable: false, highlight: 'mono' },
              { key: 'fullName', label: 'Họ và tên', value: str(employee.fullName), editable: true },
              { key: 'ho', label: 'Họ và tên đệm', value: str(employee.ho), editable: true },
              { key: 'ten', label: 'Tên', value: str(employee.ten), editable: true },
              { key: 'gioiTinh', label: 'Giới tính', value: str(employee.gioiTinh), editable: true },
              { key: 'ngaySinh', label: 'Ngày sinh', value: str(employee.ngaySinh), editable: true, highlight: 'mono' },
              { key: 'noiSinh', label: 'Nơi sinh', value: str(employee.noiSinh), editable: true },
              { key: 'nguyenQuan', label: 'Nguyên quán', value: str(employee.nguyenQuan), editable: true },
              { key: 'danToc', label: 'Dân tộc', value: str(employee.danToc), editable: true },
              { key: 'tonGiao', label: 'Tôn giáo', value: str(employee.tonGiao), editable: true },
              { key: 'tinhTrangHonNhan', label: 'Tình trạng hôn nhân', value: str(employee.tinhTrangHonNhan), editable: true },
              { key: 'sucKhoe', label: 'Sức khỏe', value: str(employee.sucKhoe), editable: true },
              { key: 'gioiThieu', label: 'Người giới thiệu', value: str(employee.gioiThieu), editable: true },
            ],
          },
          {
            title: 'Căn cước công dân & Định danh',
            fields: [
              { key: 'cccd', label: 'Số CCCD / Định danh', value: str(employee.cccd), editable: true, highlight: 'mono' },
              { key: 'ngayCapCccd', label: 'Ngày cấp CCCD', value: str(employee.ngayCapCccd), editable: true, highlight: 'mono' },
              { key: 'noiCapCccd', label: 'Nơi cấp CCCD', value: str(employee.noiCapCccd), editable: true },
              { key: 'ngayHetHanCccd', label: 'Ngày hết hạn CCCD', value: str(employee.ngayHetHanCccd), editable: true, highlight: 'mono' },
              { key: 'soCmndCu', label: 'Số CMND cũ', value: str(employee.soCmndCu), editable: true, highlight: 'mono' },
            ],
          },
        ],
      },
      {
        id: 'contact',
        label: 'Thông tin liên hệ',
        groups: [
          {
            title: 'Liên hệ cá nhân',
            fields: [
              { key: 'soDienThoai', label: 'Số điện thoại', value: str(employee.soDienThoai), editable: true, highlight: 'blue' },
            ],
          },
          {
            title: 'Hộ khẩu thường trú',
            fields: [
              { key: 'soNhaThuongTru', label: 'Số nhà / Thôn / Ấp', value: str(employee.soNhaThuongTru), editable: true },
              { key: 'phuongXaThuongTru', label: 'Phường / Xã', value: str(employee.phuongXaThuongTru), editable: true },
              { key: 'tinhTpThuongTru', label: 'Tỉnh / Thành phố', value: str(employee.tinhTpThuongTru), editable: true },
              { key: 'diaChiThuongTru', label: 'Địa chỉ đầy đủ', value: str(employee.diaChiThuongTru), editable: true },
            ],
          },
          {
            title: 'Nơi ở tạm trú',
            fields: [
              { key: 'soNhaTamTru', label: 'Số nhà tạm trú', value: str(employee.soNhaTamTru), editable: true },
              { key: 'phuongXaTamTru', label: 'Phường / Xã tạm trú', value: str(employee.phuongXaTamTru), editable: true },
              { key: 'tinhTpTamTru', label: 'Tỉnh / TP tạm trú', value: str(employee.tinhTpTamTru), editable: true },
            ],
          },
        ],
      },
      {
        id: 'job',
        label: 'Thông tin công việc',
        groups: [
          {
            title: 'Thông tin nhân viên',
            fields: [
              { key: 'donVi', label: 'Đơn vị công tác', value: str(employee.donVi), editable: true },
              { key: 'khoi', label: 'Cấp 1: Khối', value: str(employee.khoi || employee.khoi2), openFullEditOnClick: true },
              { key: 'phongBan', label: 'Cấp 2: Phòng ban (Bộ phận)', value: str(employee.phongBan), openFullEditOnClick: true },
              { key: 'phongBanCon', label: 'Cấp 3: Phòng ban con', value: str(employee.phongBanCon || employee.department), openFullEditOnClick: true, highlight: 'emerald' },
              { key: 'kyHieuPb', label: 'Ký hiệu phòng ban', value: str(employee.kyHieuPb), editable: true, highlight: 'indigo' },
              { key: 'congViec', label: 'Vị trí công việc', value: str(employee.congViec || employee.jobTitle), editable: true },
              { key: 'chucVu', label: 'Chức vụ / Chức danh', value: str(employee.chucVu || employee.congViec), editable: true },
              { key: 'tinhTrang', label: 'Trạng thái lao động', value: str(employee.tinhTrang) || (isResigned ? 'Đã nghỉ việc' : 'Đang làm việc'), editable: true },
              { key: 'ngayVao', label: 'Ngày vào làm', value: str(employee.ngayVao || employee.joinDate), editable: true, highlight: 'mono' },
              { key: 'stt', label: 'Số thứ tự (STT)', value: str(employee.stt), editable: true },
            ],
          },
        ],
      },
      {
        id: 'education',
        label: 'Trình độ & Kỹ năng',
        groups: [
          {
            title: 'Học vấn, Chuyên môn & Tay nghề',
            fields: [
              { key: 'trinhDoVanHoa', label: 'Trình độ văn hóa', value: str(employee.trinhDoVanHoa), editable: true },
              { key: 'trinhDoChuyenMon', label: 'Trình độ chuyên môn', value: str(employee.trinhDoChuyenMon), editable: true },
              { key: 'trinhDoNgoaiNgu', label: 'Trình độ ngoại ngữ', value: str(employee.trinhDoNgoaiNgu), editable: true },
              { key: 'tayNghe', label: 'Tay nghề', value: str(employee.tayNghe), editable: true },
              { key: 'daoTao', label: 'Đào tạo', value: str(employee.daoTao), editable: true },
            ],
          },
        ],
      },
      {
        id: 'contract',
        label: 'Hợp đồng lao động',
        groups: [
          {
            title: 'Thông tin hợp đồng hiện tại',
            fields: [
              {
                key: 'trangThaiHopDong',
                label: 'Trạng thái hợp đồng',
                value: isResigned ? 'Đã nghỉ việc' : str(employee.trangThaiHopDong) || 'Hiệu lực',
                editable: false,
                highlight: isResigned ? 'red' : 'emerald',
              },
              { key: 'loaiHd', label: 'Loại hợp đồng', value: str(employee.loaiHd), editable: true },
              { key: 'soHd', label: 'Số hợp đồng', value: str(employee.soHd), editable: true, highlight: 'mono' },
              { key: 'thoiHan', label: 'Thời hạn hợp đồng', value: str(employee.thoiHan), editable: true },
              { key: 'phanLoai', label: 'Phân loại', value: str(employee.phanLoai), editable: true },
              { key: 'boPhan', label: 'Bộ phận hợp đồng', value: str(employee.boPhan), editable: true },
              { key: 'tuNgay', label: 'Từ ngày', value: str(employee.tuNgay), editable: true, highlight: 'mono' },
              { key: 'denNgay', label: 'Đến ngày (Hết hạn)', value: str(employee.denNgay), editable: true, highlight: 'mono' },
              { key: 'ngayKyHopDong', label: 'Ngày ký hợp đồng', value: str(employee.ngayKyHopDong), editable: true, highlight: 'mono' },
              { key: 'khoi2', label: 'Khối hợp đồng', value: str(employee.khoi2), editable: true },
              { key: 'luongThuViec', label: 'Lương thử việc', value: str(employee.luongThuViec), editable: true, highlight: 'mono' },
              { key: 'luongChinhThuc', label: 'Lương chính thức', value: str(employee.luongChinhThuc), editable: true, highlight: 'mono' },
              { key: 'bacLuong', label: 'Bậc lương', value: str(employee.bacLuong), editable: true },
              { key: 'ngachLuong', label: 'Ngạch lương', value: str(employee.ngachLuong), editable: true },
            ],
          },
        ],
      },
      {
        id: 'work_history',
        label: 'Lịch sử làm việc',
        groups: [],
      },
      {
        id: 'uniform_history',
        label: 'Thông tin đồng phục',
        groups: [],
      },
    ];
  }, [employee, isResigned]);

  const queryNorm = stripAccentsLower(searchTerm);

  const visibleSections = useMemo(() => {
    if (!queryNorm) return sections;
    return sections.filter((sec) => {
      if (stripAccentsLower(sec.label).includes(queryNorm)) return true;
      return sec.groups.some(
        (g) =>
          stripAccentsLower(g.title).includes(queryNorm) ||
          g.fields.some(
            (f) =>
              stripAccentsLower(f.label).includes(queryNorm) ||
              stripAccentsLower(f.value || '').includes(queryNorm),
          ),
      );
    });
  }, [sections, queryNorm]);

  const currentSection = useMemo(() => {
    if (visibleSections.length === 0) return sections[0];
    return visibleSections.find((s) => s.id === activeSection) || visibleSections[0];
  }, [visibleSections, activeSection, sections]);

  const startInlineEdit = (field: FieldDef) => {
    if (field.openFullEditOnClick) {
      onEditProfile(employee);
      return;
    }
    if (!field.editable) return;
    setEditingFieldKey(field.key);
    setEditingValue(field.value || '');
  };

  const cancelInlineEdit = () => {
    setEditingFieldKey(null);
    setEditingValue('');
  };

  const saveInlineEdit = async () => {
    if (!editingFieldKey) return;
    setIsSavingField(true);
    try {
      await onUpdateEmployee(employee.id, { [editingFieldKey]: editingValue.trim() });
      setEditingFieldKey(null);
      setEditingValue('');
    } catch (err) {
      console.error('Lỗi cập nhật nhanh trường hồ sơ:', err);
    } finally {
      setIsSavingField(false);
    }
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filterFields = (fields: FieldDef[]) => {
    return fields.filter((f) => {
      const hasVal = !!(f.value && f.value.trim() !== '' && f.value.trim() !== '—');
      if (!showEmptyFields && !hasVal) return false;
      if (viewMode === 'summary' && !hasVal) return false;
      if (queryNorm) {
        return (
          stripAccentsLower(f.label).includes(queryNorm) ||
          stripAccentsLower(f.value || '').includes(queryNorm)
        );
      }
      return true;
    });
  };

  const sectionsToRender =
    viewMode === 'summary' && !queryNorm
      ? sections.filter((s) => s.groups.length > 0)
      : queryNorm
        ? visibleSections.filter((s) => s.groups.length > 0)
        : [currentSection];

  const renderFieldValue = (field: FieldDef) => {
    const val = field.value?.trim();
    if (!val) {
      return <span className="text-slate-400">-</span>;
    }
    switch (field.highlight) {
      case 'blue':
        return <span className="font-semibold text-blue-700">{val}</span>;
      case 'emerald':
        return <span className="font-semibold text-emerald-700">{val}</span>;
      case 'red':
        return <span className="font-semibold text-red-600">{val}</span>;
      case 'indigo':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            {val}
          </span>
        );
      case 'mono':
        return <span className="font-mono-num font-medium text-slate-900">{val}</span>;
      default:
        return <span className="font-medium text-slate-900">{val}</span>;
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Employee Header + Back Button */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại</span>
          </button>

          <div className="w-12 h-14 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
            {employee.photoUrl ? (
              <img
                src={employee.photoUrl}
                alt={employee.fullName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-6 h-6 text-slate-400" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{employee.fullName}</h2>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono-num font-bold bg-blue-50 text-blue-700 border border-blue-200">
                MSNV: {employee.msnv}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  isResigned
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {isResigned ? 'Đã nghỉ việc' : 'Đang làm việc'}
              </span>
            </div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-1">
              <span>
                {employee.phongBanCon || employee.department || '—'}
                {employee.phongBan && employee.phongBan !== (employee.phongBanCon || employee.department)
                  ? ` (${employee.phongBan})`
                  : ''}
              </span>
              <span>·</span>
              <span>{employee.congViec || employee.jobTitle || employee.chucVu || 'Cán bộ nhân viên'}</span>
              <span>·</span>
              <span>Ngày vào: {employee.ngayVao || employee.joinDate || '—'}</span>
              <span>·</span>
              <span className="text-slate-400">
                In thẻ: {employee.printCount || 0} lần
                {employee.lastPrintedAt ? ` (gần nhất: ${employee.lastPrintedAt})` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onEditProfile(employee)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-blue-600" />
            <span>Sửa đầy đủ</span>
          </button>
          <button
            type="button"
            onClick={() => onPrintCard(employee.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>In thẻ</span>
          </button>
        </div>
      </div>

      {/* Main Profile Card: View Mode Bar + 2-Column Layout */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        {/* Top View-Mode Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Chế độ xem:</span>
            <button
              type="button"
              onClick={() => setViewMode('full')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                viewMode === 'full'
                  ? 'text-blue-700 bg-blue-50 border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>Đầy đủ</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                viewMode === 'summary'
                  ? 'text-blue-700 bg-blue-50 border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Tóm tắt</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <button
              type="button"
              role="switch"
              aria-checked={showEmptyFields}
              onClick={() => setShowEmptyFields((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                showEmptyFields ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                  showEmptyFields ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
            <span>Hiển thị dữ liệu trống</span>
          </label>
        </div>

        {/* 2-Column Body */}
        <div className="flex flex-col md:flex-row min-h-[560px]">
          {/* Left Sidebar Navigation */}
          <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white p-3 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm kiếm"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <nav className="space-y-0.5">
              {visibleSections.map((sec) => {
                const isActive = currentSection.id === sec.id && viewMode === 'full' && !queryNorm;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(sec.id);
                      if (viewMode === 'summary' && (sec.id === 'work_history' || sec.id === 'uniform_history')) {
                        setViewMode('full');
                      }
                    }}
                    className={`w-full text-left px-3 py-2.5 text-xs transition-colors cursor-pointer border-l-2 ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70 text-blue-700 font-semibold'
                        : 'border-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Content Area */}
          <main className="flex-1 p-6 md:p-8 min-w-0 bg-white">
            {currentSection.id === 'work_history' && !queryNorm && viewMode === 'full' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <History className="w-4 h-4 text-blue-600" />
                    <span>Lịch sử làm việc &amp; Tái tuyển dụng</span>
                  </h3>
                </div>
                <WorkHistoryTab
                  employeeId={employee.id}
                  onOpenTerminateModal={() => onOpenTerminateWorkHistory(employee)}
                  onOpenRehireModal={() => onOpenRehireWorkHistory(employee)}
                />
              </div>
            ) : currentSection.id === 'uniform_history' && !queryNorm && viewMode === 'full' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Shirt className="w-4 h-4 text-blue-600" />
                    <span>Thông tin trang phục / Đồng phục</span>
                  </h3>
                </div>
                <EmployeeUniformHistoryTab employeeId={employee.id} />
              </div>
            ) : (
              <div className="space-y-8">
                {sectionsToRender.map((sec) => {
                  const nonEmptyGroups = sec.groups
                    .map((g) => ({
                      ...g,
                      filteredFields: filterFields(g.fields),
                    }))
                    .filter((g) => g.filteredFields.length > 0);

                  if (nonEmptyGroups.length === 0) return null;

                  return (
                    <div key={sec.id} className="space-y-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-slate-900">{sec.label}</h3>
                        {sec.id === 'contract' && (
                          <button
                            type="button"
                            onClick={() => onOpenContractHistory(employee)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer transition-colors"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Xem toàn bộ lịch sử hợp đồng</span>
                          </button>
                        )}
                      </div>

                      {nonEmptyGroups.map((group) => {
                        const groupKey = `${sec.id}_${group.title}`;
                        const isCollapsed = !!collapsedGroups[groupKey];
                        return (
                          <div key={groupKey} className="space-y-3">
                            <button
                              type="button"
                              onClick={() => toggleGroup(groupKey)}
                              className="w-full flex items-center justify-between text-left py-1 cursor-pointer group"
                            >
                              <h4 className="text-sm font-bold text-slate-800">{group.title}</h4>
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-slate-600" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-slate-400 group-hover:text-slate-600" />
                              )}
                            </button>

                            {!isCollapsed && (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-0.5">
                                {group.filteredFields.map((field) => {
                                  const isEditingThis = editingFieldKey === field.key;
                                  const canEdit = field.editable || field.openFullEditOnClick;

                                  return (
                                    <div
                                      key={String(field.key)}
                                      className="group flex items-center justify-between gap-3 py-2.5 border-b border-slate-200/80 min-h-[42px]"
                                    >
                                      <span className="text-xs text-slate-500 w-40 sm:w-44 shrink-0">
                                        {field.label}
                                      </span>

                                      <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                                        {isEditingThis ? (
                                          <div className="flex items-center gap-1.5 flex-1">
                                            {field.key === 'tinhTrang' ? (
                                              <div className="flex-1 min-w-0">
                                                <WorkStatusSelect
                                                  value={editingValue}
                                                  onChange={setEditingValue}
                                                  existingStatuses={workStatusOptions}
                                                  compact
                                                />
                                              </div>
                                            ) : (
                                              <input
                                                type="text"
                                                value={editingValue}
                                                onChange={(e) => setEditingValue(e.target.value)}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') saveInlineEdit();
                                                  if (e.key === 'Escape') cancelInlineEdit();
                                                }}
                                                autoFocus
                                                className="w-full px-2 py-1 text-xs bg-white border border-blue-500 rounded focus:outline-none"
                                              />
                                            )}
                                            <button
                                              type="button"
                                              disabled={isSavingField}
                                              onClick={saveInlineEdit}
                                              className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer disabled:opacity-50"
                                              title="Lưu"
                                            >
                                              {isSavingField ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Check className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isSavingField}
                                              onClick={cancelInlineEdit}
                                              className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                                              title="Hủy"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        ) : (
                                          <>
                                            <div className="text-xs truncate">{renderFieldValue(field)}</div>
                                            {canEdit && (
                                              <button
                                                type="button"
                                                onClick={() => startInlineEdit(field)}
                                                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                                                title="Sửa"
                                              >
                                                <Pencil className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {sectionsToRender.every((sec) =>
                  sec.groups.every((g) => filterFields(g.fields).length === 0),
                ) && (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Không tìm thấy thông tin phù hợp với bộ lọc hiện tại.
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
