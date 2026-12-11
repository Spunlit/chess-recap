// Game replay as MP4 (sent as a video, or as a Telegram animation when the user picks GIF).
// 0.35 s per move, ~1 s on brilliant moves and blunders, a summary frame at the end.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Resvg } from '@resvg/resvg-js';
import { DEFAULT_FONT } from './fonts.js';
import { CLASSES, classIcon } from '../shared/classes.js';
import { boardSvg } from './board-svg.js';
import { evalGraph } from './graph.js';

const W = 720, BOARD = 720, TOP = 96, BOTTOM = 184, H = TOP + BOARD + BOTTOM;
const STEP = 0.35, HOLD = 1.0, END = 2.5;
const HOLD_ON = new Set(['brilliant', 'blunder']);
const FONT = 'Segoe UI, Inter, Roboto, Helvetica, Arial, sans-serif';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

function frameSvg(r, ply, orientation) {
  const m = r.moves[ply - 1];
  const n = r.moves.length;
  const topSide = orientation === 'white' ? 'b' : 'w';
  const botSide = topSide === 'w' ? 'b' : 'w';
  const name = (s) => (s === 'w' ? r.white : r.black);
  const fen = m ? m.fenAfter : r.startFen;

  // Bottom: who was better so far, drawn up to this move, with a playhead and the key moves reached
  const graph = evalGraph(r, { x: 24, y: TOP + BOARD + 88, w: W - 48, h: 62 }, { upto: ply, icon: 22, head: true });

  const caption = m
    ? `<text x="24" y="${TOP + BOARD + 64}" font-size="40" font-weight="800" fill="#f2f3f5">${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '...'} ${esc(m.san)}</text>
       ${classIcon(m.cls, { size: 38, x: W - 249, y: TOP + BOARD + 31 })}
       <text x="${W - 202}" y="${TOP + BOARD + 60}" font-size="30" font-weight="700" fill="${CLASSES[m.cls].color}">${esc(CLASSES[m.cls].label)}</text>`
    : `<text x="24" y="${TOP + BOARD + 64}" font-size="34" font-weight="700" fill="#8d939c">${esc(cut(r.opening || 'Start', 40))}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="${FONT}">
    <rect width="${W}" height="${H}" fill="#16181c"/>
    <text x="24" y="44" font-size="30" font-weight="700" fill="#f2f3f5">${esc(cut(name(topSide), 22))}</text>
    <text x="${W - 24}" y="44" text-anchor="end" font-size="30" font-weight="800" fill="#f2f3f5">${r.summary[topSide].accuracy?.toFixed(1) ?? ''}</text>
    <text x="24" y="80" font-size="22" fill="#8d939c">vs ${esc(cut(name(botSide), 26))}</text>
    <text x="${W - 24}" y="80" text-anchor="end" font-size="22" fill="#8d939c">${r.summary[botSide].accuracy?.toFixed(1) ?? ''}</text>
    ${boardSvg(0, TOP, BOARD, { fen, orientation, lastMove: m ? [m.from, m.to] : null, badge: m ? { square: m.to, cls: m.cls } : null })}
    ${caption}
    ${graph}
    <text x="${W - 24}" y="${H - 12}" text-anchor="end" font-size="18" font-weight="700" fill="#6d737c">ChessRecap</text>
  </svg>`;
}

function summarySvg(r) {
  const keys = ['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder'];
  const rows = keys.map((k, i) => {
    const y = 300 + i * 72;
    return `${classIcon(k, { size: 38, x: 25, y: y - 29 })}
      <text x="80" y="${y}" font-size="30" font-weight="600" fill="#c9ccd2">${CLASSES[k].label}</text>
      <text x="${W - 190}" y="${y}" text-anchor="end" font-size="36" font-weight="800" fill="#f2f3f5">${r.summary.w.counts[k]}</text>
      <text x="${W - 24}" y="${y}" text-anchor="end" font-size="36" font-weight="800" fill="#f2f3f5">${r.summary.b.counts[k]}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="${FONT}">
    <rect width="${W}" height="${H}" fill="#16181c"/>
    <text x="24" y="70" font-size="34" font-weight="800" fill="#f2f3f5">${esc(cut(r.white, 18))}</text>
    <text x="${W - 24}" y="70" text-anchor="end" font-size="34" font-weight="800" fill="#f2f3f5">${esc(cut(r.black, 18))}</text>
    <text x="24" y="150" font-size="64" font-weight="800" fill="#f2f3f5">${r.summary.w.accuracy?.toFixed(1) ?? ''}</text>
    <text x="${W - 24}" y="150" text-anchor="end" font-size="64" font-weight="800" fill="#f2f3f5">${r.summary.b.accuracy?.toFixed(1) ?? ''}</text>
    <text x="${W / 2}" y="145" text-anchor="middle" font-size="40" font-weight="800" fill="#8d939c">${esc(r.result)}</text>
    <text x="24" y="196" font-size="22" fill="#8d939c">accuracy</text>
    <text x="${W - 190}" y="250" text-anchor="end" font-size="20" fill="#6d737c">white</text>
    <text x="${W - 24}" y="250" text-anchor="end" font-size="20" fill="#6d737c">black</text>
    ${rows}
    <text x="${W - 24}" y="${H - 12}" text-anchor="end" font-size="18" font-weight="700" fill="#6d737c">ChessRecap</text>
  </svg>`;
}

const toPng = (svgText) => new Resvg(svgText, { font: { loadSystemFonts: true, defaultFontFamily: DEFAULT_FONT } }).render().asPng();

/** Renders the MP4 and returns its path (in a temp folder the caller may delete). */
export async function renderVideo(r, { orientation = 'white', ffmpeg = process.env.FFMPEG || 'ffmpeg' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recap-'));
  const list = [];
  for (let ply = 0; ply <= r.moves.length; ply++) {
    const f = path.join(dir, `f${String(ply).padStart(4, '0')}.png`);
    fs.writeFileSync(f, toPng(frameSvg(r, ply, orientation)));
    const m = r.moves[ply - 1];
    list.push([f, ply === 0 ? 0.8 : HOLD_ON.has(m.cls) ? HOLD : STEP]);
  }
  const end = path.join(dir, 'end.png');
  fs.writeFileSync(end, toPng(summarySvg(r)));
  list.push([end, END]);
  // concat demuxer: the last file is listed twice so its duration is honoured
  const txt = list.map(([f, d]) => `file '${f.replace(/\\/g, '/')}'\nduration ${d}`).join('\n') + `\nfile '${end.replace(/\\/g, '/')}'\n`;
  fs.writeFileSync(path.join(dir, 'list.txt'), txt);
  const out = path.join(dir, `${r.id}.mp4`);
  await new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'),
      '-fps_mode', 'cfr', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '24', '-movflags', '+faststart', '-an', out], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${err.slice(0, 300)}`))));
  });
  for (const [f] of list) fs.rmSync(f, { force: true });
  return out;
}
