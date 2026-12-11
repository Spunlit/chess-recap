// Home: pick a site, enter a nick, fetch games (straight from the official APIs), tap one to review.
import { api } from './api.js';
import { h, clear } from './dom.js';
import { uiIcon } from './icons.js';
import { CLASSES } from '../src/shared/classes.js';
import { go } from './main.js';
import { listGames, parseInput, fetchGame } from '../src/shared/sources.js';

const PLATFORMS = [
  { key: 'chesscom', label: 'Chess.com' },
  { key: 'lichess', label: 'Lichess' },
  { key: 'pgn', label: 'PGN' },
];
const state = { tab: localStorage.getItem('tab') || 'chesscom', nicks: { chesscom: null, lichess: null }, loaded: false, auth: true };
const cache = {}; // platform -> { nick, games, next }

export async function renderHome(root) {
  clear(root);
  const body = h('div', { class: 'home-body' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, PLATFORMS.map((p) => h('button', {
    role: 'tab', class: 'tab', 'aria-selected': String(state.tab === p.key),
    onclick: () => { state.tab = p.key; localStorage.setItem('tab', p.key); renderHome(root); },
  }, p.label)));
  root.append(h('header', { class: 'home-head' }, logo(), h('h1', { class: 'brand' }, 'ChessRecap'), h('p', { class: 'lede' }, 'Pick a game. Every move gets a grade, a reason and a better idea.')), tabs, body);

  if (!state.loaded) {
    try { state.nicks = (await api.me()).nicks; } catch (e) { if (e.code === 401) state.auth = false; }
    state.loaded = true;
  }
  if (!state.auth) body.append(h('p', { class: 'note' }, 'Open ChessRecap from the Telegram bot to review games.'));

  if (state.tab === 'pgn') return renderPgn(body);
  renderPlatform(body, state.tab);
}

function renderPlatform(body, platform) {
  const saved = state.nicks[platform];
  const input = h('input', { class: 'field', name: 'nick', placeholder: platform === 'chesscom' ? 'Chess.com username' : 'Lichess username', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: saved || '' });
  const list = h('div', { class: 'games' });
  const form = h('form', { class: 'nick-row', onsubmit: async (e) => {
    e.preventDefault();
    const nick = input.value.trim();
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(nick)) return showError(list, 'Usernames use letters, digits, - and _.');
    if (state.auth && nick !== state.nicks[platform]) { state.nicks = (await api.setNick(platform, nick).catch(() => ({ nicks: state.nicks }))).nicks; }
    delete cache[platform];
    load(list, platform, nick, false);
  } }, input, h('button', { class: 'btn', type: 'submit' }, saved ? uiIcon('sync', 18) : null, saved ? 'Sync' : 'Fetch games'));
  body.append(form, list);
  if (saved) load(list, platform, saved, true);
}

async function load(list, platform, nick, useCache) {
  const c = cache[platform];
  if (useCache && c && c.nick === nick) return drawList(list, platform, nick);
  clear(list);
  list.append(h('p', { class: 'note' }, `Fetching ${nick}'s games…`));
  try {
    const page = await listGames(platform, nick, { max: 30 });
    cache[platform] = { nick, games: page.games, next: page.next };
    drawList(list, platform, nick);
  } catch (e) {
    showError(list, e.code === 'UNKNOWN_USER' ? `No ${platform === 'chesscom' ? 'Chess.com' : 'Lichess'} player called "${nick}".` : e.message);
  }
}

function drawList(list, platform, nick) {
  const c = cache[platform];
  clear(list);
  if (!c.games.length) return list.append(h('p', { class: 'note' }, 'No games yet. Play one and tap Sync.'));
  list.append(h('ul', { class: 'game-list' }, c.games.map((g) => gameRow(g, nick))));
  if (c.next != null) {
    const more = h('button', { class: 'btn ghost wide', onclick: async () => {
      more.disabled = true; more.textContent = 'Loading…';
      try {
        const page = await listGames(platform, nick, { cursor: c.next, max: 30 });
        c.games.push(...page.games.filter((g) => !c.games.some((x) => x.id === g.id)));
        c.next = page.next;
        drawList(list, platform, nick);
      } catch (e) { more.textContent = e.message; }
    } }, 'Older games');
    list.append(more);
    new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); more.click(); } }).observe(more);
  }
}

function gameRow(g, nick) {
  const me = g.white?.toLowerCase() === nick.toLowerCase() ? 'w' : 'b';
  const opp = me === 'w' ? g.black : g.white;
  const oppElo = me === 'w' ? g.blackElo : g.whiteElo;
  const outcome = g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === (me === 'w') ? 'won' : 'lost';
  return h('li', {}, h('button', { class: 'game', onclick: () => review(g) },
    h('span', { class: `outcome ${outcome}`, 'aria-label': outcome }, outcome === 'won' ? 'W' : outcome === 'lost' ? 'L' : '½'),
    h('span', { class: 'game-main' },
      h('span', { class: 'opp' }, opp, oppElo ? h('span', { class: 'elo' }, ` ${oppElo}`) : null),
      h('span', { class: 'meta' }, [g.speed, me === 'w' ? 'white' : 'black', when(g.endTime)].filter(Boolean).join(', '))),
    h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
}

function renderPgn(body) {
  const ta = h('textarea', { class: 'field pgn', rows: 8, placeholder: 'Paste a PGN, the moves (1. e4 e5 2. Nf3…), or a game link', spellcheck: 'false' });
  const err = h('div');
  body.append(h('form', { class: 'pgn-form', onsubmit: async (e) => {
    e.preventDefault();
    clear(err);
    const input = parseInput(ta.value);
    if (input.kind === 'unknown') return showError(err, 'That does not look like a game. Paste a PGN or a list of moves.');
    if (input.kind === 'bad-pgn') return showError(err, 'This PGN has an illegal or unreadable move.');
    try {
      const game = await fetchGame(input, { chesscomNick: state.nicks.chesscom });
      review(game);
    } catch (x) { showError(err, x.code === 'NEED_NICK' ? 'Save your Chess.com username on the Chess.com tab first, or paste the PGN.' : x.message); }
  } }, ta, h('button', { class: 'btn wide', type: 'submit' }, 'Review game'), err));
}

async function review(game) {
  try {
    await api.analyze({ id: game.id, pgn: game.pgn, platform: game.platform, url: game.url });
    go({ r: game.id });
  } catch (e) { alert(e.message); }
}

function showError(el, msg) { clear(el); el.append(h('p', { class: 'note error', role: 'alert' }, msg)); }

function when(ms) {
  if (!ms) return '';
  const d = (Date.now() - ms) / 86400000;
  if (d < 1) return 'today';
  if (d < 2) return 'yesterday';
  if (d < 7) return `${Math.floor(d)} days ago`;
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

// The mark: a short move fingerprint, the same strip the report and the card use
function logo() {
  const ticks = ['book', 'best', 'good', 'inaccuracy', 'best', 'great', 'best', 'mistake', 'best', 'brilliant', 'best', 'blunder'];
  return h('div', { class: 'logo', 'aria-hidden': 'true' }, ticks.map((c) => h('i', { class: ['inaccuracy', 'great', 'mistake', 'brilliant', 'blunder'].includes(c) ? 'loud' : 'quiet', style: { '--c': CLASSES[c].color } })));
}
