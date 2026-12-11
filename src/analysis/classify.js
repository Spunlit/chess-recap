// Move classification by loss of winning chances (ported from chess_trainer).
import { Chess } from 'chess.js';
import { winPct, negate } from './engine.js';
import { VALUE, opp, pvMaterialSwing, uciMove } from './chessutil.js';

export const MATE_MISS_MAX = 5;

/**
 * pre:  engine lines for the position before the move (multipv >= 2), scores for the mover
 * post: engine lines after the move, scores for the opponent
 * Returns { cls, loss, before, after, afterScore, bestUci, chance }
 */
export function classifyMove({ fenBefore, uci, pre, post, prevCls, isBook }) {
  const best = pre.lines[0];
  const bestUci = best.pv[0];
  const before = winPct(best.score);
  const afterScore = post.lines.length ? negate(post.lines[0].score) : terminalScore(fenBefore, uci);
  const after = winPct(afterScore);
  const loss = Math.max(0, before - after);

  let cls;
  if (isBook) cls = 'book';
  else if (uci === bestUci || loss < 0.5) cls = 'best';
  else if (loss <= 2) cls = 'excellent';
  else if (loss <= 5) cls = 'good';
  else if (loss <= 10) cls = 'inaccuracy';
  else if (loss <= 20) cls = 'mistake';
  else cls = 'blunder';

  // Miss: the opponent just erred and we failed to punish it
  if ((prevCls === 'mistake' || prevCls === 'blunder') && loss >= 8 && before >= 60 && cls !== 'blunder') cls = 'miss';

  // Missed chances: a short forced mate or a winning tactic that was not played
  let chance = null;
  const bm = 'mate' in best.score ? best.score.mate : null;
  const am = 'mate' in afterScore ? afterScore.mate : null;
  if (!isBook && bm != null && bm > 0 && bm <= MATE_MISS_MAX && uci !== bestUci) {
    const delivered = (!post.lines.length && am === 1) || (am != null && am > 0 && am <= bm - 1);
    if (!delivered) {
      const stillMating = am != null && am > 0;
      chance = { type: 'mate', n: bm, kept: stillMating ? am : null };
      // A missed mate is a "miss" unless the move also spoiled the position (then it stays a blunder)
      if (!stillMating) { if (cls !== 'blunder' || after >= 40) cls = 'miss'; }
      else if (cls === 'best' || cls === 'excellent') cls = 'good';
    }
  } else if (!isBook && uci !== bestUci && loss >= 8 && bm == null) {
    const swing = pvMaterialSwing(fenBefore, best.pv, new Chess(fenBefore).turn(), 10);
    if (swing.swing >= 2) chance = { type: 'tactic', gain: swing.swing };
  }

  if (cls === 'best' && !isBook) {
    const second = pre.lines[1];
    if (second && before - winPct(second.score) >= 15 && before < 97 && after > 30) cls = 'great';
    // A sacrifice is brilliant if the position holds; in a won position only when it keeps a forced mate
    const keepsMate = am != null && am > 0;
    if (isSacrifice(fenBefore, uci) && after >= 45 && (before < 97 || keepsMate)) cls = 'brilliant';
  }
  return { cls, loss, before, after, afterScore, bestUci, chance };
}

function terminalScore(fenBefore, uci) {
  const c = new Chess(fenBefore);
  uciMove(c, uci);
  return c.isCheckmate() ? { mate: 1 } : { cp: 0 };
}

// A piece is left where it can be taken and we lose at least 2 points in the simple exchange.
export function isSacrifice(fenBefore, uci) {
  const c = new Chess(fenBefore);
  const me = c.turn();
  const m = uciMove(c, uci);
  if (c.isCheckmate()) return false;
  const gained = m.captured ? VALUE[m.captured] : 0;
  const piece = c.get(m.to);
  const attackers = c.attackers(m.to, opp(me));
  if (!attackers.length) return false;
  const defenders = c.attackers(m.to, me);
  const minAtt = Math.min(...attackers.map((s) => VALUE[c.get(s).type]));
  const pv = VALUE[piece.type];
  const net = !defenders.length ? gained - pv : gained - Math.max(0, pv - minAtt);
  return net <= -2 && pv >= 3;
}
