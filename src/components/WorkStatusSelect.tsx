import React, { useState, useMemo } from 'react';
import { Pencil, Check, X } from 'lucide-react';

const STORAGE_KEY = 'hrm_custom_work_statuses';

const DEFAULT_WORK_STATUSES = [
  'Đang làm việc',
  'LV',
  'Thử việc',
  'Nghỉ thai sản',
  'Tạm hoãn HĐ',
  'Đã nghỉ việc',
];

function loadCustomStatuses(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((s) => String(s).trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveCustomStatuses(list: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

interface WorkStatusSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  existingStatuses?: string[];
  compact?: boolean;
}

export const WorkStatusSelect: React.FC<WorkStatusSelectProps> = ({
  value,
  onChange,
  existingStatuses = [],
  compact = false,
}) => {
  const [customStatuses, setCustomStatuses] = useState<string[]>(() => loadCustomStatuses());
  const [isAdding, setIsAdding] = useState(false);
  const [newStatusText, setNewStatusText] = useState('');

  const options = useMemo(() => {
    const map = new Map<string, string>();
    const add = (s?: string) => {
      const clean = (s || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, clean);
      }
    };
    DEFAULT_WORK_STATUSES.forEach(add);
    customStatuses.forEach(add);
    existingStatuses.forEach(add);
    add(value);
    return Array.from(map.values());
  }, [customStatuses, existingStatuses, value]);

  const handleConfirmAdd = () => {
    const clean = newStatusText.trim();
    if (!clean) {
      setIsAdding(false);
      setNewStatusText('');
      return;
    }
    const exists = customStatuses.some((s) => s.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      const next = [...customStatuses, clean];
      setCustomStatuses(next);
      saveCustomStatuses(next);
    }
    onChange(clean);
    setIsAdding(false);
    setNewStatusText('');
  };

  if (isAdding) {
    return (
      <div className="flex items-center gap-1.5 w-full">
        <input
          type="text"
          value={newStatusText}
          onChange={(e) => setNewStatusText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleConfirmAdd();
            }
            if (e.key === 'Escape') {
              setIsAdding(false);
              setNewStatusText('');
            }
          }}
          placeholder="Nhập trạng thái mới..."
          autoFocus
          className={`flex-1 min-w-0 bg-white border border-blue-500 rounded-lg focus:outline-none ${
            compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-xs'
          }`}
        />
        <button
          type="button"
          onClick={handleConfirmAdd}
          className="p-1.5 text-emerald-600 hover:bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer shrink-0"
          title="Lưu trạng thái mới"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setIsAdding(false);
            setNewStatusText('');
          }}
          className="p-1.5 text-slate-500 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer shrink-0"
          title="Hủy"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 w-full">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`flex-1 min-w-0 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer ${
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-xs'
        }`}
      >
        <option value="">-- Chọn trạng thái --</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          setNewStatusText('');
          setIsAdding(true);
        }}
        className={`shrink-0 text-slate-500 hover:text-blue-700 hover:bg-blue-50 border border-slate-300 rounded-lg cursor-pointer transition-colors ${
          compact ? 'p-1' : 'p-2'
        }`}
        title="Thêm mới trạng thái lao động"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
