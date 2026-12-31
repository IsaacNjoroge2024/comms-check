# Game specification

## Flow

Lobby > practice wave > 75 s match > debrief > next team. 2-5 players, plus a solo mode. Team play needs speaking and hearing; solo needs neither, because its clues are written.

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
| Dropped player | A silent phone is noticed within 8 s (ping 4 s + timeout 4 s), then after 8 s more its clues and buttons move to others |
| Returning player | Dealt back in at the next wave with one button; until then the server marks it as waiting |
| Fewer than 2 players | Match ends |
| Solo human drops | Match ends; the computer seats never take the buttons |

Match, wave, shields, lockout and the first fake-signal and jam waves are in `CONFIG` in `src/server/engine.ts`. The score values and the 3-player minimum for jamming are elsewhere in that file. The 8 s drop delay is in `src/server/loop.ts`; the ping settings are in `src/server/http.ts`.

Also true of the current code:

- A new wave clears the lockout.
- With five players, one player has no clue in waves 1 and 2.

## Debrief

Outcome per wave, time taken, wrong zone / wrong counter / both / decoy hit, and the correct answer of each closed wave. It shows wrong picks, not why they happened. The server cannot hear or time speech. The match keeps every callsign, so names stay correct after a player is handed off or leaves.

- The screen shows a headline, the score, waves solved, one row per wave and Next team. Each phone shows the same waves, plus its own right and wrong picks. A solo phone has Play again.
- The headline depends only on the recorded outcomes and wrong picks: everyone left, nothing solved, shields lost, clean until the clock, or held out until the clock.
- A match has at most three wrong picks, because each costs a shield. Up to 14 waves, the screen gives every wave its full row. In a longer match a solved wave takes one line: a check, the answer and the time, plus any wrong picks. That holds 28 waves with three wrong picks; a longer list scrolls.

## Crowd screen

The lobby has the QR code, room code, join link, callsigns and Start; the screen that created the room can start, with no PIN. A match shows score, shields, clock, wave number and the last wave's result. The end shows the debrief and Next team. **Never the live answer**: `answer` appears only on a closed wave result, and no effect on the map points at one zone. The map stays for 1.5 s after the last wave; phones show the debrief at once.

## Sound and vibration

- The crowd screen carries the sound: wave, hit, miss, shield lost, the last 5 seconds, win and lose. Every sound is shorter than a second, so players can talk.
- Nothing plays before the first click, which is normally Start. A switch on the screen mutes it, and the browser remembers that.
- Team phones make no sound. A solo player can turn sound on; it is off at first.
- Phones that can vibrate do so for the same events except the countdown, and can turn it off. It is only an extra: iPhones do not support it.
- The game never says anything by sound or vibration alone.

## Recovery

- A phone opened in a second tab takes the seat; the first tab receives `replaced` and is disconnected.
- A phone whose seat is gone (it was offline for Next team, or away from the lobby for 30 s) gets `SEAT_GONE` and no seat. It joins again without its token only when the player asks.
- A screen whose room is gone (server restart, removed room) gets `NOT_FOUND` from `room:watch`, `match:start` or `room:next`, and should call `room:create`. A wrong token gets the same reply, but then `room:create` on the same connection answers `ALREADY_CREATED` while its own room still exists.
- A room that closes because nothing happened sends `expired` and ends its connections. The screen then waits for a click before it opens a new room, so a forgotten page does not hold one.
- A client above the connection limit of its address is refused with `LIMIT_REACHED`, and tries again only when the player asks. One that was connected before keeps trying by itself, because the server may still count its lost connection for a few seconds.
- A server that is stopped cleanly sends `restarting` first, so phones and screens can say why the game went away. If it is killed, or the host cuts the connections first, they only show that the connection was lost. Its rooms are lost either way.
- A room that throws in the game loop is logged and removed, and its screens leave its channel; other rooms keep running.
- A phone or screen that loses its connection keeps trying, for at most 5 s a try. It uses WebSocket, and polling on every third failed try for networks that block WebSocket.
- The crowd screen and a seated phone ask the browser to stay awake. Browsers allow that only over HTTPS or on `localhost`.
- What was tested, and the limits: [RELIABILITY.md](RELIABILITY.md).

