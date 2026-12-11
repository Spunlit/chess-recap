# ChessRecap

A Telegram bot and Mini App that reviews chess games. Send it a Chess.com or Lichess link, a PGN or just the moves: a few seconds later you get every move graded (brilliant, great, best… mistake, miss, blunder), a report you can scrub through, a share card and a replay video.

<p>
  <img src="docs/report.jpg" width="260" alt="Report screen: board with a Mistake badge on 9...b5, the best move as an arrow, eval graph over the move strip">
  <img src="docs/coach.jpg" width="260" alt="Coach card for 9...b5: the problem (White answers Nxb5 and wins material), the best move Na6 with its line, other good moves">
  <img src="docs/replay.gif" width="260" alt="Replay video: the game plays move by move with a class badge on every move and the eval graph drawn as it goes">
</p>

<img src="docs/card.png" width="612" alt="Share card: who won, accuracy, who was better move by move with the key moves named, class counts">

*Screens show Morphy's Opera Game (Paris, 1858).*

## What it does

- **Chat:** paste a link, a PGN or a move list → real progress (`Analyzing… 18/81`) → summary, a **View report** button, a share card and a looping replay.
- **Mini App:** Chess.com / Lichess / PGN tabs. Enter your username, pick a game from your history, tap **Sync** for new games.
- **Report:** accuracy for both players, eval graph above the *move fingerprint* (one colored tick per move — also the scrubber), board with the class badge and the engine's best-move arrow, a short explanation for every move, class counts.

## How it works

```
Telegram ── bot (grammY, long polling) ──┐
                                         ├─ app: Mini App server + JSON API + SQLite cache
Telegram Mini App ── cloudflared tunnel ─┘        │
                                                   └─ HTTP ─ worker: Stockfish 19 pool (8 engines)
```

- **Games** come only from official APIs: the Chess.com Published-Data API (player archives) and the Lichess export API. A Chess.com link carries no username, so the bot asks once for yours and finds the game in your archive.
- **Analysis** runs in a separate worker process on `127.0.0.1`. Every position is searched at depth 16 with MultiPV 3 (the best move plus two alternatives) by a pool of Stockfish engines, capped at 1.5M nodes per position so one hard position cannot hold up the report. Each position starts with a fresh hash, so the same game always gets the same report. A 100-ply game takes about 9 s on a 16-core laptop. Classes use the loss of winning chances (Lichess win-% model), plus rules for misses, only-moves and sacrifices. Every line shown is engine output.
- **Security:** every Mini App API call carries Telegram `initData`, checked with HMAC; only allowed Telegram users get answers; the worker never listens outside localhost; the bot token lives in `.env` only and is redacted from logs; strict CSP on the Mini App.
- **Media:** the share card and replay frames are SVG rendered with resvg; frames are joined into MP4 with ffmpeg in a child process, so the bot never blocks.

## Run it locally

Needs Node.js 22.5+, [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and ffmpeg on `PATH`.

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. `cp .env.example .env` and put the token in `BOT_TOKEN`.
3. Windows: double-click `start.bat`. Anywhere: `npm install && npm start`.
4. The console prints a one-time link `https://t.me/<bot>?start=<code>`. Open it on your phone to become the owner. Add friends with `ALLOWED_USERS=123,456` in `.env`.

| Variable | Default | What it does |
| --- | --- | --- |
| `BOT_TOKEN` | — | Telegram bot token (required) |
| `ALLOWED_USERS` | empty | Extra Telegram user ids allowed to use the bot |
| `ANALYSIS_DEPTH` | `16` | Stockfish depth per position |
| `ANALYSIS_NODES` | `1500000` | Node cap per position |
| `ENGINE_POOL` | half the CPU threads, max 12 | Engines working in parallel |
| `ENGINE_PATH` | npm Stockfish (WASM) | Path to a native Stockfish binary instead |
| `PUBLIC_URL` | quick tunnel | Fixed HTTPS URL for the Mini App (skips the tunnel) |
| `WORKER_URL` | `http://127.0.0.1:8788` | Where the app finds the analysis worker |
| `VIDEO` | on | `off` disables replay videos |

Tests: `npm test` (sources, analysis with a real engine, worker API, initData checks).

## Run it on a server

Locally the bot lives only while your computer is on, and the quick tunnel gives a new address on every start. On a server it runs all the time:

1. A Linux server with Docker (4+ cores; analysis time grows as cores shrink: about 9 s on 12 engines, so expect 20–40 s on 4).
2. Copy `.env.example` to `.env` and set `BOT_TOKEN`.
3. `docker compose up -d --build`. The image has native Stockfish, ffmpeg, the Inter font and cloudflared; the database lives in the `chessrecap-data` volume.

For an address that never changes, create a Cloudflare tunnel (free account, your domain on Cloudflare) pointing to `http://localhost:8787`, then add `TUNNEL_TOKEN` and `PUBLIC_URL=https://your.domain` to `.env`. Without them the app falls back to the quick tunnel.

The Dockerfile has not been built and tested yet.

## Layout

```
src/shared/     game sources (chat input, Chess.com/Lichess APIs) and move classes — used by bot and Mini App
src/analysis/   Stockfish pool, classification, explanations, opening book
src/worker/     analysis HTTP service
src/server/     Mini App server, initData check, SQLite store, tunnel
src/bot/        Telegram bot
src/render/     share card and replay video
miniapp/        Mini App (Vite + chessground)
```

Move classification and the opening book started from an earlier personal project of mine (a local chess trainer).
