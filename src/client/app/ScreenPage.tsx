import { useCallback, useState } from 'react';
import type { PublicMatch, Reason } from '../../shared/protocol.ts';
import { Button, StatusPanel, ToastRegion } from '../components/index.ts';
import { explain } from '../room/messages.ts';
import type { ScreenView } from '../room/screen.ts';
import { useMatchClocks, useScreenRoom } from '../room/useRoom.ts';
import { CrowdLobby, CrowdMatch, CrowdOver, LinkLost } from './CrowdScreen.tsx';
import { Refusal } from './Refusal.tsx';
import { joinLink } from './route.ts';

export function ScreenPage() {
  const { room, link, restarting, view } = useScreenRoom();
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
      return <OpenRoom view={view} room={room} lost={lost} restarting={restarting} />;
  }
}

interface OpenRoomProps {
  view: Extract<ScreenView, { step: 'open' }>;
  room: ReturnType<typeof useScreenRoom>['room'];
  lost: boolean;
  restarting: boolean;
}

function OpenRoom({ view: { code, publicUrl, state, receivedAt }, room, lost, restarting }: OpenRoomProps) {
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Reason | 'OFFLINE' | null>(null);
  const dismiss = useCallback(() => setRefusal(null), []);
  const { lobby, match } = state;

  const send = async (ask: typeof room.startMatch) => {
    setSending(true);
    setRefusal(null);
    const reply = await ask();
    setSending(false);
    if (!reply.ok && room.getSnapshot().link !== 'lost') setRefusal(reply.reason);
  };

  return (
    <>
      <div className="cc-dim" inert={lost}>
        {!match ? (
          <CrowdLobby
            code={code}
            link={joinLink(publicUrl ?? location.origin, code)}
            lobby={lobby}
            starting={sending}
            onStart={() => send(room.startMatch)}
          />
        ) : match.phase === 'RUNNING' ? (
          <Match match={match} receivedAt={receivedAt} />
        ) : (
          <CrowdOver match={match} clearing={sending} onNext={() => send(room.nextTeam)} />
        )}
      </div>
      {lost ? <LinkLost restarting={restarting} /> : null}
      <ToastRegion>{refusal ? <Refusal reason={refusal} onDone={dismiss} /> : null}</ToastRegion>
    </>
  );
}

function Match({ match, receivedAt }: { match: PublicMatch; receivedAt: number }) {
  const clocks = useMatchClocks(match, receivedAt);
  return <CrowdMatch match={{ ...match, ...clocks }} />;
}
