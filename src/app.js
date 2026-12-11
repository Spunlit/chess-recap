import { randomBytes } from 'node:crypto';
// Entry point: `npm run app`. Starts the Mini App server, the cloudflared tunnel and the bot.
// The analysis worker is a separate process (`npm run worker`), reached at WORKER_URL.
import fs from 'node:fs';
import { openStore } from './server/store.js';
import { createJobs } from './server/jobs.js';
import { createWeb } from './server/web.js';
import { startTunnel, startNamedTunnel } from './server/tunnel.js';
import { createBot } from './bot/bot.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const token = process.env.BOT_TOKEN;
if (!token || token.includes('put-your')) { console.error('BOT_TOKEN is missing in .env'); process.exit(1); }

const port = Number(process.env.APP_PORT) || 8787;
const store = openStore();
const jobs = createJobs({ store });

// Access: ALLOWED_USERS (comma-separated Telegram ids) + the owner, who is the first /start when the list is empty.
const allowed = new Set((process.env.ALLOWED_USERS || '').split(',').map((s) => Number(s.trim())).filter(Boolean));
const owner = () => Number(store.getSetting('owner')) || null;
const isAllowed = (id) => allowed.has(id) || owner() === id;
// The first owner proves they run this app: the claim link with a secret code is printed only in this console.
const claimCode = store.getSetting('claim_code') || (() => { const c = randomBytes(9).toString('hex'); store.setSetting('claim_code', c); return c; })();
const claimOwner = (id, code) => {
  if (allowed.size || owner() || code !== claimCode) return false;
  store.setSetting('owner', id);
  console.log(`[app] owner set to Telegram id ${id}. Add friends with ALLOWED_USERS in .env`);
  return true;
};

const cardMaker = (await import('./render/card.js')).renderCard;
const videoMaker = process.env.VIDEO === 'off' ? null : (await import('./render/video-process.js')).renderVideoInProcess;

let publicUrl = process.env.PUBLIC_URL || null;
let bot = null;
const web = createWeb({ store, jobs, botToken: token, isAllowed, staticDir: 'miniapp/dist', card: cardMaker, share: (uid, report, opts) => bot.sendMedia(uid, report, opts) });
await new Promise((r) => web.listen(port, '127.0.0.1', r));
console.log(`[app] Mini App server on http://127.0.0.1:${port}`);

// Never print the bot token: grammY puts the API URL (with the token) into network errors.
const hide = (x) => String(x?.stack || x?.message || x).split(token).join('<token>');
for (const m of ['log', 'error', 'warn']) { const orig = console[m].bind(console); console[m] = (...a) => orig(...a.map((v) => (typeof v === 'string' ? v.split(token).join('<token>') : v instanceof Error || v?.error ? hide(v) : v))); }
process.on('unhandledRejection', (e) => console.error('[app] unhandled', hide(e)));

// Telegram calls at startup are retried: a flaky network must not stop the app.
async function retry(what, fn, tries = 6) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= tries) { console.error(`[app] ${what} failed: ${hide(e.message)}`); return null; }
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

bot = createBot({ token, store, jobs, isAllowed, claimOwner, publicUrl: () => publicUrl, makeCard: cardMaker, makeVideo: videoMaker });
retry('setMyCommands', () => bot.api.setMyCommands([
  { command: 'start', description: 'How to use' },
  { command: 'nick', description: 'Your saved nicknames' },
  { command: 'forget', description: 'Forget my nicknames' },
]));

let tunnel = null;
const setMenu = (url) => retry('setChatMenuButton', () => bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Open', web_app: { url } } }));
if (process.env.TUNNEL_TOKEN && process.env.TUNNEL !== 'off') {
  if (!publicUrl) { console.error('TUNNEL_TOKEN needs PUBLIC_URL: the https address the tunnel serves'); process.exit(1); }
  tunnel = startNamedTunnel(process.env.TUNNEL_TOKEN);
}
if (publicUrl) await setMenu(publicUrl);
else if (process.env.TUNNEL !== 'off') {
  tunnel = startTunnel(`http://127.0.0.1:${port}`);
  tunnel.url.then(async (url) => {
    publicUrl = url;
    console.log(`[app] public URL ${url}`);
    await setMenu(url);
  }).catch((e) => console.error('[tunnel]', e.message));
}

let stopping = false;
async function startBot() {
  try {
    await bot.start({ drop_pending_updates: true, onStart: (me) => {
      console.log(`[bot] @${me.username} is running`);
      if (!allowed.size && !owner()) console.log(`[app] No owner yet. Open this link on your phone to become the owner: https://t.me/${me.username}?start=${claimCode}`);
    } });
  } catch (e) {
    if (stopping) return;
    console.error(`[bot] could not reach Telegram (${hide(e.message)}), retrying in 5 s`);
    setTimeout(startBot, 5000);
  }
}
startBot();

const stop = async () => { stopping = true; try { await bot.stop(); } catch {} tunnel?.stop(); web.close(); store.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
