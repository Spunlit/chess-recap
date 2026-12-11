// Report: players + accuracy, eval graph over the game "fingerprint" (one tick per move),
// board with class badge and best-move arrow, explanation, and the class table.
import { Chessground } from 'chessground';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import { CLASSES, CLASS_ORDER } from '../src/shared/classes.js';
import { h, svg, clear } from './dom.js';
import { api } from './api.js';

const QUIET = new Set(['best', 'excellent', 'good', 'book']);
const NO_ARROW = new Set(['best', 'book', 'great', 'brilliant', 'excellent']);

export async function renderReport(root, r) {
  clear(root);
  const n = r.moves.length;
  let ply = 0;

  // Board faces the player if we know their nick.
  let orientation = 'white';
  try {
    const { nicks } = await api.me();
    const mine = [nicks.chesscom, nicks.lichess].filter(Boolean).map((x) => x.toLowerCase());
    if (mine.includes(String(r.black).toLowerCase()) && !mine.includes(String(r.white).toLowerCase())) orientation = 'black';
  } catch { /* outside Telegram: default */ }

  // ---------- header ----------
  const player = (side) => {
    const name = side === 'w' ? r.white : r.black;
    const elo = side === 'w' ? r.whiteElo : r.blackElo;
    return h('div', { class: `player ${side}` },
      h('span', { class: `piece-dot ${side}`, 'aria-hidden': 'true' }),
      h('span', { class: 'pname' }, name, elo ? h('span', { class: 'elo' }, ` ${elo}`) : null),
      h('span', { class: 'acc', title: 'Accuracy' }, r.summary[side].accuracy ?? '–'));
  };
  const top = orientation === 'white' ? ['b', 'w'] : ['w', 'b'];
  root.append(h('header', { class: 'report-head' },
    player(top[0]), player(top[1]),
    h('p', { class: 'game-line' }, h('span', { class: 'result' }, r.result), r.opening ? h('span', {}, r.opening) : null),
  ));

  // ---------- graph + fingerprint (also the scrubber) ----------
  const scrub = h('div', { class: 'scrub', role: 'slider', tabindex: '0', 'aria-label': 'Move', 'aria-valuemin': '0', 'aria-valuemax': String(n) });
  const graphBox = h('div', { class: 'graph' });
  const strip = h('div', { class: 'strip' }, r.moves.map((m) => h('i', { class: `tick ${QUIET.has(m.cls) ? 'quiet' : 'loud'}`, style: { '--c': CLASSES[m.cls].color } })));
  const cursor = h('div', { class: 'cursor' });
  scrub.append(graphBox, strip, cursor);
  root.append(scrub);

  // ---------- board ----------
  const boardEl = h('div', { class: 'cg-wrap' });
  const badge = h('div', { class: 'badge', 'aria-hidden': 'true' });
  const boardBox = h('div', { class: 'board' }, boardEl, badge);
  root.append(boardBox);
  const cg = Chessground(boardEl, { fen: r.startFen, orientation, viewOnly: true, coordinates: false, animation: { enabled: true, duration: 160 }, drawable: { enabled: false, visible: true } });

  // ---------- controls + move panel ----------
  const btn = (label, aria, fn) => h('button', { class: 'nav-btn', 'aria-label': aria, onclick: fn }, label);
  root.append(h('div', { class: 'nav' },
    btn('⏮', 'First move', () => set(0)), btn('‹', 'Previous move', () => set(ply - 1)),
    btn('›', 'Next move', () => set(ply + 1)), btn('⏭', 'Last move', () => set(n))));
  const panel = h('section', { class: 'move-panel' });
  root.append(panel);

  // ---------- class table ----------
  root.append(h('table', { class: 'counts' },
    h('colgroup', {}, h('col', {}), h('col', { class: 'side' }), h('col', { class: 'side' })),
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', { scope: 'col' }, r.white), h('th', { scope: 'col' }, r.black))),
    h('tbody', {}, CLASS_ORDER.map((k) => h('tr', { class: r.summary.w.counts[k] + r.summary.b.counts[k] ? '' : 'zero' },
      h('th', { scope: 'row' }, icon(k), CLASSES[k].label),
      h('td', {}, r.summary.w.counts[k]), h('td', {}, r.summary.b.counts[k]))))));

  // ---------- behaviour ----------
  function set(p) {
    ply = Math.max(0, Math.min(n, p));
    const m = r.moves[ply - 1];
    cg.set({
      fen: m ? m.fenAfter : r.startFen,
      lastMove: m ? [m.from, m.to] : undefined,
      check: m ? /\+|#/.test(m.san) : false,
      turnColor: m ? (m.color === 'w' ? 'black' : 'white') : 'white',
    });
    const showArrow = m && !NO_ARROW.has(m.cls) && m.best?.uci;
    cg.setAutoShapes(showArrow ? [{ orig: m.best.uci.slice(0, 2), dest: m.best.uci.slice(2, 4), brush: 'green' }] : []);
    placeBadge(m);
    drawPanel(m);
    cursor.style.left = `${n ? (ply / n) * 100 : 0}%`;
    strip.querySelectorAll('.tick').forEach((t, i) => t.classList.toggle('on', i === ply - 1));
    scrub.setAttribute('aria-valuenow', String(ply));
    scrub.setAttribute('aria-valuetext', m ? `${moveNo(m)} ${m.san}, ${CLASSES[m.cls].label}` : 'Start');
  }

  function placeBadge(m) {
    if (!m) { badge.hidden = true; return; }
    const f = m.to.charCodeAt(0) - 97, rank = +m.to[1];
    const col = orientation === 'white' ? f : 7 - f;
    const row = orientation === 'white' ? 8 - rank : rank - 1;
    badge.hidden = false;
    badge.textContent = CLASSES[m.cls].sym;
    badge.style.setProperty('--c', CLASSES[m.cls].color);
    badge.style.left = `${(col + 1) * 12.5}%`;
    badge.style.top = `${row * 12.5}%`;
    badge.style.marginTop = row === 0 ? '2px' : '';
  }

  function drawPanel(m) {
    clear(panel);
    if (!m) {
      panel.append(h('p', { class: 'move-text' }, `${Math.ceil(n / 2)} moves. Tap the strip above or use the arrows to walk through the game.`));
      return;
    }
    panel.append(
      h('div', { class: 'move-title' },
        h('span', { class: 'san' }, `${moveNo(m)} ${m.san}`),
        h('span', { class: 'pill', style: { '--c': CLASSES[m.cls].color } }, icon(m.cls), CLASSES[m.cls].label)),
      m.text ? h('p', { class: 'move-text' }, m.text) : null,
      m.line?.length ? h('p', { class: 'line' }, h('span', { class: 'line-label' }, m.lineFrom === 'before' ? 'Better: ' : 'Next: '), lineText(m)) : null,
    );
  }

  function lineText(m) {
    // Number the SAN line from the right position
    const startPly = m.lineFrom === 'before' ? m.ply : m.ply + 1;
    return m.line.map((s, i) => {
      const p = startPly + i; // ply of this move (1 = white's first)
      const white = p % 2 === 1;
      const no = Math.ceil(p / 2);
      return (white ? `${no}. ` : i === 0 ? `${no}... ` : '') + s;
    }).join(' ');
  }

  // Scrub with a finger or the mouse
  const fromX = (x) => {
    const b = scrub.getBoundingClientRect();
    return Math.round(((x - b.left) / b.width) * n + 0.5);
  };
  let dragging = false;
  scrub.addEventListener('pointerdown', (e) => { dragging = true; scrub.setPointerCapture(e.pointerId); set(fromX(e.clientX)); });
  scrub.addEventListener('pointermove', (e) => { if (dragging) set(fromX(e.clientX)); });
  scrub.addEventListener('pointerup', () => { dragging = false; });
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { set(ply + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { set(ply - 1); e.preventDefault(); }
  });
  document.onkeydown = (e) => {
    if (e.target.closest?.('input,textarea')) return;
    if (e.key === 'ArrowRight') set(ply + 1);
    if (e.key === 'ArrowLeft') set(ply - 1);
  };
  let sx = null;
  boardBox.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  boardBox.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    if (Math.abs(dx) > 40) set(ply + (dx < 0 ? 1 : -1));
    sx = null;
  });

  drawGraph(graphBox, r);
  new ResizeObserver(() => drawGraph(graphBox, r)).observe(graphBox);
  set(0);
}

function drawGraph(box, r) {
  const W = Math.max(100, box.clientWidth), H = 96;
  const ys = r.evals.map((cp) => H / 2 - (H / 2 - 2) * (2 / (1 + Math.exp(-0.004 * cp)) - 1));
  const step = W / Math.max(1, r.evals.length - 1);
  const pts = ys.map((y, i) => `${(i * step).toFixed(1)},${y.toFixed(1)}`).join(' ');
  clear(box);
  box.append(svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, 'aria-hidden': 'true' },
    svg('rect', { x: 0, y: 0, width: W, height: H, class: 'g-black' }),
    svg('polygon', { points: `0,${H} ${pts} ${W},${H}`, class: 'g-white' }),
    svg('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'g-mid' }),
    r.moves.filter((m) => !QUIET.has(m.cls)).map((m) => svg('circle', { cx: (m.ply * step).toFixed(1), cy: ys[m.ply].toFixed(1), r: 3.5, fill: CLASSES[m.cls].color, class: 'g-dot' }))));
}

function icon(cls) {
  return h('span', { class: 'cls-icon', style: { '--c': CLASSES[cls].color }, 'aria-hidden': 'true' }, CLASSES[cls].sym);
}

const moveNo = (m) => `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'}`;
