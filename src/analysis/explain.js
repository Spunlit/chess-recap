// Short English explanations. Every move and line mentioned comes from the engine output.
import { Chess } from 'chess.js';
import { pvToSan, pvMaterialSwing, describePieces, opp } from './chessutil.js';

const pct = (x) => `${Math.round(x)}%`;

/**
 * ctx: { fenBefore, fenAfter, color, res, pre, post, opening }
 * Returns { text, line, lineFrom } — line is SAN, from the position before or after the move.
 */
export function explainMove({ fenBefore, fenAfter, color, res, pre, post, opening }) {
  const bestLine = pvToSan(fenBefore, pre.lines[0].pv, 6);
  const best = bestLine[0];
  const reply = post.lines[0] ? pvToSan(fenAfter, post.lines[0].pv, 6) : [];
  const { cls, chance, afterScore, before, after } = res;
  const them = color === 'w' ? 'Black' : 'White';

  switch (cls) {
    case 'book':
      return { text: opening ? `Opening theory (${opening}).` : 'Opening theory.', line: [], lineFrom: 'after' };
    case 'brilliant':
      if (afterScore && 'mate' in afterScore && afterScore.mate > 0) return { text: `A brilliant sacrifice that forces mate in ${afterScore.mate + 1}.`, line: reply, lineFrom: 'after' };
      return { text: 'A brilliant sacrifice: the piece can be taken, but the position holds up.', line: reply, lineFrom: 'after' };
    case 'great':
      return { text: 'The only good move here: every other move lets the advantage slip.', line: reply, lineFrom: 'after' };
    case 'best':
      return { text: "The engine's top choice.", line: reply, lineFrom: 'after' };
    case 'excellent':
    case 'good':
      return { text: `A solid move. ${best} was a little more precise.`, line: bestLine, lineFrom: 'before' };
    case 'inaccuracy':
      return { text: `Slightly imprecise. ${best} was better.`, line: bestLine, lineFrom: 'before' };
    case 'miss': {
      if (chance?.type === 'mate') return { text: `You missed mate in ${chance.n}, starting with ${best}.`, line: bestLine, lineFrom: 'before' };
      if (chance?.type === 'tactic') return { text: `You missed ${best}, which wins material.`, line: bestLine, lineFrom: 'before' };
      return { text: `${them} had just erred, and this misses the punishment. ${best} was much stronger.`, line: bestLine, lineFrom: 'before' };
    }
    case 'mistake':
    case 'blunder': {
      const word = cls === 'blunder' ? 'A blunder' : 'A mistake';
      if (afterScore && 'mate' in afterScore && afterScore.mate < 0) {
        return { text: `${word}: this allows mate in ${-afterScore.mate} (${reply[0]}). ${best} was needed.`, line: reply, lineFrom: 'after' };
      }
      if (chance?.type === 'mate') {
        return { text: `${word}: you had mate in ${chance.n} with ${best}.`, line: bestLine, lineFrom: 'before' };
      }
      if (post.lines[0]) {
        const swing = pvMaterialSwing(fenAfter, post.lines[0].pv, opp(color), 10);
        if (swing.swing >= 2 && swing.lost.length) {
          return { text: `${word}: after ${reply[0]}, ${them} wins ${describePieces(swing.lost)}. ${best} was better.`, line: reply, lineFrom: 'after' };
        }
      }
      return { text: `${word}: your winning chances drop from ${pct(before)} to ${pct(after)}. ${best} was better.`, line: bestLine, lineFrom: 'before' };
    }
    default:
      return { text: '', line: [], lineFrom: 'after' };
  }
}

export function isValidLine(fen, sans) {
  const c = new Chess(fen);
  try { for (const s of sans) c.move(s); return true; } catch { return false; }
}
