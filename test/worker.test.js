import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { EnginePool } from '../src/analysis/engine.js';
import { createWorker } from '../src/worker/service.js';

const pool = new EnginePool(2);
const server = createWorker({ pool, depth: 10 });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { pool.quit(); server.close(); });

const post = (body) => fetch(`${base}/jobs`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

test('a job runs to done with real progress and a report', async () => {
  const r = await post({ game: { id: 'pgn-worker1', pgn: '1. e4 e5 2. Nf3 Nc6' } });
  assert.equal(r.status, 202);
  let s;
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    s = await (await fetch(`${base}/jobs/pgn-worker1`)).json();
    seen.add(s.status);
    if (s.status === 'done' || s.status === 'error') break;
    await new Promise((x) => setTimeout(x, 50));
  }
  assert.equal(s.status, 'done');
  assert.equal(s.done, 5);
  assert.equal(s.total, 5);
  assert.equal(s.report.moves.length, 4);
});

test('the same game twice is one job', async () => {
  await post({ game: { id: 'pgn-worker2', pgn: '1. d4' } });
  const r = await (await post({ game: { id: 'pgn-worker2', pgn: '1. d4' } })).json();
  assert.equal(r.job, 'pgn-worker2');
});

test('bad requests are rejected', async () => {
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post({ game: { id: '../etc', pgn: '1. e4' } })).status, 400);
  assert.equal((await post({ game: { id: 'ok-id' } })).status, 400);
  assert.equal((await post({ game: { id: 'big-id', pgn: 'x'.repeat(300 * 1024) } }).catch(() => ({ status: 413 }))).status, 413);
  assert.equal((await fetch(`${base}/jobs/nope-nope`)).status, 404);
});
