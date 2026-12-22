import type { ReactNode } from 'react';
import type { LobbySeat, PublicMatch } from '../../shared/protocol.ts';
import { CrowdFrame, CrowdLobby, CrowdMatch, CrowdOver, LinkLost, ZoneMap } from '../app/CrowdScreen.tsx';
import { Button, Clock, OutcomeChip, Shields, StatusPanel } from '../components/index.ts';
import { PauseIcon } from '../icons/index.ts';
import { seconds } from '../room/clock.ts';
import { AnswerLine } from './AnswerLine.tsx';
import { debrief, lowMatch, MISS_WORDS, name, overMatch, publicMatch, seats } from './fixtures.ts';

function Stage({ children }: { children: ReactNode }) {
  return <div className="cc-stage gx-stage">{children}</div>;
}

function Lobby({ host, lobby }: { host: string; lobby: LobbySeat[] }) {
  const link = { href: '/play?room=K7QM', label: `${host}/play`, local: host.startsWith('localhost') };
  return (
    <Stage>
      <CrowdLobby code="K7QM" link={link} lobby={lobby} />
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

function Practice() {
  return (
    <CrowdFrame middle="PRACTICE" right="NO PENALTY" footer={<p>FIRST WAVE. TALK FAST.</p>}>
      <div className="cc-crowd__match">
        <ZoneMap />
        <div className="cc-crowd__hud">
          <Clock size="screen" label="MATCH" msLeft={null} untimed />
          <Shields size="screen" value={3} muted />
          <Clock size="screen-sm" label="WAVE" msLeft={null} untimed />
        </div>
      </div>
    </CrowdFrame>
  );
}

function Debrief() {
  const solved = debrief.filter((wave) => wave.outcome === 'SOLVED').length;
  const picks = debrief.flatMap((wave) => wave.misses);
  return (
    <Stage>
      <div className="gx-sdebrief">
        <section className="gx-sscore">
          <p className="gx-eyebrow">MATCH OVER</p>
          <p className="gx-bigscore">{overMatch.score.toLocaleString('en-US')}</p>
          <h1 className="gx-sheadline">
            {solved} of {debrief.length} waves solved
          </h1>
          <Button size="lg">Next team</Button>
        </section>
        <section className="gx-slist">
          <ul className="gx-swaves">
            {debrief.map((wave) => {
              return (
                <li key={wave.waveId} className="gx-swave">
                  <span className="gx-wave-no">W{wave.waveId}</span>
                  <OutcomeChip outcome={wave.outcome} size="screen" />
                  <span>{seconds(wave.tookMs)}</span>
                  <AnswerLine zone={wave.answer.zone} counter={wave.answer.counter} />
                </li>
              );
            })}
          </ul>
          <ul className="gx-picks">
            {picks.map((pick) => (
              <li key={`${pick.by}-${pick.kind}`}>
                {name(pick.by)}: {MISS_WORDS[pick.kind]}
              </li>
            ))}
          </ul>
        </section>
      </div>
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
  'lobby-local',
  'practice',
  'running',
  'running-low',
  'locked-out',
  'paused',
  'match-over',
  'debrief',
  'error-connection',
  'error-room-gone',
  'crash',
] as const;

export type ScreenState = (typeof SCREEN_STATES)[number];

export const SCREEN: Record<ScreenState, { title: string; render: () => ReactNode }> = {
  lobby: { title: 'Lobby', render: () => <Lobby host="192.168.1.20:3000" lobby={seats} /> },
  'lobby-local': {
    title: 'Lobby, empty, on an address phones cannot reach',
    render: () => <Lobby host="localhost:3000" lobby={[]} />,
  },
  practice: {
    title: 'Practice',
    render: () => (
      <Stage>
        <Practice />
      </Stage>
    ),
  },
  running: { title: 'Running', render: () => <Running match={publicMatch} /> },
  'running-low': { title: 'Running, clock low and one shield', render: () => <Running match={lowMatch} /> },
  'locked-out': {
    title: 'Locked out',
    render: () => <Running match={{ ...publicMatch, lockMsLeft: 1400, shields: 2 }} />,
  },
  paused: {
    title: 'Paused (design only, T15)',
    render: () => (
      <Full>
        <StatusPanel variant="warning" icon={PauseIcon} title="Paused">
          The host paused the game.
        </StatusPanel>
      </Full>
    ),
  },
  'match-over': {
    title: 'Match over',
    render: () => (
      <Stage>
        <div className="gx-srun">
          <CrowdOver match={overMatch} />
        </div>
      </Stage>
    ),
  },
  debrief: { title: 'Debrief', render: () => <Debrief /> },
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
