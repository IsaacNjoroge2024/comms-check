# Design system

The visual design for Comms Check: tokens, fonts, icons, components, motion and the screens for every state. It is for the authors of T08 to T15, so tables beat prose.

- Style gallery (development only): `npm run dev:client`, then open `http://localhost:5173/gallery.html`. It is a second HTML entry that the production build does not include; the production server answers `/gallery.html` with 404.
- Tokens: `src/client/styles/`. Components: `src/client/components/`. Icons: `src/client/icons/`. Licences: [CREDITS.md](CREDITS.md).
- Test: `tests/design.test.ts` re-checks the contrast numbers, local-only assets, reduced-motion wiring and icon coverage.

## 1. Principles

1. **Shape + word + colour.** A signal is never told by colour alone. Circle and star look the same to a deuteranope (section 3), so every signal shows its shape and its word.
2. **Talk first, read second.** A clue card leads with the word and shape so a player can say it aloud at a glance. Copy is one short line. If a player needs a paragraph, the design needs work.
3. **Calm when losing.** Errors say what happened and what to do next. No blame, no flashing.
4. **The screen never shows a live answer.** See section 8.

## 2. Surfaces and breakpoints

There are no width breakpoints. The game has two surfaces and everything is in `rem`, so each surface scales by changing the root size. `src/client/main.tsx` sets `document.documentElement.dataset.surface` to `phone`, `screen` or `staff`; `base.css` has one rule per value.

| Surface | Route | Root font size | Behaviour |
|---|---|---|---|
| Phone | `/play` | 16px (browser default; user zoom and large text are respected) | Mobile first. One column up to `28rem` (`.cc-phone`), centred above that. Portrait only |
| Screen | `/` | `min(100vw / 120, 100vh / 67.5)` | A 16:9 stage of `120rem x 67.5rem` (`.cc-stage`): 1920x1080 gives 16px, 1280x720 gives 10.67px, 3840x2160 gives 32px. Letterboxed on other ratios. A window up to 40rem wide, or up to 30rem high on a device whose primary pointer is coarse (touch), gets the phone page instead |
| Staff | `/staff` | 16px | Plain centred column up to `40rem` |

Media queries (literals, because custom properties cannot be used in them):

| Query | Effect |
|---|---|
| `(max-height: 40rem)` | Compact phone density: `--target-play` drops from 3.5rem to 3.25rem (52px) and clue cards use smaller type, so the longest clue set fits 360x640 with no scrolling |
| `(max-width: 19rem)` | Very narrow phone (200% browser zoom or large system text): the clue label stacks above its rows; the play screen puts counters in two columns and zones in one; panel titles are smaller, so "WAITING" does not break |
| `(orientation: landscape) and (max-height: 30rem)` | A phone on its side: in practice and a match the clues sit beside the buttons, not above them |
| `(forced-colors: active)` | High-contrast mode: icons take the text colour, the chosen counter is filled, and the clock label stays clear of the digits |
| `(prefers-reduced-motion: no-preference)` | Wraps every keyframe animation |
| `(prefers-reduced-motion: reduce)` | Sets the three motion duration tokens to `0ms` |
| `(hover: hover)` | Hover styles only, so nothing is hover-only |

## 3. Colour

Sampled from the project thumbnail (`comms-check-thumbnail.png`). The thumbnail draws a plus and a diamond; the game's signals are circle, triangle, box and star, so only its colours are used. T27 fixes the thumbnail itself.

