// Telegram bot: takes a game link / PGN / moves, shows real progress, answers with a "View report" button.
import fs from 'node:fs';
import path from 'node:path';
import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { parseInput, fetchGame, SourceError } from '../shared/sources.js';
import { CLASSES } from '../shared/classes.js';

const HINT = [
  'Send me a chess game and I will review it:',
  '• a Lichess link — lichess.org/abcd1234',
  '• a Chess.com link — chess.com/game/live/123…',
  '• a PGN, or just the moves — 1. e4 e5 2. Nf3 Nc6',
  '',
  'Or tap "Open" below to pick from your recent games.',
].join('\n');
const NICK_RE = /^[A-Za-z0-9_-]{2,30}$/;
const UA = { 'User-Agent': 'chess-recap (Telegram bot; personal project)' };

export function createBot({ token, store, jobs, isAllowed, claimOwner, publicUrl, makeCard, makeVideo }) {
  const bot = new Bot(token);
  const pending = new Map(); // tg id -> parsed chess.com link waiting for a nick

  bot.use(async (ctx, next) => {
    const id = ctx.from?.id;
    if (!id) return;
    const claim = ctx.message?.text?.match(/^\/start (\w+)$/);
    if (!isAllowed(id) && !(claim && claimOwner(id, claim[1]))) {
      if (ctx.message) await ctx.reply('ChessRecap is in private testing. Coming soon!');
      return;
    }
    await next();
  });

  bot.command('start', (ctx) => ctx.reply(`Hi! ${HINT}`, { link_preview_options: { is_disabled: true } }));
  bot.command('help', (ctx) => ctx.reply(HINT, { link_preview_options: { is_disabled: true } }));
  bot.command('forget', (ctx) => { store.forget(ctx.from.id); pending.delete(ctx.from.id); return ctx.reply('Done: I forgot your saved nicknames.'); });
  bot.command('nick', (ctx) => {
    const [platform, nick] = (ctx.match || '').trim().split(/\s+/);
    if (['chesscom', 'lichess'].includes(platform) && NICK_RE.test(nick || '')) {
      store.setNick(ctx.from.id, platform, nick);
      return ctx.reply(`Saved: ${platform === 'chesscom' ? 'Chess.com' : 'Lichess'} — ${nick}`);
    }
    const n = store.getNicks(ctx.from.id);
    return ctx.reply(`Chess.com: ${n.chesscom || '—'}\nLichess: ${n.lichess || '—'}\n\nChange: /nick chesscom <name> or /nick lichess <name>\nForget all: /forget`);
  });

  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text.trim();
    const uid = ctx.from.id;
    let input = parseInput(text);

    // Answer to "which Chess.com player?"
    if (input.kind === 'unknown' && pending.has(uid) && NICK_RE.test(text)) {
      store.setNick(uid, 'chesscom', text);
      input = pending.get(uid);
      pending.delete(uid);
      await ctx.reply(`Saved your Chess.com nick: ${text}`);
    }

    if (input.kind === 'unknown') return ctx.reply(HINT, { link_preview_options: { is_disabled: true } });
    if (input.kind === 'bad-pgn') return ctx.reply('That PGN has an illegal or unreadable move. Check it and send it again.');

    const status = await ctx.reply('Fetching the game…');
    const edit = (t, extra) => ctx.api.editMessageText(ctx.chat.id, status.message_id, t, extra).catch(() => {});

    let game;
    try {
      game = await fetchGame(input, { chesscomNick: store.getNicks(uid).chesscom, headers: UA });
    } catch (e) {
      if (e instanceof SourceError && e.code === 'NEED_NICK') {
        pending.set(uid, input);
        return edit('Chess.com links don\'t include the player name. What is your Chess.com username?\n(I will remember it. /forget erases it.)');
      }
      if (e instanceof SourceError && e.code === 'NOT_FOUND' && input.kind === 'chesscom-game') {
        return edit(`${e.message}\nIf it was someone else's game, send its PGN instead (Chess.com → Share → PGN).`);
      }
      return edit(e instanceof SourceError ? e.message : 'Could not fetch the game. Try again later.');
    }

    let last = 0;
    try {
      const report = await jobs.run(game, async (s) => {
        if (Date.now() - last < 1200) return;
        last = Date.now();
        if (s.status === 'queued') return edit(`Waiting in line… (${s.ahead} ahead)`);
        if (s.total) return edit(`Analyzing ${game.white} vs ${game.black}\n${bar(s.done / s.total)} ${s.done}/${s.total}`);
      });
      const url = publicUrl();
      const kb = url ? new InlineKeyboard().webApp('View report', `${url}/?r=${encodeURIComponent(report.id)}`) : undefined;
      await edit(summaryText(report) + (url ? '' : '\n\n(The report page is starting up — send the game again in a minute.)'), { reply_markup: kb });
      await sendMedia(uid, report).catch((e) => console.error('[media]', e.message));
    } catch (e) {
      console.error('[bot] analysis failed', e);
      return edit('Analysis failed. Please try again.');
    }
  });

  /**
   * Replay + share card to a user's chat (chat flow and the Mini App button). Throws if nothing was sent.
   * format: 'mp4' = a real video with a player, 'gif' = Telegram animation (silent loop).
   * A note says the replay is coming, so the user knows to wait; it is removed once the replay arrives.
   */
  async function sendMedia(chatId, report, { format = 'mp4' } = {}) {
    let sent = 0;
    let videoFailed = false;
    if (makeVideo) {
      const what = format === 'gif' ? 'GIF' : 'video';
      const note = await bot.api.sendMessage(chatId, `🎬 Making the replay ${what} of ${report.white} vs ${report.black}… about 15 seconds.`).catch(() => null);
      const action = setInterval(() => bot.api.sendChatAction(chatId, 'upload_video').catch(() => {}), 4500);
      bot.api.sendChatAction(chatId, 'upload_video').catch(() => {});
      const nicks = Object.values(store.getNicks(chatId)).filter(Boolean).map((x) => x.toLowerCase());
      const orientation = nicks.includes(String(report.black).toLowerCase()) && !nicks.includes(String(report.white).toLowerCase()) ? 'black' : 'white';
      let file = null;
      try {
        file = await makeVideo(report, { orientation });
        const caption = `${report.white} vs ${report.black} · ${report.result}`;
        if (format === 'gif') await bot.api.sendAnimation(chatId, new InputFile(file, `${report.id}.mp4`), { width: 720, height: 1000, caption });
        else await bot.api.sendVideo(chatId, new InputFile(file, `ChessRecap-${report.id}.mp4`), { width: 720, height: 1000, caption, supports_streaming: true });
        sent++;
      } catch (e) {
        console.error('[video]', e.message);
        videoFailed = true;
        if (note) await bot.api.editMessageText(chatId, note.message_id, 'Could not make the replay video. Try again from the report.').catch(() => {});
      } finally {
        clearInterval(action);
        if (file) fs.rm(path.dirname(file), { recursive: true, force: true }, () => {});
      }
      if (sent && note) await bot.api.deleteMessage(chatId, note.message_id).catch(() => {});
    }
    if (makeCard) {
      const png = await makeCard(report).catch((e) => { console.error('[card]', e); return null; });
      // The card is extra: if it fails after the replay went out, a retry would only send the replay twice
      if (png) await bot.api.sendPhoto(chatId, new InputFile(png, `${report.id}.png`)).then(() => { sent++; }, (e) => console.error('[card]', e.message));
    }
    if (videoFailed) throw new Error('could not make the replay');
    if (!sent) throw new Error('nothing to send');
    console.log(`[bot] sent replay (${format}) and card for ${report.id}`);
  }
  bot.sendMedia = sendMedia;

  bot.catch((e) => console.error('[bot]', e.error || e));
  return bot;
}

function bar(f) {
  const n = Math.round(Math.max(0, Math.min(1, f)) * 12);
  return '▰'.repeat(n) + '▱'.repeat(12 - n);
}

export function summaryText(r) {
  const elo = (x) => (x ? ` (${x})` : '');
  const keys = ['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'];
  const row = (side) => keys.map((k) => `${CLASSES[k].sym} ${r.summary[side].counts[k]}`).join('  ');
  return [
    `♟ ${r.white}${elo(r.whiteElo)} vs ${r.black}${elo(r.blackElo)} · ${r.result}`,
    r.opening ? r.opening : null,
    '',
    `White · accuracy ${r.summary.w.accuracy}`,
    row('w'),
    `Black · accuracy ${r.summary.b.accuracy}`,
    row('b'),
  ].filter((x) => x !== null).join('\n');
}
