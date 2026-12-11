# ChessRecap in one container: bot + Mini App server + analysis worker.
# Native Stockfish from Debian (several times faster than the WASM build used on Windows),
# ffmpeg for the replay video, Inter for the card and video text.
FROM node:24-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends stockfish ffmpeg fonts-inter \
 && rm -rf /var/lib/apt/lists/*

# cloudflared for the tunnel (quick or named), from the official image
COPY --from=cloudflare/cloudflared:latest /usr/local/bin/cloudflared /usr/local/bin/cloudflared

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx vite build && npm prune --omit=dev

ENV NODE_ENV=production \
    ENGINE_PATH=/usr/games/stockfish \
    DB_FILE=/app/data/recap.db
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
USER node
CMD ["node", "scripts/start.js"]