| Token | Value | Use |
|---|---|---|
| `--color-bg` / `--color-bg-glow` | `#060b19` / `#0e203e` | Page background (gradient plus a faint cyan grid) |
| `--color-surface`, `--color-raised`, `--color-overlay` | `#0a1226`, `#101c38`, `#162548` | Cards; buttons and tiles; modal and toast |
| `--color-band` | `#112d45` | HUD and footer bands on the screen |
| `--color-text`, `-muted`, `-subtle` | `#f4f8ff`, `#a9b8d6`, `#8fa1c4` | Body, secondary, hints and disabled labels |
| `--color-primary` | `#3fc8ff` | Primary actions, selection, CIRCLE |
| `--color-accent` | `#ffd23f` | Highlight, TRIANGLE, the closed-wave answer ring |
| `--color-threat` | `#ff4d6d` | Shield lost, errors, low clock |
| `--color-success` | `#7cff6b` | Hit, solved, BOX |
| `--color-violet` | `#c79bff` | STAR |
| `--color-warning` | `#ff9f43` | Lockout, jam, pause, reconnecting |
| `--color-border` | `#2b4a7d` | **Decoration only** (2.2:1) |
| `--color-border-strong` | `#5f86c9` | Every control boundary (3.87:1 or better) |
| `--color-primary-tint`, `-threat-tint`, `-warning-tint` | `#0b2a40`, `#2a1020`, `#2b1c0b` | State backgrounds |
| `--color-on-fill` | `#060b19` | Text on any filled colour |
| `--color-focus` | `#f4f8ff` | Focus ring |

Signals: `--signal-circle` = primary, `--signal-triangle` = accent, `--signal-box` = success, `--signal-star` = violet.

### Contrast (WCAG relative luminance, computed by `tests/design.test.ts` and shown live in the gallery)

| Foreground | bg | surface | raised | overlay | band | glow |
|---|---|---|---|---|---|---|
| text | 18.43 | 17.49 | 15.83 | 14.16 | 13.28 | 15.23 |
| text-muted | 9.83 | 9.33 | 8.44 | 7.55 | 7.08 | 8.12 |
| text-subtle | 7.54 | 7.15 | 6.48 | 5.79 | 5.43 | 6.23 |
| primary | 10.21 | 9.68 | 8.77 | 7.84 | 7.35 | 8.43 |
| accent | 13.60 | 12.90 | 11.68 | 10.44 | 9.79 | 11.23 |
| success | 15.31 | 14.52 | 13.15 | 11.76 | 11.02 | 12.65 |
| violet | 8.94 | 8.48 | 7.68 | 6.87 | 6.44 | 7.38 |
| warning | 9.62 | 9.13 | 8.27 | 7.39 | 6.93 | 7.95 |
| **threat** | 6.11 | 5.80 | 5.25 | 4.69 | **4.40** | 5.05 |
| border-strong (non-text, needs 3) | 5.37 | 5.09 | 4.61 | 4.12 | 3.87 | 4.43 |

Rules:

1. **Threat red text never sits on `--color-band`** (4.40, under 4.5). On the band use `--color-text` with a threat icon and a word.
2. **Text on a filled colour is dark** (`--color-on-fill`): 10.21 on primary, 13.60 on accent, 15.31 on success, 8.94 on violet, 9.62 on warning, 6.11 on threat. White on threat is only 3.21.
3. **`--color-border` is decoration.** Any control that relies on its edge uses `--color-border-strong`.
4. **Disabled is never contrast alone.** Disabled controls use `--color-text-subtle` (6.48 on raised), a diagonal hatch and, for a lockout, a lock icon and the word LOCKED.

Colour-blind simulation (Machado 2009 matrices; a perceptual distance under about 20 is easy to confuse):

| Pair | Normal | Deuteranopia | Protanopia |
|---|---|---|---|
| circle / star | 55 | **2** | 16 |
| triangle / box | 67 | **19** | **13** |
| the other four pairs | 67 to 144 | 96 to 116 | 102 to 125 |

This is why shape and word are mandatory. T20 looked at the phone's and the screen's main states with Chromium's vision simulation, in full greyscale and for deuteranopia: every state can still be told by its shape, icon or word.

## 4. Typography

| Role | Family | Weight | Use |
|---|---|---|---|
| Display | Barlow Condensed | 700 (600 loaded for secondary headings) | Clock, score, room code, headlines, signal words, buttons |
| Body | Barlow | 400, 600 | Sentences, hints, toast and modal text |

Self-hosted woff2 (about 90 KB for four files, served `immutable`), `font-display: swap`. Fallbacks are system fonts only: display `'Arial Narrow', 'Roboto Condensed', sans-serif`; body `system-ui, sans-serif`. Digits use `tabular-nums` and a `min-width` so the clock does not jitter. The Latin subset has no right-arrow glyph, so arrows are SVG.

