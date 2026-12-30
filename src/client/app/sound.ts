import type { SwitchStore } from '../room/storage.ts';
import type { Cue } from './cues.ts';

interface Note {
  at: number;
  hz: number;
  to?: number;
  long: number;
  volume: number;
  wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

const LATE_MS = 400;

export const NOTES: Record<Cue, Note[]> = {
  countdown: [{ at: 0, hz: 1_050, long: 0.07, volume: 0.3, wave: 'triangle' }],
  hit: [
    { at: 0, hz: 660, long: 0.1, volume: 0.4, wave: 'triangle' },
    { at: 0.08, hz: 990, long: 0.18, volume: 0.4, wave: 'triangle' },
  ],
  miss: [{ at: 0, hz: 300, to: 160, long: 0.28, volume: 0.22, wave: 'sawtooth' }],
  shield: [
    { at: 0, hz: 520, to: 190, long: 0.16, volume: 0.24, wave: 'square' },
    { at: 0.18, hz: 420, to: 170, long: 0.22, volume: 0.24, wave: 'square' },
  ],
  wave: [{ at: 0, hz: 440, to: 740, long: 0.16, volume: 0.3, wave: 'sine' }],
  win: [
    { at: 0, hz: 523, long: 0.14, volume: 0.35, wave: 'triangle' },
    { at: 0.12, hz: 659, long: 0.14, volume: 0.35, wave: 'triangle' },
    { at: 0.24, hz: 784, long: 0.14, volume: 0.35, wave: 'triangle' },
    { at: 0.36, hz: 1_047, long: 0.4, volume: 0.35, wave: 'triangle' },
  ],
  lose: [
    { at: 0, hz: 440, long: 0.2, volume: 0.35, wave: 'triangle' },
    { at: 0.2, hz: 349, long: 0.2, volume: 0.35, wave: 'triangle' },
    { at: 0.4, hz: 262, long: 0.4, volume: 0.35, wave: 'triangle' },
  ],
};

export const lengthOf = (cue: Cue) => Math.max(...NOTES[cue].map(({ at, long }) => at + long));

interface Page {
  addEventListener: (type: 'click', listener: () => void) => void;
  removeEventListener: (type: 'click', listener: () => void) => void;
}

interface Audio {
  state: string;
  resume: () => Promise<void>;
  close: () => Promise<void>;
  addEventListener: (type: 'statechange', listener: () => void) => void;
}

export function createNotifier() {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      for (const listener of listeners) listener();
    },
  };
}

type SoundState = 'on' | 'off' | 'waiting' | 'missing';

/** The audio is made in a click, never before one: browsers block it and log a warning. */
export function createSound<A extends Audio>(
  saved: SwitchStore,
  open: () => A,
  schedule: (audio: A, cues: Cue[]) => void,
) {
  const { subscribe, notify } = createNotifier();
  let on = saved.read();
  let missing = false;
  let audio: A | null = null;

  const state = (): SoundState => {
    if (missing) return 'missing';
    if (!on) return 'off';
    return audio?.state === 'running' ? 'on' : 'waiting';
  };

  const unlock = () => {
    if (state() !== 'waiting') return;
    try {
      if (!audio) {
        audio = open();
        audio.addEventListener('statechange', notify);
      }
      audio.resume().catch(() => {});
    } catch {
      missing = true;
      notify();
    }
  };

  return {
    state,
    subscribe,
    listen(page: Page) {
      page.addEventListener('click', unlock);
      return () => page.removeEventListener('click', unlock);
    },
    toggle() {
      if (state() === 'waiting') return unlock();
      on = !on;
      saved.write(on);
      if (on) unlock();
      else {
        audio?.close().catch(() => {});
        audio = null;
      }
      notify();
    },
    play(cues: Cue[]) {
      if (!audio) return;
      const player = audio;
      const asked = performance.now();
      const start = () => {
        if (player === audio && performance.now() - asked < LATE_MS) schedule(player, cues);
      };
      player.resume().then(start, () => {});
    },
  };
}

export type Sound = Pick<ReturnType<typeof createSound>, 'state' | 'subscribe' | 'toggle'>;
