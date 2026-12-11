// One command for demos: builds the Mini App if needed, then runs the worker and the app
// (bot + Mini App server + tunnel). Ctrl+C or closing the window stops everything.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';

// In Docker the settings come from the environment, not from a .env file
if (!fs.existsSync('.env') && !process.env.BOT_TOKEN) { console.error('No .env file. Copy .env.example to .env and put the bot token in it.'); process.exit(1); }
if (!fs.existsSync('node_modules')) { console.log('Installing packages…'); execSync('npm ci', { stdio: 'inherit' }); }
if (!fs.existsSync('miniapp/dist/index.html')) { console.log('Building the Mini App…'); execSync('npx vite build', { stdio: 'inherit' }); }

const kids = [];
const run = (name, file) => {
  const p = spawn(process.execPath, [file], { stdio: 'inherit' });
  p.on('exit', (code) => { console.log(`[start] ${name} stopped (${code})`); stopAll(); });
  kids.push(p);
};
let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  // Kill whole process trees: the worker owns Stockfish engines, the app owns cloudflared
  for (const k of kids) {
    if (k.exitCode !== null) continue;
    if (process.platform === 'win32') spawn('taskkill', ['/T', '/F', '/PID', String(k.pid)], { stdio: 'ignore' });
    else k.kill();
  }
  setTimeout(() => process.exit(0), 2000);
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
process.on('SIGHUP', stopAll);

run('worker', 'src/worker/server.js');
setTimeout(() => run('app', 'src/app.js'), 800);
console.log('[start] ChessRecap is starting. Open @chessrecapbot in Telegram. Press Ctrl+C to stop.');
