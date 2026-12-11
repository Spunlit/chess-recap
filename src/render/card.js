// Share card (PNG, 1200x630): who won, accuracy, "who was better, move by move" with the key
// moves marked and named, and the class counts.
import { Resvg } from '@resvg/resvg-js';
import { DEFAULT_FONT } from './fonts.js';
import { CLASSES, classIcon } from '../shared/classes.js';
import { evalGraph } from './graph.js';

const W = 1200, H = 630;
const KEYS = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const FONT = 'Segoe UI, Inter, Roboto, Helvetica, Arial, sans-serif';

export function headline(r) {
  if (r.result === '1-0') return `${cut(r.white, 22)} won`;
  if (r.result === '0-1') return `${cut(r.black, 22)} won`;
  return r.result === '1/2-1/2' ? 'Draw' : 'Unfinished game';
}

export function cardSvg(r) {
  const n = r.moves.length;
  const x0 = 56, x1 = W - 56;

  const player = (side, x, anchor) => {
    const name = side === 'w' ? r.white : r.black;
    const elo = side === 'w' ? r.whiteElo : r.blackElo;
    const dot = anchor === 'start' ? x : x - 14;
    const tx = anchor === 'start' ? x + 26 : x - 26;
    return `<text x="${x}" y="150" text-anchor="${anchor}" font-size="64" font-weight="800" fill="#f2f3f5">${r.summary[side].accuracy?.toFixed(1) ?? '–'}</text>
      <rect x="${dot}" y="168" width="14" height="14" rx="3" fill="${side === 'w' ? '#f7f7f5' : '#24272b'}" stroke="#9aa0a8" stroke-width="1.5"/>
      <text x="${tx}" y="181" text-anchor="${anchor}" font-size="22" font-weight="600" fill="#c9ccd2">${esc(cut(name, 22))}${elo ? `<tspan dx="8" fill="#8d939c" font-weight="400">${elo}</tspan>` : ''}</text>`;
  };

  const colW = (x1 - x0) / KEYS.length;
  const counts = KEYS.map((k, i) => {
    const cx = x0 + i * colW;
    return `${classIcon(k, { size: 26, x: cx, y: 494 })}
      <text x="${cx + 34}" y="514" font-size="20" font-weight="600" fill="#c9ccd2">${esc(CLASSES[k].label)}</text>
      <text x="${cx}" y="560" font-size="32" font-weight="800" fill="#f2f3f5">${r.summary.w.counts[k]}<tspan dx="8" fill="#6d737c" font-weight="500">/</tspan><tspan dx="8">${r.summary.b.counts[k]}</tspan></text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
    <rect width="${W}" height="${H}" fill="#16181c"/>
    <text x="${x0}" y="62" font-size="34" font-weight="800" fill="#f2f3f5">${esc(headline(r))}<tspan dx="16" font-size="26" fill="#8d939c" font-weight="600">${esc(r.result.replace('1/2-1/2', '½–½'))}</tspan></text>
    ${r.opening ? `<text x="${x1}" y="60" text-anchor="end" font-size="20" fill="#8d939c">${esc(cut(r.opening, 46))}</text>` : ''}
    ${player('w', x0, 'start')}
    ${player('b', x1, 'end')}
    <text x="${W / 2}" y="140" text-anchor="middle" font-size="20" fill="#8d939c">accuracy</text>
    <text x="${x0}" y="232" font-size="20" font-weight="600" fill="#c9ccd2">Who was better, move by move</text>
    <text x="${x1}" y="232" text-anchor="end" font-size="18" fill="#8d939c">up = White, down = Black</text>
    ${evalGraph(r, { x: x0, y: 246, w: x1 - x0, h: 190 }, { icon: 28, labels: 4 })}
    <text x="${x0}" y="462" font-size="16" fill="#6d737c">move 1</text>
    <text x="${x1}" y="462" text-anchor="end" font-size="16" fill="#6d737c">move ${Math.ceil(n / 2)}</text>
    ${counts}
    <text x="${x0}" y="606" font-size="17" fill="#6d737c">White / Black</text>
    <text x="${x1}" y="606" text-anchor="end" font-size="20" font-weight="700" fill="#8d939c">ChessRecap</text>
  </svg>`;
}

export async function renderCard(report) {
  const png = new Resvg(cardSvg(report), { font: { loadSystemFonts: true, defaultFontFamily: DEFAULT_FONT }, fitTo: { mode: 'width', value: W } }).render().asPng();
  return Buffer.from(png);
}
