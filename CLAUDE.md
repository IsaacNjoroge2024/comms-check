# Comms Check

## Ticket Instructions

- Read this whole ticket, `docs/GAME_SPEC.md` and `docs/RULES.md` (once they exist) before starting.
- Work tickets in order; confirm the dependencies are merged.
- Branch from `main` as `ticket/<issue-number>-short-name`; open a pull request that says `Closes #<issue-number>`.
- Write or update tests with the change. `lint`, `typecheck`, `test` and `build` must pass.
- Add a `BUILD_LOG.md` entry, including which tool did the work and how it was checked.
- Report anything skipped or untested plainly. Do not tick a box that was not verified.
- Also follow the extra lines in the ticket's own Ticket Instructions.

## PR Review Instructions

- Read the ticket's scope and acceptance criteria first, then the diff; check each criterion with evidence.
- Run the tests and the changed flow locally; do not rely on the description.
- Check correctness, reconnection and error paths, and cleanup of timers and listeners.
- Check security: validated input, no secrets, no live answer or private data sent to the wrong client.
- Check for unrelated changes, dead code and missing tests or docs.
- Also follow the extra lines in the ticket's own PR Review Instructions.