Phone sizes: clue words `1.375rem` (22px), labels `1.125rem` (18px), smallest text `1rem` (16px). Touch targets: 56px for counters and zones (52px in compact density), 48px for everything else.

Screen type scale (rem on the screen surface; px shown at 1080p):

| Token | Size | Used for |
|---|---|---|
| `--text-screen-hero` | 12rem (192px) | Match clock |
| `--text-screen-display` | 8rem (128px) | Score, room code |
| `--text-screen-title` | 6rem (96px) | Headlines, status titles |
| `--text-screen-primary` | 4rem (64px) | Callsigns, zone names, signal words, anything a player must read from the couch |
| `--text-screen-secondary` | 3rem (48px) | Hints, wave number, last-wave line |
| `--text-screen-floor` | 2.5rem (40px) | Nothing on the screen is smaller (measured over all 12 screen states) |

**Derivation of the 4 m rule (a calculation, not yet a measurement).** At 4 m, comfortable reading needs capitals about 0.35 degrees tall (about 24 mm). Barlow capitals are about 0.7 em, so a 1080p panel needs a font size of about 70px on a 43 in screen, 55px on 55 in and 46px on 65 in. Essential text is 64px. Measured from the pixels of the map's zone names in Chromium at 1080p, capitals are 46px tall: 24 mm on a 46 in panel and 29 mm on 55 in, so the rule is met from about 46 in up. On 43 in they are 23 mm (0.33 degrees), just under it. The names keep a contrast of at least 6.7 during every map effect (Chromium, Firefox and WebKit). The acceptance criterion stays open until someone stands 4 m from a real 1080p screen showing `gallery.html?surface=screen&state=running&frame=1` (see section 11).

## 5. Icons

25 original inline SVG components in `src/client/icons/`, 24x24, stroke 2, no `xmlns`, nothing fetched at runtime. Decorative by default (`aria-hidden`); pass `label` to make one meaningful.

Grammar:

- **Solid and coloured = a signal.** Only the four signals are filled with colour. Nothing else may be, so colour then means "signal".
- **Outline in the text colour = everything else** (zones, counters, status).
- **Hexagon frame = warning, error and info.** Never a triangle or circle, which would read as the TRIANGLE or CIRCLE signal.

| Group | Icons |
|---|---|
| Signals (4) | `CircleIcon`, `TriangleIcon`, `BoxIcon`, `StarIcon` |
| Zones (4) | `BridgeIcon`, `TowerIcon`, `MarketIcon`, `CaveIcon` |
| Counters (4) | `WallIcon`, `NetIcon`, `FlareIcon`, `DroneIcon` |
| Status (13) | `ShieldIcon` (full, and `lost`), `JamIcon`, `LockIcon`, `PauseIcon`, `HitIcon`, `MissIcon`, `ArrowIcon`, `WarnIcon`, `InfoIcon`, `OfflineIcon`, `ClockIcon`, `SoundIcon` and `VibrationIcon` (each with `off`) |

`icons/index.ts` exports `SIGNALS`, `ZONES_UI` and `COUNTERS_UI`, typed `Record<Shape | Zone | Counter, ...>`, so adding a word to `src/shared/game.ts` fails the typecheck until it has an icon and a label.

## 6. Components

All are presentational: props in, markup out, no timers, no storage, no sockets. Shared types come in with `import type` only, so nothing from `src/server` reaches the browser. Class names use a `cc-` prefix; CSS is plain, global and colocated. Every `<button>` has an explicit `type`.

