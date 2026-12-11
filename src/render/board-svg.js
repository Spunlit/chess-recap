// Static board as SVG (for video frames): same colors as the Mini App, cburnett pieces from chessground.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';
import { CLASSES } from '../shared/classes.js';

const require = createRequire(import.meta.url);
const LIGHT = '#e3e6ea', DARK = '#8f9cae', LAST = 'rgba(247,198,49,0.5)';

let PIECES = null; // 'wp' -> base64 svg
function pieces() {
  if (PIECES) return PIECES;
  const css = fs.readFileSync(require.resolve('chessground/assets/chessground.cburnett.css'), 'utf8');
  const T = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  PIECES = {};
  for (const m of css.matchAll(/piece\.(pawn|knight|bishop|rook|queen|king)\.(white|black)\s*\{\s*background-image:\s*url\('data:image\/svg\+xml;base64,([^']+)'\)/g)) {
    PIECES[m[2][0] + T[m[1]]] = m[3];
  }
  return PIECES;
}

/**
 * Board group at (x, y) with side `size`.
 * opts: { fen, orientation: 'white'|'black', lastMove: [from, to], badge: { square, cls } }
 */
export function boardSvg(x, y, size, { fen, orientation = 'white', lastMove, badge }) {
  const P = pieces();
  const s = size / 8;
  const pos = (sq) => {
    const f = sq.charCodeAt(0) - 97, r = +sq[1];
    return orientation === 'white' ? [f * s, (8 - r) * s] : [(7 - f) * s, (r - 1) * s];
  };
  const out = [`<g transform="translate(${x} ${y})"><rect width="${size}" height="${size}" fill="${LIGHT}"/>`];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    if ((r + f) % 2 === 1) out.push(`<rect x="${f * s}" y="${r * s}" width="${s}" height="${s}" fill="${DARK}"/>`);
  }
  for (const sq of lastMove || []) { const [px, py] = pos(sq); out.push(`<rect x="${px}" y="${py}" width="${s}" height="${s}" fill="${LAST}"/>`); }
  const board = new Chess(fen).board();
  for (const row of board) for (const p of row) {
    if (!p) continue;
    const [px, py] = pos(p.square);
    out.push(`<image x="${px}" y="${py}" width="${s}" height="${s}" href="data:image/svg+xml;base64,${P[p.color + p.type]}"/>`);
  }
  if (badge) {
    const [px, py] = pos(badge.square);
    const R = s * 0.24, cx = Math.min(size - R - 2, px + s - R * 0.35), cy = Math.max(R + 2, py + R * 0.35);
    const c = CLASSES[badge.cls];
    out.push(`<circle cx="${cx}" cy="${cy + 1.5}" r="${R}" fill="rgba(0,0,0,0.35)"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="${c.color}"/>`);
    out.push(`<text x="${cx}" y="${cy + R * 0.36}" text-anchor="middle" font-size="${R * 1.05}" font-weight="800" fill="#fff">${symText(badge.cls)}</text>`);
  }
  out.push('</g>');
  return out.join('');
}

// Text-only symbols (emoji do not render in every font)
export function symText(cls) {
  return { best: '★', excellent: '✓✓', good: '✓', book: 'B' }[cls] || CLASSES[cls].sym;
}
