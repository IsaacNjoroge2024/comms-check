import type { ReactNode } from 'react';
import { COUNTERS } from '../../shared/game.ts';
import type { ChatPost, PlayerMatch, PlayerPractice } from '../../shared/protocol.ts';
import { Lobby } from '../app/Lobby.tsx';
import { PlayScreen } from '../app/PlayScreen.tsx';
import { PracticeScreen } from '../app/PracticeScreen.tsx';
import { SoloLink, SoloOver, SoloReady } from '../app/SoloScreen.tsx';
import { Button, Modal, OutcomeChip, RoomCodeForm, StatusPanel, Toast, ToastRegion } from '../components/index.ts';
import { OfflineIcon, PauseIcon } from '../icons/index.ts';
import { seconds } from '../room/clock.ts';
import { FRESH_TURN, type Turn } from '../room/turn.ts';
import { AnswerLine } from './AnswerLine.tsx';
import {
  chat,
  debrief,
  longestChat,
  longestFragments,
  MISS_WORDS,
  missedPractice,
  name,
  overMatch,
  playerMatch,
  practice,
  seats,
  soloMatch,
  solvedPractice,
} from './fixtures.ts';

function Phone({ children }: { children: ReactNode }) {
  return <div className="cc-phone gx-phone">{children}</div>;
}

interface PlayProps {
  match: PlayerMatch;
  chat?: ChatPost[];
  turn?: Partial<Turn>;
  dim?: boolean;
}

function Play({ match, chat, turn, dim }: PlayProps) {
  return (
    <Phone>
      <div className={dim ? 'gx-play gx-dim' : 'gx-play'} inert={dim}>
        <PlayScreen match={match} chat={chat} turn={{ ...FRESH_TURN, ...turn }} now={0} />
      </div>
    </Phone>
  );
}

function Practice({ practice, turn }: { practice: PlayerPractice; turn?: Partial<Turn> }) {
  return (
    <Phone>
      <div className="gx-play">
        <PracticeScreen practice={practice} turn={{ ...FRESH_TURN, ...turn }} />
      </div>
    </Phone>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <Phone>
      <main className="gx-center">{children}</main>
    </Phone>
  );
}

