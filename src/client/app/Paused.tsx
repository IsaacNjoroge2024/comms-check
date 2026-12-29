import { StatusPanel } from '../components/index.ts';
import { PauseIcon } from '../icons/index.ts';

export function Paused() {
  return (
    <StatusPanel variant="warning" icon={PauseIcon} title="Paused">
      The host paused the game.
    </StatusPanel>
  );
}
