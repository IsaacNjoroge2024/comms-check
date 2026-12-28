import { useState } from 'react';
import type { ChatPost, PublicMatch } from '../../shared/protocol.ts';
import { Button, StatusPanel } from '../components/index.ts';
import { HitIcon } from '../icons/index.ts';
import { HOW_TO_SOLO, sayClue, wavesSolved } from '../room/messages.ts';
import { HowToPlay } from './Lobby.tsx';
import './play.css';

export function SoloLink({ children }: { children: string }) {
  return (
    <a className="cc-control cc-button cc-button--secondary cc-button--lg cc-solo-link" href="/play?solo">
      {children}
    </a>
  );
}

export function SoloReady({ onStart }: { onStart?: () => void }) {
  return (
    <div className="cc-lobby">
      <StatusPanel title="Play solo">Two computer teammates tell you their clues. You have every button.</StatusPanel>
      <HowToPlay steps={HOW_TO_SOLO} />
      <Button size="lg" onClick={onStart}>
        Start
      </Button>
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

export function SoloOver({ match, onAgain }: { match: PublicMatch | null; onAgain?: () => Promise<void> }) {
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
    <StatusPanel icon={left ? undefined : HitIcon} title="Match over" action={action}>
      {left ? 'You were away too long. ' : null}
      Score {match.score.toLocaleString('en-US')}. {wavesSolved(match)}.
    </StatusPanel>
  );
}
