// Entry point: `npm run app`. Starts the Mini App server, the cloudflared tunnel and the bot.
// The analysis worker is a separate process (`npm run worker`), reached at WORKER_URL.
import fs from 'node:fs';
import { openStore } from './server/store.js';
import { createJobs } from './server/jobs.js';
import { createWeb } from './server/web.js';
import { startTunnel } from './server/tunnel.js';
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
const claimOwner = (id) => {
  if (allowed.size || owner()) return false;
  store.setSetting('owner', id);
  console.log(`[app] owner set to Telegram id ${id}. Add friends with ALLOWED_USERS in .env`);
  return true;
};

const cardMaker = (await import('./render/card.js')).renderCard;
const videoMaker = process.env.VIDEO === 'off' ? null : (await import('./render/video-process.js')).renderVideoInProcess;

let publicUrl = process.env.PUBLIC_URL || null;
const web = createWeb({ store, jobs, botToken: token, isAllowed, staticDir: 'miniapp/dist', card: cardMaker });
await new Promise((r) => web.listen(port, '127.0.0.1', r));
console.log(`[app] Mini App server on http://127.0.0.1:${port}`);

const bot = createBot({ token, store, jobs, isAllowed, claimOwner, publicUrl: () => publicUrl, makeCard: cardMaker, makeVideo: videoMaker });
await bot.api.setMyCommands([
  { command: 'start', description: 'How to use' },
  { command: 'nick', description: 'Your saved nicknames' },
  { command: 'forget', description: 'Forget my nicknames' },
]);

let tunnel = null;
async function setMenu(url) {
  await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Open', web_app: { url } } });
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

bot.start({ drop_pending_updates: true, onStart: (me) => console.log(`[bot] @${me.username} is running`) });

const stop = async () => { try { await bot.stop(); } catch {} tunnel?.stop(); web.close(); store.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
