import type { ReactNode } from 'react';
import { ZONES } from '../../shared/game.ts';
import type { LobbySeat, PublicMatch } from '../../shared/protocol.ts';
import { Button, Clock, OutcomeChip, QrCode, SeatChip, Shields, ZoneTile } from '../components/index.ts';
import { LockIcon, OfflineIcon } from '../icons/index.ts';
import { MATCH_MS, seconds, WAVE_MS } from '../room/clock.ts';
import type { JoinLink } from './route.ts';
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
        <span>COMMS CHECK</span>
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

export interface CrowdLobbyProps {
  code: string;
  link: JoinLink;
  lobby: LobbySeat[];
  starting?: boolean;
  onStart?: () => void;
}

export function CrowdLobby({ code, link, lobby, starting = false, onStart }: CrowdLobbyProps) {
  const online = lobby.filter((seat) => seat.online).length;
  return (
    <CrowdFrame
      middle="LOBBY"
      right={`${online} ${online === 1 ? 'PLAYER' : 'PLAYERS'}`}
      footer={
        <>
          <p>1 Read your clues aloud</p>
          <p>2 Never show your phone</p>
          <p>3 Pick a counter, tap a zone</p>
        </>
      }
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
          <p className="cc-crowd__label">ROOM CODE</p>
          <p className="cc-crowd__code">{code}</p>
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
            <Button size="lg" disabled={online < 2} loading={starting} onClick={onStart}>
              Start
            </Button>
            {online < 2 ? <p className="cc-crowd__label">Needs 2 players</p> : null}
          </div>
        </div>
      </div>
    </CrowdFrame>
  );
}

/** Takes no props, so nothing on the map can depend on the match. */
export function ZoneMap() {
  return (
    <div className="cc-crowd__map">
      {ZONES.map((zone) => (
        <ZoneTile key={zone} variant="map" zone={zone} />
      ))}
    </div>
  );
}

function News({ match: { lockMsLeft, lastResult, callsigns } }: { match: PublicMatch }) {
  if (lockMsLeft > 0) {
    return (
      <>
        <LockIcon />
        <span>LOCKED OUT</span>
        <span aria-hidden="true">{seconds(lockMsLeft)}</span>
      </>
    );
  }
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

export function CrowdMatch({ match }: { match: PublicMatch }) {
  return (
    <CrowdFrame
      middle={`WAVE ${match.waveId}`}
      right={`SCORE ${match.score.toLocaleString('en-US')}`}
      footer={
        <p className="cc-crowd__news" role="status">
          <News match={match} />
        </p>
      }
    >
      <div className="cc-crowd__match">
        <ZoneMap />
        <div className="cc-crowd__hud">
          <Clock size="screen" label="MATCH" msLeft={match.matchMsLeft} totalMs={MATCH_MS} />
          <Shields size="screen" value={match.shields} />
          <Clock size="screen-sm" label="WAVE" msLeft={match.waveMsLeft} totalMs={WAVE_MS} />
        </div>
      </div>
    </CrowdFrame>
  );
}

export interface CrowdOverProps {
  match: PublicMatch;
  clearing?: boolean;
  onNext?: () => void;
}

export function CrowdOver({ match, clearing = false, onNext }: CrowdOverProps) {
  const waves = match.debrief ?? [];
  const solved = waves.filter(({ outcome }) => outcome === 'SOLVED').length;
  return (
    <section className="cc-crowd__over">
      <h2 className="cc-crowd__label">MATCH OVER</h2>
      <p className="cc-crowd__score">{match.score.toLocaleString('en-US')}</p>
      <p className="cc-crowd__result">
        {solved} of {waves.length} {waves.length === 1 ? 'wave' : 'waves'} solved
      </p>
      <Button size="lg" loading={clearing} onClick={onNext}>
        Next team
      </Button>
    </section>
  );
}
