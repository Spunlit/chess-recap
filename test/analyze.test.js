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

test('Opera game: the mating queen sacrifice 16.Qb8+ is brilliant', async () => {
  const pgn = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
  const r = await analyzeGame({ id: 'pgn-opera', pgn }, { pool, depth: 14 });
  const qb8 = r.moves.find((m) => m.san === 'Qb8+');
  assert.equal(qb8.cls, 'brilliant');
  assert.match(qb8.text, /forces mate in 2/);
  assert.equal(r.moves.at(-1).cls, 'best');
});

test('reasons and alternatives: lines are legal and claims match their lines', async () => {
  const { Chess } = await import('chess.js');
  const { VALUE } = await import('../src/analysis/chessutil.js');
  const pgn = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
  const r = await analyzeGame({ id: 'pgn-opera2', pgn }, { pool, depth: 12 });
  const mat = (c, side) => c.board().flat().filter((x) => x && x.color === side).reduce((a, x) => a + (x.type === 'k' ? 0 : VALUE[x.type]), 0);
  let checked = 0;
  for (const m of r.moves) {
    for (const item of [...m.why, ...m.alts]) {
      const c = new Chess(m.fenBefore);
      const startDiff = mat(c, m.color) - mat(c, m.color === 'w' ? 'b' : 'w');
      for (const san of item.line) c.move(san); // throws if illegal
      const diff = mat(c, m.color) - mat(c, m.color === 'w' ? 'b' : 'w') - startDiff;
      const text = item.text || '';
      if (/(\bit|^)[Ww]ins (a|an|material) /.test(text)) assert.ok(diff >= 1, `${m.san}: "${text}" but material ${diff} on ${item.line.join(' ')}`);
      if (/answers .* and wins |wins .* by force/.test(text)) assert.ok(diff <= -1, `${m.san}: "${text}" but material ${diff}`);
      if (/is checkmate/.test(text)) assert.match(item.line[0], /#$/);
      checked++;
    }
    if (m.cls !== 'book') assert.ok(m.why.length >= 1, `${m.san} has no reason`);
  }
  assert.ok(checked > 30);
  const qb8 = r.moves.find((m) => m.san === 'Qb8+');
  assert.match(qb8.why[0].text, /forces mate in 2/);
});
