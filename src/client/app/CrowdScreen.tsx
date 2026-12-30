import type { ReactNode } from 'react';
import { ZONES } from '../../shared/game.ts';
import type { Board, LobbySeat, PublicMatch, PublicPractice } from '../../shared/protocol.ts';
import { cx } from '../components/cx.ts';
import { Button, Clock, OutcomeChip, QrCode, SeatChip, Shields, ZoneTile } from '../components/index.ts';
import { HitIcon, LockIcon, OfflineIcon } from '../icons/index.ts';
import { MATCH_MS, seconds, WAVE_MS } from '../room/clock.ts';
import {
  CUT_SHORT,
  headline,
  HOW_TO_PLAY,
  NEEDS_VOICE,
  practiceTip,
  wasCutShort,
  wavesSolved,
} from '../room/messages.ts';
import { WaveList } from './Debrief.tsx';
import { BestScores, ScoreBoard } from './Leaderboard.tsx';
import { type MapView, matchMap, practiceMap } from './mapView.ts';
import type { JoinLink } from './route.ts';
import { SoundButton } from './SoundButtons.tsx';
import { screenSound } from './speaker.ts';
import { useMapScene } from './useMapScene.ts';
import './crowd.css';

interface CrowdFrameProps {
  middle: string;
  right: string;
  footer: ReactNode;
  children: ReactNode;
}

export function CrowdFrame({ middle, right, footer, children }: CrowdFrameProps) {
  return (
    <div className="cc-crowd">
      <header className="cc-crowd__head">
        <div className="cc-crowd__brand">
          <span>COMMS CHECK</span>
          <SoundButton sound={screenSound} />
        </div>
        <p>{middle}</p>
        <p>{right}</p>
      </header>
      {children}
      <footer className="cc-crowd__foot">{footer}</footer>
    </div>
  );
}

export function LinkLost({ restarting = false }: { restarting?: boolean }) {
  return (
    <p className="cc-link-lost" role="status">
      <OfflineIcon />
      {restarting ? 'THE GAME IS RESTARTING. A NEW ROOM WILL OPEN.' : 'CONNECTION LOST. RECONNECTING...'}
    </p>
  );
}

const onlineIn = (lobby: LobbySeat[]) => lobby.filter((seat) => seat.online).length;

export interface CrowdLobbyProps {
  code: string;
  link: JoinLink;
  lobby: LobbySeat[];
  best: Board[] | null;
  starting?: boolean;
  practising?: boolean;
  onStart?: () => void;
  onPractice?: () => void;
}

