import { z } from 'zod';
import { STAFF_PIN_LENGTH } from '../shared/schemas.ts';

const portError = 'must be a whole number from 1 to 65535';

const Env = z.object({
  STAFF_PIN: z
    .string('is required')
    .min(STAFF_PIN_LENGTH.min, `must be at least ${STAFF_PIN_LENGTH.min} characters`)
    .max(STAFF_PIN_LENGTH.max, `must be at most ${STAFF_PIN_LENGTH.max} characters`),
  PORT: z.coerce.number(portError).int(portError).min(1, portError).max(65_535, portError).default(3000),
  PAGES_DIR: z.string().min(1, 'must not be empty').default('dist'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = Env.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid settings. Fix them in .env or the environment:\n${problems.join('\n')}`);
}
