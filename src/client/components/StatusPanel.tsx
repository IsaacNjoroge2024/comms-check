import type { ComponentType, ReactNode } from 'react';
import { type IconProps, InfoIcon, MissIcon, WarnIcon } from '../icons/index.ts';
import { cx } from './cx.ts';
import './StatusPanel.css';

export interface StatusPanelProps {
  variant?: 'info' | 'warning' | 'error';
  icon?: ComponentType<IconProps>;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  busy?: boolean;
}

const DEFAULT_ICONS = { info: InfoIcon, warning: WarnIcon, error: MissIcon };

export function StatusPanel({ variant = 'info', icon, title, children, action, busy = false }: StatusPanelProps) {
  const Icon = icon ?? DEFAULT_ICONS[variant];
  return (
    <section
      className={cx('cc-status', `cc-status--${variant}`)}
      role={variant === 'error' ? 'alert' : 'status'}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <span className="cc-spinner cc-status__spinner" aria-hidden="true" />
      ) : (
        <Icon className="cc-status__icon" />
      )}
      <h2 className="cc-status__title">{title}</h2>
      {children ? <p className="cc-status__line">{children}</p> : null}
      {action ? <div className="cc-status__action">{action}</div> : null}
    </section>
  );
}
