import { type SubmitEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Reason, StaffRoom } from '../../shared/protocol.ts';
import { Button, formatClock, Modal, StatusPanel, Toast, ToastRegion } from '../components/index.ts';
import { explain } from '../room/messages.ts';
import { useStaffRoom } from '../room/useRoom.ts';
import { Refusal } from './Refusal.tsx';
import './staff.css';

const HINTS: Partial<Record<Reason | 'OFFLINE', string>> = {
  NOT_FOUND: 'That room has closed.',
  NO_MATCH: 'That match has already ended.',
  TRY_LATER: 'Wait a second, then try again.',
};

export function StaffPage() {
  const { room, link, view } = useStaffRoom();
  const lost = link === 'lost';

  switch (view.step) {
    case 'refused': {
      const { title, line } = explain(view.reason);
      return (
        <StatusPanel
          variant="warning"
          title={title}
          action={
            <Button size="lg" onClick={room.retry}>
              Try again
            </Button>
          }
        >
          {line}
        </StatusPanel>
      );
    }
    case 'outdated':
      return (
        <StatusPanel
          variant="warning"
          title="Refresh the page"
          action={
            <Button size="lg" onClick={() => location.reload()}>
              Refresh
            </Button>
          }
        >
          This page has an old version of the game.
        </StatusPanel>
      );
    default:
      return (
        <>
          {view.step === 'locked' ? (
            <PinForm checking={view.checking} refusal={view.refusal} onUnlock={room.unlock} />
          ) : (
            <Rooms rooms={view.rooms} room={room} lost={lost} />
          )}
          <ToastRegion>
            {lost ? (
              <Toast kind="warning" title="Reconnecting...">
                The game cannot be reached. Trying again.
              </Toast>
            ) : null}
          </ToastRegion>
        </>
      );
  }
}

interface PinFormProps {
  checking: boolean;
  refusal: Reason | null;
  onUnlock: (pin: string) => void;
}

// The field has no name, so no form submission can put the PIN in the address.
function PinForm({ checking, refusal, onUnlock }: PinFormProps) {
  const id = useId();
  const [pin, setPin] = useState('');
  const problem = refusal && explain(refusal);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    onUnlock(pin);
  };

  return (
    <form className="cc-staff" onSubmit={submit}>
      <h2 className="cc-staff__title">Staff console</h2>
      <label htmlFor={id}>Staff PIN</label>
      <input
        id={id}
        className="cc-staff__pin"
        type="password"
        required
        maxLength={64}
        autoComplete="off"
        value={pin}
        aria-invalid={refusal === 'BAD_PIN' || undefined}
        aria-describedby={`${id}-problem`}
        onChange={(event) => setPin(event.target.value)}
      />
      <p id={`${id}-problem`} className="cc-staff__problem" role="alert">
        {problem ? `${problem.title}. ${problem.line}` : null}
      </p>
      <Button type="submit" size="lg" loading={checking}>
        Open
      </Button>
    </form>
  );
}

interface RoomsProps {
  rooms: StaffRoom[];
  room: ReturnType<typeof useStaffRoom>['room'];
  lost: boolean;
}

function Rooms({ rooms, room, lost }: RoomsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [sending, setSending] = useState<{ code: string; ask: 'pause' | 'reset' } | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Reason | 'OFFLINE' | null>(null);
  const dismiss = useCallback(() => setRefusal(null), []);

  // The form that had the focus is gone, so keyboard and screen reader users start at the list.
  useEffect(() => heading.current?.focus(), []);

  const send = async (code: string, ask: 'pause' | 'reset', reply: ReturnType<typeof room.reset>) => {
    setSending({ code, ask });
    setRefusal(null);
    const result = await reply;
    setSending(null);
    if (!result.ok && room.getSnapshot().link !== 'lost') setRefusal(result.reason);
  };

  return (
    <>
      <section className="cc-staff cc-dim" inert={lost}>
        <h2 ref={heading} tabIndex={-1} className="cc-staff__title">
          Staff console
        </h2>
        {rooms.length === 0 ? <p>No rooms yet. Open the game on the shared screen to make one.</p> : null}
        <ul className="cc-staff__rooms" aria-label="Rooms">
          {rooms.map((each) => (
            <RoomRow
              key={each.code}
              room={each}
              sending={sending?.code === each.code ? sending.ask : null}
              onPause={(paused) => send(each.code, 'pause', room.pause(each.code, paused))}
              onReset={() => setResetting(each.code)}
            />
          ))}
        </ul>
      </section>
      <Modal
        open={resetting !== null}
        title={`Reset room ${resetting ?? ''}?`}
        onClose={() => setResetting(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (resetting) void send(resetting, 'reset', room.reset(resetting));
                setResetting(null);
              }}
            >
              Reset
            </Button>
          </>
        }
      >
        A match or practice in this room stops with no result. Players who are online stay in the room.
      </Modal>
      <ToastRegion>
        {refusal ? <Refusal reason={refusal} hint={HINTS[refusal]} onDone={dismiss} /> : null}
      </ToastRegion>
    </>
  );
}

interface RoomRowProps {
  room: StaffRoom;
  sending: 'pause' | 'reset' | null;
  onPause: (paused: boolean) => void;
  onReset: () => void;
}

function RoomRow({ room, sending, onPause, onReset }: RoomRowProps) {
  const { code, solo, online, seats, state, waveId, matchMsLeft } = room;
  const paused = state === 'PAUSED';
  const playing = paused || state === 'RUNNING';
  return (
    <li className="cc-staff__room">
      <div className="cc-staff__facts">
        <strong className="cc-staff__code">{code}</strong>
        <span className={paused ? 'cc-staff__paused' : undefined}>{state === 'OVER' ? 'MATCH OVER' : state}</span>
        {solo ? <span>SOLO</span> : null}
        {playing ? (
          <span>
            Wave {waveId}, {formatClock(matchMsLeft)} left
          </span>
        ) : null}
        <span>
          {online} of {seats} online
        </span>
      </div>
      <Button
        variant="secondary"
        aria-label={`${paused ? 'Resume' : 'Pause'} room ${code}`}
        disabled={!playing}
        loading={sending === 'pause'}
        onClick={() => onPause(!paused)}
      >
        {paused ? 'Resume' : 'Pause'}
      </Button>
      <Button variant="ghost" aria-label={`Reset room ${code}`} loading={sending === 'reset'} onClick={onReset}>
        Reset
      </Button>
    </li>
  );
}
