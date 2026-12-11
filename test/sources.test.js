import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, fetchGame, listGames, SourceError } from '../src/shared/sources.js';

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[White "alice"]
[Black "bob"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;

// ---------- parseInput ----------

test('lichess game link, with and without color / move anchor', () => {
  for (const url of ['https://lichess.org/abcdEFGH', 'lichess.org/abcdEFGH/black#12', 'https://lichess.org/abcdEFGH1234']) {
    const r = parseInput(url);
    assert.equal(r.kind, 'lichess-game');
    assert.equal(r.id, 'abcdEFGH');
  }
});

test('chess.com game links of every common shape', () => {
  const cases = [
    ['https://www.chess.com/game/live/189071122782', 'live'],
    ['chess.com/live/game/189071122782', 'live'],
    ['https://www.chess.com/game/daily/123456789', 'daily'],
    ['https://www.chess.com/analysis/game/live/189071122782?tab=review', 'live'],
  ];
  for (const [url, type] of cases) {
    const r = parseInput(url);
    assert.equal(r.kind, 'chesscom-game', url);
    assert.equal(r.type, type);
    assert.match(r.id, /^\d+$/);
  }
});

test('full PGN and bare move list are both accepted as pgn', () => {
  assert.equal(parseInput(PGN).kind, 'pgn');
  const bare = parseInput('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  assert.equal(bare.kind, 'pgn');
  assert.match(bare.pgn, /Bb5/);
});

test('a chess.com PGN with a [Link] header is a PGN, not a link', () => {
  const withLink = `[Event "Live Chess"]\n[Link "https://www.chess.com/game/live/189071122782"]\n\n1. e4 e5 2. Nf3 {[%clk 0:02:58.1]} Nc6 *`;
  assert.equal(parseInput(withLink).kind, 'pgn');
});

test('garbage is unknown, broken PGN is bad-pgn', () => {
  assert.equal(parseInput('hello there').kind, 'unknown');
  assert.equal(parseInput('').kind, 'unknown');
  assert.equal(parseInput('1. e4 e5 2. Ke3 Qh4 3. Kxh7').kind, 'bad-pgn');
});

// ---------- fake network ----------

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
    if (!hit) return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
    const body = hit[1];
    return {
      ok: true, status: 200,
      json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
  };
  fn.calls = calls;
  return fn;
}

const CC = 'https://api.chess.com/pub/player/alice';
const ccArchives = { archives: [`${CC}/games/2026/11`, `${CC}/games/2026/12`] };
const ccGame = (id, extra = {}) => ({
  url: `https://www.chess.com/game/live/${id}`, pgn: PGN, end_time: 1796900000 + id % 1000,
  time_class: 'blitz', white: { username: 'alice', result: 'win', rating: 1200 }, black: { username: 'bob', result: 'checkmated', rating: 1180 }, ...extra,
});

// ---------- fetchGame ----------

test('lichess link fetches the PGN from the official export endpoint', async () => {
  const f = fakeFetch({ 'https://lichess.org/game/export/abcdEFGH': PGN });
  const g = await fetchGame(parseInput('https://lichess.org/abcdEFGH'), { fetch: f });
  assert.equal(g.id, 'li-abcdEFGH');
  assert.equal(g.white, 'alice');
  assert.match(g.pgn, /Qxf7#/);
});

test('chess.com link is found in the remembered player archive (newest month first)', async () => {
  const f = fakeFetch({
    [`${CC}/games/archives`]: ccArchives,
    [`${CC}/games/2026/12`]: { games: [ccGame(111)] },
    [`${CC}/games/2026/11`]: { games: [ccGame(222)] },
  });
  const g = await fetchGame(parseInput('https://www.chess.com/game/live/222'), { fetch: f, chesscomNick: 'alice' });
  assert.equal(g.id, 'cc-222');
  assert.match(g.pgn, /Qxf7#/);
  assert.ok(f.calls.indexOf(`${CC}/games/2026/12`) < f.calls.indexOf(`${CC}/games/2026/11`));
  assert.ok(!f.calls.some((u) => u.includes('/callback/')), 'no unofficial endpoints');
});

test('chess.com link without a nick asks for one', async () => {
  await assert.rejects(fetchGame(parseInput('https://www.chess.com/game/live/222'), { fetch: fakeFetch({}) }),
    (e) => e instanceof SourceError && e.code === 'NEED_NICK');
});

test('chess.com link not in the archive gives NOT_FOUND', async () => {
  const f = fakeFetch({ [`${CC}/games/archives`]: ccArchives, [`${CC}/games/2026/12`]: { games: [] }, [`${CC}/games/2026/11`]: { games: [] } });
  await assert.rejects(fetchGame(parseInput('https://www.chess.com/game/live/999'), { fetch: f, chesscomNick: 'alice' }),
    (e) => e.code === 'NOT_FOUND');
});

test('unknown chess.com user gives UNKNOWN_USER', async () => {
  await assert.rejects(fetchGame(parseInput('https://www.chess.com/game/live/1'), { fetch: fakeFetch({}), chesscomNick: 'nobody' }),
    (e) => e.code === 'UNKNOWN_USER');
});

test('pasted PGN needs no network and gets a stable id', async () => {
  const a = await fetchGame(parseInput(PGN), { fetch: fakeFetch({}) });
  const b = await fetchGame(parseInput(PGN), { fetch: fakeFetch({}) });
  assert.equal(a.id, b.id);
  assert.match(a.id, /^pgn-[0-9a-f]{12}$/);
  assert.equal(a.black, 'bob');
});

// ---------- listGames ----------

test('chess.com list: newest game first, one month per page', async () => {
  const f = fakeFetch({
    [`${CC}/games/archives`]: ccArchives,
    [`${CC}/games/2026/12`]: { games: [ccGame(111), ccGame(112)] },
    [`${CC}/games/2026/11`]: { games: [ccGame(222)] },
  });
  const p1 = await listGames('chesscom', 'alice', { fetch: f });
  assert.deepEqual(p1.games.map((g) => g.id), ['cc-112', 'cc-111']);
  assert.ok(p1.next != null);
  const p2 = await listGames('chesscom', 'alice', { fetch: f, cursor: p1.next });
  assert.deepEqual(p2.games.map((g) => g.id), ['cc-222']);
  assert.equal(p2.next, null);
});

test('lichess list reads ndjson with pgnInJson', async () => {
  const line = (id, t) => JSON.stringify({ id, createdAt: t, lastMoveAt: t, speed: 'blitz', players: { white: { user: { name: 'alice' }, rating: 1500 }, black: { user: { name: 'bob' }, rating: 1490 } }, winner: 'white', pgn: PGN });
  const f = fakeFetch({ 'https://lichess.org/api/games/user/alice': `${line('aaaaaaaa', 2000)}\n${line('bbbbbbbb', 1000)}\n` });
  const p = await listGames('lichess', 'alice', { fetch: f, max: 2 });
  assert.deepEqual(p.games.map((g) => g.id), ['li-aaaaaaaa', 'li-bbbbbbbb']);
  assert.equal(p.games[0].result, '1-0');
  assert.equal(p.next, 999);
});

test('lichess site pages are not games', () => {
  for (const p of ['analysis', 'training', 'tutorial']) assert.equal(parseInput(`https://lichess.org/${p}`).kind, 'unknown');
});
