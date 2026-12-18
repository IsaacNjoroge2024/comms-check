import { Icon, type IconProps } from './Icon.tsx';

export function WallIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 5h18v14H3zM3 9.7h18M3 14.3h18M9 5v4.7M15 9.7v4.6M9 14.3V19" />
    </Icon>
  );
}

export function NetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path className="cc-icon__thin" d="M3 15 15 3M3 21 21 3M9 21 21 9M9 3l12 12M3 3l18 18M3 9l12 12" />
    </Icon>
  );
}

export function FlareIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22M5 5l2.5 2.5M16.5 16.5 19 19M19 5l-2.5 2.5M7.5 16.5 5 19" />
    </Icon>
  );
}

export function DroneIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="9" width="6" height="6" rx="1.5" />
      <circle cx="4.5" cy="4.5" r="2.5" />
      <circle cx="19.5" cy="4.5" r="2.5" />
      <circle cx="4.5" cy="19.5" r="2.5" />
      <circle cx="19.5" cy="19.5" r="2.5" />
      <path d="M9 9 6.3 6.3M15 9l2.7-2.7M9 15l-2.7 2.7M15 15l2.7 2.7" />
    </Icon>
  );
}
