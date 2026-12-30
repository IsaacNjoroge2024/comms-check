import { useSyncExternalStore } from 'react';
import { Button } from '../components/index.ts';
import { SoundIcon, VibrationIcon } from '../icons/index.ts';
import type { Sound } from './sound.ts';
import { vibration } from './speaker.ts';

const WORDS = { on: 'Sound on', off: 'Sound off', waiting: 'Tap for sound' };

export function SoundButton({ sound }: { sound: Sound }) {
  const state = useSyncExternalStore(sound.subscribe, sound.state);
  if (state === 'missing') return null;
  return (
    <Button variant="ghost" icon={<SoundIcon off={state !== 'on'} />} onClick={sound.toggle}>
      {WORDS[state]}
    </Button>
  );
}

export function VibrationButton() {
  const state = useSyncExternalStore(vibration.subscribe, vibration.state);
  if (state === 'missing') return null;
  return (
    <Button variant="ghost" icon={<VibrationIcon off={state === 'off'} />} onClick={vibration.toggle}>
      Vibration {state}
    </Button>
  );
}
