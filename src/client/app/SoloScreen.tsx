import { useState } from 'react';
import type { Board, ChatPost, PlayerMatch } from '../../shared/protocol.ts';
import { Button, StatusPanel } from '../components/index.ts';
import { HOW_TO_SOLO, sayClue } from '../room/messages.ts';
import { PhoneDebrief } from './Debrief.tsx';
import { HowToPlay } from './Lobby.tsx';
import { SoundButton, VibrationButton } from './SoundButtons.tsx';
import { phoneSound } from './speaker.ts';
import './play.css';

export function SoloLink({ children }: { children: string }) {
  return (
    <a className="cc-control cc-button cc-button--secondary cc-button--lg cc-solo-link" href="/play?solo">
      {children}
    </a>
  );
}

function SoloSwitches() {
  return (
    <div className="cc-switches">
      <SoundButton sound={phoneSound} />
      <VibrationButton />
    </div>
  );
}

export function SoloReady({ onStart }: { onStart?: () => void }) {
  return (
    <div className="cc-lobby">
      <StatusPanel title="Play solo">
        Two computer teammates write you their clues. You have every button. No talking or listening needed.
      </StatusPanel>
      <HowToPlay steps={HOW_TO_SOLO} />
      <Button size="lg" onClick={onStart}>
        Start
      </Button>
      <SoloSwitches />
    </div>
  );
}

export interface TeamChatProps {
  chat: ChatPost[];
  callsigns: Record<string, string>;
}

export function TeamChat({ chat, callsigns }: TeamChatProps) {
  return (
    <div className="cc-chat" role="log" aria-label="Team chat">
      {chat.length === 0 ? <p className="cc-chat__empty">Your teammates are reading their clues...</p> : null}
      {chat.map(({ by, fragment }) => (
        <p key={`${by}-${fragment.kind}`} className="cc-chat__post">
          <strong>{callsigns[by]}</strong>
          {sayClue(fragment).map((words) => (
            <span key={words}>{words}</span>
          ))}
        </p>
      ))}
    </div>
  );
}

export interface SoloOverProps {
  match: PlayerMatch | null;
  board: Board | null;
  onAgain?: () => Promise<void>;
}

export function SoloOver({ match, board, onAgain }: SoloOverProps) {
  const [asking, setAsking] = useState(false);
  const again = async () => {
    setAsking(true);
    await onAgain?.();
    setAsking(false);
  };
  const action = (
    <Button size="lg" loading={asking} onClick={again}>
      Play again
    </Button>
  );
  if (!match) {
    return (
      <StatusPanel variant="warning" title="Match stopped" action={action}>
        Staff ended this match.
      </StatusPanel>
    );
  }
  const left = match.lastResult?.outcome === 'ABANDONED';
  return (
    <PhoneDebrief match={match} board={board}>
      {left ? <p className="cc-debrief__note">You were away too long.</p> : null}
      {action}
      <SoloSwitches />
    </PhoneDebrief>
  );
}
