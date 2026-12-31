import { z } from 'zod';
import { STAFF_PIN_LENGTH } from '../shared/schemas.ts';

const portError = 'must be a whole number from 1 to 65535';

const publicUrlError = 'must be an http or https address with no path, for example http://192.168.1.20:3000';

function originOf(text: string) {
  const url = URL.parse(text);
  return url && /^https?:$/.test(url.protocol) && url.href === `${url.origin}/` ? url.origin : null;
}

const limitError = 'must be a whole number from 0 to 10000, and 0 means no limit';

const limit = (byDefault: number) =>
  z
    .string()
    .regex(/^(\d{1,4}|10000)$/, limitError)
    .default(String(byDefault))
    .transform((text) => Number(text) || Infinity);

const Env = z.object({
  STAFF_PIN: z
    .string('is required')
    .min(STAFF_PIN_LENGTH.min, `must be at least ${STAFF_PIN_LENGTH.min} characters`)
    .max(STAFF_PIN_LENGTH.max, `must be at most ${STAFF_PIN_LENGTH.max} characters`),
  STAFF_ACTIONS: z
    .enum(['on', 'off'], 'must be on or off')
    .default('on')
    .transform((text) => text === 'on'),
  PORT: z.coerce.number(portError).int(portError).min(1, portError).max(65_535, portError).default(3000),
  PUBLIC_URL: z
    .string()
    .default('')
    .refine((text) => text === '' || originOf(text) !== null, publicUrlError)
    .transform(originOf),
  CLIENT_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]*$/i, 'must be the name of one header, for example cf-connecting-ip')
    .default('')
    .transform((name) => name.toLowerCase() || null),
  CONNECTIONS_PER_IP: limit(40),
  ROOMS_PER_IP: limit(10),
  FAILED_JOINS_PER_IP: limit(30),
  IDLE_ROOM_MINUTES: limit(60),
  DATABASE_PATH: z.string().min(1, 'must not be empty').default('data/comms-check.db'),
  PAGES_DIR: z.string().min(1, 'must not be empty').default('dist'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = Env.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid settings. Fix them in .env or the environment:\n${problems.join('\n')}`);
}
