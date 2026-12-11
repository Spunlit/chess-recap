// Waits for a report. Real progress only: the worker's count of analyzed positions drives
// the bar, the counter, the time estimate and the board, which shows the game up to that point.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { api } from './api.js';
import { h, clear } from './dom.js';

export async function renderProgress(root, id, onReady) {
  clear(root);
  const title = h('h1', { class: 'wait-title' }, 'Loading the report');
  const players = h('p', { class: 'wait-players' });
  const boardEl = h('div', { class: 'cg-wrap' });
  const count = h('span', { class: 'wait-count' }, '');
  const label = h('p', { class: 'wait-label' }, '');
  const fill = h('div', { class: 'wait-fill' });
  const track = h('div', { class: 'wait-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
  root.append(h('section', { class: 'wait', 'aria-live': 'polite' },
    title, players,
    h('div', { class: 'board wait-board' }, boardEl),
    h('div', { class: 'wait-row' }, count, label), track,
    h('p', { class: 'wait-tip' }, 'Stockfish checks every position several moves deep. You can close this screen: the report stays ready.')));
  const cg = Chessground(boardEl, { viewOnly: true, coordinates: false, animation: { enabled: true, duration: 120 }, drawable: { enabled: false } });

  let game = null; // { fens, moves } once the worker sends the PGN
  let first = null; // { t, done } when progress started, for the time estimate

  for (;;) {
    try {
      const s = await api.status(id);
      if (s.status === 'done') return onReady(await api.report(id));
      if (s.status === 'unknown') { title.textContent = 'Report not found'; label.textContent = 'Send the game to the bot again.'; return; }
      if (s.status === 'error') { title.textContent = 'Analysis failed'; label.textContent = s.error || 'Unknown error.'; return; }
      if (!game && s.pgn) game = load(s.pgn, players, cg);
      if (s.status === 'queued') {
        title.textContent = 'Waiting in line';
        label.textContent = s.ahead ? `${s.ahead} game${s.ahead > 1 ? 's' : ''} ahead of yours` : 'Starting the engines…';
      }
      if (s.total) {
        title.textContent = 'Analyzing your game';
        const done = Math.min(s.done, s.total);
        const pctDone = Math.round((100 * done) / s.total);
        if (!first && done > 0) first = { t: Date.now(), done };
        const rate = first && done > first.done ? (done - first.done) / ((Date.now() - first.t) / 1000) : 0;
        const left = rate ? Math.max(1, Math.round((s.total - done) / rate)) : null;
        count.textContent = `${pctDone}%`;
        label.textContent = `${done} of ${s.total} positions${left ? `, about ${left} s left` : ''}`;
        fill.style.width = `${pctDone}%`;
        track.setAttribute('aria-valuenow', String(pctDone));
        if (game) showPly(game, cg, Math.max(0, done - 1));
      }
    } catch (e) {
      title.textContent = 'Something went wrong';
      label.textContent = e.message;
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

function load(pgn, players, cg) {
  const c = new Chess();
  try { c.loadPgn(pgn); } catch { return null; }
  const hd = c.getHeaders();
  if (hd.White || hd.Black) players.textContent = `${hd.White || 'White'} vs ${hd.Black || 'Black'}`;
  const moves = c.history({ verbose: true });
  const fens = [moves[0]?.before || c.fen(), ...moves.map((m) => m.after)];
  cg.set({ fen: fens[0] });
  return { fens, moves };
}

function showPly(game, cg, ply) {
  const p = Math.min(ply, game.fens.length - 1);
  const m = game.moves[p - 1];
  cg.set({ fen: game.fens[p], lastMove: m ? [m.from, m.to] : undefined });
}
