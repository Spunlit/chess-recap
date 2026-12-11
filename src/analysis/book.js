// Small opening book: marks moves as "book" and names the opening when the PGN has no name.
// Lines ported from chess_trainer (names translated to English).
import { Chess } from 'chess.js';

export const OPENINGS = [
  ["King's Pawn Opening", 'e4'],
  ["Queen's Pawn Opening", 'd4'],
  ['English Opening', 'c4'],
  ['Réti Opening', 'Nf3'],
  ["King's Pawn Game", 'e4 e5'],
  ["King's Knight Opening", 'e4 e5 Nf3 Nc6'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3'],
  ['Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 c3 d6 O-O O-O'],
  ['Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5'],
  ['Two Knights Defense: 4.d3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3'],
  ['Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'],
  ['Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4'],
  ['Scotch Game: 4...Bc5', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7'],
  ['Petrov Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5'],
  ["King's Gambit", 'e4 e5 f4 exf4 Nf3 g5'],
  ['Sicilian Defense', 'e4 c5'],
  ['Sicilian Defense', 'e4 c5 Nf3 d6'],
  ['Sicilian Defense', 'e4 c5 Nf3 Nc6'],
  ['Sicilian Defense', 'e4 c5 Nf3 e6'],
  ['Sicilian Defense: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7'],
  ['Sicilian Defense: Najdorf, 6.Bg5', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4'],
  ['Sicilian Defense: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O'],
  ['Sicilian Defense: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5'],
  ['Sicilian Defense: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Qd2 Nf6 O-O-O'],
  ['Sicilian Defense: Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6'],
  ['Sicilian Defense: Rossolimo', 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1'],
  ['French Defense', 'e4 e6 d4 d5'],
  ['French Defense: 3.Nc3', 'e4 e6 d4 d5 Nc3'],
  ['French Defense: Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7'],
  ['French Defense: Advance', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3'],
  ['French Defense: Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6'],
  ['Caro-Kann Defense', 'e4 c6 d4 d5'],
  ['Caro-Kann Defense: 3.Nc3', 'e4 c6 d4 d5 Nc3'],
  ['Caro-Kann Defense: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bd2 Ngf6 O-O-O Be7'],
  ['Caro-Kann Defense: Advance', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3'],
  ['Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['Alekhine Defense', 'e4 Nf6 e5 Nd5 d4 d6 Nf3'],
  ["Queen's Pawn Game", 'd4 d5'],
  ["Queen's Gambit", 'd4 d5 c4'],
  ["Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'],
  ["Queen's Gambit Declined: Exchange", 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7 Qc2 Re8 Nge2'],
  ["Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6'],
  ['Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O'],
  ['London System', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3'],
  ['London System vs ...g6', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3'],
  ['Indian Defense', 'd4 Nf6 c4 e6'],
  ['Indian Defense', 'd4 Nf6 c4 g6 Nc3'],
  ["Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O'],
  ["King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7'],
  ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Dutch Defense', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6'],
  ['English Opening: 1...e5', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2'],
];

const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

let BOOK = null; // position key -> { name, len } (name of the shortest line containing it)
function build() {
  BOOK = new Map();
  for (const [name, line] of OPENINGS) {
    const c = new Chess();
    const moves = line.split(' ');
    for (const san of moves) {
      c.move(san);
      const k = key(c.fen());
      const cur = BOOK.get(k);
      if (!cur || moves.length < cur.len) BOOK.set(k, { name, len: moves.length });
    }
  }
}

export function isBookPosition(fen) { if (!BOOK) build(); return BOOK.has(key(fen)); }
export function bookName(fen) { if (!BOOK) build(); return BOOK.get(key(fen))?.name || null; }

/** Opening name: from PGN headers if the site gave one, else the deepest book match. */
export function openingName(headers, fens) {
  if (headers.Opening && headers.Opening !== '?') return headers.Opening;
  if (headers.ECOUrl) {
    const slug = headers.ECOUrl.split('/').pop();
    // "Scotch-Game-3...d6" -> "Scotch Game": keep the words before the first move
    const words = decodeURIComponent(slug || '').split('...')[0].split('-');
    const name = words.slice(0, words.findIndex((w) => /^\d/.test(w)) >>> 0).join(' ').trim().replace(/\s+(with|and|in|of)$/, '');
    if (name) return name;
  }
  let name = null;
  for (const f of fens) { const n = bookName(f); if (n) name = n; }
  return name;
}
