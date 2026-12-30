import { useEffect, useState } from 'react';
import type { ChatPost, PlayerMatch } from '../../shared/protocol.ts';
import { Button, Modal, RoomCodeForm, StatusPanel, Toast, ToastRegion } from '../components/index.ts';
import { OfflineIcon } from '../icons/index.ts';
import { explain, NEEDS_VOICE } from '../room/messages.ts';
import type { PlayerView } from '../room/player.ts';
import { useMatchClocks, usePlayerRoom } from '../room/useRoom.ts';
import type { Cue } from './cues.ts';
import { TeamOver } from './Debrief.tsx';
import { Lobby } from './Lobby.tsx';
import { Paused } from './Paused.tsx';
import { PlayScreen } from './PlayScreen.tsx';
import { PracticeScreen } from './PracticeScreen.tsx';
import { Refusal } from './Refusal.tsx';
import { isSolo, roomCodeOf } from './route.ts';
import { SoloLink, SoloOver, SoloReady } from './SoloScreen.tsx';
import { phoneSound, vibration } from './speaker.ts';
import { useCues } from './useCues.ts';
import { keepAwake } from './wakeLock.ts';

export function PlayPage() {
  if (isSolo(location.search)) return <SoloPage />;
  const code = roomCodeOf(location.search);
  if (code) return <PlayRoom key={code} code={code} />;
  return (
    <StatusPanel
      title="Join a game"
      action={
        <>
          <RoomCodeForm />
          <SoloLink>Play solo</SoloLink>
        </>
      }
    >
      Scan the code on the screen, or type it here. {NEEDS_VOICE}
    </StatusPanel>
  );
}

const soloCues = (cues: Cue[]) => {
  vibration.play(cues);
  phoneSound.play(cues);
};

function SoloPage() {
  useEffect(() => phoneSound.listen(document), []);
  const [code] = useState(() => roomCodeOf(location.search, 'solo'));
  const [started, setStarted] = useState(code !== null);
  return started ? <PlayRoom code={code} solo /> : <SoloReady onStart={() => setStarted(true)} />;
}

function PlayRoom({ code, solo = false }: { code: string | null; solo?: boolean }) {
  const { room, link, restarting, view } = usePlayerRoom(code);
  const lost = link === 'lost';
  const afterRestart = solo
    ? 'This match cannot continue. You can start a new one soon.'
    : 'Soon the screen shows a new code. Scan it.';

  // A released phone that reloads by itself must not take a seat from the next team.
  useEffect(() => {
    if (view.step === 'released') history.replaceState(null, '', '/play');
  }, [view.step]);

  switch (view.step) {
    case 'joining':
      return (
        <StatusPanel busy title={lost ? 'Cannot reach the game' : solo ? 'Starting...' : 'Joining...'}>
          {lost ? 'Check that this phone is online. Trying again...' : solo ? null : `Room ${code}`}
        </StatusPanel>
      );
    case 'refused': {
      const { title, line } = explain(view.reason);
      const missing = view.reason === 'NOT_FOUND';
      if (solo && missing) {
        return (
          <StatusPanel variant="warning" title="This match is over" action={<SoloLink>Play again</SoloLink>}>
            You were away too long, or the game restarted.
          </StatusPanel>
        );
      }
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
            <Seated {...view} room={room} lost={lost} />
          </div>
          <ToastRegion>
            {lost ? (
              <Toast kind="warning" title={restarting ? 'The game is restarting' : 'Reconnecting...'}>
                {restarting ? afterRestart : 'Keep this page open. You will be put back in.'}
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

function Seated({ state, lost, ...rest }: SeatedProps & { lost: boolean }) {
  const { match, practice, chat, board, lobby, seat } = state;
  useEffect(() => keepAwake(document, navigator.wakeLock), []);
  useCues(state, rest.receivedAt, lost, chat ? soloCues : vibration.play);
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
  if (chat && match?.phase !== 'RUNNING') {
    return <SoloOver match={match} board={board} onAgain={rest.room.playAgain} />;
  }
  if (!match) return <Lobby lobby={lobby} seat={seat} />;
  if (match.phase === 'OVER') return <TeamOver match={match} board={board} />;
  if (match.paused) return <Paused />;
  return <Match match={match} chat={chat} {...rest} />;
}

type MatchProps = Omit<SeatedProps, 'state'> & { match: PlayerMatch; chat: ChatPost[] | null };

function Match({ match, chat, receivedAt, turn, room }: MatchProps) {
  const { now, ...clocks } = useMatchClocks(match, receivedAt);
  return (
    <PlayScreen
      match={{ ...match, ...clocks }}
      chat={chat}
      now={now}
      turn={turn}
      onPick={room.pick}
      onFire={room.fire}
    />
  );
}
