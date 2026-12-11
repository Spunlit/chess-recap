// Move classes: one source of truth for the worker, the Mini App, the card and the video.
export const CLASSES = {
  brilliant:  { label: 'Brilliant',  sym: '!!', color: '#1baca6' },
  great:      { label: 'Great',      sym: '!',  color: '#5c8bb0' },
  best:       { label: 'Best',       sym: '★',  color: '#81b64c' },
  excellent:  { label: 'Excellent',  sym: '✓✓', color: '#81b64c' },
  good:       { label: 'Good',       sym: '✓',  color: '#95b776' },
  book:       { label: 'Book',       sym: '📖', color: '#a88865' },
  inaccuracy: { label: 'Inaccuracy', sym: '?!', color: '#f7c631' },
  mistake:    { label: 'Mistake',    sym: '?',  color: '#ffa459' },
  miss:       { label: 'Miss',       sym: '✕',  color: '#ff7769' },
  blunder:    { label: 'Blunder',    sym: '??', color: '#fa412d' },
};

export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

// Class icons drawn as paths (no fonts or emoji), 24×24, white on the class color.
// One source for the Mini App, the share card and the video.
const W = 'stroke="#fff" stroke-linecap="round" stroke-linejoin="round" fill="none"';
const excl = (x, s = 1) => `<path d="M${x} ${6.2 + (1 - s) * 2}V${13.6}" ${W} stroke-width="${2.8 * s}"/><circle cx="${x}" cy="17.9" r="${1.65 * s}" fill="#fff"/>`;
const ques = (x, s = 1) => {
  const r = 3 * s;
  return `<path d="M${x - r} ${9.2 - (1 - s) * 0}a${r} ${r} 0 1 1 ${r * 1.3} ${r * 0.95}c-.8.4-1.3.95-1.3 1.85v.75" ${W} stroke-width="${2.6 * s}"/><circle cx="${x}" cy="17.9" r="${1.6 * s}" fill="#fff"/>`;
};
const ICONS = {
  brilliant: excl(8.6, 0.92) + excl(15.4, 0.92),
  great: excl(12),
  best: '<path d="M12 4.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#fff"/>',
  excellent: `<path d="M3.6 12.6l3.4 3.4 7.2-8.2M11 15.4l.6.6 7.2-8.2" ${W} stroke-width="2.5"/>`,
  good: `<path d="M6.4 12.6l3.6 3.6 7.6-8.6" ${W} stroke-width="2.8"/>`,
  book: '<path d="M4.2 6.6c2.6-.9 5.1-.6 7.2.9v10.6c-2.1-1.4-4.6-1.7-7.2-.9zM19.8 6.6c-2.6-.9-5.1-.6-7.2.9v10.6c2.1-1.4 4.6-1.7 7.2-.9z" fill="#fff"/>',
  inaccuracy: ques(8.9, 0.86) + excl(16.2, 0.86),
  mistake: ques(12.4),
  miss: `<path d="M7.6 7.6l8.8 8.8M16.4 7.6l-8.8 8.8" ${W} stroke-width="2.8"/>`,
  blunder: ques(8.6, 0.86) + ques(16, 0.86),
};

/** Full <svg> for a class badge: colored disc + white icon. x/y/size place it inside another SVG. */
export function classIcon(cls, { size = 24, x, y } = {}) {
  const pos = x != null ? ` x="${x}" y="${y}"` : '';
  return `<svg${pos} width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="12" fill="${CLASSES[cls].color}"/>${ICONS[cls]}</svg>`;
}
