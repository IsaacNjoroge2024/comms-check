import { Button, StatusPanel } from '../components/index.ts';
import { OfflineIcon } from '../icons/index.ts';
import { explain } from '../room/messages.ts';
import type { ScreenView } from '../room/screen.ts';
import { useScreenRoom } from '../room/useRoom.ts';
import { MatchClocks } from './MatchClocks.tsx';

export function ScreenPage() {
  const { room, link, view } = useScreenRoom();
  const lost = link === 'lost';

  switch (view.step) {
    case 'opening':
      return (
        <StatusPanel busy title={lost ? 'Cannot reach the game' : 'Opening a room...'}>
          {lost ? 'Check the network. Trying again...' : null}
        </StatusPanel>
      );
    case 'replacing':
      return (
        <StatusPanel busy title="Starting a new room...">
          The old room is gone.
        </StatusPanel>
      );
    case 'refused': {
      const { title, line } = explain(view.reason);
      return (
        <StatusPanel
          variant="warning"
          title={title}
          action={
            <Button size="lg" onClick={room.retry}>
              Try again
            </Button>
          }
        >
          {line}
        </StatusPanel>
      );
    }
    case 'outdated':
      return (
        <StatusPanel
          variant="warning"
          title="Refresh the page"
          action={
            <Button size="lg" onClick={() => location.reload()}>
              Refresh
            </Button>
          }
        >
          This screen has an old version of the game.
        </StatusPanel>
      );
    case 'open':
      return (
        <>
          <div className="cc-dim" inert={lost}>
            <OpenRoom view={view} />
          </div>
          {lost ? (
            <p className="cc-link-lost" role="status">
              <OfflineIcon />
              CONNECTION LOST. RECONNECTING...
            </p>
          ) : null}
        </>
      );
  }
}

function OpenRoom({ view: { code, state, receivedAt } }: { view: Extract<ScreenView, { step: 'open' }> }) {
  if (state.match?.phase === 'RUNNING') return <MatchClocks big match={state.match} receivedAt={receivedAt} />;
  if (state.match)
    return <StatusPanel title="Match over">Score {state.match.score.toLocaleString('en-US')}</StatusPanel>;
  const players = state.lobby.length;
  return (
    <StatusPanel title={`Room ${code}`}>
      {players} {players === 1 ? 'player' : 'players'} in. On your phone, open {location.host}/play and type the code.
    </StatusPanel>
  );
}
