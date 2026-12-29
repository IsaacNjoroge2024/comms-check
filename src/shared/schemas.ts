// What a client may send. Kept apart from protocol.ts so the browser bundle does not need zod.
import { z } from 'zod';
import { COUNTERS, ZONES } from './game.ts';

export const STAFF_PIN_LENGTH = { min: 10, max: 64 } as const;

const RoomCode = z
  .string()
  .length(4)
  .transform((code) => code.toUpperCase());

export const Create = z.object({});
export const Join = z.object({ code: RoomCode, token: z.string().max(64).optional() });
export const Watch = z.object({ code: RoomCode, screenToken: z.string().max(64) });
export const Deploy = z.object({
  waveId: z.number().int().positive(),
  counter: z.enum(COUNTERS),
  zone: z.enum(ZONES),
});
export const Skip = z.object({ practiceId: z.string().max(64) });
export const Try = Skip.extend(Deploy.omit({ waveId: true }).shape);
export const Solo = z.object({});
export const Staff = z.object({ pin: z.string().max(STAFF_PIN_LENGTH.max) });
export const Reset = Staff.extend({ code: RoomCode });
export const Pause = Reset.extend({ paused: z.boolean() });
