import { REPORT_VERSION } from '../analysis/analyze.js';
// One SQLite file: report cache + per-user nicks. Nothing else about users is stored.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openStore(file = process.env.DB_FILE || 'data/recap.db') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, json TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS users (tg_id INTEGER PRIMARY KEY, chesscom TEXT, lichess TEXT, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const q = {
    getReport: db.prepare('SELECT json FROM reports WHERE id = ?'),
    putReport: db.prepare('INSERT OR REPLACE INTO reports (id, json, created_at) VALUES (?, ?, ?)'),
    getUser: db.prepare('SELECT chesscom, lichess FROM users WHERE tg_id = ?'),
    putUser: db.prepare(`INSERT INTO users (tg_id, chesscom, lichess, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(tg_id) DO UPDATE SET chesscom = excluded.chesscom, lichess = excluded.lichess, updated_at = excluded.updated_at`),
    delUser: db.prepare('DELETE FROM users WHERE tg_id = ?'),
    getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
    putSetting: db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)'),
  };
  return {
    // Reports from an older analysis version count as missing, so they are analyzed again
    getAnyReport(id) { const r = q.getReport.get(id); return r ? JSON.parse(r.json) : null; },
    getReport(id) { const r = q.getReport.get(id); const rep = r ? JSON.parse(r.json) : null; return rep && rep.version >= REPORT_VERSION ? rep : null; },
    putReport(report) { q.putReport.run(report.id, JSON.stringify(report), Date.now()); },
    getNicks(tgId) { const r = q.getUser.get(tgId); return { chesscom: r?.chesscom || null, lichess: r?.lichess || null }; },
    setNick(tgId, platform, nick) {
      const cur = this.getNicks(tgId);
      cur[platform] = nick || null;
      if (!cur.chesscom && !cur.lichess) q.delUser.run(tgId);
      else q.putUser.run(tgId, cur.chesscom, cur.lichess, Date.now());
    },
    forget(tgId) { q.delUser.run(tgId); },
    getSetting(k) { return q.getSetting.get(k)?.value ?? null; },
    setSetting(k, v) { q.putSetting.run(k, String(v)); },
    close() { db.close(); },
  };
}