| Component | Props | States |
|---|---|---|
| `Button` | `variant` primary, secondary, danger, ghost; `size` md, lg; `icon`, `loading`, `disabled`, `type` | default, hover (pointer devices), pressed, focus ring, disabled (hatch), loading (spinner, `aria-busy`, click ignored) |
| `SignalBadge` | `shape`, `size`, `fake` | the one place shape, word and colour meet; `fake` strikes the word |
| `ClueCard` | `fragment`, or `state` jammed / none / waiting; `hint` | WHERE, WHAT, RULE, FILTER rows; jammed, no clue, waiting; practice hint line |
| `CounterButton` | `counter`, `selected`, `disabled`, `locked`, `onSelect` | idle, selected (thicker border and check, `aria-pressed`), disabled (hatch), locked (hatch and lock icon) |
| `ZoneTile` | `variant` play or map; play: `armed`, `disabled`, `locked`, `feedback` sending / hit / miss; map: `closedAnswer` | play: idle, armed (dashed border and TAP), sending, hit, miss, locked; all the same height, so nothing moves when a word appears. Map: idle, closed-wave answer |
| `Clock` | `msLeft`, `label` MATCH / WAVE, `size`, `totalMs`, `untimed` | normal, low (10 s or less: icon, the word LOW, striped bar), zero `0:00`, unknown `-:--`, untimed. `role="timer"`, no `aria-live` |
| `Shields` | `value`, `max` (3), `size`, `muted` | full, partial, none, muted (practice: NO PENALTY). Hidden text "2 of 3 shields". Values are clamped |
| `Toast`, `ToastRegion` | `kind` info / success / warning / error, `title`, `onDismiss` | each kind has its own icon; error is `role="alert"`; the region shows the last 3 |
| `Modal` | `open`, `title`, `actions`, `onClose`, `dismissible` | native `<dialog>`; `dismissible={false}` blocks Esc and hides Close |
| `StatusPanel` (helper) | `variant`, `icon`, `title`, `action`, `busy` | info, warning, error, busy (spinner) |
| `SeatChip` (helper) | `name`, `online`, `you`, `size` | online, offline (dashed, hollow dot, the word), long names end in an ellipsis |
| `QrCode` | `text`, `label` | one state: dark modules on a light square with the 4-module quiet zone scanners need. It fills the width of its parent |
| `RoomCodeForm` | none | a plain form that opens `/play?room=CODE`; the browser checks the four characters |
| `AnswerLine` (helper) | `zone`, `counter` | one state: the word ANSWER, then the zone and counter with their icons. Only for closed waves |
| `OutcomeChip` (helper) | `outcome`, `size` | SOLVED, EXPIRED, FAILED, TIME UP, ABANDONED: icon and word each |

The helpers go beyond the ticket's list of eight. The mockups for errors, paused, waiting, lobby and debrief cannot be drawn from the eight without repeating markup, and T08, T09, T10 and T14 reuse them.

Shared CSS (in `base.css`): `.cc-control` gives Button, CounterButton and the play ZoneTile the same press, hover and disabled look (hatch); `.cc-icon-button` is the 48px icon-only button used by Toast and Modal. A new pressable control should use `.cc-control` instead of copying those rules.

Notes for the next tickets:

- `locked` on CounterButton and ZoneTile already disables the control; pass `disabled` only for a disabled control that is not a lockout. A locked CounterButton that is also selected shows the lock mark, and keeps `aria-pressed` and the cyan border.
- Give `ToastRegion` the `Toast` elements directly or as a mapped array. A Fragment around them counts as one child, so the cap of 3 would not apply.
- A `loading` Button is not natively disabled (it keeps focus) but ignores clicks and blocks form submission, so a loading submit button cannot send twice.
- Keep `ToastRegion` mounted all the time. It is the polite live region, and a toast inserted into it is announced; error toasts use `role="alert"`. A region that is mounted together with its first toast is announced unreliably.
- A `role="status"` region must hold only what is new. On the phone, one hidden region changes with the wave and one with the lock; on the screen, the last result stays in its own region while LOCKED OUT shows. One region for both would announce old news after every lock.
- An arrow between two words needs a `label` (`needs` in a RULE), or a screen reader reads the two words as one.
- `Modal` closes itself on Esc and Close, then calls `onClose`; the parent must set `open` to false there, or the prop and the dialog disagree.
- `Shields` shakes a lost shield when it renders, so a phone that joins with one shield already lost shakes once. T09 kept this: it is short, and the component cannot tell a new loss from a first render.
- `Modal` holds no timers and no listeners. It guards `showModal()` with `dialog.open` because React StrictMode runs effects twice in development.
- `Toast` has an enter animation only. An exit animation needs the caller to delay unmounting; the page owns toast lifetime (a refusal lasts 3 s; on the phone the next pick also ends it).
- The lockout bar is value-driven (`PlayScreen` sets its width from `lockMsLeft` each tick), so it behaves the same with reduced motion.
- The low-clock threshold is `LOW_MS` (10 s) in `Clock.tsx`. The shield maximum is a prop (default 3, the `GAME_SPEC.md` value) because the browser must not import `CONFIG` from the engine.

