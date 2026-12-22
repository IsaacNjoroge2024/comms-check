import { useEffect } from 'react';
import type { Reason } from '../../shared/protocol.ts';
import { Toast } from '../components/index.ts';
import { explain } from '../room/messages.ts';

const REFUSAL_MS = 3_000;

export function Refusal({ reason, onDone }: { reason: Reason | 'OFFLINE'; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, REFUSAL_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  const { title, line } = explain(reason);
  return (
    <Toast kind="warning" title={title}>
      {reason === 'STALE_WAVE' || reason === 'LOCKED' ? null : line}
    </Toast>
  );
}
