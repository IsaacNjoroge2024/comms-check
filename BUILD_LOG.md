# Build log

## 2026-12-02 - T01 hackathon gates (documents only, ticket still open)

Tool: Claude (Claude Code)

Asked for: an implementation guide for T01, then the repository changes for it.

Got: `docs/RULES.md` ready to fill in, and `docs/PLAYTESTS.md` with paper-test card decks for 2-4 players generated from the reference engine.

What was wrong: automated fetches of a JetBrains announcement and a press release were refused, and Devpost was not requested, so no official rule is recorded. A later review found an eligibility statement in `docs/RULES.md` without an official source, and inaccurate ticket references in its conflict check; both were fixed.

How I checked it: Claude compared the decks with the reference engine's output and solved every wave from the card text alone. The rules have not been read, the paper test has not been run, and `lint`, `typecheck`, `test` and `build` do not exist until T02.
