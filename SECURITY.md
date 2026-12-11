# Security

## Reporting

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Do not open a public issue.

## What is protected and how

- **Bot token:** read from `.env` only (never committed, see `.gitignore`); redacted from all logs. If it ever leaks, revoke it in @BotFather (`/revoke`) first.
- **Mini App API:** every request must carry Telegram `initData`; the server checks its HMAC signature with the bot token and its age (24 h), then checks the user against the allow-list.
- **Analysis worker:** listens on `127.0.0.1` only, accepts bounded JSON bodies and strict game ids.
- **Data kept:** cached reports and, per Telegram user, the Chess.com / Lichess usernames they chose to save (`/forget` deletes them). Nothing else.
- **Upstream sites:** only official public APIs of Chess.com and Lichess.
- **Web page:** Content-Security-Policy limits scripts to this site and Telegram's Mini App script, and network calls to this site, Chess.com and Lichess.
