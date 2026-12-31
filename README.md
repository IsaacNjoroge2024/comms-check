# comms-check

Comms Check: Talk or Lose. A mini game for a shared screen and phones, in development. The game engine and room server work, phones and the screen connect and recover, and a team can join by QR code, practise one untimed wave, play a full match, see a debrief of every wave and get a place on the leaderboard. Team play needs speaking and hearing; solo play needs neither. Rules: [docs/GAME_SPEC.md](docs/GAME_SPEC.md).

## Develop

Needs Node 26.

```
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

`npm run e2e` builds the game and plays practice, a team match and a solo match in a browser, and checks every page for accessibility problems. Install its browser once with `npx playwright install chromium`.

## Run

Copy `.env.example` to `.env` and set `STAFF_PIN` to a long random text of 10 to 64 characters. Staff enter it at `/staff` to pause, resume or reset a match; `STAFF_ACTIONS=off` turns that off. The limits per network address are explained in [docs/DEPLOY.md](docs/DEPLOY.md#limits); at a booth, where every phone shares one address, set them to `0`. The server reads the built pages from `dist/`, so build first.

```
npm run build
npm start
```

Open `http://localhost:3000`. For real phones, set `PUBLIC_URL` in `.env` to an address they can reach, such as `http://192.168.1.20:3000`; the QR code uses it. Without it the QR code uses the address of the page, and on `localhost` the screen shows a notice instead of a code. Restart the server after rebuilding. The build also writes brotli and gzip copies of the text files, which the server sends to browsers that accept them.

While developing, build once, then run each of these in its own terminal and open `http://localhost:5173`:

```
npm run dev:server
```

```
npm run dev:client
```

Scores are kept in `data/comms-check.db`, which Git ignores. `DATABASE_PATH` moves it, and `DATABASE_PATH=:memory:` keeps nothing. To clear the leaderboard, stop the server and delete the `data` folder.

The dev proxy expects the server on port 3000.

The public demo runs on Render. Setup, limits, checks and the freeze for judging are in [docs/DEPLOY.md](docs/DEPLOY.md).

What happens when phones, networks or the server fail, and how it was checked: [docs/RELIABILITY.md](docs/RELIABILITY.md).

The design system is in [docs/DESIGN.md](docs/DESIGN.md). While `dev:client` runs, the style gallery and every screen mockup are at `http://localhost:5173/gallery.html`. The production build leaves it out.

## Licence

AGPL-3.0-only. See [LICENSE](LICENSE).
