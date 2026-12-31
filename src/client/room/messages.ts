import type { Fragment, Miss, PracticeMiss } from '../../shared/game.ts';
import type { PlayerMatch, PublicMatch, PublicPractice, Reason } from '../../shared/protocol.ts';

export const HOW_TO_PLAY = ['Read your clues aloud', 'Never show your phone', 'Pick a counter, tap a zone'];

export const NEEDS_VOICE = 'You need to speak and hear your team.';

export const HOW_TO_SOLO = [
  'Read your clue and the team chat',
  'Match the shape to its counter',
  'Pick that counter, tap the zone',
];

export function sayClue(clue: Fragment): string[] {
  switch (clue.kind) {
    case 'WHERE':
      return clue.signals.map(({ id, zone }) => `${id} is at the ${zone}.`);
    case 'WHAT':
      return clue.signals.map(({ id, shape }) => `${id} is a ${shape}.`);
    case 'RULE':
      return clue.rows.map(({ shape, counter }) => `${shape} needs ${counter}.`);
    case 'FILTER':
      return [`${clue.fakeShape} is fake.`, 'Ignore it.'];
  }
}

export function wavesSolved({ debrief }: Pick<PublicMatch, 'debrief'>) {
  const waves = debrief ?? [];
  const solved = waves.filter(({ outcome }) => outcome === 'SOLVED').length;
  return `${solved} of ${waves.length} ${waves.length === 1 ? 'wave' : 'waves'} solved`;
}

export const tableName = (teamSize: number) => (teamSize === 1 ? 'SOLO' : `TEAM OF ${teamSize}`);

export const MISS_WORDS: Record<Miss, string> = {
  WRONG_ZONE: 'wrong zone',
  WRONG_COUNTER: 'wrong counter',
  BOTH_WRONG: 'both wrong',
  HIT_DECOY: 'hit the decoy',
};

export const wasCutShort = ({ debrief }: Pick<PublicMatch, 'debrief'>) => debrief?.at(-1)?.outcome === 'ABANDONED';

export const CUT_SHORT = 'Fewer than two players were still playing.';

export function headline({ debrief }: Pick<PublicMatch, 'debrief'>) {
  const waves = debrief ?? [];
  const last = waves.at(-1)?.outcome;
  if (wasCutShort({ debrief })) return 'Cut short. Come back soon!';
  if (!waves.some(({ outcome }) => outcome === 'SOLVED')) return 'Tough match. Go again!';
  if (last !== 'TIME_UP') return 'Good fight. Go again!';
  const clean = waves.every(({ outcome, misses }) => outcome !== 'EXPIRED' && misses.length === 0);
  return clean ? 'Flawless run!' : 'You held out to the end!';
}

export function yourPicks({ debrief, you }: Pick<PlayerMatch, 'debrief' | 'you'>) {
  const waves = debrief ?? [];
  const right = waves.filter(({ solvedBy }) => solvedBy === you).length;
  const wrong = waves.flatMap(({ misses }) => misses).filter(({ by }) => by === you).length;
  return right + wrong > 0 ? `Your picks: ${right} right, ${wrong} wrong.` : 'No picks from this phone.';
}

const MISS_TIPS: Record<PracticeMiss, string> = {
  WRONG_ZONE: 'Right counter, wrong zone. Who has WHERE?',
  WRONG_COUNTER: 'Right zone, wrong counter. Check WHAT and RULE.',
  BOTH_WRONG: 'Wrong counter and wrong zone. Say every clue first.',
};

export function practiceTip({ lastMiss, callsigns }: PublicPractice) {
  if (!lastMiss) return 'Say your clues. Then pick a counter and tap a zone.';
  return `${callsigns[lastMiss.by]}: ${MISS_TIPS[lastMiss.kind]}`;
}

interface Message {
  title: string;
  line: string;
}

// `reason` is `never` here, so a new code fails the typecheck until it has a message.
const unknown = (_reason: never): Message => ({
  title: 'Something went wrong',
  line: 'Refresh the page and try again.',
});

export function explain(reason: Reason | 'OFFLINE'): Message {
  switch (reason) {
    case 'OFFLINE':
      return { title: 'Not connected', line: 'Wait for the connection to come back, then try again.' };
    case 'SLOW_DOWN':
      return { title: 'Too fast', line: 'Wait a second, then tap again.' };
    case 'BAD_MESSAGE':
      return { title: 'That did not work', line: 'Refresh the page and try again.' };
    case 'SERVER_ERROR':
      return { title: 'The game hit a problem', line: 'Try again. If it keeps happening, ask staff.' };
    case 'ALREADY_CREATED':
      return { title: 'This screen has a room', line: 'Refresh the page to show it.' };
    case 'SERVER_FULL':
      return { title: 'All rooms are in use', line: 'Wait for a game to finish, then try again.' };
    case 'LIMIT_REACHED':
      return {
        title: 'Too many games here',
        line: 'Close other pages of this game on your network. If that does not help, try again in 10 minutes.',
      };
    case 'NOT_FOUND':
      return { title: 'Room not found', line: 'Scan the code on the screen again, or type it here.' };
    case 'ALREADY_JOINED':
      return { title: 'You are already in', line: 'Refresh the page to see your seat.' };
    case 'MATCH_IN_PROGRESS':
      return { title: 'Match in progress', line: 'Wait for this match to end, then try again.' };
    case 'WAIT_FOR_NEXT_TEAM':
      return { title: 'Almost your turn', line: 'Wait until the screen shows the lobby, then try again.' };
    case 'SEAT_GONE':
      return {
        title: 'Your seat is gone',
        line: 'The next team is up, or you were away too long. Try again for a new seat.',
      };
    case 'ROOM_FULL':
      return { title: 'This room is full', line: 'All seats are taken. Ask staff which room is next.' };
    case 'NO_MATCH':
      return { title: 'No match running', line: 'Wait for the host to press Start.' };
    case 'OVER':
      return { title: 'The match is over', line: 'That tap came too late to count.' };
    case 'PAUSED':
      return { title: 'The game is paused', line: 'Wait until it goes on, then pick again.' };
    case 'STALE_WAVE':
      return { title: 'Too late', line: 'That wave is over. Read your new clues.' };
    case 'LOCKED':
      return { title: 'Locked out', line: 'Wait for the lock to clear, then pick again.' };
    case 'NOT_YOUR_COUNTER':
      return { title: 'Not your button', line: 'Pick one of the counters on your phone.' };
    case 'ALREADY_RUNNING':
      return { title: 'Match already running', line: 'Finish this match first.' };
    case 'NEED_TWO_PLAYERS':
      return { title: 'Two players needed', line: 'Ask one more person to join, then press Start.' };
    case 'TRY_LATER':
      return { title: 'Too many tries', line: 'Wait a moment, then try again.' };
    case 'BAD_PIN':
      return { title: 'Wrong PIN', line: 'Check the PIN and enter it again.' };
    case 'STAFF_OFF':
      return { title: 'Staff actions are off', line: 'They are turned off on this server.' };
    default:
      return unknown(reason);
  }
}
