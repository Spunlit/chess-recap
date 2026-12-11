// Where games come from: chat input parsing, single-game fetch, and game lists.
// Works in Node (bot) and in the browser (Mini App). Official APIs only:
//   chess.com Published-Data API (archives by username) and the lichess export API.
// No chess.com "callback" endpoints — they are not part of the public API.
import { Chess } from 'chess.js';

export class SourceError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

const CC_API = 'https://api.chess.com/pub/player';
const LI = 'https://lichess.org';
const MAX_MONTHS_SEARCHED = 12;

// ---------------------------------------------------------------- parseInput

const RE_CHESSCOM = /chess\.com\/(?:analysis\/)?(?:game\/(live|daily)|(live|daily)\/game)\/(\d+)/i;
const RE_LICHESS = /lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?=$|[/?#\s])/i;
// Lichess site pages whose path looks like an 8-letter game id
const LICHESS_PAGES = new Set(['analysis', 'training', 'tutorial', 'practice', 'learning', 'insights', 'streamer', 'features', 'variants', 'blog-new', 'coordinate', 'feedback', 'download', 'patreon', 'calendar', 'tutorials']);
const SAN_TOKEN = /^(?:\d+\.(?:\.\.)?|O-O(?:-O)?[+#]?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|1-0|0-1|1\/2-1\/2|\*)$/;

export function parseInput(text) {
  const t = String(text || '').trim();
  if (!t) return { kind: 'unknown' };
  if (t.startsWith('[')) return parsePgn(t); // a PGN may contain a [Link "…chess.com/game/…"] header
  let m = t.match(RE_CHESSCOM);
  if (m) return { kind: 'chesscom-game', type: (m[1] || m[2]).toLowerCase(), id: m[3] };
  m = t.match(RE_LICHESS);
  if (m && !LICHESS_PAGES.has(m[1].toLowerCase())) return { kind: 'lichess-game', id: m[1] };
  if (!looksLikePgn(t)) return { kind: 'unknown' };
  return parsePgn(t);
}

function parsePgn(t) {
  try {
    const c = new Chess();
    c.loadPgn(t);
    if (!c.history().length) return { kind: 'bad-pgn' };
    return { kind: 'pgn', pgn: t };
  } catch {
    return { kind: 'bad-pgn' };
  }
}

function looksLikePgn(t) {
  if (t.startsWith('[')) return true;
  const tokens = t.replace(/\{[^}]*\}/g, ' ').split(/\s+/).flatMap((x) => x.split(/(?<=\.)(?=[A-Za-z])/)).filter(Boolean);
  return tokens.length >= 2 && tokens.every((x) => SAN_TOKEN.test(x));
}

// ---------------------------------------------------------------- helpers

async function getJson(fetchFn, url, headers) {
  const r = await fetchFn(url, { headers: { Accept: 'application/json', ...headers } });
  if (r.status === 404) return null;
  if (r.status === 429) throw new SourceError('RATE_LIMITED', 'The chess site asked us to slow down. Try again in a minute.');
  if (!r.ok) throw new SourceError('UPSTREAM', `Upstream error ${r.status}`);
  return r.json();
}

// Small stable hash (cyrb53) -> 12 hex chars. Same game = same id, whatever the headers.
function hash12(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}

function headersOf(pgn) {
  const c = new Chess();
  c.loadPgn(pgn);
  return { chess: c, h: c.getHeaders() };
}

const name = (v) => (v && v !== '?' ? v : null);

function ccResult(g) {
  if (g.white?.result === 'win') return '1-0';
  if (g.black?.result === 'win') return '0-1';
  return '1/2-1/2';
}

function ccSummary(g) {
  const id = String(g.url).split('/').pop();
  return {
    id: `cc-${id}`, platform: 'chesscom', url: g.url,
    white: g.white?.username, black: g.black?.username,
    whiteElo: g.white?.rating ?? null, blackElo: g.black?.rating ?? null,
    result: ccResult(g), speed: g.time_class || null,
    endTime: g.end_time ? g.end_time * 1000 : null, pgn: g.pgn,
  };
}

function liSummary(g) {
  return {
    id: `li-${g.id}`, platform: 'lichess', url: `${LI}/${g.id}`,
    white: g.players?.white?.user?.name || 'Anonymous', black: g.players?.black?.user?.name || 'Anonymous',
    whiteElo: g.players?.white?.rating ?? null, blackElo: g.players?.black?.rating ?? null,
    result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
    speed: g.speed || null, endTime: g.lastMoveAt || g.createdAt || null, pgn: g.pgn,
  };
}

async function ccArchives(fetchFn, nick, headers) {
  const j = await getJson(fetchFn, `${CC_API}/${encodeURIComponent(nick.toLowerCase())}/games/archives`, headers);
  if (!j) throw new SourceError('UNKNOWN_USER', `No Chess.com player "${nick}".`);
  return j.archives || [];
}

// ---------------------------------------------------------------- fetchGame

/**
 * input: result of parseInput. Returns { id, platform, url, white, black, result, pgn }.
 * opts: { fetch, chesscomNick, headers }
 */
export async function fetchGame(input, opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const headers = opts.headers || {};

  if (input.kind === 'pgn') {
    const { chess, h } = headersOf(input.pgn);
    const key = (h.FEN || '') + ' ' + chess.history().join(' ');
    return {
      id: `pgn-${hash12(key)}`, platform: 'pgn', url: null,
      white: name(h.White) || 'White', black: name(h.Black) || 'Black',
      result: h.Result || '*', pgn: input.pgn,
    };
  }

  if (input.kind === 'lichess-game') {
    const r = await fetchFn(`${LI}/game/export/${input.id}?clocks=false&evals=false&literate=false`, { headers: { Accept: 'application/x-chess-pgn', ...headers } });
    if (r.status === 404 || !r.ok) throw new SourceError(r.status === 429 ? 'RATE_LIMITED' : 'NOT_FOUND', 'Lichess game not found.');
    const pgn = await r.text();
    const { h } = headersOf(pgn);
    return { id: `li-${input.id}`, platform: 'lichess', url: `${LI}/${input.id}`, white: name(h.White) || 'Anonymous', black: name(h.Black) || 'Anonymous', result: h.Result || '*', pgn };
  }

  if (input.kind === 'chesscom-game') {
    if (!opts.chesscomNick) throw new SourceError('NEED_NICK', 'Which Chess.com player played this game?');
    const archives = await ccArchives(fetchFn, opts.chesscomNick, headers);
    for (const url of archives.slice(-MAX_MONTHS_SEARCHED).reverse()) {
      const month = await getJson(fetchFn, url, headers);
      const g = month?.games?.find((x) => String(x.url).split('/').pop() === input.id);
      if (g) { const s = ccSummary(g); return { id: s.id, platform: s.platform, url: s.url, white: s.white, black: s.black, result: s.result, pgn: s.pgn }; }
    }
    throw new SourceError('NOT_FOUND', `This game is not in ${opts.chesscomNick}'s recent games.`);
  }

  throw new SourceError('BAD_INPUT', 'Send a game link, a PGN, or a list of moves.');
}

// ---------------------------------------------------------------- listGames

/**
 * One page of a player's games, newest first.
 * chesscom: one month per page, cursor = archive index. lichess: `max` games per page, cursor = `until` (ms).
 * Returns { games, next } — next is null when there is nothing older.
 */
export async function listGames(platform, nick, opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const headers = opts.headers || {};

  if (platform === 'chesscom') {
    const archives = await ccArchives(fetchFn, nick, headers);
    let i = opts.cursor ?? archives.length - 1;
    while (i >= 0) {
      const month = await getJson(fetchFn, archives[i], headers);
      const games = (month?.games || []).filter((g) => g.pgn && (g.rules || 'chess') === 'chess').map(ccSummary)
        .sort((a, b) => (b.endTime || 0) - (a.endTime || 0));
      i -= 1;
      if (games.length) return { games, next: i >= 0 ? i : null };
    }
    return { games: [], next: null };
  }

  if (platform === 'lichess') {
    const max = opts.max || 30;
    const q = new URLSearchParams({ max: String(max), pgnInJson: 'true', clocks: 'false', evals: 'false', opening: 'true' });
    if (opts.cursor != null) q.set('until', String(opts.cursor));
    const r = await fetchFn(`${LI}/api/games/user/${encodeURIComponent(nick)}?${q}`, { headers: { Accept: 'application/x-ndjson', ...headers } });
    if (r.status === 404) throw new SourceError('UNKNOWN_USER', `No Lichess player "${nick}".`);
    if (r.status === 429) throw new SourceError('RATE_LIMITED', 'Lichess asked us to slow down. Try again in a minute.');
    if (!r.ok) throw new SourceError('UPSTREAM', `Upstream error ${r.status}`);
    const raw = (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const games = raw.filter((g) => !g.variant || g.variant === 'standard').map(liSummary);
    const last = raw.at(-1);
    return { games, next: raw.length >= max && last ? (last.createdAt - 1) : null };
  }

  throw new SourceError('BAD_INPUT', `Unknown platform ${platform}`);
}
