# Game specification

## Flow

Lobby > practice wave > 75 s match > debrief > next team. 2-5 players, plus a solo mode.

## Words

- Zones: BRIDGE, TOWER, MARKET, CAVE
- Signals: CIRCLE, TRIANGLE, BOX, STAR
- Counters: WALL, NET, FLARE, DRONE

## Clues

WHERE (zone), WHAT (shape), RULE (shape to counter, split in two for 4-5 players), FILTER (which shape is fake).

## Buttons

Buttons are fixed for the match. All four counters are owned and everyone has at least one. With five players, two share a counter. A player picks a counter, then taps a zone.

## Rules

Values are tuned by playtest.

| Rule | Value |
|---|---|
| Match | 75 s |
| Longest wave | 22 s; the next starts at once after a solve |
| Shields | 3 shared; lose one on a wrong deploy or an expired wave |
| Lockout after a wrong deploy | 2 s |
| Fake signal | From wave 3 |
| Jammed phone | From wave 5, 3+ players; it keeps its buttons |
| Score | 1000 per solve + up to 550 speed bonus |
| Dropped player | After 8 s, clues and buttons move to others |
| Fewer than 2 players | Match ends |

Match, wave, shields, lockout and the first fake-signal and jam waves are in `CONFIG` in `src/server/engine.ts`. The score values and the 3-player minimum for jamming are elsewhere in that file. The 8 s drop delay is in `src/server/server.ts`.

Also true of the current code:

- A new wave clears the lockout.
- With five players, one player has no clue in waves 1 and 2.

## Debrief

Outcome per wave, time taken, wrong zone / wrong counter / both / decoy hit. It shows wrong picks, not why they happened. The server cannot hear or time speech.

## Crowd screen

Score, shields, clock and wave results. **Never the live answer.**

## Solo

The human owns all buttons; two bots post their clues as text after 1.5-3 s.

## Practice

One untimed, unscored wave with a one-line hint per clue and a Skip button.

## Leaderboard

Separate tables for 2, 3, 4, 5 players and solo. Each team gets a fresh random puzzle.

## Originality

Credit Spaceteam. Original names, art, audio and presentation only. Follow [Riot Games' developer policies](https://developer.riotgames.com/policies/general). Do not use Cloud9, JetBrains or Riot logos: the official rules grant no such use.

## Not built yet

Game screens, practice wave, solo bots, pause and the staff console, and the leaderboard.
