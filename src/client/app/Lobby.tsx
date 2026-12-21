import type { PlayerState } from '../../shared/protocol.ts';
import { SeatChip, StatusPanel } from '../components/index.ts';
import './play.css';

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
    </div>
  );
}
