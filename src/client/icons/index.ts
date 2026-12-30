import type { ComponentType } from 'react';
import type { Counter, Shape, Zone } from '../../shared/game.ts';
import type { IconProps } from './Icon.tsx';
import { DroneIcon, FlareIcon, NetIcon, WallIcon } from './CounterIcons.tsx';
import { BoxIcon, CircleIcon, StarIcon, TriangleIcon } from './SignalIcons.tsx';
import { BridgeIcon, CaveIcon, MarketIcon, TowerIcon } from './ZoneIcons.tsx';

type Entry = { label: string; Icon: ComponentType<IconProps> };

export const SIGNALS: Record<Shape, Entry> = {
  CIRCLE: { label: 'CIRCLE', Icon: CircleIcon },
  TRIANGLE: { label: 'TRIANGLE', Icon: TriangleIcon },
  BOX: { label: 'BOX', Icon: BoxIcon },
  STAR: { label: 'STAR', Icon: StarIcon },
};

export const ZONES_UI: Record<Zone, Entry> = {
  BRIDGE: { label: 'BRIDGE', Icon: BridgeIcon },
  TOWER: { label: 'TOWER', Icon: TowerIcon },
  MARKET: { label: 'MARKET', Icon: MarketIcon },
  CAVE: { label: 'CAVE', Icon: CaveIcon },
};

export const COUNTERS_UI: Record<Counter, Entry> = {
  WALL: { label: 'WALL', Icon: WallIcon },
  NET: { label: 'NET', Icon: NetIcon },
  FLARE: { label: 'FLARE', Icon: FlareIcon },
  DRONE: { label: 'DRONE', Icon: DroneIcon },
};

export { Icon, type IconProps } from './Icon.tsx';
export { CircleIcon, TriangleIcon, BoxIcon, StarIcon } from './SignalIcons.tsx';
export { BridgeIcon, TowerIcon, MarketIcon, CaveIcon } from './ZoneIcons.tsx';
export { WallIcon, NetIcon, FlareIcon, DroneIcon } from './CounterIcons.tsx';
export {
  ShieldIcon,
  JamIcon,
  LockIcon,
  PauseIcon,
  HitIcon,
  MissIcon,
  ArrowIcon,
  WarnIcon,
  InfoIcon,
  OfflineIcon,
  ClockIcon,
  SoundIcon,
  VibrationIcon,
} from './StatusIcons.tsx';
