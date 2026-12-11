import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { EnginePool } from '../src/analysis/engine.js';
import { analyzeGame } from '../src/analysis/analyze.js';
import { CLASS_ORDER } from '../src/shared/classes.js';

const pool = new EnginePool(4);
after(() => pool.quit());

// Scholar's mate: 3...Nf6?? allows 4.Qxf7#.
const SCHOLAR = `[White "alice"]
[Black "bob"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;

test('scholar mate: book start, the blunder, the mate, counts and text', async () => {
  const progress = [];
  const r = await analyzeGame({ id: 'pgn-test', pgn: SCHOLAR }, { pool, depth: 12, onProgress: (d, t) => progress.push([d, t]) });

  assert.equal(r.moves.length, 7);
  assert.equal(r.moves[0].cls, 'book', '1.e4 is theory');
  assert.equal(r.moves[1].cls, 'book', '1...e5 is theory');
  assert.equal(r.moves[5].san, 'Nf6');
  assert.equal(r.moves[5].cls, 'blunder');
  assert.match(r.moves[5].text, /mate/i, 'blunder text mentions the mate');
  assert.deepEqual(r.moves[5].line.slice(0, 1), ['Qxf7#'], 'line after the blunder is the engine refutation');
  assert.equal(r.moves[6].san, 'Qxf7#');
  assert.equal(r.moves[6].cls, 'best');

  // counts are per side and cover every move
  const total = (s) => Object.values(r.summary[s].counts).reduce((a, b) => a + b, 0);
  assert.equal(total('w') + total('b'), 7);
  assert.equal(r.summary.b.counts.blunder, 1);
  for (const k of Object.keys(r.summary.w.counts)) assert.ok(CLASS_ORDER.includes(k));
  assert.ok(r.summary.w.accuracy > r.summary.b.accuracy);

  // eval graph: one point per position, from White's side
  assert.equal(r.evals.length, 8);
  assert.equal(r.evals.at(-1), 1000, 'mate for white is clipped to +1000');

  // progress is real: ends at total
  assert.deepEqual(progress.at(-1), [8, 8]);
  assert.equal(r.white, 'alice');
  assert.equal(r.result, '1-0');
});

test('missed mate in one, still winning, is a miss with the mating move named', async () => {
  // Back-rank mate Ra8# is on; White plays Kf1 and stays a rook up.
  const pgn = `[SetUp "1"]
[FEN "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]

1. Kf1`;
  const r = await analyzeGame({ id: 'pgn-miss', pgn }, { pool, depth: 12 });
  const m = r.moves[0];
  assert.equal(m.cls, 'miss');
  assert.equal(m.best.san, 'Ra8#');
  assert.match(m.text, /missed mate in 1/i);
  assert.deepEqual(m.line.slice(0, 1), ['Ra8#']);
});

test('missed mate that also ruins the position stays a blunder', async () => {
  // 4.Qf3 skips Qxf7# and leaves White worse.
  const r = await analyzeGame({ id: 'pgn-miss2', pgn: '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qf3' }, { pool, depth: 12 });
  assert.equal(r.moves[6].cls, 'blunder');
  assert.match(r.moves[6].text, /mate in 1 with Qxf7#/);
});
