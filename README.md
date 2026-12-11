# ChessRecap

[![CI](https://github.com/Spunlit/chess-recap/actions/workflows/ci.yml/badge.svg)](https://github.com/Spunlit/chess-recap/actions/workflows/ci.yml)

**A Telegram bot and Mini App that reviews your chess games.** Send it a Chess.com or Lichess link, a PGN or just the moves. About ten seconds later every move has a grade, a reason and a better idea, and you can replay the whole game as a video.

<p>
  <img src="docs/report.jpg" width="250" alt="Report: board with a Brilliant badge on 22.Qf6+, the eval graph above the move strip">
  <img src="docs/coach.jpg" width="250" alt="Coach card for 20...Na6, a blunder: White answers Nxg7+ and mates in 3; the best move Ba6 with its line">
  <img src="docs/replay.gif" width="250" alt="Replay video: the game move by move with a grade on every move and the eval graph drawn as it goes">
</p>

> **Want to try it?** The bot runs on my own machine and is open to people I add. Write to me on Telegram **[@kalilaisatay](https://t.me/kalilaisatay)** or by email **isatay97.k@gmail.com**, and I'll give you access.

## A game, start to finish

<table>
  <tr>
    <td width="33%" valign="top">
      <img src="docs/home.jpg" width="100%" alt="Home: Chess.com, Lichess and PGN tabs, a username and the player's recent games"><br>
      <b>1. Pick a game.</b> Enter your Chess.com or Lichess username and pick from your recent games; <i>Sync</i> pulls new ones. Or paste a PGN, the moves or a link. In the chat, just send the link to the bot.
    </td>
    <td width="33%" valign="top">
      <img src="docs/analyzing.jpg" width="100%" alt="Analyzing: the board replays the game as positions are checked, 50%, 23 of 46 positions, about 5 s left"><br>
      <b>2. Watch it think.</b> Real progress: the board replays the game as Stockfish works through it, with the count of positions and the time left. A 40-move game takes about 9 seconds.
    </td>
    <td width="33%" valign="top">
      <img src="docs/report.jpg" width="100%" alt="Review: players with accuracy, the board with the grade badge, the eval graph over the move strip"><br>
      <b>3. Scrub through it.</b> Every move gets one of ten grades, from <i>Brilliant</i> to <i>Blunder</i>, shown on the board with the best move as an arrow. The graph shows who was better; drag along it, swipe the board or use the arrows.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <img src="docs/coach.jpg" width="100%" alt="Coach card: the problem with the engine line, the best move with its line"><br>
      <b>4. Read why.</b> What went wrong, in plain words: a piece left unprotected, a fork, material lost later, a missed win, a mate. Then the best move and other good ones, each with its line; tap a move to see it on the board.
    </td>
    <td width="33%" valign="top">
      <img src="docs/summary.jpg" width="100%" alt="Summary: accuracy for both players, Replay with a Video (MP4) or GIF choice, key moments"><br>
      <b>5. See the big picture.</b> Accuracy for both players and the key moments, each one tap away from the board. Send the replay to your chat as an MP4 video or a GIF.
    </td>
    <td width="33%" valign="top">
      <img src="docs/counts.jpg" width="100%" alt="Every move: grades per player, from Brilliant to Blunder"><br>
      <b>6. Count it up.</b> How many moves of each grade each player made.
    </td>
  </tr>
</table>

### Share card and replay

The bot also sends a picture of the game to share, and the replay video: the board plays the game move by move, a grade on every move, the eval graph drawn as it goes, and a summary at the end.

<img src="docs/card.png" width="720" alt="Share card: Adolf Anderssen won, accuracy 84.5 to 77.2, who was better move by move with the key moves marked, the count of each grade">

*Screens show the Immortal Game, Anderssen vs Kieseritzky, London 1851. The game list shows Hikaru Nakamura's public Chess.com games.*

## How it works

```
Telegram ── bot (grammY, long polling) ──┐
                                         ├─ app: Mini App server + JSON API + SQLite cache
Telegram Mini App ── cloudflared tunnel ─┘        │
                                                   └─ HTTP ─ worker: Stockfish 19 pool (up to 12 engines)
```

- **Games** come only from official APIs: the Chess.com Published-Data API (player archives) and the Lichess export API. A Chess.com link carries no username, so the bot asks once for yours and finds the game in your archive.
- **Analysis** runs in a separate worker process on `127.0.0.1`. Every position is searched at depth 16 with MultiPV 3 (the best move plus two alternatives) by a pool of Stockfish engines, capped at 1.5M nodes per position so one hard position cannot hold up the report. Each position starts with a fresh hash, so the same game always gets the same report. A 100-ply game takes about 9 s on a 16-core laptop. Classes use the loss of winning chances (Lichess win-% model), plus rules for misses, only-moves and sacrifices. Every line shown is engine output.
- **Security:** every Mini App API call carries Telegram `initData`, checked with HMAC; only allowed Telegram users get answers; the worker never listens outside localhost; the bot token lives in `.env` only and is redacted from logs; strict CSP on the Mini App.
- **Explanations:** the reason for each move is read off the engine line, not guessed from the board: who takes what, what is attacked, when material changes hands, when mate comes. A test plays every line shown and checks each claim against it.
- **Media:** the share card and replay frames are SVG rendered with resvg; frames are joined into MP4 with ffmpeg in a child process, so the bot never blocks. The replay goes to the chat as a video or a GIF.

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

## Contact

Telegram [@kalilaisatay](https://t.me/kalilaisatay), email isatay97.k@gmail.com. Write if you want to test the bot or talk about the project.
