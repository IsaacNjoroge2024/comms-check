import type { SwitchStore } from '../room/storage.ts';
import type { Cue } from './cues.ts';
import { createNotifier } from './sound.ts';

const BUZZ: Partial<Record<Cue, number[]>> = {
  hit: [40],
  miss: [80, 60, 80],
  shield: [160],
  wave: [40],
  win: [60, 60, 60, 60, 120],
  lose: [240],
};

interface Device {
  vibrate?: (pattern: number[]) => boolean;
  userActivation?: { hasBeenActive: boolean };
}

export function createVibration(saved: SwitchStore, device: Device, handheld: boolean) {
  const { subscribe, notify } = createNotifier();
  let on = saved.read();
  const state = () => (!device.vibrate || !handheld ? 'missing' : on ? 'on' : 'off');

  const play = ([cue]: Cue[]) => {
    const pattern = cue && BUZZ[cue];
    if (pattern && state() === 'on' && device.userActivation?.hasBeenActive !== false) device.vibrate?.(pattern);
  };

  return {
    state,
    subscribe,
    play,
    toggle() {
      on = !on;
      saved.write(on);
      play(['hit']);
      notify();
    },
  };
}