function Debrief() {
  const solved = debrief.filter((wave) => wave.outcome === 'SOLVED').length;
  return (
    <Phone>
      <main className="gx-debrief">
        <p className="gx-eyebrow">MATCH OVER</p>
        <h1 className="gx-headline">
          {solved} of {debrief.length} waves solved
        </h1>
        <p className="gx-score">{overMatch.score.toLocaleString('en-US')}</p>
        <ul className="gx-waves">
          {debrief.map((wave) => {
            return (
              <li key={wave.waveId} className="gx-wave-row">
                <span className="gx-wave-no">W{wave.waveId}</span>
                <OutcomeChip outcome={wave.outcome} />
                <span>{seconds(wave.tookMs)}</span>
                <AnswerLine zone={wave.answer.zone} counter={wave.answer.counter} />
                {wave.misses.map((miss) => (
                  <span key={`${miss.by}-${miss.kind}`} className="gx-wave-miss">
                    {name(miss.by)}: {MISS_WORDS[miss.kind]}
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
        <Button size="lg">Done</Button>
      </main>
    </Phone>
  );
}

const solo: PlayerMatch = { ...playerMatch, kit: [...COUNTERS], fragments: longestFragments };

const MISSED: Partial<Turn> = {
  result: { zone: 'TOWER', hit: false, until: 1 },
  notice: { label: 'SHIELD', word: 'LOST', until: 1 },
};

export const PHONE_STATES = [
  'home',
  'solo-ready',
  'solo',
  'solo-longest',
  'solo-over',
  'lobby',
  'practice',
  'practice-miss',
  'practice-solved',
  'running',
  'running-longest',
  'locked-out',
  'solved',
  'stale-tap',
  'jammed',
  'no-clue',
  'waiting',
  'paused',
  'debrief',
  'error-connection',
  'error-room',
  'error-refused',
  'error-refresh',
  'released',
  'replaced',
  'crash',
] as const;

export type PhoneState = (typeof PHONE_STATES)[number];

export const PHONE: Record<PhoneState, { title: string; render: () => ReactNode }> = {
  home: {
    title: 'Home: the public address on a phone',
    render: () => (
      <Panel>
        <StatusPanel
          title="Join a game"
          action={
            <>
              <RoomCodeForm />
              <SoloLink>Play solo</SoloLink>
            </>
          }
        >
          Scan the code on the screen, or type it here.
        </StatusPanel>
      </Panel>
    ),
  },
  'solo-ready': {
    title: 'Solo, before the match',
    render: () => (
      <Phone>
        <div className="gx-play">
          <SoloReady />
        </div>
      </Phone>
    ),
  },
  solo: { title: 'Solo', render: () => <Play match={soloMatch} chat={chat} turn={{ picked: 'DRONE' }} /> },
  'solo-longest': {
    title: 'Solo, jammed: every clue comes through the chat (open at 360x640)',
    render: () => <Play match={{ ...soloMatch, jammed: true, fragments: [] }} chat={longestChat} />,
  },
  'solo-over': {
    title: 'Solo, match over',
    render: () => (
      <Panel>
        <SoloOver match={overMatch} />
      </Panel>
    ),
  },
  lobby: {
    title: 'Lobby',
    render: () => (
      <Phone>
        <div className="gx-play">
          <Lobby lobby={seats} seat={{ id: 'p1', name: 'Falcon' }} />
        </div>
      </Phone>
    ),
  },
  practice: {
    title: 'Practice',
    render: () => <Practice practice={practice} turn={{ picked: 'WALL' }} />,
  },
  'practice-miss': {
    title: 'Practice, wrong zone',
    render: () => (
      <Practice
        practice={missedPractice}
        turn={{ result: { zone: 'TOWER', hit: false, until: Number.POSITIVE_INFINITY } }}
      />
    ),
  },
  'practice-solved': { title: 'Practice, solved', render: () => <Practice practice={solvedPractice} /> },
  running: { title: 'Running', render: () => <Play match={playerMatch} turn={{ picked: 'NET' }} /> },
  'running-longest': {
    title: 'Running, longest clue set (4 counters, 9 lines; open at 360x640)',
    render: () => <Play match={solo} turn={{ picked: 'DRONE' }} />,
  },
  'locked-out': {
    title: 'Locked out',
    render: () => <Play match={{ ...playerMatch, shields: 2, lockMsLeft: 1400 }} turn={MISSED} />,
  },
  solved: {
    title: 'Wave solved, new clues',
    render: () => (
      <Play
        match={playerMatch}
        turn={{
          result: { zone: 'BRIDGE', hit: true, until: 1 },
          notice: { label: 'WAVE 3', word: 'SOLVED', until: 1 },
        }}
      />
    ),
  },
  'stale-tap': {
    title: 'Stale tap: a teammate was faster',
    render: () => (
      <>
        <Play match={playerMatch} />
        <ToastRegion>
          <Toast kind="warning" title="Too late" />
        </ToastRegion>
      </>
    ),
  },
  jammed: {
    title: 'Jammed',
    render: () => <Play match={{ ...playerMatch, jammed: true }} turn={{ picked: 'WALL' }} />,
  },
  'no-clue': { title: 'No clue this wave', render: () => <Play match={{ ...playerMatch, fragments: [] }} /> },
  waiting: {
    title: 'Waiting to rejoin',
    render: () => <Play match={{ ...playerMatch, rejoining: true, kit: [] }} />,
  },
  paused: {
    title: 'Paused (design only, T15)',
    render: () => (
      <Panel>
        <StatusPanel variant="warning" icon={PauseIcon} title="Paused">
          The host paused the game.
        </StatusPanel>
      </Panel>
    ),
  },
  debrief: { title: 'Debrief', render: () => <Debrief /> },
  'error-connection': {
    title: 'Error: connection lost',
    render: () => (
      <>
        <Play match={playerMatch} dim />
        <ToastRegion>
          <Toast kind="warning" title="Reconnecting...">
            Your buttons are paused until the connection is back.
          </Toast>
        </ToastRegion>
      </>
    ),
  },
  'error-room': {
    title: 'Error: room not found',
    render: () => (
      <Panel>
        <StatusPanel variant="error" title="Room not found" action={<RoomCodeForm />}>
          Scan the code on the screen again, or type it here.
        </StatusPanel>
      </Panel>
    ),
  },
  'error-refused': {
    title: 'Error: room full or match started',
    render: () => (
      <Panel>
        <StatusPanel variant="warning" title="This room is full">
          All seats are taken. Ask staff which room is next.
        </StatusPanel>
      </Panel>
    ),
  },
  'error-refresh': {
    title: 'Error: refresh needed',
    render: () => (
      <>
        <Play match={playerMatch} dim />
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
      </>
    ),
  },
  released: {
    title: 'Released: next team is up',
    render: () => (
      <Panel>
        <StatusPanel title="The next team is up" icon={OfflineIcon} action={<RoomCodeForm />}>
          Scan the code on the screen to play again.
        </StatusPanel>
      </Panel>
    ),
  },
  replaced: {
    title: 'Replaced: opened elsewhere',
    render: () => (
      <Panel>
        <StatusPanel variant="warning" title="Opened somewhere else" action={<Button size="lg">Play here</Button>}>
          This phone was opened in another tab, so this one stopped.
        </StatusPanel>
      </Panel>
    ),
  },
  crash: {
    title: 'Crash',
    render: () => (
      <Panel>
        <StatusPanel
          variant="error"
          title="Something broke"
          action={
            <Button size="lg" onClick={() => location.reload()}>
              Reload
            </Button>
          }
        >
          Reload to get back in.
        </StatusPanel>
      </Panel>
    ),
  },
};