## 7. Motion

Tokens: `--motion-fast` 120ms, `--motion-base` 200ms, `--motion-slow` 400ms, `--ease-out`.

| Event | Motion | Reduced-motion variant |
|---|---|---|
| Button, counter, zone press | `scale(0.97)`, fast | instant |
| Clue cards on a new wave | fade and 8px rise, base | instant |
| Shield lost | shakes once (4px, slow) and swaps to the broken icon | no shake; the icon swap is the signal |
| Jam | faint static texture drifts, 1.2s loop | static texture |
| Clock low | pulses once a second | no pulse; the LOW word, icon and stripes remain |
| Toast in | slide 12px and fade, base | instant |
| Modal | fade, base | instant |
| Hit | check icon pops (`scale 0.8` to 1), base | appears at full size |
| Spinner | rotates, 0.8s loop | static ring; the label also changes |
| Map, idle | waves, tower beam, market lamps and cave glow move slowly | the SVG map, still |
| Map, threat | a red hexagon pulses in all four zones, every 3.2s, 2.2s or 1.3s as the wave runs out | none; the wave clock shows it |
| Map, solve | a green band crosses the map and all borders turn green, 0.9s | none; the footer says SOLVED |
| Map, shield lost | the map shakes, 0.4s; all borders turn red (miss) or orange (wave expired). One more crack in every zone, which stays | none; the shield icon breaks |
| Map, match start and end | a blue band; zones light up in turn, or dim | none; the header says MATCH OVER |

Hard rules:

1. Nothing flashes more than 3 times a second (WCAG 2.3.1). The fastest loop is 1 Hz.
2. No motion is the only signal. Each sits beside an icon change, a word or a number.
3. Only `opacity` and `transform` are animated (tested).
4. Every `@keyframes` and `animation` is inside `@media (prefers-reduced-motion: no-preference)` (tested). With `reduce`, or no preference known, nothing moves.
5. Transitions read the duration tokens, which are `0ms` under `reduce`. No `!important` anywhere (tested).
6. Looping motion is limited to the clock, the jam card, the spinner and the crowd screen's map. No other decorative loops.
7. A map effect covers the whole map or repeats in all four zones. One zone alone would look like a hint.

### Sound and vibration

Sound only repeats what the screen already shows, so the game can be played with the sound off. The notes are in `src/client/app/sound.ts`; `cues.ts` decides when they play.

| Cue | When | Length | What shows it |
|---|---|---|---|
| Wave | A match or a new wave starts | 0.16 s | The wave number |
| Hit | A wave or the practice is solved | 0.26 s | SOLVED, green map |
| Miss | A wrong try | 0.28 s | LOCKED OUT; in practice, the tip |
| Shield lost | A wave runs out of time | 0.40 s | EXPIRED and the lost shield |
| Countdown | Each of the last 5 seconds of a match | 0.07 s | The low clock |
| Win | The team held out until the clock and solved a wave | 0.76 s | The debrief headline |
| Lose | Any other end | 0.80 s | The debrief headline |

A page opened in the middle of a match plays nothing for what it missed. A sound that could not start within 0.4 s is dropped.

| Switch | Where | Default | States |
|---|---|---|---|
| Sound, screen | The band of the lobby, practice and match | On | Tap for sound (no click yet), Sound on, Sound off. Hidden without Web Audio |
| Sound, solo phone | Before and after a solo match | Off | The same |
| Vibration | The team lobby, and before and after a solo match | On | Vibration on, Vibration off. Hidden without support or a touch screen |

Both are ghost `Button`s. Team phones have no sound. The switches are not on the phone's play screen, where a new button could be hit by mistake. Each device remembers its own.

## 8. Screens

