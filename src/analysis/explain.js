// Short English explanations. Every move and line mentioned comes from the engine output.
import { Chess } from 'chess.js';
import { pvToSan, pvMaterialSwing, describePieces, opp, uciMove, PIECE, VALUE } from './chessutil.js';
import { winPct, negate } from './engine.js';

const pct = (x) => `${Math.round(x)}%`;
export const SHOW = 6; // plies shown in every line; every claim is checked on the same plies
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// "Nxf3+ takes the knight and gives check, and wins a knight." / "Keeps the balance (52%)."
const sentence = (fen, uci, result) => { const f = moveFact(fen, uci); if (f.endsWith('checkmate')) return `${f}.`; return f ? `${f}; it ${result}.` : `${cap(result)}.`; };

/** What a move does on the board: capture, check, castling, promotion, and what it attacks. */
export function moveFact(fen, uci) {
  const c = new Chess(fen);
  let m;
  try { m = uciMove(c, uci); } catch { return ''; }
  if (m.san.includes('#')) return `${m.san} is checkmate`;
  const parts = [];
  if (m.captured) parts.push(`takes the ${PIECE[m.captured]}`);
  if (m.promotion) parts.push(`makes a new ${PIECE[m.promotion]}`);
  if (m.san.includes('+')) parts.push('gives check');
  // Direct threat by the moved piece: a more valuable or undefended enemy piece
  const them = opp(m.color);
  let target = null;
  for (const row of c.board()) for (const sq of row) {
    if (!sq || sq.color !== them || sq.type === 'k') continue;
    if (!c.attackers(sq.square, m.color).includes(m.to)) continue;
    const hanging = c.attackers(sq.square, them).length === 0;
    if ((VALUE[sq.type] > VALUE[m.piece] || hanging) && (!target || VALUE[sq.type] > VALUE[target.type])) target = sq;
  }
  if (target && !m.san.includes('+')) parts.push(`attacks the ${PIECE[target.type]} on ${target.square}`);
  if (!parts.length) return '';
  return `${m.san} ${parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0]}`;
}

/** Result of a line for the mover, judged on the plies that are shown. */
const standing = (w) => (w >= 60 ? `keeps your advantage (winning chances ${pct(w)})` : w >= 40 ? `keeps the balance (${pct(w)})` : `is the best defence (winning chances ${pct(w)})`);

function outcome(fen, pv, mover, score) {
  const sw = pvMaterialSwing(fen, pv, mover, 10, SHOW);
  const plies = Math.max(SHOW, sw.plies);
  if (score && 'mate' in score && score.mate > 0) return { text: `forces mate in ${score.mate}`, plies };
  const w = winPct(score);
  if (sw.swing >= 1) return { text: sw.lost.length ? `wins material (+${sw.swing})` : `wins ${describePieces(sw.won)}`, plies };
  if (sw.swing <= -1) return { text: `${sw.won.length ? `gives back material (${sw.swing})` : `gives up ${describePieces(sw.lost)}`}, but ${standing(w)}`, plies };
  return { text: standing(w), plies };
}

/** What goes wrong after the played move: the opponent's best answer, judged on the shown plies. */
function damage(fen, uci, post, mover, afterScore, after, before) {
  const line = [uci, ...(post.lines[0]?.pv || [])];
  const sw = pvMaterialSwing(fen, line, mover, 10, SHOW);
  const san = pvToSan(fen, line, Math.max(SHOW, sw.plies));
  const who = mover === 'w' ? 'Black' : 'White';
  if (afterScore && 'mate' in afterScore && afterScore.mate < 0) return { text: `${who} answers ${san[1]} and mates in ${-afterScore.mate}.`, line: san };
  if (sw.swing <= -1 && sw.lost.length) return { text: `${who} answers ${san[1] || '…'} and wins ${sw.won.length ? `material (+${-sw.swing})` : describePieces(sw.lost)}.`, line: san };
  return { text: `After ${san[1] || 'the reply'}, your winning chances are ${pct(after)} instead of ${pct(before)}.`, line: san };
}

/**
 * Reasons and alternatives for one move. Every claim is computed from the line it is shown with.
 * Returns { why: [{label, text, line}], alts: [{san, uci, cls, line}] } — lines are SAN from fenBefore.
 */
export function reasonsFor({ fenBefore, uci, color, res, pre, post }) {
  const { cls, before, after, afterScore, bestUci } = res;
  if (cls === 'book' || !pre.lines.length) return { why: [], alts: [] };
  const why = [];
  if (uci === bestUci) {
    const line = [uci, ...(post.lines[0]?.pv || [])];
    const o = outcome(fenBefore, line, color, pre.lines[0].score);
    why.push({ label: 'Why it works', text: sentence(fenBefore, uci, o.text), line: pvToSan(fenBefore, line, o.plies) });
    const second = pre.lines[1];
    if (cls === 'great' && second) {
      why.push({ label: 'Only move', text: `The next best, ${pvToSan(fenBefore, second.pv, 1)[0]}, gives only ${pct(winPct(second.score))} instead of ${pct(before)}.`, line: pvToSan(fenBefore, second.pv, SHOW) });
    }
  } else {
    const d = damage(fenBefore, uci, post, color, afterScore, after, before);
    const fact = moveFact(fenBefore, uci);
    why.push({ label: 'Your move', text: fact ? `${fact}. ${d.text}` : d.text, line: d.line });
    const best = pre.lines[0];
    const o = outcome(fenBefore, best.pv, color, best.score);
    why.push({ label: `Best: ${pvToSan(fenBefore, best.pv, 1)[0]}`, text: sentence(fenBefore, bestUci, o.text), line: pvToSan(fenBefore, best.pv, o.plies) });
  }
  const alts = pre.lines
    .map((l, i) => ({ l, i, loss: Math.max(0, before - winPct(l.score)) }))
    .filter(({ l, i, loss }) => i > 0 && l.pv[0] !== uci && loss <= 5)
    .map(({ l, loss }) => ({
      san: pvToSan(fenBefore, l.pv, 1)[0], uci: l.pv[0],
      cls: loss < 0.5 ? 'best' : loss <= 2 ? 'excellent' : 'good',
      line: pvToSan(fenBefore, l.pv, SHOW),
    }))
    .filter((a) => a.san);
  return { why, alts };
}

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
        const swing = pvMaterialSwing(fenAfter, post.lines[0].pv, opp(color), SHOW);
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