## Solo

One phone, no login, no shared screen. The human owns all buttons; two bots, Radar and Relay, post their clues as text 1.5-3 s into each wave.

- `match:solo` opens a private room and starts the match. Nobody else can join it. Sent again from the same phone after the match, it deals a new one in the same room.
- A single phone is self-sufficient: it shows the match clock, wave, shields, score, wave time, its own clues, the team chat, every button and the result.
- A bot only says clues it was dealt. A jammed bot says nothing. When the human is jammed, the bots still talk.
- What a bot has not said yet is dropped when the wave or the match ends. Posts have no timers of their own: they use the room's one timer, so none outlives the room.
- If the human drops, the match ends 8 s after the phone is noticed gone. The bots never take the buttons. The room is removed after 30 s away.
- At the public address, a phone-sized window gets the phone page with "Play solo"; a larger one gets the crowd screen, with the same link.

## Practice

One untimed wave with a one-line hint per clue. It is optional: the screen offers Practice next to Start.

- It is kept apart from the match (`room.practice`, not `room.match`), with its own messages. It has no score, shields, clock or results, so nothing can carry over or be saved. It is always a plain first wave: no fake signal, no jam. Each practice has its own id, so a late tap or Skip cannot reach the next one.
- A wrong try says who tried and what was wrong: the zone, the counter or both. There is no penalty and no lockout.
- Any player can skip. Everyone goes back to the lobby.
- Start works at any time during practice while two players are online, and deals a new puzzle and new buttons.
- A silent phone is noticed within 8 s, as in a match. After 8 s more that player leaves the practice, and their clues and buttons move to the others. With fewer than two left, everyone goes back to the lobby. A player who joins late or comes back after that waits in the lobby and plays in the match.

## Pause and staff

Staff open `/staff` and enter the staff PIN. They see every room and can pause, resume or reset it.

- Only a running match can be paused, solo matches too. During a pause nothing happens: no wave ends, nobody is dropped, bots stay silent and taps get `PAUSED` at no cost.
- Resuming moves every time on by the length of the pause, so all remaining times are what they were. What the bots already said stays.
- A phone that was away before the pause keeps the rest of its 8 s. One that left during the pause gets the full 8 s from the moment play goes on. A phone can come back during a pause.
- Reset stops a match or practice, paused or not, with no result, and frees the seats of phones that are away.
- A paused room that everyone left is removed after 10 minutes, like any other. One that is still open somewhere closes after 60 minutes in which nothing happens (`IDLE_ROOM_MINUTES`), and its screen says so.
- `staff:rooms`, `staff:pause` and `staff:reset` check the PIN before anything else, so without it nobody learns which rooms exist. The list holds no token, clue or answer.
- A wrong PIN makes that network address wait for one second. Other devices are not affected.
- `STAFF_ACTIONS=off` turns all three off (`STAFF_OFF`), even with the right PIN. The public demo uses it.
- The page keeps the PIN in memory only, so refreshing asks for it again. Over plain `http`, as on a local network, the PIN is sent unencrypted.

## Leaderboard

Separate tables for 2, 3, 4, 5 players and solo. Each team gets a fresh random puzzle.

- A finished match is saved once, with a generated team name such as "Swift Otters". Nobody types a name, and callsigns are not saved.
- Practice, a running match that staff reset and a match that everyone left are never saved.
- The team size is the number of players at the start. A solo match counts as one player.
- The lobby shows the best score of each table, and a new best reaches lobbies that are already open. The debrief, on the screen and on phones, shows the top five of the team's own table. A team below that takes the fifth row, with its real place.
- For equal scores the earlier result is ahead. A score of 0 is saved, but it is never listed as a best score.
- Results are in one SQLite file, `DATABASE_PATH`. If it cannot be used, the server logs it and the game goes on without a leaderboard.

## Originality

Credit Spaceteam. Original names, art, audio and presentation only. Follow [Riot Games' developer policies](https://developer.riotgames.com/policies/general). Do not use Cloud9, JetBrains or Riot logos: the official rules grant no such use.
