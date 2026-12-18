import { Children, type ReactNode } from 'react';
import { HitIcon, InfoIcon, MissIcon, WarnIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './Toast.css';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastProps {
  kind: ToastKind;
  title: string;
  children?: ReactNode;
  onDismiss?: () => void;
}

const ICONS = { info: InfoIcon, success: HitIcon, warning: WarnIcon, error: MissIcon };

export function Toast({ kind, title, children, onDismiss }: ToastProps) {
  const Icon = ICONS[kind];
  return (
    <div className={cx('cc-toast', `cc-toast--${kind}`)} role={kind === 'error' ? 'alert' : undefined}>
      <Icon className="cc-toast__icon" />
      <div>
        <strong className="cc-toast__title">{title}</strong>
        {children ? <p className="cc-toast__line">{children}</p> : null}
      </div>
      {onDismiss ? (
        <button type="button" className="cc-icon-button" aria-label="Dismiss" onClick={onDismiss}>
          <MissIcon />
        </button>
      ) : null}
    </div>
  );
}

export const MAX_TOASTS = 3;

export function ToastRegion({ children }: { children?: ReactNode }) {
  return (
    <div className="cc-toast-region" aria-live="polite">
      {Children.toArray(children).slice(-MAX_TOASTS)}
    </div>
  );
}
