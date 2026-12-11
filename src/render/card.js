// Share card (PNG, 1200x630): players, accuracy, the move fingerprint, key class counts.
import { Resvg } from '@resvg/resvg-js';
import { CLASSES } from '../shared/classes.js';

const W = 1200, H = 630;
const QUIET = new Set(['best', 'excellent', 'good', 'book']);
const KEYS = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const FONT = "Segoe UI, Inter, Roboto, Helvetica, Arial, sans-serif";

export function cardSvg(r) {
  const n = r.moves.length;
  const x0 = 64, x1 = W - 64, sw = (x1 - x0) / Math.max(1, n);
  const ticks = r.moves.map((m, i) => {
    const loud = !QUIET.has(m.cls);
    const h = loud ? 120 : 44;
    return `<rect x="${(x0 + i * sw + 0.75).toFixed(1)}" y="${(400 - h).toFixed(1)}" width="${Math.max(1, sw - 1.5).toFixed(1)}" height="${h}" rx="1.5" fill="${CLASSES[m.cls].color}" opacity="${loud ? 1 : 0.5}"/>`;
  }).join('');

  const player = (side, y) => {
    const name = side === 'w' ? r.white : r.black;
    const elo = side === 'w' ? r.whiteElo : r.blackElo;
    return `<circle cx="80" cy="${y - 12}" r="12" fill="${side === 'w' ? '#ffffff' : '#1d2026'}" stroke="#e7e9ed" stroke-width="2.5"/>
      <text x="108" y="${y}" font-size="38" font-weight="700" fill="#f2f3f5">${esc(cut(name, 24))}${elo ? `<tspan dx="14" fill="#8d939c" font-weight="400">${elo}</tspan>` : ''}</text>
      <text x="${x1}" y="${y + 2}" text-anchor="end" font-size="56" font-weight="800" fill="#f2f3f5">${r.summary[side].accuracy ?? '–'}</text>`;
  };

  const colW = (x1 - x0) / KEYS.length;
  const counts = KEYS.map((k, i) => {
    const cx = x0 + i * colW;
    const w = r.summary.w.counts[k], b = r.summary.b.counts[k];
    return `<circle cx="${cx + 14}" cy="470" r="14" fill="${CLASSES[k].color}"/>
      <text x="${cx + 14}" y="476" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${esc(CLASSES[k].sym.replace('★', '*'))}</text>
      <text x="${cx + 38}" y="478" font-size="22" font-weight="600" fill="#c9ccd2">${esc(CLASSES[k].label)}</text>
      <text x="${cx}" y="528" font-size="34" font-weight="800" fill="#f2f3f5">${w}<tspan dx="8" fill="#6d737c" font-weight="500">/</tspan><tspan dx="8">${b}</tspan></text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
    <rect width="${W}" height="${H}" fill="#16181c"/>
    ${player('w', 112)}
    ${player('b', 182)}
    <text x="${x0}" y="246" font-size="24" fill="#8d939c"><tspan fill="#f2f3f5" font-weight="700">${esc(r.result)}</tspan>${r.opening ? `<tspan dx="16">${esc(cut(r.opening, 70))}</tspan>` : ''}</text>
    <line x1="${x0}" x2="${x1}" y1="400.5" y2="400.5" stroke="#2c3037"/>
    ${ticks}
    ${counts}
    <text x="${x0}" y="590" font-size="20" fill="#6d737c">white / black · ${Math.ceil(n / 2)} moves</text>
    <text x="${x1}" y="590" text-anchor="end" font-size="22" font-weight="700" fill="#8d939c">ChessRecap</text>
  </svg>`;
}

export async function renderCard(report) {
  const png = new Resvg(cardSvg(report), { font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' }, fitTo: { mode: 'width', value: W } }).render().asPng();
  return Buffer.from(png);
}
