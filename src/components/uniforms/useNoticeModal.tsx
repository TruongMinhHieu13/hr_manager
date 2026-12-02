import React, { useCallback, useState } from 'react';
import { NotificationModal, NotificationModalProps } from '../NotificationModal';

type NoticeState = Omit<NotificationModalProps, 'isOpen' | 'onClose'> & {
  isOpen: boolean;
};

const INITIAL_STATE: NoticeState = {
  isOpen: false,
  type: 'info',
  title: '',
  message: '',
};

/**
 * Hook dùng chung giúp đồng bộ toàn bộ thông báo và hộp thoại xác nhận
 * theo NotificationModal chuẩn của hệ thống (thay thế window.alert / window.confirm).
 */
export function useNoticeModal() {
  const [state, setState] = useState<NoticeState>(INITIAL_STATE);

  const close = useCallback(() => {
    setState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const showAlert = useCallback(
    (opts: {
      title: string;
      message: string;
      type?: 'success' | 'error' | 'warning' | 'info';
      details?: string[];
      confirmText?: string;
    }) => {
      setState({
        isOpen: true,
        type: opts.type || 'info',
        title: opts.title,
        message: opts.message,
        details: opts.details,
        confirmText: opts.confirmText || 'Đóng',
        cancelText: undefined,
        onConfirm: () => setState((prev) => ({ ...prev, isOpen: false })),
      });
    },
    []
  );

  const showConfirm = useCallback(
    (opts: {
      title: string;
      message: string;
      type?: 'warning' | 'error' | 'info' | 'success';
      confirmText?: string;
      cancelText?: string;
      onConfirm: () => void | Promise<void>;
    }) => {
      setState({
        isOpen: true,
        type: opts.type || 'warning',
        title: opts.title,
        message: opts.message,
        confirmText: opts.confirmText || 'Xác nhận',
        cancelText: opts.cancelText || 'Hủy',
        onConfirm: async () => {
          setState((prev) => ({ ...prev, isOpen: false }));
          await opts.onConfirm();
        },
        onCancel: () => setState((prev) => ({ ...prev, isOpen: false })),
      });
    },
    []
  );

  const NoticeModal = (
    <NotificationModal
      isOpen={state.isOpen}
      onClose={close}
      type={state.type}
      title={state.title}
      message={state.message}
      details={state.details}
      confirmText={state.confirmText}
      cancelText={state.cancelText}
      onConfirm={state.onConfirm}
      onCancel={state.onCancel}
    />
  );

  return { showAlert, showConfirm, NoticeModal };
}
