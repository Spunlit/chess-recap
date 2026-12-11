import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyInitData } from '../src/server/initdata.js';

const TOKEN = '123456:TEST-token';

// Signs like Telegram does (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)
function sign(fields, token = TOKEN) {
  const dcs = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const now = () => Math.floor(Date.now() / 1000);
const user = JSON.stringify({ id: 42, first_name: 'Test' });

test('valid initData gives the user', () => {
  const r = verifyInitData(sign({ auth_date: String(now()), query_id: 'q', user }), TOKEN);
  assert.equal(r.ok, true);
  assert.equal(r.user.id, 42);
});

test('forged hash, other token, tampered field, stale date are rejected', () => {
  const good = sign({ auth_date: String(now()), user });
  assert.equal(verifyInitData(good.replace(/hash=[0-9a-f]{4}/, 'hash=0000'), TOKEN).ok, false);
  assert.equal(verifyInitData(sign({ auth_date: String(now()), user }, '999:other'), TOKEN).ok, false);
  assert.equal(verifyInitData(good.replace('42', '43'), TOKEN).ok, false);
  assert.equal(verifyInitData(sign({ auth_date: String(now() - 2 * 86400), user }), TOKEN).ok, false);
  assert.equal(verifyInitData('', TOKEN).ok, false);
  assert.equal(verifyInitData(null, TOKEN).ok, false);
});
