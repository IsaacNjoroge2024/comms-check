import { Icon, type IconProps } from './Icon.tsx';

export function BridgeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2 15h20M6 4v16M18 4v16M6 4q6 11 12 0" />
    </Icon>
  );
}

export function TowerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 21 10 8h4l2 13M9 8h6M12 8V3M9.2 14h5.6M6 21h12" />
    </Icon>
  );
}

export function MarketIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 9l2-5h14l2 5M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12v8M19 12v8M3 20h18" />
    </Icon>
  );
}

export function CaveIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 21V13a9 9 0 0 1 18 0v8M2 21h20M8 21v-4a4 4 0 0 1 8 0v4" />
    </Icon>
  );
}
