import { Chess } from 'chess.js';

// Bridge between the app and the analysis worker: cached reports come from SQLite,
// new games go to the worker, finished reports are saved once.
export function createJobs({ store, workerUrl = process.env.WORKER_URL || 'http://127.0.0.1:8788' }) {
  async function request(game) {
    if (store.getReport(game.id)) return { status: 'done' };
    const r = await fetch(`${workerUrl}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game }) });
    if (!r.ok) throw new Error(`worker refused the game (${r.status})`);
    return { status: 'queued' };
  }

  async function status(id) {
    if (store.getReport(id)) return { status: 'done' };
    const r = await fetch(`${workerUrl}/jobs/${encodeURIComponent(id)}`);
    if (r.status === 404) {
      // A report from an older analysis version: analyze it again from its own moves
      const old = store.getAnyReport(id);
      if (!old) return { status: 'unknown' };
      await request({ id, pgn: pgnOf(old), platform: old.platform || 'pgn', url: old.url });
      return { status: 'queued', done: 0, total: 0, ahead: 0 };
    }
    const s = await r.json();
    if (s.status === 'done' && s.report) { store.putReport(s.report); return { status: 'done' }; }
    return { status: s.status, done: s.done, total: s.total, ahead: s.ahead, error: s.error, pgn: s.pgn };
  }

  /** Request + poll until done; onProgress(status) on every poll. */
  async function run(game, onProgress, { intervalMs = 700, timeoutMs = 5 * 60 * 1000 } = {}) {
    await request(game);
    const t0 = Date.now();
    for (;;) {
      const s = await status(game.id);
      if (s.status === 'done') return store.getReport(game.id);
      if (s.status === 'error' || s.status === 'unknown') throw new Error(s.error || 'analysis failed');
      if (Date.now() - t0 > timeoutMs) throw new Error('analysis timed out');
      if (onProgress) await onProgress(s);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  return { request, status, run };
}

function pgnOf(r) {
  const c = new Chess(r.startFen);
  for (const m of r.moves) c.move(m.san);
  for (const [k, v] of [['White', r.white], ['Black', r.black], ['WhiteElo', r.whiteElo], ['BlackElo', r.blackElo], ['Result', r.result], ['Date', r.date], ['TimeControl', r.timeControl], ['Termination', r.termination], ['Opening', r.opening]]) if (v) c.setHeader(k, String(v));
  return c.pgn();
}
