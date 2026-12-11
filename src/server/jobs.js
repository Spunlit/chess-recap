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
    if (r.status === 404) return { status: 'unknown' };
    const s = await r.json();
    if (s.status === 'done' && s.report) { store.putReport(s.report); return { status: 'done' }; }
    return { status: s.status, done: s.done, total: s.total, ahead: s.ahead, error: s.error };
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
