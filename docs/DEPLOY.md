# Deployment

The public demo is one free Render web service, built from the `Dockerfile`. Rooms and timers live in the memory of one process, so it must never be scaled to two instances.

## Choice and limits

Checked on 23 December 2026 against [Render pricing](https://render.com/pricing) and [Free instances](https://render.com/docs/free).

| Item | Free plan |
|---|---|
| Price | $0, no card |
| Memory | 512 MB |
| Running time | 750 hours a month. One service that never sleeps uses at most 744, so do not add a second one |
| Outbound data | 5 GB a month. A first visit is about 0.2 MB |
| Sleep | After 15 minutes without traffic. The next visit then waits about a minute |
| Storage | None that survives a restart |

- Above the hours, Render suspends the service until the next month. Above the data it does the same, but with a card on the account it charges instead, so do not add one.
- Render may restart a free service at any time. Running matches are then lost.
- The leaderboard is a file, so on the free plan it is empty again after every deployment, restart or sleep. Keeping it needs a paid instance with a [disk](https://render.com/docs/disks) mounted at `/app/data`. That was not tried.
- Fly.io never sleeps and has a volume, but it needs a card.
- Vercel was rejected: it does not keep every WebSocket on the same instance.

## Settings

| Where | What |
|---|---|
| Name | `comms-check` |
| Language | Docker |
| Region | Frankfurt. It cannot be changed later |
| Compute plan | Free |
| Environment variables | `STAFF_PIN` (10 to 64 characters), `PUBLIC_URL` and `STAFF_ACTIONS=off`, so nobody can stop a visitor's match on the public demo. Set them in the Render Dashboard, nowhere else. `DATABASE_PATH` can stay unset |
| Health Check Path | `/healthz` |
| Branch | `main` |
| Auto-Deploy | After CI Checks Pass |

Do not set `PORT`: Render does. `PUBLIC_URL` is the address at the top of the service's page, such as `https://comms-check-14rh.onrender.com`, without a `/` at the end. If it is wrong, the QR code and the join link open the wrong address.

Render passes environment variables to the image build as build arguments. Never add `ARG STAFF_PIN` to the `Dockerfile`, or the PIN ends up in the image.

## First deployment

1. Push the branch to try. Render builds from GitHub, not from a computer.
2. In the Render Dashboard choose New, then Web Service, connect this repository and fill in the settings above. Use the pushed branch and set Auto-Deploy to Off for now.
3. Wait until the service is live, compare its address with `PUBLIC_URL`, and run the checks below.
4. After the pull request is merged, set Branch to `main` and Auto-Deploy to After CI Checks Pass.
5. Let a free uptime monitor open `/healthz` every 5 or 10 minutes, so the demo does not fall asleep.

## Every deployment

A push to `main` runs CI. If it passes, Render builds the image, starts the new version and moves visitors to it once `/healthz` answers. A few seconds later it cuts every open connection to the old version, so **running matches are lost**: do not merge while people play.

Render cuts the connections before the server can send its `restarting` notice, so phones and screens show "connection lost" for about a second. The screen then opens a new room, and phones ask for the new code.

If the build or the health check fails, the old version keeps running.

## Check the real address

In PowerShell type `curl.exe`, because `curl` is another command there.

```
curl -i https://comms-check-14rh.onrender.com/healthz
curl -i -H "Origin: https://comms-check-14rh.onrender.com" "https://comms-check-14rh.onrender.com/socket.io/?EIO=4&transport=polling"
curl -i -H "Origin: https://other.example" "https://comms-check-14rh.onrender.com/socket.io/?EIO=4&transport=polling"
```

Expected: `200` with `ok`, `200`, `403`.

## Freeze for judging

From submission until 3 February 2027, 15:00 Pacific, the judged demo must not change.

1. Check that the commit to be judged is live and works.
2. Set Auto-Deploy to Off.
3. Do not deploy by hand or change a setting in Render until judging ends.
4. Keep the uptime monitor running, and look at the hours and data on Render's Billing page once a week.

Later work is merged as usual and tried on a computer (`npm start`, or the image below).

## Run the image on a computer

Replace the PIN with your own, 10 to 64 characters long.

```
docker build -t comms-check .
docker run --rm -p 3000:3000 -v comms-check-data:/app/data -e STAFF_PIN='replace-with-your-own-pin' comms-check
```

The leaderboard is in the `comms-check-data` volume, so it survives a new container and a new image. `docker volume rm comms-check-data` clears it.
