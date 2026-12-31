# Reliability

What happens when phones, networks and the server fail, and how it was checked. Everything here was done with tools. The same checks on real phones are in #41 and are **untested**.

## Setups

| Name | What |
|---|---|
| Lab | The built game on Windows, behind a local network that can go silent or slow. Playwright's Chromium as a Pixel 7, WebKit as an iPhone 13, and Firefox at the size of a Pixel 7 |
| Android | Chrome 109 on an Android 13 emulator |
| Docker | The production image on Docker Desktop, with Chromium |
| Tests | `npm test` and `npm run e2e`, which can be run again at any time |

WebKit is not Safari, and an emulator is not a phone.

## Results, 29 to 31 December 2026

| Case | What the player sees | Checked with | Result |
|---|---|---|---|
| Phone locked for 6 s and 25 s | The match, with the same clues | Android | Recovers |
| Phone refresh | The same seat and clues, in 0.2 s or less | Lab, Android, Tests | Recovers |
| 12 s in another app, a 10 s incoming call | The match, with the same clues | Android | Recovers |
| Wi-Fi off with mobile data on, and Wi-Fi on again | The match, with the same clues | Android | Recovers |
| No network for 10 to 12 s | "Reconnecting...", then the match with the same clues: after 1 s on Android, 2 to 5 s in the lab | Lab, Android, Tests | Recovers |
| Silent for more than about 16 s, with two or more others still playing | "Waiting for the next wave", then new clues | Lab, Tests | Recovers |
| The same, with only one other player | The match ends: "Cut short", and why | Lab, Tests | Explains |
| The same seat in a second tab | The first tab: "Opened somewhere else", with Play here | Lab, Tests | Explains |
| Screen refresh | The same room and match, in 0.2 s or less | Lab, Tests | Recovers |
| Screen kept awake | The page asks the browser to stay awake, and asks again after it was hidden. Tested with a stand-in for the browser's wake lock | Tests | Works |
| Screen without a network for 20 s | The same room, within 11 s | Lab | Recovers |
| Screen that really goes to sleep | Expected to be like the row above | None | **Untested** |
| Server stopped and started again, or replaced by a new container, in a match | "The game is restarting". Then the screen shows a new code, and phones say "Room not found", with a code field | Lab, Docker, Tests | Explains |
| Server killed in a match | "Reconnecting...", then the same | Lab, Docker | Explains |
| New version with other messages | "Refresh the page", with a button | Tests | Explains |
| Two of four players drop at once | The other two get all buttons and clues. Both come back at the next wave | Lab, Tests | Recovers |
| Nothing happens in an open room for 60 minutes (`IDLE_ROOM_MINUTES`) | Screen: "This room has closed", with Open a new room. Phones: "Room not found", with a code field | Lab, Tests | Explains |
| Too many connections or rooms from one network address | "Too many games here", with Try again | Lab, Tests | Explains |
| Everyone drops, or fewer than two players are left | "Cut short", why, and how to play again. The room stays | Lab, Tests | Explains |
| A tap for a wave that is over | "Too late", at no cost | Tests | Explains |
| A tap while "Reconnecting..." shows | The buttons do nothing, and nothing is sent later | Lab, Tests | Explains |
| A tap that gets no answer within 5 s, before the loss is noticed | "Not connected". The server may still have received it; a tap for a wave that is over costs nothing | Lab | Explains |
| Round trip of 1 s and 2 s | The game, slower. No false warnings | Lab | Works |
| WebSocket blocked | The game. Joining takes about 2 s longer, or 12 s if the network lets it start and then drops it | Lab, Tests | Works |
| The page's script does not arrive | "Loading the game. If nothing happens, refresh the page." | Lab, Tests | Explains |
| A built file disappears while the server runs, as in a rebuild | That request fails; matches go on. The server needs a restart to serve the new build | Tests | Works |
| Ten matches in a row on one server | The same room, no page errors, no timers left behind | Lab, Tests | Works |
| 320x568 screen on a processor slowed 6 times | The normal game. A refresh takes 0.3 s | Lab, Chromium only | Works |

## Limits

- A match does not survive a server restart: rooms are in memory.
- Render cuts connections before the server can say that it restarts, so there a deployment looks like the killed server above.
- `npm run dev:server` is killed by Node's watch mode, so Ctrl+C may show "Reconnecting..." instead of "The game is restarting". `npm start` always says the second.
- With a round trip of about 4 s the game cannot be played. The phone says that it cannot reach the game or is reconnecting.
- A page refreshed without a network shows the browser's own error page.
- Phones at the booth use plain `http`, where a page cannot keep the phone awake. A locked phone comes back when it is unlocked.

## Untested

Real Android phones, iPhone Safari, an older phone and real mobile networks (#41), a display that really goes to sleep, and a deployment on Render during a match.
