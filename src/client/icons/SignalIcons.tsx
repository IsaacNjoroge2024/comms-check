import { cx } from '../components/cx.ts';
import { Icon, type IconProps } from './Icon.tsx';

const cls = (shape: string, className?: string) => cx(`cc-signal-${shape}`, className);

export function CircleIcon({ className, ...rest }: IconProps) {
  return (
    <Icon solid className={cls('circle', className)} {...rest}>
      <circle cx="12" cy="12" r="9" />
    </Icon>
  );
}

export function TriangleIcon({ className, ...rest }: IconProps) {
  return (
    <Icon solid className={cls('triangle', className)} {...rest}>
      <path d="M12 3.5 21.5 20h-19z" />
    </Icon>
  );
}

export function BoxIcon({ className, ...rest }: IconProps) {
  return (
    <Icon solid className={cls('box', className)} {...rest}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    </Icon>
  );
}

export function StarIcon({ className, ...rest }: IconProps) {
  return (
    <Icon solid className={cls('star', className)} {...rest}>
      <path d="M12 2.4 14.7 8.88 21.7 9.45 16.37 14.02 18 20.85 12 17.2 6 20.85 7.63 14.02 2.3 9.45 9.3 8.88z" />
    </Icon>
  );
}
