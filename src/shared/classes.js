// Move classes: one source of truth for the worker, the Mini App, the card and the video.
export const CLASSES = {
  brilliant:  { label: 'Brilliant',  sym: '!!', color: '#1baca6' },
  great:      { label: 'Great',      sym: '!',  color: '#5c8bb0' },
  best:       { label: 'Best',       sym: '★',  color: '#81b64c' },
  excellent:  { label: 'Excellent',  sym: '👍', color: '#81b64c' },
  good:       { label: 'Good',       sym: '✓',  color: '#95b776' },
  book:       { label: 'Book',       sym: '📖', color: '#a88865' },
  inaccuracy: { label: 'Inaccuracy', sym: '?!', color: '#f7c631' },
  mistake:    { label: 'Mistake',    sym: '?',  color: '#ffa459' },
  miss:       { label: 'Miss',       sym: '✕',  color: '#ff7769' },
  blunder:    { label: 'Blunder',    sym: '??', color: '#fa412d' },
};

export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
