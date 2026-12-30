import { Icon, type IconProps } from './Icon.tsx';

const HEX = 'M12 2 21 7v10l-9 5-9-5V7z';
const SHIELD = 'M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z';

export function ShieldIcon({ lost = false, ...rest }: IconProps & { lost?: boolean }) {
  return (
    <Icon {...rest}>
      {lost ? (
        <>
          <path d={SHIELD} strokeDasharray="3 2.5" />
          <path d="M13 6.5 10.5 11l3 2-2.5 5" />
        </>
      ) : (
        <>
          <path d={SHIELD} className="cc-icon__tint" />
          <path d="M8.5 12l2.5 2.5 4.5-5" />
        </>
      )}
    </Icon>
  );
}

export function JamIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 10v4M9 6v12M13 8v8M17 4v16M3 3l18 18" />
    </Icon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2" />
    </Icon>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 5v14M15 5v14" />
    </Icon>
  );
}

export function HitIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12.5 10 18 19.5 6.5" />
    </Icon>
  );
}

export function MissIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={HEX} />
      <path d="M9 9l6 6M15 9l-6 6" />
    </Icon>
  );
}

export function ArrowIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </Icon>
  );
}

export function WarnIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={HEX} />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </Icon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d={HEX} />
      <path d="M12 11v5.5M12 7.5h.01" />
    </Icon>
  );
}

export function OfflineIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 3v5M16 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4M3 3l18 18" />
    </Icon>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon>
  );
}

export function SoundIcon({ off = false, ...rest }: IconProps & { off?: boolean }) {
  return (
    <Icon {...rest}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
      <path d={off ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11'} />
    </Icon>
  );
}

export function VibrationIcon({ off = false, ...rest }: IconProps & { off?: boolean }) {
  return (
    <Icon {...rest}>
      <rect x="8" y="4" width="8" height="16" rx="1.5" />
      <path d={off ? 'M3 3l18 18' : 'M4.5 9v6M19.5 9v6M2 10.5v3M22 10.5v3'} />
    </Icon>
  );
}
