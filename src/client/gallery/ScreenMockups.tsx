import type { ReactNode } from 'react';
import type { Board, LobbySeat, PublicMatch, PublicPractice } from '../../shared/protocol.ts';
import { CrowdLobby, CrowdMatch, CrowdOver, CrowdPractice, LinkLost } from '../app/CrowdScreen.tsx';
import { Paused } from '../app/Paused.tsx';
import { Button, StatusPanel } from '../components/index.ts';
import {
  abandonedMatch,
  best,
  board,
  fullLobby,
  longestMatch,
  lowBoard,
  lowMatch,
  missedPractice,
  mostMatch,
  noScores,
  overMatch,
  practice,
  publicMatch,
  seats,
  solvedPractice,
  topBoard,
} from './fixtures.ts';

function Stage({ children }: { children: ReactNode }) {
  return <div className="cc-stage gx-stage">{children}</div>;
}

function Lobby({ host, lobby, scores }: { host: string; lobby: LobbySeat[]; scores: Board[] | null }) {
  const link = { href: '/play?room=K7QM', label: `${host}/play`, local: host.startsWith('localhost') };
  return (
    <Stage>
      <CrowdLobby code="K7QM" link={link} lobby={lobby} best={scores} />
    </Stage>
  );
}

function Running({ match }: { match: PublicMatch }) {
  return (
    <Stage>
      <CrowdMatch match={match} />
    </Stage>
  );
}

function Practice({ practice }: { practice: PublicPractice }) {
  return (
    <Stage>
      <CrowdPractice practice={practice} lobby={seats} />
    </Stage>
  );
}

function Debrief({ match, own }: { match: PublicMatch; own: Board | null }) {
  return (
    <Stage>
      <CrowdOver match={match} board={own} />
    </Stage>
  );
}

function Full({ children }: { children: ReactNode }) {
  return (
    <Stage>
      <div className="gx-sfull">{children}</div>
    </Stage>
  );
}

export const SCREEN_STATES = [
  'lobby',
  'lobby-full',
  'lobby-local',
  'practice',
  'practice-miss',
  'practice-solved',
  'running',
  'running-low',
  'locked-out',
  'paused',
  'debrief',
  'debrief-longest',
  'debrief-most',
  'debrief-abandoned',
  'error-connection',
  'error-room-gone',
  'error-room-closed',
  'crash',
] as const;

export type ScreenState = (typeof SCREEN_STATES)[number];

export const SCREEN: Record<ScreenState, { title: string; render: () => ReactNode }> = {
  lobby: { title: 'Lobby', render: () => <Lobby host="192.168.1.20:3000" lobby={seats} scores={best} /> },
  'lobby-full': {
    title: 'Lobby, five players and the longest address',
    render: () => <Lobby host="comms-check-14rh.onrender.com" lobby={fullLobby} scores={best} />,
  },
  'lobby-local': {
    title: 'Lobby, empty, on an address phones cannot reach',
    render: () => <Lobby host="localhost:3000" lobby={[]} scores={noScores} />,
  },
  practice: { title: 'Practice', render: () => <Practice practice={practice} /> },
  'practice-miss': { title: 'Practice, wrong zone', render: () => <Practice practice={missedPractice} /> },
  'practice-solved': { title: 'Practice, solved', render: () => <Practice practice={solvedPractice} /> },
  running: { title: 'Running', render: () => <Running match={publicMatch} /> },
  'running-low': { title: 'Running, clock low and one shield', render: () => <Running match={lowMatch} /> },
  'locked-out': {
    title: 'Locked out',
    render: () => <Running match={{ ...publicMatch, lockMsLeft: 1400, shields: 2 }} />,
  },
  paused: {
    title: 'Paused',
    render: () => (
      <Full>
        <Paused />
      </Full>
    ),
  },
  debrief: { title: 'Debrief', render: () => <Debrief match={overMatch} own={board} /> },
  'debrief-longest': { title: 'Debrief, 14 waves', render: () => <Debrief match={longestMatch} own={lowBoard} /> },
  'debrief-most': { title: 'Debrief, 28 waves', render: () => <Debrief match={mostMatch} own={topBoard} /> },
  'debrief-abandoned': { title: 'Debrief, everyone left', render: () => <Debrief match={abandonedMatch} own={null} /> },
  'error-connection': {
    title: 'Error: connection lost',
    render: () => (
      <Stage>
        <div className="gx-dim">
          <CrowdMatch match={publicMatch} />
        </div>
        <LinkLost />
      </Stage>
    ),
  },
  'error-room-gone': {
    title: 'Error: room gone',
    render: () => (
      <Full>
        <StatusPanel busy title="Starting a new room...">
          The old room is gone.
        </StatusPanel>
      </Full>
    ),
  },
  'error-room-closed': {
    title: 'Error: room closed after a quiet time',
    render: () => (
      <Full>
        <StatusPanel title="This room has closed" action={<Button size="lg">Open a new room</Button>}>
          Nobody has played here for a while.
        </StatusPanel>
      </Full>
    ),
  },
  crash: {
    title: 'Crash',
    render: () => (
      <Full>
        <StatusPanel
          variant="error"
          title="Something broke"
          action={
            <Button size="lg" onClick={() => location.reload()}>
              Reload
            </Button>
          }
        >
          Reload this page to start again.
        </StatusPanel>
      </Full>
    ),
  },
};
