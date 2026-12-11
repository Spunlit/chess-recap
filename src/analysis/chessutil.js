// Board helpers used by classification and explanations (ported from chess_trainer, English only).
import { Chess } from 'chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const opp = (c) => (c === 'w' ? 'b' : 'w');

export function uciMove(chess, uci) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
}

/** PV (uci list) -> SAN list, stops at the first illegal move. */
export function pvToSan(fen, pv, max = 99) {
  const c = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, max)) {
    try { out.push(uciMove(c, u).san); } catch { break; }
  }
  return out;
}

export function material(chess) {
  const m = { w: 0, b: 0, pieces: { w: {}, b: {} } };
  for (const row of chess.board()) for (const sq of row) {
    if (!sq || sq.type === 'k') continue;
    m[sq.color] += VALUE[sq.type];
    m.pieces[sq.color][sq.type] = (m.pieces[sq.color][sq.type] || 0) + 1;
  }
  return m;
}

/** Plays a PV and returns the material change for `color` once the captures settle. */
export function pvMaterialSwing(fen, pv, color, maxPlies = 10, minPlies = 3) {
  const c = new Chess(fen);
  const start = material(c);
  // A pawn that promotes on the line counts as the new piece from the start: promoting is not winning
  // material from the opponent, and losing the new queen is losing a queen
  const adj = { w: 0, b: 0 };
  let diff = start[color] - start[opp(color)];
  let plies = 0;
  for (let i = 0; i < Math.min(pv.length, maxPlies); i++) {
    let m;
    try { m = uciMove(c, pv[i]); } catch { break; }
    const mat = material(c);
    diff = mat[color] - mat[opp(color)];
    plies = i + 1;
    if (m.promotion) {
      adj[m.color] += VALUE[m.promotion] - 1;
      start.pieces[m.color].p -= 1;
      start.pieces[m.color][m.promotion] = (start.pieces[m.color][m.promotion] || 0) + 1;
    }
    if (!m.captured && !m.promotion && !c.inCheck() && i >= minPlies - 1) break;
  }
  const end = material(c);
  const startDiff = start[color] + adj[color] - start[opp(color)] - adj[opp(color)];
  return { plies, swing: diff - startDiff, lost: lostPieces(start, end, color), won: lostPieces(start, end, opp(color)) };
}

function lostPieces(a, b, color) {
  const lost = [];
  for (const t of ['q', 'r', 'b', 'n', 'p']) {
    const d = (a.pieces[color][t] || 0) - (b.pieces[color][t] || 0);
    for (let i = 0; i < d; i++) lost.push(t);
  }
  return lost;
}

export function describePieces(list) {
  if (!list.length) return '';
  const counts = {};
  for (const t of list) counts[t] = (counts[t] || 0) + 1;
  const parts = Object.entries(counts).map(([t, n]) => (n === 1 ? `a ${PIECE[t]}` : `${n} ${PIECE[t]}s`));
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
}

/**
 * Enemy pieces the piece on `square` attacks that are worth attacking: the king (check), a more valuable
 * piece, or an undefended one. Sorted by value, most valuable first.
 */
export function targetsOf(chess, square) {
  const me = chess.get(square);
  if (!me) return [];
  const them = opp(me.color);
  const out = [];
  for (const row of chess.board()) for (const sq of row) {
    if (!sq || sq.color !== them) continue;
    if (!chess.attackers(sq.square, me.color).includes(square)) continue;
    const defended = sq.type !== 'k' && chess.attackers(sq.square, them).length > 0;
    if (sq.type === 'k' || VALUE[sq.type] > VALUE[me.type] || !defended) out.push({ type: sq.type, square: sq.square, defended });
  }
  return out.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
}

/** Plays `n` plies of a PV and returns the position (or null if a move is illegal). */
export function playPv(fen, pv, n) {
  const c = new Chess(fen);
  try { for (const u of pv.slice(0, n)) uciMove(c, u); } catch { return null; }
  return c;
}
