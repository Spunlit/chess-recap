// Telegram Mini App initData check: proves a request really comes from Telegram for this bot.
import crypto from 'node:crypto';

const MAX_AGE_S = 24 * 60 * 60;

export function verifyInitData(initData, botToken, nowS = Math.floor(Date.now() / 1000)) {
  if (!initData || typeof initData !== 'string' || initData.length > 4096) return { ok: false };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false };
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = crypto.createHmac('sha256', secret).update(dcs).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return { ok: false };
  const authDate = Number(params.get('auth_date'));
  if (!authDate || nowS - authDate > MAX_AGE_S) return { ok: false };
  let user = null;
  try { user = JSON.parse(params.get('user') || 'null'); } catch { return { ok: false }; }
  if (!user || typeof user.id !== 'number') return { ok: false };
  return { ok: true, user };
}
