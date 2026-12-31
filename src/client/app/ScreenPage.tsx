import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { PublicMatch, Reason } from '../../shared/protocol.ts';
import { Button, StatusPanel, ToastRegion } from '../components/index.ts';
import { explain } from '../room/messages.ts';
import type { ScreenView } from '../room/screen.ts';
import { useMatchClocks, useScreenRoom } from '../room/useRoom.ts';
import { CrowdLobby, CrowdMatch, CrowdOver, CrowdPractice, LinkLost } from './CrowdScreen.tsx';
import { Paused } from './Paused.tsx';
import { Refusal } from './Refusal.tsx';
import { joinLink } from './route.ts';
import { screenSound } from './speaker.ts';
import { useCues } from './useCues.ts';
import { keepAwake } from './wakeLock.ts';

export function ScreenPage() {
  useEffect(() => keepAwake(document, navigator.wakeLock), []);
  useEffect(() => screenSound.listen(document), []);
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
          {lost ? 'Check the network. Trying again...' : 'The old room is gone.'}
        </StatusPanel>
      );
    case 'expired':
      return (
        <StatusPanel
          title="This room has closed"
          action={
            <Button size="lg" onClick={room.retry}>
              Open a new room
            </Button>
          }
        >
          Nobody has played here for a while.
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

const END_MS = 1_500;

type Ask = 'startPractice' | 'startMatch' | 'nextTeam';

interface OpenRoomProps {
  view: Extract<ScreenView, { step: 'open' }>;
  room: ReturnType<typeof useScreenRoom>['room'];
  lost: boolean;
  restarting: boolean;
}

function OpenRoom({ view: { code, publicUrl, state, receivedAt }, room, lost, restarting }: OpenRoomProps) {
  const [sending, setSending] = useState<Ask | null>(null);
  const [refusal, setRefusal] = useState<Reason | 'OFFLINE' | null>(null);
  const dismiss = useCallback(() => setRefusal(null), []);
  const { lobby, match, practice, board, best } = state;
  useCues(state, receivedAt, lost, screenSound.play);

  const send = async (ask: Ask) => {
    setSending(ask);
    setRefusal(null);
    const reply = await room[ask]();
    setSending(null);
    if (!reply.ok && room.getSnapshot().link !== 'lost') setRefusal(reply.reason);
  };

  return (
    <>
      <div className="cc-dim" inert={lost}>
        {practice ? (
          <CrowdPractice
            practice={practice}
            lobby={lobby}
            starting={sending === 'startMatch'}
            onStart={() => send('startMatch')}
          />
        ) : !match ? (
          <CrowdLobby
            code={code}
            link={joinLink(publicUrl ?? location.origin, code)}
            lobby={lobby}
            best={best}
            starting={sending === 'startMatch'}
            practising={sending === 'startPractice'}
            onStart={() => send('startMatch')}
            onPractice={() => send('startPractice')}
          />
        ) : (
          <Match match={match} receivedAt={receivedAt}>
            <CrowdOver match={match} board={board} clearing={sending === 'nextTeam'} onNext={() => send('nextTeam')} />
          </Match>
        )}
      </div>
      {lost ? <LinkLost restarting={restarting} /> : null}
      <ToastRegion>{refusal ? <Refusal reason={refusal} onDone={dismiss} /> : null}</ToastRegion>
    </>
  );
}

interface MatchProps {
  match: PublicMatch;
  receivedAt: number;
  children: ReactNode;
}

/** The map stays for a moment after the end. A screen that opens on a finished match shows the result at once. */
function Match({ match, receivedAt, children }: MatchProps) {
  const over = match.phase === 'OVER';
  const [ended, setEnded] = useState(over);
  const [resumed, setResumed] = useState(match.paused);
  if (match.paused && !resumed) setResumed(true);
  useEffect(() => {
    if (!over) return;
    const timer = setTimeout(() => setEnded(true), END_MS);
    return () => clearTimeout(timer);
  }, [over]);
  const clocks = useMatchClocks(match, receivedAt);
  if (match.paused) return <Paused />;
  if (over && ended) return children;
  return <CrowdMatch match={{ ...match, ...clocks }} resumed={resumed} />;
}
