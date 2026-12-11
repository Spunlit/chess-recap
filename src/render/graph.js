// "Who was better, move by move": the eval graph with key moves marked by their class icon.
// Used by the share card (whole game, with move labels) and by the video (drawn up to the current move).
import { classIcon } from '../shared/classes.js';

const KEY = new Set(['brilliant', 'great', 'miss', 'mistake', 'blunder']);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let uid = 0;

/**
 * r: report; box: { x, y, w, h }; opts: { upto = all moves, icon = 26, labels = 0 (how many key moves get a move label), head = false }
 */
export function evalGraph(r, { x, y, w, h }, { upto = r.moves.length, icon = 26, labels = 0, head = false } = {}) {
  const n = Math.max(1, r.evals.length - 1);
  const px = (i) => x + (i / n) * w;
  const py = (cp) => y + h / 2 - (h / 2 - 4) * (2 / (1 + Math.exp(-0.004 * cp)) - 1);
  const pts = r.evals.map((cp, i) => [px(i), py(cp)]);
  const poly = (a, b) => {
    const seg = pts.slice(a, b + 1);
    if (seg.length < 2) return '';
    return `${seg[0][0].toFixed(1)},${y + h} ${seg.map(([X, Y]) => `${X.toFixed(1)},${Y.toFixed(1)}`).join(' ')} ${seg.at(-1)[0].toFixed(1)},${y + h}`;
  };
  const id = `g${++uid}`;
  const out = [`<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/></clipPath></defs>`, `<g clip-path="url(#${id})">`,
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#2a2e35"/>`];
  if (upto < r.evals.length - 1) out.push(`<polygon points="${poly(upto, r.evals.length - 1)}" fill="#e9ebee" opacity="0.12"/>`);
  out.push(`<polygon points="${poly(0, upto)}" fill="#e9ebee"/>`);
  out.push(`<line x1="${x}" x2="${x + w}" y1="${y + h / 2}" y2="${y + h / 2}" stroke="#8a8f98" stroke-width="1" stroke-dasharray="3 4" opacity="0.8"/>`);
  if (head && upto > 0) out.push(`<line x1="${px(upto).toFixed(1)}" x2="${px(upto).toFixed(1)}" y1="${y}" y2="${y + h}" stroke="#1baca6" stroke-width="3"/>`);
  out.push('</g>');

  const keys = r.moves.filter((m) => KEY.has(m.cls) && m.ply <= upto);
  // Icons first (skip ones that would sit on top of the previous icon)
  const shown = [];
  for (const m of keys) {
    const [X, Y] = pts[m.ply];
    const cx = Math.min(x + w - icon / 2, Math.max(x + icon / 2, X));
    const cy = Math.min(y + h - icon / 2, Math.max(y + icon / 2, Y));
    if (shown.some((s) => Math.hypot(s.cx - cx, s.cy - cy) < icon * 0.7)) continue;
    shown.push({ m, cx, cy });
    out.push(`<circle cx="${cx}" cy="${cy}" r="${icon / 2 + 2.5}" fill="#16181c"/>`);
    out.push(classIcon(m.cls, { size: icon, x: cx - icon / 2, y: cy - icon / 2 }));
  }
  // Then move labels for the most important ones, only where they fit without overlapping anything
  const fs = Math.round(icon * 0.72);
  const boxes = shown.map((s) => ({ x0: s.cx - icon / 2 - 2, x1: s.cx + icon / 2 + 2, y0: s.cy - icon / 2 - 2, y1: s.cy + icon / 2 + 2 }));
  const hit = (b) => boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  const order = [...shown].sort((p, q) => (q.m.cls === 'brilliant') - (p.m.cls === 'brilliant') || q.m.loss - p.m.loss).slice(0, labels);
  for (const { m, cx, cy } of order) {
    const text = `${m.fenBefore.split(' ')[5]}${m.color === 'w' ? '.' : '…'} ${m.san}`;
    const tw = text.length * fs * 0.58;
    const left = Math.min(x + w - tw - 6, Math.max(x + 6, cx - tw / 2));
    for (const above of [true, false]) {
      const ty = above ? cy - icon / 2 - 8 : cy + icon / 2 + fs + 4;
      const box = { x0: left - 8, x1: left + tw + 8, y0: ty - fs - 1, y1: ty + 8 };
      if (box.y0 < y || box.y1 > y + h || hit(box)) continue;
      boxes.push(box);
      // A dark pill behind the label keeps it readable over both halves of the graph
      out.push(`<rect x="${(left - 6).toFixed(1)}" y="${(ty - fs + 1).toFixed(1)}" width="${(tw + 12).toFixed(1)}" height="${fs + 7}" rx="${(fs + 7) / 2}" fill="#16181c" opacity="0.92"/>`);
      out.push(`<text x="${left.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${fs}" font-weight="800" fill="#f2f3f5">${esc(text)}</text>`);
      break;
    }
  }
  if (head && upto > 0) {
    const [X, Y] = pts[upto];
    out.push(`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="7" fill="#1baca6" stroke="#16181c" stroke-width="3"/>`);
  }
  return out.join('');
}
