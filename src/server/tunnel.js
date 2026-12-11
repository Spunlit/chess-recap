// cloudflared quick tunnel: a public HTTPS URL for the local Mini App, no account needed.
// The URL changes on every start; the bot picks it up and updates its buttons.
// For a URL that never changes, use a named tunnel (startNamedTunnel) with PUBLIC_URL.
import { spawn } from 'node:child_process';

export function startTunnel(localUrl, { bin = process.env.CLOUDFLARED || 'cloudflared', timeoutMs = 60000 } = {}) {
  const proc = spawn(bin, ['tunnel', '--no-autoupdate', '--url', localUrl], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const url = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('cloudflared did not give a URL in time')), timeoutMs);
    const onData = (d) => {
      const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', (e) => { clearTimeout(timer); reject(e); });
    proc.on('exit', (c) => { clearTimeout(timer); reject(new Error(`cloudflared exited (${c})`)); });
  });
  return { proc, url, stop: () => proc.kill() };
}

/** Cloudflare named tunnel (free account + your domain): the URL is fixed, so it is PUBLIC_URL. */
export function startNamedTunnel(token, { bin = process.env.CLOUDFLARED || 'cloudflared' } = {}) {
  const proc = spawn(bin, ['tunnel', '--no-autoupdate', 'run'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, env: { ...process.env, TUNNEL_TOKEN: token } });
  proc.stderr.on('data', (d) => { if (/ERR|error/.test(String(d))) console.error('[tunnel]', String(d).trim().slice(0, 300)); });
  // Without the tunnel the bot is unreachable: exit, so Docker (restart: unless-stopped) starts it again
  proc.on('exit', (c) => { console.error(`[tunnel] cloudflared exited (${c})`); process.exit(1); });
  return { proc, stop: () => proc.kill() };
}
