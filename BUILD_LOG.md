# Build log

## 2026-12-02 - T01 hackathon gates (documents only, ticket still open)

Tool: Claude (Claude Code)

Asked for: an implementation guide for T01, then the repository changes for it.

Got: `docs/RULES.md` and `docs/PLAYTESTS.md` ready to fill in, and paper-test card decks for 2-4 players generated from the reference engine.

What was wrong: automated fetches of a JetBrains announcement and a press release were refused, and Devpost was not requested, so no official rule is recorded.

How I checked it: Claude compared the card tables with the reference engine's output, where each listed answer solved its wave. The rules have not been read, the paper test has not been run, and `lint`, `typecheck`, `test` and `build` do not exist until T02.
