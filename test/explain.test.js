// Causes of bad moves, without the engine: hand-written positions and lines stand in for engine output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reasonsFor, explainMove } from '../src/analysis/explain.js';

const pv = (...m) => m;
function run({ fen, uci, reply, best, before = 55, after = 15, cls = 'blunder', afterCp = -400 }) {
  const res = { cls, loss: before - after, before, after, afterScore: { cp: afterCp }, bestUci: best[0], chance: null };
  const pre = { lines: [{ score: { cp: 40 }, pv: best }] };
  const post = { lines: [{ score: { cp: -afterCp }, pv: reply }] };
  const rs = reasonsFor({ fenBefore: fen, uci, color: fen.split(' ')[1], res, pre, post });
  const ex = explainMove({ fenBefore: fen, fenAfter: fen, color: fen.split(' ')[1], res, pre, post, opening: null, head: rs.head });
  return { rs, ex };
}

test('a piece left unprotected is named, with the capture that wins it', () => {
  // 3.Ba6?? b7xa6: nothing defends a6
  const { rs, ex } = run({
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    uci: 'f1a6', reply: pv('b7a6', 'd2d3', 'g8f6', 'b1c3', 'f8c5', 'e1g1'), best: pv('f1c4', 'g8f6'),
  });
  assert.equal(rs.head, 'leaves the bishop on a6 unprotected');
  assert.match(rs.why[0].text, /Black answers bxa6 and wins a bishop/);
  assert.deepEqual(rs.why[0].line.slice(0, 2), ['Ba6', 'bxa6']);
  assert.match(ex.text, /^A blunder: it leaves the bishop on a6 unprotected\. Bc4 was better\.$/);
});

test('a fork is named with both targets', () => {
  // 1.h3?? Nc2+ forks the king and the queen on a1
  const { rs } = run({
    fen: '4k3/8/8/8/1n6/8/7P/Q3K3 w - - 0 1',
    uci: 'h2h3', reply: pv('b4c2', 'e1d2', 'c2a1', 'd2c1', 'e8d7', 'c1b2'), best: pv('a1a8', 'e8e7'),
  });
  assert.equal(rs.head, 'walks into a fork (Nc2+)');
  assert.match(rs.why[0].text, /Black answers Nc2\+, attacking the king and the queen on a1 at once, and wins a queen/);
});

test('a missed win of material is named, without claiming a loss', () => {
  // The queen on d5 hangs to Nxd5; White plays Ke2 instead and loses nothing
  const { rs } = run({
    fen: '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1',
    uci: 'e1e2', reply: pv('d5e6', 'e2f2', 'e8d7', 'f2g3', 'd7c7', 'g3h4'), best: pv('c3d5', 'e8d7'),
    before: 99, after: 30, afterCp: -100,
  });
  assert.equal(rs.head, 'misses Nxd5, which wins a queen');
  assert.doesNotMatch(rs.why[0].text, /wins/);
  assert.equal(rs.why[1].label, 'Best: Nxd5');
});

test('without material on the line, the text says what changed, from the mover’s side', () => {
  const { rs, ex } = run({
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    uci: 'e1e2', reply: pv('b8c6', 'd2d3', 'g8f6', 'b1c3', 'f8c5', 'c1g5'), best: pv('g1f3', 'b8c6'),
    before: 55, after: 35, cls: 'mistake', afterCp: -150,
  });
  assert.equal(rs.head, 'hands Black the advantage');
  assert.match(rs.why[0].text, /White's winning chances are 35% instead of 55%/);
  assert.doesNotMatch(ex.text + rs.why.map((w) => w.text).join(' '), /\byour?\b/i, 'reports are shared, so no "your"');
});
