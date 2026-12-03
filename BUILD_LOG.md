# Build log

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
