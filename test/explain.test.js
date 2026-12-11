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

test('no "misses" when the played move wins the same material', () => {
  // Bxd5 takes the queen as well as the engine's Nxd5
  const { rs } = run({
    fen: '4k3/8/8/3q4/8/1BN5/8/4K3 w - - 0 1',
    uci: 'b3d5', reply: pv('e8d7', 'c3e4', 'd7e7', 'e1e2', 'e7d7', 'e2e3'), best: pv('c3d5', 'e8d7'),
    before: 99, after: 98, cls: 'excellent', afterCp: 900,
  });
  assert.doesNotMatch(rs.head, /misses/);
});

test('en passant: the pawn left unprotected is named on its own square', () => {
  const { rs } = run({
    fen: '7k/8/8/8/3p4/8/4P3/7K w - - 0 1',
    uci: 'e2e4', reply: pv('d4e3', 'h1g1', 'e3e2', 'g1f2', 'h8g7', 'f2e2'), best: pv('h1g1', 'h8g7'),
    before: 50, after: 30, cls: 'mistake', afterCp: -150,
  });
  assert.doesNotMatch(rs.head + rs.why[0].text, /on e3/);
});

test('a promotion is not counted as material won by the other side', () => {
  // Kd2 is met by b1=Q: White wins nothing back, so nothing is "given back"
  const { rs } = run({
    fen: '7k/8/8/8/8/R7/1p6/4K3 w - - 0 1',
    uci: 'a3a8', reply: pv('h8g7', 'a8b8', 'g7f6', 'b8b2'), best: pv('e1d2', 'b2b1q', 'a3a8', 'h8h7'),
    before: 30, after: 10, cls: 'mistake', afterCp: -500,
  });
  assert.doesNotMatch(rs.why[1].text, /gives back material worth 8/);
});

test('a mate claim shows every ply of the mate on its line', () => {
  // "allows mate in 5" needs the move plus 9 more plies; the engine line here is 12 plies long
  const fen = '4k3/8/8/8/8/8/8/R3K3 b - - 0 1';
  const reply = pv('a1a7', 'd8e8', 'e1e2', 'e8f8', 'e2e3', 'f8g8', 'e3f4', 'g8h8', 'f4g5', 'h8g8', 'g5g6');
  const res = { cls: 'blunder', loss: 50, before: 50, after: 0, afterScore: { mate: -5 }, bestUci: 'e8f8', chance: null };
  const rs = reasonsFor({ fenBefore: fen, uci: 'e8d8', color: 'b', res, pre: { lines: [{ score: { cp: -900 }, pv: pv('e8f8') }] }, post: { lines: [{ score: { mate: 5 }, pv: reply }] } });
  assert.equal(rs.why[0].line.length, 10);
  assert.match(rs.why[0].text, /mates in 5/);
});
