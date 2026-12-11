// HTTP server for the Mini App: static files + a small JSON API.
// Every /api call must carry Telegram initData (header X-Init-Data) from an allowed user.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { verifyInitData } from './initdata.js';
import { parseInput } from '../shared/sources.js';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://api.chess.com https://lichess.org",
  "frame-ancestors https://web.telegram.org https://*.telegram.org",
  "base-uri 'none'", "form-action 'none'",
].join('; ');
const ID_RE = /^[\w-]{3,64}$/;
const NICK_RE = /^[A-Za-z0-9_-]{2,30}$/;

export function createWeb({ store, jobs, botToken, isAllowed, staticDir, card, share }) {
  const sharing = new Set(); // tg ids with a video on the way
  const root = path.resolve(staticDir);

  const json = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  function auth(req) {
    const host = (req.headers.host || '').split(':')[0];
    if (process.env.DEV_NO_AUTH === '1' && (host === '127.0.0.1' || host === 'localhost')) return { id: 0, dev: true };
    const v = verifyInitData(req.headers['x-init-data'], botToken);
    if (!v.ok || !isAllowed(v.user.id)) return null;
    return v.user;
  }

  function readBody(req, max = 300 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > max) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
      req.on('error', reject);
    });
  }

  async function api(req, res, url) {
    const user = auth(req);
    if (!user) return json(res, 401, { error: 'unauthorized' });
    const p = url.pathname;

    if (p === '/api/me' && req.method === 'GET') return json(res, 200, { nicks: store.getNicks(user.id) });
    if (p === '/api/me' && req.method === 'PUT') {
      const b = await readBody(req);
      if (!['chesscom', 'lichess'].includes(b.platform) || (b.nick && !NICK_RE.test(b.nick))) return json(res, 400, { error: 'bad nick' });
      store.setNick(user.id, b.platform, b.nick || null);
      return json(res, 200, { nicks: store.getNicks(user.id) });
    }
    if (p === '/api/me' && req.method === 'DELETE') { store.forget(user.id); return json(res, 200, { nicks: store.getNicks(user.id) }); }

    if (p === '/api/analyze' && req.method === 'POST') {
      const { game } = await readBody(req);
      if (!game || !ID_RE.test(game.id || '') || typeof game.pgn !== 'string' || parseInput(game.pgn).kind !== 'pgn') return json(res, 400, { error: 'bad game' });
      const clean = { id: game.id, pgn: game.pgn, platform: ['chesscom', 'lichess', 'pgn'].includes(game.platform) ? game.platform : 'pgn', url: typeof game.url === 'string' && /^https:\/\/(www\.chess\.com|lichess\.org)\//.test(game.url) ? game.url : null };
      return json(res, 202, { id: clean.id, ...(await jobs.request(clean)) });
    }

    let m = p.match(/^\/api\/status\/([\w-]{3,64})$/);
    if (m && req.method === 'GET') return json(res, 200, await jobs.status(m[1]));

    m = p.match(/^\/api\/share\/([\w-]{3,64})$/);
    if (m && req.method === 'POST') {
      // Target is always the verified user from initData, never a value from the request
      const r = store.getReport(m[1]);
      if (!r) return json(res, 404, { error: 'not ready' });
      if (!share) return json(res, 501, { error: 'sharing is off' });
      if (sharing.has(user.id)) return json(res, 429, { error: 'already sending' });
      const body = await readBody(req).catch(() => null);
      const format = body?.format === 'gif' ? 'gif' : 'mp4';
      sharing.add(user.id);
      try { await share(user.id, r, { format }); return json(res, 200, { ok: true }); }
      catch (e) { console.error('[share]', e.message); return json(res, 502, { error: 'could not send to the chat' }); }
      finally { sharing.delete(user.id); }
    }

    m = p.match(/^\/api\/report\/([\w-]{3,64})$/);
    if (m && req.method === 'GET') {
      const r = store.getReport(m[1]);
      return r ? json(res, 200, r) : json(res, 404, { error: 'not ready' });
    }
    return json(res, 404, { error: 'not found' });
  }

  function serveStatic(res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';
    const file = path.resolve(root, '.' + rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('not found');
    }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    fs.createReadStream(file).pipe(res);
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
      serveStatic(res, url);
    } catch (e) {
      if (!res.headersSent) json(res, e.message === 'too large' ? 413 : e.message === 'bad json' ? 400 : 500, { error: e.message === 'too large' || e.message === 'bad json' ? e.message : 'server error' });
      if (!['too large', 'bad json'].includes(e.message)) console.error('[web]', e);
    }
  });
}
