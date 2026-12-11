// Dev only: the Mini App server without Telegram auth, on localhost, for checking pages in a browser.
// Never exposed through the tunnel. Usage: node scripts/dev-web.js  ->  http://127.0.0.1:8790
import fs from 'node:fs';
import { openStore } from '../src/server/store.js';
import { createJobs } from '../src/server/jobs.js';
import { createWeb } from '../src/server/web.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
process.env.DEV_NO_AUTH = '1';
const store = openStore();
const web = createWeb({ store, jobs: createJobs({ store }), botToken: process.env.BOT_TOKEN || 'dev', isAllowed: () => false, staticDir: 'miniapp/dist' });
web.listen(8790, '127.0.0.1', () => console.log('[dev-web] http://127.0.0.1:8790 (no auth, localhost only)'));
