// Short English explanations. Every move and line mentioned comes from the engine output.
import { Chess } from 'chess.js';
import { pvToSan, pvMaterialSwing, describePieces, opp, uciMove, PIECE, VALUE, targetsOf, playPv } from './chessutil.js';
import { winPct } from './engine.js';

const pct = (x) => `${Math.round(x)}%`;
export const SHOW = 6; // plies shown in every line; every claim is checked on the same plies
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// "Nxf3+ takes the knight and gives check; it wins a knight." / "Nf3 keeps the balance (52% for White)."
const sentence = (fen, uci, result) => { const f = moveFact(fen, uci); if (f.endsWith('checkmate')) return `${f}.`; return f ? `${f}; it ${result}.` : `${pvToSan(fen, [uci], 1)[0]} ${result}.`; };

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

const NAME = { w: 'White', b: 'Black' };
// "Nc3 was better" unless the cause already names the best move ("misses Nxf5, which wins ...")
const better = (head, best) => (head.startsWith(`misses ${best},`) ? '' : ` ${best} was better.`);
const LONG = 12; // plies looked at when material only changes hands later in the line
// Net material in pawns: "worth a pawn", "worth 3 pawns"
const net = (n) => (Math.abs(n) === 1 ? 'worth a pawn' : `worth ${Math.abs(n)} pawns`);
const and = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0]);
const thePiece = (t) => (t.type === 'k' ? 'the king' : `the ${PIECE[t.type]} on ${t.square}`);

/** Result of a line for the mover, judged on the plies that are shown. Reports are shared, so no "your". */
const standing = (w, me) => (w >= 60 ? `keeps ${me}'s advantage (winning chances ${pct(w)})` : w >= 40 ? `keeps the balance (${pct(w)} for ${me})` : `is ${me}'s best defence (winning chances ${pct(w)})`);

function outcome(fen, pv, mover, score) {
  const sw = pvMaterialSwing(fen, pv, mover, 10, SHOW);
  const plies = Math.max(SHOW, sw.plies);
  if (score && 'mate' in score && score.mate > 0) return { text: `forces mate in ${score.mate}`, plies: Math.max(plies, 2 * score.mate - 1) };
  const w = winPct(score);
  if (sw.swing >= 1) return { text: sw.lost.length ? `wins material ${net(sw.swing)}` : `wins ${describePieces(sw.won)}`, plies };
  if (sw.swing <= -1) return { text: `${sw.won.length ? `gives back material ${net(sw.swing)}` : `gives up ${describePieces(sw.lost)}`}, but ${standing(w, NAME[mover])}`, plies };
  return { text: standing(w, NAME[mover]), plies };
}

/** Material that changes hands on a line: first on the shown plies, then up to LONG plies. */
function swingOn(fen, line, mover) {
  const short = pvMaterialSwing(fen, line, mover, 10, SHOW);
  if (Math.abs(short.swing) >= 1) return short;
  const long = pvMaterialSwing(fen, line, mover, LONG + 4, LONG);
  return Math.abs(long.swing) >= 1 ? long : short;
}

/**
 * Why the played move is worse than the best one. Each cause is read off the engine line that is shown:
 * mate, a piece left unprotected, a fork, material lost later, a missed win of material, a new attack, or
 * (when none of these is on the line) the change in winning chances.
 * Returns { head, text, line }: head completes "it ..." in the one-line summary.
 */