Each state is the real components rendered with fixture data in the gallery, not a separate drawing. Open any one alone at `gallery.html?surface=<phone|screen>&state=<id>&frame=1`; the viewport is the frame. The images in `docs/design/` are captures of those pages (phone at 1x, screen at half size, 960x540).

What the server tells each client limits what the mockups may show (`src/shared/protocol.ts`):

1. **The screen has no jammed state.** `PublicMatch` carries no per-player jam.
2. **The map never marks the answer of an open wave.** `closedAnswer` on `ZoneTile` is for a closed wave only. No mockup uses it, because showing last wave's answer during the next wave would look like the live answer.
3. A phone can have no clue (with five players, one player has none in waves 1 and 2), so it has an empty state.
4. Nothing claims to measure speech or who responded first (the T14 rule).
5. A pause hides the match, so nobody can study the clues while the clock stands still. The staff console shows the time left.

### Phone (390x844; must also fit 360x640)

Top bar (clock, wave, shields), clue area, counters in one row, then the four zones in a 2x2 grid. The lobby, practice and play view are the game's own `Lobby`, `PracticeScreen` and `PlayScreen` from `src/client/app/`. During a lockout the lock bar covers the counters, so no state takes space from the clues. News for every phone (`WAVE 3 / SOLVED`, `WAVE 3 / EXPIRED`, `SHIELD / LOST`) replaces the wave number for 1.5 s. The longest clue set a phone can receive is 9 lines (WHERE 2, WHAT 2, FILTER 1, RULE 4). After hand-offs in a match of four or five it arrives as five pieces, so both RULE halves share one card; solo mode shows the set with four counters. That is the 360x640 stress frame, and it fits without scrolling. On a shorter screen (320x568) the heaviest states do not fit, so the clue area scrolls inside itself instead of covering the buttons; the page itself never scrolls. At 200% zoom the page may scroll vertically but never sideways.

| State | What it shows |
|---|---|
| `lobby` | Callsign, teammates as seat chips, "Waiting for the screen" ("Waiting for teammates" until two are online), the three how-to-play steps |
| `home` | "Join a game" with the code field, and Play solo. Also what a phone-sized window gets at `/` |
| `solo-ready` | What solo is, three steps, Start |
| `solo` | The play view plus a score and wave-time line, and the team chat under the player's own clues |
| `solo-longest` | Jammed: every clue comes through the chat, all visible at 360x640 |
| `solo-over` | The debrief with Play again and the solo table above the waves. It also says if the player was away too long |
| `practice` | PRACTICE tag (a plain word on short phones), UNTIMED, muted shields with NO PENALTY, a hint under each clue, one line that says what to do, Skip |
| `practice-miss` | The same line says who missed and which part was wrong. MISS stays on the zone until the next pick; nothing is locked |
| `practice-solved` | "Practice solved", who solved it, and that the host starts the match |
| `running` | The layout above, one counter selected and the zones armed |
| `running-longest` | 9 clue lines, four counters, 360x640 |
| `locked-out` | "LOCKED" bar with seconds over the counters, zones hatched and locked, MISS on the tapped zone, SHIELD LOST |
| `solved` | HIT on the tapped zone, WAVE 3 SOLVED, new clues |
| `stale-tap` | "Too late" toast over the top bar, clear of the clues |
| `jammed` | The jammed card; counters and zones stay enabled |
| `no-clue` | "No clue for you this wave. Listen and talk." |
| `waiting` | "Waiting for the next wave"; buttons hidden |
| `paused` | A full panel: pause icon, "Paused", "The host paused the game." |
| `debrief` | Headline from recorded data, score, this phone's right and wrong picks, the same top five as the screen, then one row per wave: outcome, time, answer and wrong picks. The page scrolls |
| `debrief-longest`, `debrief-abandoned` | The longest list, and a match cut short, with a line that says why |
| `error-connection` | Reconnecting toast over a dimmed, inert play view |
| `error-room` | Room not found, with a code field |
| `error-refused` | Room full (also used for match in progress, wait for the next team, already joined) |
| `error-refresh` | Blocking modal, no dismiss, for a protocol mismatch |
| `released`, `replaced` | Full-surface panels for the two server events: `released` has the code field, `replaced` has Play here |
| `crash` | Error-boundary panel with Reload |

