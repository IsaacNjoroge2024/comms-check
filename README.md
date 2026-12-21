# comms-check

Comms Check: Talk or Lose. A mini game for a shared screen and phones, in development. The game engine and room server work, phones and the screen connect and recover, and the phone play screen is built; the crowd screen is still a placeholder. Rules: [docs/GAME_SPEC.md](docs/GAME_SPEC.md).

## Develop

Needs Node 26.

```
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

## Run

Copy `.env.example` to `.env` and set `STAFF_PIN` to 10 to 64 characters. The server reads the built pages from `dist/`, so build first.

```
npm run build
npm start
```

Open `http://localhost:3000`. Restart the server after rebuilding. The build also writes brotli and gzip copies of the text files, which the server sends to browsers that accept them.

While developing, build once, then run each of these in its own terminal and open `http://localhost:5173`:

```
npm run dev:server
```

```
npm run dev:client
```

The dev proxy expects the server on port 3000.

The design system is in [docs/DESIGN.md](docs/DESIGN.md). While `dev:client` runs, the style gallery and every screen mockup are at `http://localhost:5173/gallery.html`. The production build leaves it out.

## AI disclosure

Claude drafted the reference game engine, room server and their tests before they were imported into this repository. Claude is also used during development.

## Licence

AGPL-3.0-only. See [LICENSE](LICENSE).
