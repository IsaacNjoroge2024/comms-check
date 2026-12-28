# Playtests

Record only real results. Do not record participants' names.

## First playtest (T28)

**Status: not run with people.** The owner moved it from T01 to T12 on 2026-12-03, and on 2026-12-28 to T28 (#41), which collects every test that needs real players or real phones. T12 to T26 are built without it. The pass criteria still apply. The paper setup, cards and script below are only needed if it is run on paper. A simulated dry run and a walkthrough are recorded at the end; neither counts.

### Setup

- 2-4 players who have not read the game design, plus a facilitator who does not play.
- A 2 x 2 board with the zones BRIDGE, TOWER, MARKET and CAVE.
- Button cards (WALL, NET, FLARE, DRONE), dealt as listed for the group size and kept for the whole game.
- For each player, one face-down pile of clue cards per wave, laid in a row with wave 1 on the left.
- Three shield tokens, a stopwatch with laps and, on a second device, a countdown the players can see.

### Cards

Write the shorthand in the decks out in plain words, the same way for every group:

| Shorthand | Write on the card |
|---|---|
| `WHERE: A at BRIDGE` | Signal A is at BRIDGE |
| `WHAT: A is CIRCLE` | Signal A is a CIRCLE |
| `RULE: CIRCLE>FLARE` | CIRCLE: use FLARE (one line for each shape) |
| `FILTER: BOX is FAKE` | The BOX signal is FAKE. Ignore it. |
| `JAMMED` | JAMMED: no clues this wave. Your buttons still work. |

Each line in a player's cell is a separate card. The answer column is for the facilitator only.

The decks were generated from the reference engine (seeds 2027, 3027 and 4027), which is imported in T03. A group that plays again needs new waves.

#### 2 players

Buttons: P1 = NET, WALL; P2 = DRONE, FLARE.

| Wave | P1 | P2 | Answer |
|---|---|---|---|
| 1 | WHERE: A at BRIDGE<br>WHAT: A is CIRCLE | RULE: CIRCLE>FLARE, TRIANGLE>WALL, STAR>DRONE, BOX>NET | FLARE on BRIDGE |
| 2 | RULE: BOX>NET, STAR>WALL, CIRCLE>FLARE, TRIANGLE>DRONE | WHAT: A is STAR<br>WHERE: A at MARKET | WALL on MARKET |
| 3 | WHERE: A at BRIDGE, B at MARKET<br>FILTER: TRIANGLE is FAKE | RULE: TRIANGLE>DRONE, CIRCLE>FLARE, BOX>NET, STAR>WALL<br>WHAT: A is CIRCLE, B is TRIANGLE | FLARE on BRIDGE |
| 4 | WHERE: A at CAVE, B at MARKET<br>FILTER: CIRCLE is FAKE | WHAT: A is STAR, B is CIRCLE<br>RULE: BOX>WALL, STAR>FLARE, TRIANGLE>DRONE, CIRCLE>NET | FLARE on CAVE |
| 5 | RULE: STAR>NET, CIRCLE>WALL, BOX>FLARE, TRIANGLE>DRONE<br>WHERE: A at CAVE, B at MARKET | FILTER: BOX is FAKE<br>WHAT: A is BOX, B is STAR | NET on MARKET |
| 6 | WHAT: A is STAR, B is CIRCLE<br>FILTER: CIRCLE is FAKE | WHERE: A at TOWER, B at CAVE<br>RULE: BOX>WALL, CIRCLE>NET, TRIANGLE>FLARE, STAR>DRONE | DRONE on TOWER |

#### 3 players

Buttons: P1 = DRONE, FLARE; P2 = NET; P3 = WALL.

| Wave | P1 | P2 | P3 | Answer |
|---|---|---|---|---|
| 1 | WHERE: A at MARKET | RULE: TRIANGLE>FLARE, STAR>DRONE, BOX>WALL, CIRCLE>NET | WHAT: A is TRIANGLE | FLARE on MARKET |
| 2 | WHERE: A at BRIDGE | RULE: BOX>FLARE, CIRCLE>DRONE, STAR>WALL, TRIANGLE>NET | WHAT: A is TRIANGLE | NET on BRIDGE |
| 3 | FILTER: BOX is FAKE | WHAT: A is BOX, B is TRIANGLE | RULE: CIRCLE>NET, STAR>DRONE, TRIANGLE>FLARE, BOX>WALL<br>WHERE: A at CAVE, B at TOWER | FLARE on TOWER |
| 4 | WHAT: A is CIRCLE, B is BOX | FILTER: BOX is FAKE | RULE: BOX>DRONE, STAR>FLARE, CIRCLE>WALL, TRIANGLE>NET<br>WHERE: A at BRIDGE, B at MARKET | WALL on BRIDGE |
| 5 | JAMMED | FILTER: BOX is FAKE<br>WHAT: A is BOX, B is TRIANGLE | WHERE: A at MARKET, B at TOWER<br>RULE: BOX>NET, CIRCLE>WALL, TRIANGLE>FLARE, STAR>DRONE | FLARE on TOWER |
| 6 | FILTER: TRIANGLE is FAKE<br>WHERE: A at TOWER, B at CAVE | WHAT: A is BOX, B is TRIANGLE<br>RULE: STAR>FLARE, TRIANGLE>DRONE, CIRCLE>WALL, BOX>NET | JAMMED | NET on TOWER |

#### 4 players

Buttons: P1 = NET; P2 = WALL; P3 = FLARE; P4 = DRONE.

| Wave | P1 | P2 | P3 | P4 | Answer |
|---|---|---|---|---|---|
| 1 | RULE: BOX>DRONE, STAR>WALL | WHAT: A is BOX | WHERE: A at MARKET | RULE: CIRCLE>NET, TRIANGLE>FLARE | DRONE on MARKET |
| 2 | RULE: CIRCLE>WALL, STAR>FLARE | RULE: TRIANGLE>DRONE, BOX>NET | WHERE: A at CAVE | WHAT: A is CIRCLE | WALL on CAVE |
| 3 | WHERE: A at TOWER, B at MARKET | RULE: TRIANGLE>FLARE, STAR>WALL<br>FILTER: CIRCLE is FAKE | RULE: BOX>DRONE, CIRCLE>NET | WHAT: A is CIRCLE, B is STAR | WALL on MARKET |
| 4 | RULE: CIRCLE>DRONE, TRIANGLE>WALL<br>WHAT: A is CIRCLE, B is BOX | WHERE: A at BRIDGE, B at TOWER | RULE: STAR>NET, BOX>FLARE | FILTER: CIRCLE is FAKE | FLARE on TOWER |
| 5 | WHAT: A is TRIANGLE, B is STAR<br>WHERE: A at TOWER, B at MARKET | RULE: CIRCLE>NET, BOX>DRONE | FILTER: STAR is FAKE<br>RULE: TRIANGLE>FLARE, STAR>WALL | JAMMED | FLARE on TOWER |
| 6 | RULE: CIRCLE>FLARE, STAR>WALL<br>WHAT: A is STAR, B is TRIANGLE | JAMMED | FILTER: STAR is FAKE | RULE: TRIANGLE>NET, BOX>DRONE<br>WHERE: A at MARKET, B at CAVE | NET on CAVE |

### Script

Read once, then give no more help:

> You are one team. Each of you sees different clues. Don't show your cards, talk. When you agree, whoever holds the right button puts it on a zone. You have 75 seconds and three shields.
>
> Your clues for each wave are in one pile. If I say "hit", take your button back, set those cards aside and turn over your next pile. If I say "miss", you lose a shield: take your button back, wait 2 seconds and try the same wave again. If I say "expired", you lose a shield: set those cards aside and turn over your next pile. Now turn over your first pile.

1. Start the 75 s clock as players turn over wave 1. There is no practice wave, so first-time clarity is what gets measured.
2. Correct placement: say "hit". Players take back the button, set the old cards aside and turn over the next wave.
3. Wrong placement: say "miss" and remove a shield. No placements for 2 s; the wave stays.
4. A wave reaches 22 s: say "expired", remove a shield, set the old cards aside and move to the next wave.
5. Stop at 75 s, when no shields remain or after wave 6.
6. Before asking anything, note whether anyone asks to play again.
7. Ask what was confusing and what was boring.

A jammed player gets no clues for that wave but keeps their buttons. Fake signals start at wave 3 and jamming at wave 5 (3 or more players).

### Pass criteria

Fixed before testing. All three must pass.

| Criterion | Pass |
|---|---|
| Players talked | Every player says a clue or button aloud during waves 1 and 2 |
| Understood within a minute | A correct placement within 60 s of the script ending, with no extra help |
| Asked to play again | At least one player asks without being prompted |

If any criterion fails, simplify the design and test again.

### Result

Copy this table for each group.

| Field | Value |
|---|---|
| Date | |
| Number of players | |
| Players talked (every player, in waves 1 and 2) | |
| Understood within a minute (seconds from script end to first correct placement, or "none within 60 s") | |
| Asked to play again (without being prompted) | |
| Waves solved | |
| Confusing | |
| Boring | |
| Decision (continue, or what to simplify) | |

Paper does not test the phone layout, reconnection, solo mode, scoring or 5-player games.

## Simulated dry run (not a playtest)

Date: 2026-12-03. No people took part, so this does not meet the playtest criterion.

A script ran the reference engine over 2,000 seeds for each of 2, 3 and 4 players. It assumed speech at 2.5 words a second, 2 s to place a button and a correct answer every time. It also assumed players read whole sentences aloud: 5 words for each WHERE and WHAT signal, 5 for the fake signal and 3 for the one rule line needed. Thinking time was varied. These are assumptions, not measurements.

| Waves | Words assumed spoken | Thinking time left before the 22 s limit |
|---|---|---|
| 1-2 | 13 | Under 15 s |
| 3 onwards | 28 | Under 9 s |

| Thinking time per wave | Waves solved | Waves expired | Matches losing all shields |
|---|---|---|---|
| 3 s | 5 | 0 | 0% |
| 6 s | 4 | 0 | 0% |
| 10 s | 2 | 1 | 0% |
| 15 s | 0 | 3 | 100% |
| 20 s | 0 | 3 | 100% |

Results were the same for all three group sizes.

- These word counts are not a minimum. Players can be far briefer ("circle, bridge"), which would leave more thinking time.
- Under these assumptions, the speaking load roughly doubles when fake signals start at wave 3.
- Under these assumptions, a team that needs 15 s of thinking per wave solves nothing. Watch the practice wave (T12) and wave length in T28.
- It cannot show whether people talk, understand within a minute or ask to play again.

### Walkthrough of the decks

Date: 2026-12-03. Claude played all 18 waves, seeing every card, so this says nothing about how people behave.

- In wave 1 of every deck, one player can solve their part without speaking. The "players talked" criterion was changed from wave 1 to waves 1 and 2, by which point every player has had to speak.
- The player holding the right button never needs to speak. With 2 players, only one person has to talk in each of the 6 waves.
- With 4 players, wave 5 can be solved with one person talking.
- Whether the quiet waves feel dull is a question for real players (T28).
