import type { ReactNode } from 'react';
import { ZONES } from '../../shared/game.ts';
import type { PublicMatch } from '../../shared/protocol.ts';
import { Button, Clock, OutcomeChip, SeatChip, Shields, StatusPanel, ZoneTile } from '../components/index.ts';
import { LockIcon, OfflineIcon, PauseIcon } from '../icons/index.ts';
import { AnswerLine } from './AnswerLine.tsx';
import { debrief, lowMatch, MISS_WORDS, name, overMatch, publicMatch, seats, seconds } from './fixtures.ts';

const MATCH_MS = 75_000;
const WAVE_MS = 22_000;

function Stage({ children }: { children: ReactNode }) {
  return <div className="cc-stage gx-stage">{children}</div>;
}

function Band({ right, middle }: { right: ReactNode; middle: ReactNode }) {
  return (
    <header className="gx-sband">
      <span className="gx-wordmark">COMMS CHECK</span>
      <p>{middle}</p>
      <p>{right}</p>
    </header>
  );
}

function qrCells() {
  const cells: { x: number; y: number }[] = [];
  let seed = 7;
  for (let y = 0; y < 25; y += 1) {
    for (let x = 0; x < 25; x += 1) {
      const finder = (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16);
      seed = (seed * 48271) % 2147483647;
      if (!finder && seed % 2 === 0) cells.push({ x, y });
    }
  }
  return cells;
}

const QR_CELLS = qrCells();
const FINDERS = [
  { x: 0, y: 0 },
  { x: 18, y: 0 },
  { x: 0, y: 18 },
];

function QrPlaceholder() {
  return (
    <svg className="gx-qr" viewBox="-1 -1 27 27" role="img" aria-label="QR code placeholder">
      <rect x="-1" y="-1" width="27" height="27" fill="#f4f8ff" />
      {FINDERS.map(({ x, y }) => (
        <g key={`${x}-${y}`} fill="#060b19">
          <rect x={x} y={y} width="7" height="7" />
          <rect x={x + 1} y={y + 1} width="5" height="5" fill="#f4f8ff" />
          <rect x={x + 2} y={y + 2} width="3" height="3" />
        </g>
      ))}
      {QR_CELLS.map(({ x, y }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#060b19" />
      ))}
    </svg>
  );
}

function LastWave({ match }: { match: PublicMatch }) {
  const last = match.lastResult;
  if (!last) return <p className="gx-sfoot-line">FIRST WAVE. TALK FAST.</p>;
  return (
    <p className="gx-sfoot-line">
      <span>LAST WAVE</span>
      <OutcomeChip outcome={last.outcome} size="screen" />
      {last.solvedBy ? <span>by {name(last.solvedBy)}</span> : null}
      <span>{seconds(last.tookMs)}</span>
    </p>
  );
}

function Running({
  match,
  practice = false,
  footer,
  dim = false,
}: {
  match: PublicMatch;
  practice?: boolean;
  footer?: ReactNode;
  dim?: boolean;
}) {
  return (
    <Stage>
      <div className="gx-srun">
        <Band
          middle={practice ? 'PRACTICE' : `WAVE ${match.waveId}`}
          right={practice ? 'NO PENALTY' : `SCORE ${match.score.toLocaleString('en-US')}`}
        />
        <div className={dim ? 'gx-smain gx-dim' : 'gx-smain'}>
          <div className="gx-map">
            {ZONES.map((zone) => (
              <ZoneTile key={zone} variant="map" zone={zone} />
            ))}
          </div>
          <aside className="gx-hud">
            <Clock size="screen" label="MATCH" msLeft={match.matchMsLeft} totalMs={MATCH_MS} untimed={practice} />
            <Shields size="screen" value={match.shields} muted={practice} />
            <Clock size="screen-sm" label="WAVE" msLeft={match.waveMsLeft} totalMs={WAVE_MS} untimed={practice} />
          </aside>
        </div>
        <footer className="gx-sfoot">{footer ?? <LastWave match={match} />}</footer>
      </div>
    </Stage>
  );
}

function Lobby() {
  return (
    <Stage>
      <div className="gx-srun">
        <Band middle="LOBBY" right={`${seats.length} PLAYERS`} />
        <div className="gx-lobby">
          <div className="gx-qrbox">
            <QrPlaceholder />
            <p>QR code goes here</p>
          </div>
          <div className="gx-codebox">
            <p className="gx-eyebrow">ROOM CODE</p>
            <p className="gx-room">K7QM</p>
            <ul className="gx-sseats">
              {seats.map((seat) => (
                <li key={seat.id}>
                  <SeatChip size="screen" name={seat.name} online={seat.online} />
                </li>
              ))}
            </ul>
            <Button size="lg">Start</Button>
          </div>
        </div>
        <footer className="gx-sfoot gx-steps">
          <p>1 Read your clues aloud</p>
          <p>2 Never show your phone</p>
          <p>3 Pick a counter, tap a zone</p>
        </footer>
      </div>
    </Stage>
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
  'practice',
  'running',
  'running-low',
  'locked-out',
  'paused',
  'debrief',
  'error-connection',
  'error-room-gone',
  'crash',
] as const;

export type ScreenState = (typeof SCREEN_STATES)[number];

export const SCREEN: Record<ScreenState, { title: string; render: () => ReactNode }> = {
  lobby: { title: 'Lobby', render: () => <Lobby /> },
  practice: { title: 'Practice', render: () => <Running match={{ ...publicMatch, lastResult: null }} practice /> },
  running: { title: 'Running', render: () => <Running match={publicMatch} /> },
  'running-low': { title: 'Running, clock low and one shield', render: () => <Running match={lowMatch} /> },
  'locked-out': {
    title: 'Locked out',
    render: () => (
      <Running
        match={{ ...publicMatch, lockMsLeft: 1400, shields: 2 }}
        footer={
          <p className="gx-sfoot-line">
            <LockIcon />
            <span>LOCKED OUT</span>
            <span>{seconds(1400)}</span>
          </p>
        }
      />
    ),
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
  debrief: { title: 'Debrief', render: () => <Debrief /> },
  'error-connection': {
    title: 'Error: connection lost',
    render: () => (
      <Running
        match={publicMatch}
        dim
        footer={
          <p className="gx-sfoot-line">
            <OfflineIcon />
            <span>CONNECTION LOST. RECONNECTING...</span>
          </p>
        }
      />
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