function damage(fen, uci, pre, post, mover, { afterScore, after, before }) {
  const me = NAME[mover], who = NAME[opp(mover)];
  const line = [uci, ...(post.lines[0]?.pv || [])];
  if (afterScore && 'mate' in afterScore && afterScore.mate < 0) {
    const san = pvToSan(fen, line, Math.max(SHOW, 2 * -afterScore.mate)); // the move, then the mate
    return { head: `allows mate in ${-afterScore.mate}`, text: `${who} answers ${san[1]} and mates in ${-afterScore.mate}.`, line: san };
  }
  const sw = swingOn(fen, line, mover);
  const san = pvToSan(fen, line, Math.max(SHOW, sw.plies));
  const pos1 = playPv(fen, line, 1);
  const pos2 = playPv(fen, line, 2);
  const replyTargets = pos2 && line[1] ? targetsOf(pos2, line[1].slice(2, 4)) : [];

  if (sw.swing <= -1 && sw.lost.length) {
    const gain = sw.won.length ? `material ${net(sw.swing)}` : describePieces(sw.lost);
    const forked = replyTargets.filter((t) => t.type !== 'p');
    if (forked.length >= 2) {
      return { head: `walks into a fork (${san[1]})`, text: `${who} answers ${san[1]}, attacking ${and(forked.slice(0, 2).map(thePiece))} at once, and wins ${gain}.`, line: san };
    }
    let reply = null;
    try { reply = pos1 && uciMove(new Chess(pos1.fen()), line[1]); } catch { /* no reply */ }
    // En passant takes a pawn that is not on the target square
    const takenOn = reply?.flags.includes('e') ? reply.to[0] + reply.from[1] : reply?.to;
    if (reply?.captured && pos1.attackers(takenOn, mover).length === 0) {
      const piece = `the ${PIECE[reply.captured]} on ${takenOn}`;
      return { head: `leaves ${piece} unprotected`, text: `${cap(piece)} is left unprotected: ${who} answers ${san[1]} and wins ${gain}.`, line: san };
    }
    // Pieces are named only when nothing comes back; otherwise the net loss is what counts
    const lost = sw.won.length ? 'material' : describePieces(sw.lost);
    if (sw.plies <= SHOW) return { head: `loses ${lost}`, text: `${who} answers ${san[1]} and wins ${gain}.`, line: san };
    return { head: `loses ${lost} a few moves later`, text: `After ${san[1]}, ${who} wins ${gain} by force within ${Math.ceil((sw.plies - 1) / 2)} moves.`, line: san };
  }

  const best = pre.lines[0];
  const bestSw = best ? pvMaterialSwing(fen, best.pv, mover, 10, SHOW) : { swing: 0 };
  const chances = `${me}'s winning chances are ${pct(after)} instead of ${pct(before)}`;
  if (bestSw.swing >= 1 && best.pv[0] !== uci && sw.swing < 1) {
    const bestSan = pvToSan(fen, best.pv, 1)[0];
    const gain = bestSw.lost.length ? 'material' : describePieces(bestSw.won);
    return { head: `misses ${bestSan}, which wins ${gain}`, text: `It lets ${bestSan} go (see below). After ${san[1] || 'the reply'}, ${chances}.`, line: san };
  }
  // A recapture that only trades is not a new attack
  let replyTakes = false;
  try { replyTakes = !!(pos1 && uciMove(new Chess(pos1.fen()), line[1]).captured); } catch { /* no reply */ }
  if (replyTargets.length && !replyTakes) {
    const t = replyTargets.slice(0, 2).map(thePiece);
    return { head: `lets ${who} attack ${and(t)}`, text: `${who} answers ${san[1]}, attacking ${and(t)}. ${cap(chances)}.`, line: san };
  }
  const head = before >= 60 && after < 60 ? `lets ${me}'s advantage slip`
    : before >= 40 && after < 40 ? `hands ${who} the advantage`
    : before >= 60 ? `gives away part of ${me}'s advantage` : `makes ${me}'s position worse`;
  return { head, text: `After ${san[1] || 'the reply'}, ${chances}.`, line: san };
}

/**
 * Reasons and alternatives for one move. Every claim is computed from the line it is shown with.
 * Returns { head, why: [{label, text, line}], alts: [{san, uci, cls, line}] } — lines are SAN from fenBefore;
 * head is the cause in a few words, for the one-line summary.
 */
