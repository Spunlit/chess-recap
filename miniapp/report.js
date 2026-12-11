// Report. Two layouts on the same parts while the user picks one:
//   A "Coach": board first, summary on its own tab.
//   B "Recap": summary and key moments first, the board below.
// Parts: player bars, board (class badge, arrows, line preview), eval graph over the move
// fingerprint (the scrubber), the coach card (why + alternatives), summary, share button.
import { Chessground } from 'chessground';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import { Chess } from 'chess.js';
import { CLASSES, CLASS_ORDER } from '../src/shared/classes.js';
import { h, svg, clear } from './dom.js';
import { api } from './api.js';
import { uiIcon, clsIcon } from './icons.js';

const QUIET = new Set(['best', 'excellent', 'good', 'book']);
const NO_ARROW = new Set(['best', 'book', 'great', 'brilliant', 'excellent']);
const KEY = new Set(['brilliant', 'great', 'miss', 'mistake', 'blunder']);

export function layout() {
  const v = new URLSearchParams(location.search).get('v') || localStorage.getItem('layout') || 'a';
  return v === 'b' ? 'b' : 'a';
}

let toReview = () => {};

export async function renderReport(root, r) {
  clear(root);
  const n = r.moves.length;
  const v = layout();
  let ply = 0;

  let orientation = 'white';
  try {
    const { nicks } = await api.me();
    const mine = [nicks.chesscom, nicks.lichess].filter(Boolean).map((x) => x.toLowerCase());
    if (mine.includes(String(r.black).toLowerCase()) && !mine.includes(String(r.white).toLowerCase())) orientation = 'black';
  } catch { /* outside Telegram */ }
  const meSide = orientation === 'white' ? 'w' : 'b';
  const oppSide = meSide === 'w' ? 'b' : 'w';

  // ---------------------------------------------------------------- parts
  const playerBar = (side) => {
    const name = side === 'w' ? r.white : r.black;
    const elo = side === 'w' ? r.whiteElo : r.blackElo;
    return h('div', { class: `pbar ${side}` },
      h('span', { class: `swatch ${side}`, 'aria-hidden': 'true' }),
      h('span', { class: 'pbar-name' }, name, elo ? h('span', { class: 'elo' }, elo) : null),
      h('span', { class: 'pbar-acc' }, h('span', { class: 'sr' }, 'Accuracy '), fmtAcc(r.summary[side].accuracy)));
  };

  const boardEl = h('div', { class: 'cg-wrap' });
  const badge = h('div', { class: 'badge', 'aria-hidden': 'true' });
  const previewLabel = h('span', {});
  const previewTag = h('button', { class: 'preview-tag', hidden: true, onclick: () => set(ply) }, uiIcon('back', 16), previewLabel);
  const boardBox = h('div', { class: 'board' }, boardEl, badge, previewTag);
  const cg = Chessground(boardEl, { fen: r.startFen, orientation, viewOnly: true, coordinates: false, animation: { enabled: true, duration: 170 }, drawable: { enabled: false, visible: true } });

  const scrub = h('div', { class: 'scrub', role: 'slider', tabindex: '0', 'aria-label': 'Move', 'aria-valuemin': '0', 'aria-valuemax': String(n) });
  const graphBox = h('div', { class: 'graph' });
  const strip = h('div', { class: 'strip' }, r.moves.map((m) => h('i', { class: `tick ${QUIET.has(m.cls) ? 'quiet' : 'loud'}`, style: { '--c': CLASSES[m.cls].color } })));
  const cursor = h('div', { class: 'cursor' });
  scrub.append(graphBox, strip, cursor);

  const coach = h('section', { class: 'coach', 'aria-live': 'polite' });
  const counter = h('span', { class: 'nav-count' });
  const navBtn = (icon, aria, fn) => h('button', { class: 'nav-btn', 'aria-label': aria, onclick: fn }, uiIcon(icon, 22));
  const nav = h('nav', { class: 'navbar', 'aria-label': 'Moves' },
    navBtn('first', 'First move', () => set(0)), navBtn('prev', 'Previous move', () => set(ply - 1)),
    counter,
    navBtn('next', 'Next move', () => set(ply + 1)), navBtn('last', 'Last move', () => set(n)));

  const viewer = h('section', { class: 'viewer' }, playerBar(oppSide), boardBox, playerBar(meSide), scrub, coach);

  // ---------------------------------------------------------------- layouts
  if (v === 'a') {
    const reviewPane = h('div', { class: 'pane' }, viewer);
    const summaryPane = h('div', { class: 'pane', hidden: true }, summary());
    const seg = segmented(['Review', 'Summary'], (i) => {
      reviewPane.hidden = i !== 0; summaryPane.hidden = i !== 1; nav.hidden = i !== 0;
      window.scrollTo(0, 0);
      if (i === 0) drawGraph(graphBox, r);
    });
    root.append(h('div', { class: 'report a' }, h('header', { class: 'topline' }, gameLine(), seg.el), reviewPane, summaryPane), nav);
    toReview = () => seg.select(0);
  } else {
    root.append(h('div', { class: 'report b' },
      h('header', { class: 'hero' }, gameLine(), h('h1', { class: 'hero-title' }, headline()), duel(), bigStrip()),
      summary({ withDuel: false }),
      h('h2', { class: 'section-title' }, 'Move by move'),
      viewer), nav);
    toReview = () => viewer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  root.append(designSwitch(v));

  // ---------------------------------------------------------------- summary parts
  function gameLine() {
    return h('p', { class: 'game-line' },
      h('span', { class: 'result' }, r.result === '1/2-1/2' ? '½–½' : r.result.replace('-', '–')),
      r.opening ? h('span', { class: 'opening' }, r.opening) : null);
  }

  function headline() {
    if (r.termination && /won|drawn|draw/i.test(r.termination)) return r.termination.replace(/\.$/, '');
    if (r.result === '1-0') return `${r.white} won`;
    if (r.result === '0-1') return `${r.black} won`;
    return r.result === '1/2-1/2' ? 'Draw' : 'Unfinished game';
  }

  function duel() {
    const one = (side) => h('div', { class: `duel-side ${side}` },
      h('span', { class: 'duel-acc' }, fmtAcc(r.summary[side].accuracy)),
      h('span', { class: 'duel-name' }, h('span', { class: `swatch ${side}`, 'aria-hidden': 'true' }), h('span', {}, side === 'w' ? r.white : r.black)));
    return h('div', { class: 'duel' }, one('w'), h('span', { class: 'duel-label' }, 'accuracy'), one('b'));
  }

  function bigStrip() {
    return h('div', { class: 'bigstrip', 'aria-hidden': 'true' }, r.moves.map((m) => h('i', { class: QUIET.has(m.cls) ? 'quiet' : 'loud', style: { '--c': CLASSES[m.cls].color } })));
  }

  function summary({ withDuel = true } = {}) {
    const moments = r.moves.filter((m) => KEY.has(m.cls));
    const table = h('table', { class: 'counts' },
      h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr' }, 'Class')), h('th', { scope: 'col' }, short(r.white)), h('th', { scope: 'col' }, short(r.black)))),
      h('tbody', {}, CLASS_ORDER.map((k) => h('tr', { class: r.summary.w.counts[k] + r.summary.b.counts[k] ? '' : 'zero' },
        h('th', { scope: 'row' }, clsIcon(k, 22), CLASSES[k].label),
        h('td', {}, r.summary.w.counts[k]), h('td', {}, r.summary.b.counts[k])))));
    return h('div', { class: 'summary' },
      withDuel ? duel() : null,
      shareButton(),
      moments.length ? h('h2', { class: 'section-title' }, 'Key moments') : null,
      moments.length ? h('ol', { class: 'moments' }, moments.map((m) => h('li', {}, h('button', { class: 'moment', style: { '--c': CLASSES[m.cls].color }, onclick: () => { toReview(); set(m.ply); } },
        clsIcon(m.cls, 30),
        h('span', { class: 'moment-main' },
          h('span', { class: 'moment-san' }, `${moveNo(m)} ${m.san}`, h('span', { class: 'moment-who' }, short(m.color === 'w' ? r.white : r.black))),
          h('span', { class: 'moment-text' }, m.text)))))) : null,
      h('h2', { class: 'section-title' }, 'Every move'),
      table);
  }

  function shareButton() {
    const label = h('span', {}, 'Send replay video to chat');
    const note = h('p', { class: 'share-note' }, 'A short clip of the game with every move graded, plus the share card.');
    const b = h('button', { class: 'btn share', onclick: async () => {
      b.disabled = true; label.textContent = 'Rendering the video…'; note.textContent = 'This takes about 15 seconds.';
      try {
        await api.share(r.id);
        label.textContent = 'Sent to your chat'; note.textContent = 'Close the app to watch it in the chat with the bot.';
        window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success');
      } catch (e) {
        b.disabled = false; label.textContent = 'Try again'; note.textContent = e.message || 'Could not send the video.';
      }
    } }, uiIcon('send', 20), label);
    return h('div', { class: 'share-box' }, b, note);
  }

  // ---------------------------------------------------------------- behaviour
  function set(p) {
    previewTag.hidden = true;
    ply = Math.max(0, Math.min(n, p));
    const m = r.moves[ply - 1];
    cg.set({ fen: m ? m.fenAfter : r.startFen, lastMove: m ? [m.from, m.to] : undefined, check: m ? /\+|#/.test(m.san) : false, turnColor: m ? (m.color === 'w' ? 'black' : 'white') : 'white' });
    const showArrow = m && !NO_ARROW.has(m.cls) && m.best?.uci;
    cg.setAutoShapes(showArrow ? [{ orig: m.best.uci.slice(0, 2), dest: m.best.uci.slice(2, 4), brush: 'green' }] : []);
    placeBadge(m);
    drawCoach(m);
    cursor.style.left = `${n ? (ply / n) * 100 : 0}%`;
    strip.querySelectorAll('.tick').forEach((t, i) => t.classList.toggle('on', i === ply - 1));
    counter.textContent = m ? `${moveNo(m)} ${m.san}` : 'Start';
    scrub.setAttribute('aria-valuenow', String(ply));
    scrub.setAttribute('aria-valuetext', m ? `${moveNo(m)} ${m.san}, ${CLASSES[m.cls].label}` : 'Start');
  }

  function placeBadge(m) {
    if (!m) { badge.hidden = true; return; }
    const f = m.to.charCodeAt(0) - 97, rank = +m.to[1];
    const col = orientation === 'white' ? f : 7 - f;
    const row = orientation === 'white' ? 8 - rank : rank - 1;
    badge.hidden = false;
    badge.replaceChildren(clsIcon(m.cls, 26));
    badge.style.left = `${(col + 1) * 12.5}%`;
    badge.style.top = `${row * 12.5}%`;
    badge.classList.toggle('edge-top', row === 0);
    badge.classList.toggle('edge-right', col === 7);
  }

  // Show a line on the board: the position after move `upto` of it (lines start from the position before the move)
  function showLine(m, line, upto, label) {
    const c = new Chess(m.fenBefore);
    let last = null;
    for (const s of line.slice(0, upto + 1)) { try { last = c.move(s); } catch { break; } }
    if (!last) return;
    cg.set({ fen: c.fen(), lastMove: [last.from, last.to], check: c.inCheck(), turnColor: c.turn() === 'w' ? 'white' : 'black' });
    cg.setAutoShapes([]);
    badge.hidden = true;
    previewLabel.textContent = `${label}: back to the game`;
    previewTag.hidden = false;
  }

  function chips(m, line, label) {
    let no = +m.fenBefore.split(' ')[5];
    let white = m.color === 'w';
    return h('div', { class: 'chips' }, line.map((s, i) => {
      const num = white ? `${no}.` : i === 0 ? `${no}…` : '';
      if (!white) no++;
      white = !white;
      const chip = h('button', { class: 'chip', onclick: () => {
        coach.querySelectorAll('.chip.on, .alt.on').forEach((c) => c.classList.remove('on'));
        chip.classList.add('on');
        showLine(m, line, i, label);
      } }, num ? h('span', { class: 'chip-no' }, num) : null, s);
      return chip;
    }));
  }

  function drawCoach(m) {
    clear(coach);
    if (!m) {
      coach.style.removeProperty('--c');
      coach.append(h('div', { class: 'coach-empty' },
        h('p', {}, `${Math.ceil(n / 2)} moves. Drag along the strip, swipe the board, or use the arrows below.`),
        h('button', { class: 'btn', onclick: () => set(1) }, 'Start the review')));
      return;
    }
    const c = CLASSES[m.cls];
    coach.style.setProperty('--c', c.color);
    coach.append(
      h('div', { class: 'coach-head' },
        clsIcon(m.cls, 36),
        h('div', { class: 'coach-title' },
          h('span', { class: 'coach-san' }, `${moveNo(m)} ${m.san}`),
          h('span', { class: 'coach-cls' }, c.label))),
      m.text ? h('p', { class: 'coach-text' }, m.text) : null);
    for (const w of m.why || []) {
      coach.append(h('div', { class: 'why' },
        h('h3', { class: 'why-label' }, w.label),
        h('p', { class: 'why-text' }, w.text),
        w.line?.length ? chips(m, w.line, w.label.replace(/^Best: /, 'Best line')) : null));
    }
    if (m.alts?.length) {
      coach.append(h('div', { class: 'why alts' },
        h('h3', { class: 'why-label' }, m.uci === m.best?.uci ? 'Also good' : 'Other good moves'),
        h('div', { class: 'alt-list' }, m.alts.map((a) => {
          const b = h('button', { class: 'alt', onclick: () => {
            coach.querySelectorAll('.chip.on, .alt.on').forEach((x) => x.classList.remove('on'));
            b.classList.add('on');
            showLine(m, a.line, a.line.length - 1, a.san);
          } }, clsIcon(a.cls, 20), h('span', { class: 'alt-san' }, a.san), h('span', { class: 'alt-cls' }, CLASSES[a.cls].label));
          return b;
        }))));
    }
    if (!m.why && m.line?.length) coach.append(h('div', { class: 'why' }, h('h3', { class: 'why-label' }, m.lineFrom === 'before' ? 'Better' : 'Next'), chips(m, m.lineFrom === 'before' ? m.line : [m.san, ...m.line], 'Line')));
  }

  // Scrub with a finger or the mouse
  const fromX = (x) => { const b = scrub.getBoundingClientRect(); return Math.round(((x - b.left) / b.width) * n + 0.5); };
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

function segmented(labels, onChange) {
  const btns = labels.map((l, i) => h('button', { role: 'tab', class: 'seg-btn', 'aria-selected': String(i === 0), onclick: () => select(i) }, l));
  function select(i) { btns.forEach((b, j) => b.setAttribute('aria-selected', String(i === j))); onChange(i); }
  return { el: h('div', { class: 'seg', role: 'tablist' }, btns), select };
}

// Temporary: lets the user compare the two layouts on the phone; we keep one afterwards.
function designSwitch(v) {
  const pick = (x) => { localStorage.setItem('layout', x); const q = new URLSearchParams(location.search); q.delete('v'); location.search = q.toString(); };
  return h('div', { class: 'design-switch', role: 'group', 'aria-label': 'Layout' },
    h('span', {}, 'Layout'),
    h('button', { 'aria-pressed': String(v === 'a'), onclick: () => pick('a') }, 'A'),
    h('button', { 'aria-pressed': String(v === 'b'), onclick: () => pick('b') }, 'B'));
}

function drawGraph(box, r) {
  const W = Math.max(100, box.clientWidth), H = 64;
  const ys = r.evals.map((cp) => H / 2 - (H / 2 - 3) * (2 / (1 + Math.exp(-0.004 * cp)) - 1));
  const step = W / Math.max(1, r.evals.length - 1);
  const pts = ys.map((y, i) => `${(i * step).toFixed(1)},${y.toFixed(1)}`).join(' ');
  clear(box);
  box.append(svg('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, 'aria-hidden': 'true' },
    svg('rect', { x: 0, y: 0, width: W, height: H, class: 'g-black' }),
    svg('polygon', { points: `0,${H} ${pts} ${W},${H}`, class: 'g-white' }),
    svg('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'g-mid' }),
    r.moves.filter((m) => !QUIET.has(m.cls)).map((m) => svg('circle', { cx: (m.ply * step).toFixed(1), cy: ys[m.ply].toFixed(1), r: 3.5, fill: CLASSES[m.cls].color, class: 'g-dot' }))));
}

const fmtAcc = (a) => (a == null ? '–' : a.toFixed(1));
const short = (s) => (s.length > 14 ? s.slice(0, 13) + '…' : s);
// Move number from the position itself, so games from a custom position are numbered right
const moveNo = (m) => `${m.fenBefore.split(' ')[5]}${m.color === 'w' ? '.' : '…'}`;