export function CrowdLobby(props: CrowdLobbyProps) {
  const { code, link, lobby, best, starting = false, practising = false, onStart, onPractice } = props;
  const online = onlineIn(lobby);
  return (
    <CrowdFrame
      middle="LOBBY"
      right={`${online} ${online === 1 ? 'PLAYER' : 'PLAYERS'}`}
      footer={HOW_TO_PLAY.map((step, i) => (
        <p key={step}>
          {i + 1} {step}
        </p>
      ))}
    >
      <div className="cc-crowd__lobby">
        <div className="cc-crowd__join">
          {link.local ? (
            <p className="cc-crowd__no-qr">
              No QR code: this address only works on this computer. Set PUBLIC_URL and restart the server.
            </p>
          ) : (
            <QrCode text={link.href} label={`QR code to join room ${code}`} />
          )}
          <a className="cc-crowd__link" href={link.href} target="_blank" rel="noreferrer" data-testid="join-link">
            {link.label}
          </a>
        </div>
        <div className="cc-crowd__room">
          <div className="cc-crowd__top">
            <div>
              <p className="cc-crowd__label">ROOM CODE</p>
              <p className="cc-crowd__code">{code}</p>
            </div>
            {best ? <BestScores boards={best} /> : null}
          </div>
          {lobby.length > 0 ? (
            <ul className="cc-crowd__seats">
              {lobby.map((seat) => (
                <li key={seat.id}>
                  <SeatChip size="screen" name={seat.name} online={seat.online} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="cc-crowd__label">2 to 5 players can join.</p>
          )}
          <div className="cc-crowd__start">
            <Button size="lg" disabled={online < 2 || practising} loading={starting} onClick={onStart}>
              Start
            </Button>
            <Button
              variant="secondary"
              size="lg"
              disabled={online < 2 || starting}
              loading={practising}
              onClick={onPractice}
            >
              Practice
            </Button>
            {online < 2 ? <p className="cc-crowd__label">Needs 2 players</p> : null}
          </div>
          <p className="cc-crowd__label">
            {NEEDS_VOICE} Or{' '}
            <a className="cc-crowd__solo" href="/play?solo">
              play solo
            </a>
          </p>
        </div>
      </div>
    </CrowdFrame>
  );
}

export function ZoneMap({ view }: { view: MapView }) {
  const { host, live } = useMapScene(view);
  return (
    <div className={cx('cc-crowd__map', live && 'cc-crowd__map--live')}>
      <div ref={host} className="cc-crowd__canvas" aria-hidden="true" />
      {ZONES.map((zone) => (
        <ZoneTile key={zone} variant="map" zone={zone} />
      ))}
    </div>
  );
}

function News({ lastResult, callsigns }: Pick<PublicMatch, 'lastResult' | 'callsigns'>) {
  if (!lastResult) return 'FIRST WAVE. TALK FAST.';
  const { outcome, solvedBy, tookMs } = lastResult;
  return (
    <>
      <span>LAST WAVE</span>
      <OutcomeChip outcome={outcome} size="screen" />
      {solvedBy ? <span>by {callsigns[solvedBy]}</span> : null}
      <span>{seconds(tookMs)}</span>
    </>
  );
}

export function CrowdMatch({ match, resumed }: { match: PublicMatch; resumed?: boolean }) {
  const locked = match.phase === 'RUNNING' && match.lockMsLeft > 0;
  return (
    <CrowdFrame
      middle={match.phase === 'OVER' ? 'MATCH OVER' : `WAVE ${match.waveId}`}
      right={`SCORE ${match.score.toLocaleString('en-US')}`}
      footer={
        <>
          <p className={locked ? 'cc-visually-hidden' : 'cc-crowd__news'} role="status">
            <News lastResult={match.lastResult} callsigns={match.callsigns} />
          </p>
          <p className="cc-crowd__news" role="status">
            {locked ? (
              <>
                <LockIcon />
                <span>LOCKED OUT</span>
                <span aria-hidden="true">{seconds(match.lockMsLeft)}</span>
              </>
            ) : null}
          </p>
        </>
      }
    >
      <div className="cc-crowd__match">
        <ZoneMap view={matchMap(match, resumed)} />
        <div className="cc-crowd__hud">
          <Clock size="screen" label="MATCH" msLeft={match.matchMsLeft} totalMs={MATCH_MS} />
          <Shields size="screen" value={match.shields} />
          <Clock size="screen-sm" label="WAVE" msLeft={match.waveMsLeft} totalMs={WAVE_MS} />
        </div>
      </div>
    </CrowdFrame>
  );
}

export interface CrowdPracticeProps {
  practice: PublicPractice;
  lobby: LobbySeat[];
  starting?: boolean;
  onStart?: () => void;
}

export function CrowdPractice({ practice, lobby, starting = false, onStart }: CrowdPracticeProps) {
  const { solvedBy, callsigns } = practice;
  const alone = onlineIn(lobby) < 2;
  return (
    <CrowdFrame
      middle="PRACTICE"
      right="NO PENALTY"
      footer={
        <p className="cc-crowd__news" role="status">
          {solvedBy ? (
            <>
              <HitIcon />
              <span>{callsigns[solvedBy]} solved it. Press Start for the real match.</span>
            </>
          ) : (
            practiceTip(practice)
          )}
        </p>
      }
    >
      <div className="cc-crowd__match">
        <ZoneMap view={practiceMap(practice)} />
        <div className="cc-crowd__hud">
          <Clock size="screen" label="MATCH" msLeft={null} untimed />
          <Shields size="screen" value={3} muted />
          <div className="cc-crowd__start">
            <Button size="lg" disabled={alone} loading={starting} onClick={onStart}>
              Start
            </Button>
            {alone ? <p className="cc-crowd__label">Needs 2 players</p> : null}
          </div>
        </div>
      </div>
    </CrowdFrame>
  );
}

export interface CrowdOverProps {
  match: PublicMatch;
  board: Board | null;
  clearing?: boolean;
  onNext?: () => void;
}

export function CrowdOver({ match, board, clearing = false, onNext }: CrowdOverProps) {
  return (
    <section className="cc-crowd__over">
      <div className="cc-crowd__result">
        <p className="cc-crowd__label">MATCH OVER</p>
        <h2 className="cc-crowd__headline">{headline(match)}</h2>
        <p className="cc-crowd__score">{match.score.toLocaleString('en-US')}</p>
        <p className="cc-crowd__label">{wavesSolved(match)}</p>
        {wasCutShort(match) ? <p className="cc-crowd__label">{CUT_SHORT}</p> : null}
        {board ? <ScoreBoard size="screen" board={board} /> : null}
        <Button size="lg" loading={clearing} onClick={onNext}>
          Next team
        </Button>
      </div>
      <WaveList size="screen" waves={match.debrief ?? []} callsigns={match.callsigns} />
    </section>
  );
}