### Screen (1920x1080)

Every state except `paused` is the game's own `src/client/app/CrowdScreen.tsx`; `paused` is `Paused.tsx`, shared with the phone. A band (wordmark, wave, score), the permanent four-zone map on the left (drawn by PixiJS in `mapScene.ts`, under names that stay in HTML), the clock, shields and wave clock on the right, and a footer band with the last wave. Sizes follow section 4.

The SVG map from T10 shows while PixiJS loads, with reduced motion, without WebGL and if the graphics card drops the canvas. PixiJS is loaded by the crowd screen only, when a practice or match starts. The map learns from the match through `mapView.ts`, which holds no zone, counter or answer. After the last wave the map stays for 1.5 s before the debrief.

| State | What changes |
|---|---|
| `lobby` | QR code, join link, room code at 8rem, the best score of each table beside it, seat chips, Start and Practice (disabled until two players are online), three short steps |
| `lobby-full` | Five players and the public address on two lines: the fullest lobby, and it still fits |
| `lobby-local` | Empty lobby on `localhost`: a notice instead of a QR code no phone could open, and "No score yet" in every table |
| `practice` | PRACTICE, UNTIMED, NO PENALTY. Start takes the place of the wave clock |
| `practice-miss` | The footer explains the miss, as on the phones |
| `practice-solved` | The footer says who solved it and to press Start |
| `running` | The layout above |
| `running-low` | Low clock (icon, word and stripes) and one shield |
| `locked-out` | Footer: lock icon, LOCKED OUT, seconds |
| `paused` | A full panel: pause icon, "Paused", "The host paused the game." |
| `debrief` | Headline, score, waves solved, the top five of this team size and Next team on the left. The team's own row says "(you)". On the right, one row per wave with outcome, time, answer and wrong picks by callsign |
| `debrief-longest` | 14 waves and three wrong picks, all visible. The team is not in the top five, so it takes the fifth row |
| `debrief-most` | 28 waves: solved waves shrink to one line, where the check stands for the word SOLVED (still read out by screen readers). Text stays at 2.5rem |
| `debrief-abandoned` | One unsolved wave after too many players left, and a line that says why |
| `error-connection` | Footer: connection lost, last known state dimmed |
| `error-room-gone` | "Starting a new room..." |
| `error-room-closed` | "This room has closed", after a long time without play, with Open a new room |
| `crash` | Error-boundary panel |

### Debrief outcomes

| Outcome | Icon | Word |
|---|---|---|
| `SOLVED` | check, green | SOLVED |
| `EXPIRED` | clock, orange | EXPIRED |
| `FAILED` | cracked shield, red | FAILED |
| `TIME_UP` | clock, orange | TIME UP |
| `ABANDONED` | unplugged, muted | ABANDONED |

Misses are words ("wrong zone", "wrong counter", "both wrong", "hit the decoy"). They say what happened, not why.

### Staff (`/staff`)

Not in the gallery. `StaffPage.tsx` is one column up to `40rem`, usable with a keyboard alone.

| State | What it shows |
|---|---|
| PIN form | One password field, an inline error under it, Open (busy while connecting or checking) |
| Room list | Per room: code, state, SOLO, wave and time left, phones online, Pause or Resume, Reset. The buttons move under the text when the row is narrow |
| Empty | "No rooms yet" and how to make one |
| Reset | A modal asks first |
| Connection lost | Reconnecting toast over a dimmed, inert list |
| Staff actions off | A panel with Try again |

## 9. Errors

This table fixes the pattern per case; the wording is in `src/client/room/messages.ts`. `PROTOCOL_MISMATCH` is not in `REASONS`; it arrives as a connect error.

