import { useEffect } from 'react';
import type { PlayerMatch } from '../../shared/protocol.ts';
import { Button, Modal, RoomCodeForm, StatusPanel, Toast, ToastRegion } from '../components/index.ts';
import { OfflineIcon } from '../icons/index.ts';
import { explain } from '../room/messages.ts';
import type { PlayerView } from '../room/player.ts';
import { useMatchClocks, usePlayerRoom } from '../room/useRoom.ts';
import { Lobby } from './Lobby.tsx';
import { PlayScreen } from './PlayScreen.tsx';
import { PracticeScreen } from './PracticeScreen.tsx';
import { Refusal } from './Refusal.tsx';
import { roomCodeOf } from './route.ts';
import { keepAwake } from './wakeLock.ts';

export function PlayPage() {
  const code = roomCodeOf(location.search);
  if (code) return <PlayRoom key={code} code={code} />;
  return (
    <StatusPanel title="Join a game" action={<RoomCodeForm />}>
      Scan the code on the screen, or type it here.
    </StatusPanel>
  );
}

function PlayRoom({ code }: { code: string }) {
  const { room, link, restarting, view } = usePlayerRoom(code);
  const lost = link === 'lost';

  // A released phone that reloads by itself must not take a seat from the next team.
  useEffect(() => {
    if (view.step === 'released') history.replaceState(null, '', '/play');
  }, [view.step]);

  switch (view.step) {
    case 'joining':
      return (
        <StatusPanel busy title={lost ? 'Cannot reach the game' : 'Joining...'}>
          {lost ? 'Check that this phone is online. Trying again...' : `Room ${code}`}
        </StatusPanel>
      );
    case 'refused': {
      const { title, line } = explain(view.reason);
      const missing = view.reason === 'NOT_FOUND';
      return (
        <StatusPanel
          variant={missing || view.reason === 'SERVER_ERROR' ? 'error' : 'warning'}
          title={title}
          action={
            missing ? (
              <RoomCodeForm />
            ) : (
              <Button size="lg" onClick={room.retry}>
                Try again
              </Button>
            )
          }
        >
          {line}
        </StatusPanel>
      );
    }
    case 'released':
      return (
        <StatusPanel title="The next team is up" icon={OfflineIcon} action={<RoomCodeForm />}>
          Scan the code on the screen to play again.
        </StatusPanel>
      );
    case 'replaced':
      return (
        <StatusPanel
          variant="warning"
          title="Opened somewhere else"
          action={
            <Button size="lg" onClick={room.retry}>
              Play here
            </Button>
          }
        >
          This phone was opened in another tab, so this one stopped.
        </StatusPanel>
      );
    case 'outdated':
      return (
        <Modal
          open
          dismissible={false}
          title="Refresh the page"
          actions={
            <Button size="lg" onClick={() => location.reload()}>
              Refresh
            </Button>
          }
        >
          This phone has an old version of the game. Refresh to keep playing.
        </Modal>
      );
    case 'seated':
      return (
        <>
          <div className="cc-dim" inert={lost}>
            <Seated {...view} room={room} />
          </div>
          <ToastRegion>
            {lost ? (
              <Toast kind="warning" title={restarting ? 'The game is restarting' : 'Reconnecting...'}>
                {restarting
                  ? 'Soon the screen shows a new code. Scan it.'
                  : 'Keep this page open. You will be put back in.'}
              </Toast>
            ) : view.turn.refusal ? (
              <Refusal reason={view.turn.refusal} onDone={room.dismiss} />
            ) : null}
          </ToastRegion>
        </>
      );
  }
}

type SeatedProps = Omit<Extract<PlayerView, { step: 'seated' }>, 'step'> & {
  room: ReturnType<typeof usePlayerRoom>['room'];
};

function Seated({ state: { match, practice, lobby, seat }, ...rest }: SeatedProps) {
  useEffect(() => keepAwake(document, navigator.wakeLock), []);
  if (practice) {
    const { room, turn } = rest;
    return (
      <PracticeScreen
        practice={practice}
        turn={turn}
        onPick={room.pick}
        onFire={room.fire}
        onSkip={room.skipPractice}
      />
    );
  }
  if (!match) return <Lobby lobby={lobby} seat={seat} />;
  if (match.phase === 'OVER') return <StatusPanel title="Match over">Look at the screen for your score.</StatusPanel>;
  return <Match match={match} {...rest} />;
}

function Match({ match, receivedAt, turn, room }: Omit<SeatedProps, 'state'> & { match: PlayerMatch }) {
  const { now, ...clocks } = useMatchClocks(match, receivedAt);
  return <PlayScreen match={{ ...match, ...clocks }} now={now} turn={turn} onPick={room.pick} onFire={room.fire} />;
}
