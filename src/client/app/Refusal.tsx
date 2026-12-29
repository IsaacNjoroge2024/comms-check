import { useEffect } from 'react';
import type { Reason } from '../../shared/protocol.ts';
import { Toast } from '../components/index.ts';
import { explain } from '../room/messages.ts';

const REFUSAL_MS = 3_000;

interface RefusalProps {
  reason: Reason | 'OFFLINE';
  hint?: string;
  onDone: () => void;
}

export function Refusal({ reason, hint, onDone }: RefusalProps) {
  useEffect(() => {
    const timer = setTimeout(onDone, REFUSAL_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  const { title, line } = explain(reason);
  return (
    <Toast kind="warning" title={title}>
      {reason === 'STALE_WAVE' || reason === 'LOCKED' ? null : (hint ?? line)}
    </Toast>
  );
}
