// Calls to our server. Telegram initData proves who is asking.
const tg = window.Telegram?.WebApp;

async function call(method, path, body) {
  const r = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Init-Data': tg?.initData || '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw Object.assign(new Error('Open ChessRecap from the Telegram bot to use it.'), { code: 401 });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { code: r.status });
  return j;
}

export const api = {
  me: () => call('GET', '/api/me'),
  setNick: (platform, nick) => call('PUT', '/api/me', { platform, nick }),
  analyze: (game) => call('POST', '/api/analyze', { game }),
  status: (id) => call('GET', `/api/status/${encodeURIComponent(id)}`),
  report: (id) => call('GET', `/api/report/${encodeURIComponent(id)}`),
  share: (id, format) => call('POST', `/api/share/${encodeURIComponent(id)}`, { format }),
};