| Pattern | Reason codes |
|---|---|
| Toast (soft; play continues) | `SLOW_DOWN`, `STALE_WAVE`, `LOCKED`, `NOT_YOUR_COUNTER`, `NO_MATCH`, `OVER`, `ALREADY_RUNNING`, `NEED_TWO_PLAYERS`, `TRY_LATER`, `BAD_MESSAGE`, `PAUSED`. On the phone `STALE_WAVE` and `LOCKED` show their title only, so the clues stay readable |
| Blocking panel on the join screen | `NOT_FOUND`, `ALREADY_JOINED`, `MATCH_IN_PROGRESS`, `WAIT_FOR_NEXT_TEAM`, `SEAT_GONE`, `ROOM_FULL`, `SERVER_FULL`, `LIMIT_REACHED`, and `TRY_LATER` after too many wrong codes |
| Inline field error (staff) | `BAD_PIN`, and any other refusal while the PIN is being checked |
| Full panel (staff) | `STAFF_OFF` |
| Screen only, no UI | `ALREADY_CREATED` |
| Retry panel | `SERVER_ERROR` |
| Blocking modal, no dismiss (on the screen, a full panel, because modal text is phone-sized) | `PROTOCOL_MISMATCH` |
| Full-surface panels | `released`, `replaced` |

## 10. Originality and policy check

Checked 2026-12-18.

- All icons, layouts and the wordmark (plain text) are original. No Cloud9, JetBrains or Riot Games logos, names or look-alike marks. Fonts are OFL (see [CREDITS.md](CREDITS.md)).
- Riot Games developer policies, read at developer.riotgames.com/policies/general (page marked last updated May 29, 2025). Relevant lines: do not create games using Riot's IP, and products cannot closely resemble Riot's games or products in style or function. Comms Check uses no Riot IP. The icons are generic line and solid pictograms and the palette comes from this project's own thumbnail. There is no character art, champion-like figure, rune or hextech-style frame, and the design avoids any Riot-like ornament on purpose.
- **Not read:** the linked game-specific policy pages, the Terms and the Legal page.
- **Unresolved:** the page requires an "isn't endorsed by Riot Games" notice and product registration for products in Riot's ecosystem, but does not say whether a product that uses no Riot IP or data is in it. The design adds no Riot mention. T27 owns the final answer; ask Riot or the hackathon organisers if certainty is needed.
- The hackathon's own rule (`docs/RULES.md`, section 4) also requires original names, artwork and assets.

## 11. Review log

Acceptance items that need a person, to be done in T28 (#41). Nothing below is filled in yet. Fill a row only from a real session (no names, same rule as `docs/PLAYTESTS.md`); a review by Claude does not count.

**Review by someone who has not seen the game** (5 minutes). Show `docs/design/phone-running.png` for 5 seconds, hide it, ask what shapes they saw and what they think they do. Show `screen-running.png` for 5 seconds: who is winning or losing, how long is left? Show `phone-locked-out.png` and `phone-jammed.png`: what is wrong with this phone? Show `phone-error-room.png` and `phone-error-refresh.png`: what would you do next? Ask whether they could tell the four shapes apart by shape alone, and what was confusing.

| Field | Value |
|---|---|
| Date | |
| Person had not seen the game | |
| Understood the goal (own words) | |
| Named all four shapes correctly | |
| Understood locked out | |
| Understood jammed | |
| Knew the next step on both errors | |
| Confusing | |
| Changes made | |

**4 m check.** Show `gallery.html?surface=screen&state=running&frame=1` full screen on a 1080p display at 100% zoom. Stand 4 m away and read the clock, the score, the wave number, a callsign and a zone name aloud. Record screen size, distance and whether every item was readable without leaning forward. If not, raise the screen type tokens one step and repeat.

| Date | Screen size | Distance | Readable | Notes |
|---|---|---|---|---|
| | | | | |

**Real phones:** not checked (T28).

## 12. Not done, on purpose

- Landscape has its own layout only for practice and a match. Other phone pages scroll.
- Tap-to-call, for people who cannot speak or hear, is a future idea. Solo needs neither.
- No real screen reader was tried. The keyboard focus does not move to Start or Next team by itself, because a stray Enter could clear a team's result.
- `<dialog>` needs iOS 15.4 or newer; not tried on a real phone.
- Browser tests: `npm run e2e` plays one match (T10); the full suite is T23. Overflow at 360x640 and the real `reduce` behaviour were checked by hand with Playwright against the gallery; see the BUILD_LOG entry.
