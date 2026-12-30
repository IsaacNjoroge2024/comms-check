import { createSwitchStore } from '../room/storage.ts';
import type { Cue } from './cues.ts';
import { createSound, lengthOf, NOTES } from './sound.ts';
import { createVibration } from './vibration.ts';

export function schedule(audio: BaseAudioContext, cues: Cue[]) {
  let at = audio.currentTime;
  for (const cue of cues) {
    for (const note of NOTES[cue]) {
      const from = at + note.at;
      const end = from + note.long;
      const tone = new OscillatorNode(audio, { type: note.wave, frequency: note.hz });
      const level = new GainNode(audio, { gain: 0 });
      tone.frequency.setValueAtTime(note.hz, from);
      if (note.to) tone.frequency.exponentialRampToValueAtTime(note.to, end);
      level.gain.setValueAtTime(0, from);
      level.gain.linearRampToValueAtTime(note.volume, from + 0.01);
      level.gain.setValueAtTime(note.volume, end - Math.min(0.08, note.long / 2));
      level.gain.linearRampToValueAtTime(0, end);
      tone.connect(level).connect(audio.destination);
      tone.start(from);
      tone.stop(end);
    }
    at += lengthOf(cue);
  }
}

const storage = () => localStorage;
const open = () => new AudioContext();

export const screenSound = createSound(createSwitchStore(storage, 'screen-sound', true), open, schedule);
export const phoneSound = createSound(createSwitchStore(storage, 'phone-sound', false), open, schedule);
export const vibration = createVibration(
  createSwitchStore(storage, 'vibration', true),
  navigator,
  matchMedia('(pointer: coarse)').matches,
);
