// Analysis worker as a tiny HTTP service. Listens on localhost only; the bot talks to it by URL,
// so moving the worker to another machine later is a config change (WORKER_URL).
//   POST /jobs        { game: { id, pgn, platform?, url? } }  -> 202 { job }
//   GET  /jobs/:job   -> { status: queued|running|done|error, done, total, ahead, report?, error? }
//   GET  /health      -> { ok, queue }
import http from 'node:http';
import { analyzeGame } from '../analysis/analyze.js';

const MAX_BODY = 256 * 1024;
const KEEP_MS = 10 * 60 * 1000;

export function createWorker({ pool, depth } = {}) {
  const jobs = new Map(); // job id (= game id) -> job
  const queue = [];
  let busy = false;

  async function pump() {
    if (busy || !queue.length) return;
    busy = true;
    const job = queue.shift();
    job.status = 'running';
    try {
      job.report = await analyzeGame(job.game, { pool, depth, onProgress: (d, t) => { job.done = d; job.total = t; } });
      job.status = 'done';
    } catch (e) {
      job.status = 'error';
      job.error = String(e.message || e);
    }
    job.finishedAt = Date.now();
    busy = false;
    for (const [id, j] of jobs) if (j.finishedAt && Date.now() - j.finishedAt > KEEP_MS) jobs.delete(id);
    pump();
  }

  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, queue: queue.length, busy });

    if (req.method === 'POST' && url.pathname === '/jobs') {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { send(res, 413, { error: 'too large' }); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        if (res.writableEnded) return;
        let game;
        try { game = JSON.parse(Buffer.concat(chunks).toString('utf8')).game; } catch { return send(res, 400, { error: 'bad json' }); }
        if (!game || typeof game.id !== 'string' || typeof game.pgn !== 'string' || !/^[\w-]{3,64}$/.test(game.id)) return send(res, 400, { error: 'bad game' });
        const existing = jobs.get(game.id);
        if (existing && existing.status !== 'error') return send(res, 202, { job: game.id });
        const job = { id: game.id, game, status: 'queued', done: 0, total: 0 };
        jobs.set(game.id, job);
        queue.push(job);
        send(res, 202, { job: game.id });
        pump();
      });
      return;
    }

    const m = url.pathname.match(/^\/jobs\/([\w-]{3,64})$/);
    if (req.method === 'GET' && m) {
      const job = jobs.get(m[1]);
      if (!job) return send(res, 404, { error: 'no such job' });
      const ahead = job.status === 'queued' ? queue.indexOf(job) + (busy ? 1 : 0) : 0;
      return send(res, 200, { status: job.status, done: job.done, total: job.total, ahead, report: job.report, error: job.error, pgn: job.status === 'done' ? undefined : job.game.pgn });
    }
    send(res, 404, { error: 'not found' });
  });

  return server;
}
