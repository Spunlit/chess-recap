// PGN -> report JSON: engine lines for every position, class + explanation for every move.
import { Chess } from 'chess.js';
import { classifyMove } from './classify.js';
import { explainMove, reasonsFor } from './explain.js';
import { isBookPosition, openingName } from './book.js';
import { pvToSan } from './chessutil.js';
import { CLASS_ORDER } from '../shared/classes.js';

export const REPORT_VERSION = 5;
// Depth 16 with 3 lines: alternatives need MultiPV 3, and an 80-ply game stays under ~15 s on 8 engines
export const DEFAULT_DEPTH = Number(process.env.ANALYSIS_DEPTH) || 16;
export const MULTIPV = 3;
// Node cap per position (~2-3 s on one engine): keeps one hard position from holding the whole report
export const NODES = Number(process.env.ANALYSIS_NODES) || 1_500_000;

const toWhiteCp = (score, fen) => {
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  if (!score) return 0;
  if ('mate' in score) return sign * (score.mate > 0 ? 1000 : -1000);
  return sign * Math.max(-1000, Math.min(1000, score.cp));
};

// Lichess accuracy formula from the win% loss of one move
const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/**
 * game: { id, pgn, platform?, url? }
 * opts: { pool, depth?, onProgress?(done, total) }
 */
export async function analyzeGame(game, { pool, depth = DEFAULT_DEPTH, onProgress } = {}) {
  const src = new Chess();
  src.loadPgn(game.pgn);
  const h = src.getHeaders();
  const history = src.history({ verbose: true });
  const startFen = h.FEN || new Chess().fen();
  const fens = [startFen, ...history.map((m) => m.after)];
  const total = fens.length;

  const positions = await pool.analyzeAll(fens, { depth, multipv: MULTIPV, nodes: NODES }, (done) => onProgress && onProgress(done, total));
  const opening = openingName(h, fens);

  const moves = [];
  let prevCls = null;
  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    const pre = positions[i];
    const post = positions[i + 1];
    const uci = m.from + m.to + (m.promotion || '');
    const isBook = !h.FEN && i < 24 && isBookPosition(fens[i + 1]) && (i === 0 || isBookPosition(fens[i]));
    const res = classifyMove({ fenBefore: fens[i], uci, pre, post, prevCls, isBook });
    // An obvious recapture is "best", not "great", even when it is the only move
    const prev = history[i - 1];
    if (res.cls === 'great' && prev?.captured && m.captured && m.to === prev.to) res.cls = 'best';
    const rs = reasonsFor({ fenBefore: fens[i], uci, color: m.color, res, pre, post });
    const ex = explainMove({ fenBefore: fens[i], fenAfter: fens[i + 1], color: m.color, res, pre, post, opening, head: rs.head });
    const bestSan = pvToSan(fens[i], [res.bestUci], 1)[0] || null;
    moves.push({
      ply: i + 1, color: m.color, san: m.san, uci, from: m.from, to: m.to,
      fenBefore: fens[i], fenAfter: fens[i + 1],
      cls: res.cls, loss: +res.loss.toFixed(1),
      best: { san: bestSan, uci: res.bestUci },
      text: ex.text, line: ex.line, lineFrom: ex.lineFrom,
      why: rs.why, alts: rs.alts,
    });
    prevCls = res.cls;
  }

  const summary = {};
  for (const side of ['w', 'b']) {
    const mine = moves.filter((x) => x.color === side);
    const counts = Object.fromEntries(CLASS_ORDER.map((c) => [c, 0]));
    for (const x of mine) counts[x.cls] += 1;
    const accs = mine.map((x) => (x.cls === 'book' ? 100 : moveAccuracy(x.loss)));
    summary[side] = { counts, accuracy: accs.length ? +(accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(1) : null };
  }

  return {
    version: REPORT_VERSION, id: game.id, platform: game.platform || null, url: game.url || null,
    white: h.White && h.White !== '?' ? h.White : 'White', black: h.Black && h.Black !== '?' ? h.Black : 'Black',
    whiteElo: +h.WhiteElo || null, blackElo: +h.BlackElo || null,
    result: h.Result || '*', date: h.UTCDate || h.Date || null, timeControl: h.TimeControl || null,
    termination: h.Termination || null, opening, startFen, depth,
    evals: fens.map((f, i) => toWhiteCp(positions[i].lines[0]?.score ?? terminal(f), f)),
    moves, summary, createdAt: new Date().toISOString(),
  };
}

// Position with no engine lines (mate / stalemate): score for the side to move
function terminal(fen) {
  const c = new Chess(fen);
  return c.isCheckmate() ? { mate: -1 } : { cp: 0 };
}
