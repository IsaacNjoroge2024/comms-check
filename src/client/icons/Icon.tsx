import type { ReactNode } from 'react';
import { cx } from '../components/cx.ts';
import './icons.css';

export interface IconProps {
  size?: string | number;
  label?: string;
  className?: string;
}

interface BaseProps extends IconProps {
  solid?: boolean;
  children: ReactNode;
}

export function Icon({ size = '1em', label, className, solid = false, children }: BaseProps) {
  const classes = cx('cc-icon', solid && 'cc-icon--solid', className);
  if (label) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className={classes} role="img" aria-label={label}>
        {children}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={classes} aria-hidden="true">
      {children}
    </svg>
  );
}
