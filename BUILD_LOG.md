# Build log

## 2026-12-17 - T05 reconnection and correctness fixes

Tool: Claude (Claude Code).

Asked for: the engine and server bugs from the T05 review: a returning player left with no buttons, solo hand-off to the computer seats, slow drop detection, a silent replaced tab, one exception stopping every room, answers and names missing from the debrief, and an undefined screen recovery reply.

Got: `engine.ts` has `rejoin`: a handed-off player who comes back is shown as waiting (`rejoining: true`) and is dealt one button and clues at the next wave, never mid-wave. `handOff` ends the match when no remaining player holds a button, so a solo human who drops no longer hands the buttons to the computer seats. Closed wave results carry `answer`; the match keeps a seat-id to callsign map, sent as `callsigns`. Socket.IO ping is 4 s + 4 s (was 25 s + 20 s). The older tab gets a `replaced` event before it is disconnected. The game loop guards each room (a failing room is removed, its screens leave its channel, and a phone or screen still holding it is ignored, also if a new room reuses its code) and `createPublisher` guards each publish. A screen whose room is gone gets `NOT_FOUND` and can create a new room on the same connection (`session.created` now holds the room).

What was wrong: counting a waiting returner toward the two-player minimum looked more forgiving but crashed the clue hand-off when the only active player was jammed, so the existing rule stays (a known limit: 3 players, one drops and returns, another drops before the next wave, the match ends). Two defects beyond the ticket text were inside its scope: a throwing `publish` called from `queueMicrotask` would end the process, and a screen could not create a new room on the connection that made the old one. A room that throws in the loop is removed, because it would fail every 100 ms. Not fixed, on purpose: publish only on change and per-room timers (T06), solo bots (T13), pause (T15), per-IP limits (T21), and the client handling of `replaced`, `rejoining` and `NOT_FOUND` (T08).

How I checked it: `lint` (0 errors, 60 warnings, was 59), `typecheck`, `test` (53 passing: the 35 existing plus 18 new, two existing tests updated) and `build` passed on Windows. Each new test was run first and failed on the old code, except the bad-message and server-restart tests, which already passed. A client that stops answering pings was noticed in 45.0 s before and 8.0 s after. A live match with a screen and three phones sent 36 payloads; none carried the running wave's answer, and the 56 closed-wave answers matched the engine's record. A 26-request Bruno CLI collection (Socket.IO over HTTP long-polling, kept outside the repository) passed against a running server and failed four checks (ping values, `replaced`, `callsigns`, `rejoining`) against the old one. With the real clock over WebSockets, a phone that locked for 3 s kept its buttons, and a silent phone was noticed after 7.7 s, handed off after 15.7 s, came back waiting and was dealt one button at the next wave. In Chromium the handshake values, `NOT_FOUND` then a new room, `replaced` before the old tab closed, and a payload with no running answer all worked, with no console errors and no overflow at 390 and 1280 px. A clean `npm ci` copy passed every CI step. Not checked: real phones, other browsers, Bruno's desktop WebSocket request type, and the T08 client behaviour.

## 2026-12-17 - T04 typed message contract and server modules

Tool: Claude (Claude Code).

Asked for: a typed message contract shared by the server and the browser, and the room server split into modules.

Got: `src/shared/` now has the game words (`game.ts`), the contract (`protocol.ts`: events, acknowledgements, reason codes, `ScreenState`, `PlayerState`, protocol version) and the zod input schemas (`schemas.ts`). The server is split into `config.ts`, `rooms.ts`, `handlers/`, `loop.ts`, `security.ts` and `http.ts`; `server.ts` only wires them. Room codes are upper-cased in the schemas, so every handler accepts lower case. Settings are checked with zod at startup. A socket that sends a different protocol version is refused with `PROTOCOL_MISMATCH`. `engine.ts` keeps its rules unchanged: the game words and clue types moved to `game.ts` and are re-exported, so the existing tests are untouched, and the two view functions now declare their return types.

What was wrong: my first layout kept the schemas in `protocol.ts`; importing one constant from it added about 84 kB (24 kB gzip) of zod to the phone bundle, so the schemas moved to `schemas.ts`. A `STAFF_PIN` over 64 characters (found in the T03 review) is now refused at startup. Socket.IO's types cannot check a listener under a generic event name, so one `as never` cast remains. Not fixed, on purpose: the lint warnings in `engine.ts` and the old tests (59 left, was 60), per-IP limits (T21), and reconnection and hand-off bugs (T05). A connection with no version is still accepted so the existing tests stay unchanged; the T08 client must send one.

How I checked it: `lint` (0 errors), `typecheck`, `test` (35 passing: the 19 existing, unchanged, plus 16 new) and `build` passed on Windows. A temporary client import of `src/shared/protocol.ts` built to 219.09 kB against 219.07 kB without it, with no zod or engine code in the bundle; the import was then reverted. `npm start` with a missing, short, long or bad setting printed the problems and exited with code 1. A 24-request Bruno CLI collection (Socket.IO over HTTP long-polling, kept outside the repository) passed against a running server: handshake, version refusal, acknowledgements, lower-case room codes on watch, start and reset, the PIN throttle and a foreign Origin refused with 403. In Chromium, WebSockets through the Vite proxy worked, a stale version was refused, a direct cross-origin WebSocket was refused, and the page showed no console errors or horizontal overflow from 180 to 3840 px. A live match with a screen and two phones leaked no answer or seed. In a scratch copy of the same code, typecheck was shown to fail when an event payload, a reason code or a public field was changed on purpose. Not checked: a fresh clone, CI before the pull request, other browsers, real phones, and Bruno's desktop WebSocket request type.

