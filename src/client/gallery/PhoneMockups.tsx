import type { ReactNode } from 'react';
import { COUNTERS, ZONES, type Counter } from '../../shared/game.ts';
import type { PlayerMatch } from '../../shared/protocol.ts';
import {
  Button,
  Clock,
  ClueCard,
  CounterButton,
  Modal,
  OutcomeChip,
  SeatChip,
  Shields,
  StatusPanel,
  Toast,
  ToastRegion,
  ZoneTile,
} from '../components/index.ts';
import { LockIcon, OfflineIcon, PauseIcon } from '../icons/index.ts';
import { AnswerLine } from './AnswerLine.tsx';
import { debrief, longestFragments, MISS_WORDS, name, overMatch, playerMatch, seats, seconds } from './fixtures.ts';

function Phone({ children }: { children: ReactNode }) {
  return <div className="cc-phone gx-phone">{children}</div>;
}

function TopBar({ match, practice = false }: { match: PlayerMatch; practice?: boolean }) {
  return (
    <header className="gx-topbar">
      <Clock label="MATCH" msLeft={match.matchMsLeft} untimed={practice} />
      {practice ? (
        <span className="gx-tag">PRACTICE</span>
      ) : (
        <p className="gx-wave">
          <span>WAVE</span>
          <strong>{match.waveId}</strong>
        </p>
      )}
      <Shields value={match.shields} muted={practice} />
    </header>
  );
}

function Clues({ match, hints = false }: { match: PlayerMatch; hints?: boolean }) {
  if (match.rejoining) return <ClueCard state="waiting" />;
  if (match.jammed) return <ClueCard state="jammed" />;
  if (match.fragments.length === 0) return <ClueCard state="none" />;
  return match.fragments.map((fragment) => (
    <ClueCard
      key={fragment.kind}
      fragment={fragment}
      hint={hints ? 'Say it out loud. Do not show your phone.' : undefined}
    />
  ));
}

function Controls({
  kit,
  selected = null,
  locked = false,
}: {
  kit: Counter[];
  selected?: Counter | null;
  locked?: boolean;
}) {
  return (
    <>
      <div className="gx-counters">
        {kit.map((counter) => (
          <CounterButton
            key={counter}
            counter={counter}
            selected={selected === counter}
            disabled={locked}
            locked={locked}
          />
        ))}
      </div>
      <div className="gx-zones">
        {ZONES.map((zone) => (
          <ZoneTile
            key={zone}
            variant="play"
            zone={zone}
            armed={selected !== null && !locked}
            disabled={locked}
            locked={locked}
          />
        ))}
      </div>
    </>
  );
}

function Play({
  match,
  selected,
  locked,
  practice,
  dim,
}: {
  match: PlayerMatch;
  selected?: Counter | null;
  locked?: boolean;
  practice?: boolean;
  dim?: boolean;
}) {
  return (
    <Phone>
      <div className={dim ? 'gx-play gx-dim' : 'gx-play'} inert={dim}>
        <TopBar match={match} practice={practice} />
        <div className="gx-clues">
          <Clues match={match} hints={practice} />
        </div>
        {locked ? (
          <div className="gx-lock" role="status">
            <LockIcon />
            <span>LOCKED</span>
            <span className="gx-lock__bar" aria-hidden="true">
              <span className="gx-lock__fill" style={{ transform: `scaleX(${match.lockMsLeft / 2000})` }} />
            </span>
            <span>{seconds(match.lockMsLeft)}</span>
          </div>
        ) : null}
        {practice ? (
          <Button variant="ghost" className="gx-skip">
            Skip practice
          </Button>
        ) : null}
        {match.rejoining ? null : <Controls kit={match.kit} selected={selected} locked={locked} />}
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

export const PHONE_STATES = [
  'lobby',
  'practice',
  'running',
  'running-longest',
  'locked-out',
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
  lobby: {
    title: 'Lobby',
    render: () => (
      <Panel>
        <p className="gx-eyebrow">YOUR CALLSIGN</p>
        <h1 className="gx-callsign">Falcon</h1>
        <ul className="gx-seats">
          {seats.map((seat) => (
            <li key={seat.id}>
              <SeatChip name={seat.name} online={seat.online} you={seat.id === 'p1'} />
            </li>
          ))}
        </ul>
        <StatusPanel busy title="Waiting for the screen">
          The match starts when the host presses Start.
        </StatusPanel>
      </Panel>
    ),
  },
  practice: {
    title: 'Practice',
    render: () => <Play match={{ ...playerMatch, shields: 3 }} selected="WALL" practice />,
  },
  running: { title: 'Running', render: () => <Play match={playerMatch} selected="NET" /> },
  'running-longest': {
    title: 'Running, longest clue set (4 counters, 9 lines; open at 360x640)',
    render: () => <Play match={solo} />,
  },
  'locked-out': {
    title: 'Locked out',
    render: () => <Play match={{ ...playerMatch, shields: 2, lockMsLeft: 1400 }} locked />,
  },
  jammed: { title: 'Jammed', render: () => <Play match={{ ...playerMatch, jammed: true }} selected="WALL" /> },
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
        <StatusPanel
          variant="error"
          title="Room not found"
          action={
            <form className="gx-field" onSubmit={(event) => event.preventDefault()}>
              <label htmlFor="gx-code">Room code</label>
              <input id="gx-code" maxLength={4} autoComplete="off" autoCapitalize="characters" placeholder="K7QM" />
              <Button type="submit">Join</Button>
            </form>
          }
        >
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
        <StatusPanel title="The next team is up" icon={OfflineIcon}>
          Scan the code on the screen to play again.
        </StatusPanel>
      </Panel>
    ),
  },
  replaced: {
    title: 'Replaced: opened elsewhere',
    render: () => (
      <Panel>
        <StatusPanel variant="warning" title="Opened somewhere else">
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
