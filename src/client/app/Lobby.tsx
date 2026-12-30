import type { PlayerState } from '../../shared/protocol.ts';
import { SeatChip, StatusPanel } from '../components/index.ts';
import { HOW_TO_PLAY, NEEDS_VOICE } from '../room/messages.ts';
import { VibrationButton } from './SoundButtons.tsx';
import './play.css';

export function HowToPlay({ steps }: { steps: string[] }) {
  return (
    <ol className="cc-lobby__steps" aria-label="How to play">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}

export function Lobby({ lobby, seat }: Pick<PlayerState, 'lobby' | 'seat'>) {
  const alone = lobby.filter(({ online }) => online).length < 2;
  return (
    <div className="cc-lobby">
      <p className="cc-lobby__label">YOUR CALLSIGN</p>
      <p className="cc-lobby__name">{seat.name}</p>
      <ul className="cc-lobby__seats">
        {lobby.map(({ id, name, online }) => (
          <li key={id}>
            <SeatChip name={name} online={online} you={id === seat.id} />
          </li>
        ))}
      </ul>
      {alone ? (
        <StatusPanel busy title="Waiting for teammates">
          You need at least 2 players.
        </StatusPanel>
      ) : (
        <StatusPanel busy title="Waiting for the screen">
          The match starts when the host presses Start.
        </StatusPanel>
      )}
      <p>{NEEDS_VOICE}</p>
      <HowToPlay steps={HOW_TO_PLAY} />
      <VibrationButton />
    </div>
  );
}