## 2026-12-09 - T03 import the engine and server, game spec, CI

Tool: Claude (Claude Code). WebStorm was opened on the repository on 2026-12-08; TypeScript 7 support in it is not confirmed.

Asked for: import the reference engine and server, write the game spec, add CI.

Got: server code and tests imported with path-only changes, a lint override for two rules on three imported files, a `ws` override under `engine.io-client`, a CI workflow, `docs/GAME_SPEC.md`, README run instructions and AI disclosure. `.idea/` is now ignored. Claude drafted the reference code on 26 November 2026.

What was wrong: `npm run lint` reported 5 errors on the imported code (style rules, not bugs), so they are switched off for those files only; 60 warnings remain for T04. `npm install` did not apply the `ws` override until one stale lockfile entry was removed. The server cannot start without `dist/`. Other findings are left for later tickets so this one stays behaviour-neutral. CodeRabbit then found four defects in the imported server, and I reproduced all four: a `STAFF_PIN` over 64 characters starts the server but cannot reset (T04); one client can fill all 50 rooms (T21); a phone that returns after hand-off has no buttons or clues (T05); a wrong PIN from any socket blocks staff for a second (T21). None were fixed here. The README now states the 10 to 64 character PIN range.

How I checked it: `lint`, `typecheck`, `test` (19 passing: the 17 imported plus 2 scaffold), `build` and `npm audit --audit-level=high` passed on Windows and, from a clean copy, in a `node:26-slim` container. The imported server files are byte-identical to the reference and each test file differs by one import line. In Chromium, the built page on port 3000 and the dev servers on port 5173 showed no console errors and no overflow from 180 to 3840 px wide, and a three-tab match worked on both. The workflow passed on GitHub for the pull request (19 tests, 0 vulnerabilities), and `main-branch-protection` is active with `ci` required. Not checked: a fresh clone of the commit, other browsers, real phones.

## 2026-12-08 - T02 repository scaffold (WebStorm and licence checks still open)

Tool: Claude (Claude Code). WebStorm has not been used for this work yet.

Asked for: scaffold the repository, tooling and working agreements.

Got: package with pinned dependencies and lockfile, strict TypeScript configs, Vite, Biome and Playwright configs, a placeholder client page, two scaffold tests, ignore and line-ending rules, `.env.example`, `LICENSE`, `CLAUDE.md` and a README stub.

What was wrong: the first draft of the environment test would have failed as soon as a later ticket added a setting, and the version test passed with no dependencies; both were fixed. A redundant `dom.iterable` entry was removed. `dev:server` and `start` fail until the server code arrives in T03. `npm audit` reports 3 high findings, left for T03. Lint will report 5 errors on the reference code when T03 imports it.

How I checked it: `typecheck`, `lint`, `test`, `build` and `e2e` passed on Windows. A clean copy of the files passed `npm ci` and those checks on Windows (except `e2e`) and in a Linux container. The dev server and built page were checked in Chromium, Chrome, Edge, Firefox and WebKit at several viewport sizes. Not checked: a fresh clone of a commit, WebStorm with TypeScript 7, GitHub licence detection and real phones.

## 2026-12-03 - T01 official rules and paper-test dry run (ticket still open)

Tool: Claude (Claude Code); CodeRabbit reviewed the pull request

Asked for: record the official rules, check them against the tickets, simulate the paper test and edit the conflicting tickets.

Got: `docs/RULES.md` filled in, issues #2, #3, #7, #11 and #27 edited, AGPL-3.0 recorded as the licence for T02, a simulated dry run in `docs/PLAYTESTS.md`, and clearer card wording and pass criteria.

What was wrong: CodeRabbit found that players were not told to ignore fake signals and that the one-minute criterion and its result field did not match. The rules also showed that some tickets need changes, including unlisted video being allowed in T27. A drafted T27 video line would have dropped the list of video content; it was kept before applying. The one-minute criterion now requires a correct placement, as the review suggested. A walkthrough of the decks showed the "players talked" criterion would fail a team that played perfectly; it was changed before any test. A second review found that the script did not tell players how waves change, that assumed word counts read as a minimum, and that the licence and video rules were worded more strongly than the official text. All were fixed, along with the same overstatement for the Riot policies.

How I checked it: quotes were taken from the rules text supplied by the owner; Claude did not open the page. Each edited issue was read back and compared with the intended text. The dry run used the reference engine with assumed speaking and thinking times. No person has played the paper test. The owner then moved it to T12, and issues #1 and #12 were edited.

## 2026-12-02 - T01 hackathon gates (documents only, ticket still open)

Tool: Claude (Claude Code)

Asked for: an implementation guide for T01, then the repository changes for it.

Got: `docs/RULES.md` ready to fill in, and `docs/PLAYTESTS.md` with paper-test card decks for 2-4 players generated from the reference engine.

What was wrong: automated fetches of a JetBrains announcement and a press release were refused, and Devpost was not requested, so no official rule is recorded. A later review found an eligibility statement in `docs/RULES.md` without an official source, and inaccurate ticket references in its conflict check; both were fixed.

How I checked it: Claude compared the decks with the reference engine's output and solved every wave from the card text alone. The rules have not been read, the paper test has not been run, and `lint`, `typecheck`, `test` and `build` do not exist until T02.