export function reasonsFor({ fenBefore, uci, color, res, pre, post }) {
  const { cls, before, bestUci } = res;
  if (cls === 'book' || !pre.lines.length) return { head: '', why: [], alts: [] };
  const why = [];
  let head;
  if (uci === bestUci) {
    const line = [uci, ...(post.lines[0]?.pv || [])];
    const o = outcome(fenBefore, line, color, pre.lines[0].score);
    head = o.text;
    why.push({ label: 'Why it works', text: sentence(fenBefore, uci, o.text), line: pvToSan(fenBefore, line, o.plies) });
    const second = pre.lines[1];
    if (cls === 'great' && second) {
      why.push({ label: 'Only move', text: `The next best, ${pvToSan(fenBefore, second.pv, 1)[0]}, gives only ${pct(winPct(second.score))} instead of ${pct(before)}.`, line: pvToSan(fenBefore, second.pv, SHOW) });
    }
  } else {
    const d = damage(fenBefore, uci, pre, post, color, res);
    head = d.head;
    const fact = moveFact(fenBefore, uci);
    why.push({ label: 'The problem', text: fact ? `${fact}. ${d.text}` : d.text, line: d.line });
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
    .filter((x) => x.san);
  return { head, why, alts };
}

/**
 * ctx: { fenBefore, fenAfter, color, res, pre, post, opening, head } — head is reasonsFor's cause, so the
 * one-line summary and the reasons below it never disagree.
 * Returns { text, line, lineFrom } — line is SAN, from the position before or after the move.
 */
export function explainMove({ fenBefore, fenAfter, color, res, pre, post, opening, head }) {
  const bestLine = pvToSan(fenBefore, pre.lines[0].pv, 6);
  const best = bestLine[0];
  const reply = post.lines[0] ? pvToSan(fenAfter, post.lines[0].pv, 6) : [];
  const { cls, chance, afterScore, before, after } = res;
  const them = NAME[opp(color)], me = NAME[color];

  switch (cls) {
    case 'book':
      return { text: opening ? `Opening theory (${opening}).` : 'Opening theory.', line: [], lineFrom: 'after' };
    case 'brilliant':
      if (afterScore && 'mate' in afterScore && afterScore.mate > 0) return { text: `A brilliant sacrifice that forces mate in ${afterScore.mate + 1}.`, line: reply, lineFrom: 'after' };
      return { text: 'A brilliant sacrifice: the piece can be taken, but the position holds up.', line: reply, lineFrom: 'after' };
    case 'great':
      return { text: head ? `The only good move here: it ${head}.` : 'The only good move here.', line: reply, lineFrom: 'after' };
    case 'best':
      return { text: head ? `The engine's top choice: it ${head}.` : "The engine's top choice.", line: reply, lineFrom: 'after' };
    case 'excellent':
    case 'good':
      return { text: `A solid move. ${best} was a little more precise.`, line: bestLine, lineFrom: 'before' };
    case 'inaccuracy':
      return { text: head ? `An inaccuracy: it ${head}.${better(head, best)}` : `An inaccuracy. ${best} was better.`, line: bestLine, lineFrom: 'before' };
    case 'miss': {
      if (chance?.type === 'mate') return { text: `${me} missed mate in ${chance.n}, starting with ${best}.`, line: bestLine, lineFrom: 'before' };
      if (chance?.type === 'tactic') return { text: `${me} missed ${best}, which wins material.`, line: bestLine, lineFrom: 'before' };
      return { text: `${them} had just erred, and this misses the punishment. ${best} was much stronger.`, line: bestLine, lineFrom: 'before' };
    }
    case 'mistake':
    case 'blunder': {
      const word = cls === 'blunder' ? 'A blunder' : 'A mistake';
      if (afterScore && 'mate' in afterScore && afterScore.mate < 0) {
        return { text: `${word}: this allows mate in ${-afterScore.mate} (${reply[0]}). ${best} was needed.`, line: reply, lineFrom: 'after' };
      }
      if (chance?.type === 'mate') {
        return { text: `${word}: ${me} had mate in ${chance.n} with ${best}.`, line: bestLine, lineFrom: 'before' };
      }
      if (head) return { text: `${word}: it ${head}.${better(head, best)}`, line: bestLine, lineFrom: 'before' };
      return { text: `${word}: ${me}'s winning chances drop from ${pct(before)} to ${pct(after)}. ${best} was better.`, line: bestLine, lineFrom: 'before' };
    }
    default:
      return { text: '', line: [], lineFrom: 'after' };
  }
}

export function isValidLine(fen, sans) {
  const c = new Chess(fen);
  try { for (const s of sans) c.move(s); return true; } catch { return false; }
}
