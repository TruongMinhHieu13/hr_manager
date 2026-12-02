import React from 'react';
import { X } from 'lucide-react';
import { ImportHistoryView } from './ImportHistoryView';

interface ModuleImportHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  moduleCode: string;
  moduleTitle: string;
}

export const ModuleImportHistoryModal: React.FC<ModuleImportHistoryModalProps> = ({
  isOpen,
  onClose,
  moduleCode,
  moduleTitle,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-slate-50 rounded-2xl border border-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">
            Lịch sử Import file &bull; {moduleTitle}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">
          <ImportHistoryView fixedModuleCode={moduleCode} fixedModuleTitle={moduleTitle} />
        </div>
      </div>
    </div>
  );
};
