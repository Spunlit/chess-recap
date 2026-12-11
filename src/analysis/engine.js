// Stockfish over UCI in a child process, plus a small pool to analyse positions in parallel.
// Default: Stockfish 19 lite single-thread WASM from the `stockfish` npm package, run by Node.
// On a server, set ENGINE_PATH to a native stockfish binary — the protocol is the same.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';

const require = createRequire(import.meta.url);

function engineCommand() {
  if (process.env.ENGINE_PATH) return [process.env.ENGINE_PATH, []];
  const findEngine = require('stockfish').findEngine;
  return [process.execPath, [findEngine('lite-single')]];
}

export class Engine {
  constructor() {
    const [cmd, args] = engineCommand();
    this.proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    this.listeners = new Set();
    let buf = '';
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) for (const l of [...this.listeners]) l(line);
      }
    });
    this.dead = false;
    this.pending = new Set();
    this.proc.on('exit', () => { this.dead = true; for (const r of this.pending) r(new Error('engine exited')); });
    this.ready = this._init();
  }

  send(cmd) { this.proc.stdin.write(cmd + '\n'); }

  waitFor(pred, onLine) {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(new Error('engine exited'));
      const fn = (line) => {
        if (onLine) onLine(line);
        if (pred(line)) { this.listeners.delete(fn); this.pending.delete(reject); resolve(line); }
      };
      this.listeners.add(fn);
      this.pending.add(reject);
    });
  }

  async _init() {
    const ok = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await ok;
    this.send('setoption name Hash value 32');
    const r = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await r;
  }

  /** Lines sorted by multipv: { score: {cp}|{mate}, pv: [uci], depth }, scores from side to move. */
  async analyze(fen, { depth = 16, multipv = 2, nodes = 0 } = {}) {
    await this.ready;
    // Fresh hash for every position: the result no longer depends on which positions this engine saw before,
    // so the same game always gets the same report
    this.send('ucinewgame');
    const ready = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await ready;
    this.send(`setoption name MultiPV value ${multipv}`);
    const lines = {};
    const done = this.waitFor((l) => l.startsWith('bestmove'), (l) => {
      if (!l.startsWith('info') || !l.includes(' pv ') || l.includes('bound')) return;
      const m = l.match(/ depth (\d+).*? multipv (\d+) score (cp|mate) (-?\d+)/);
      if (!m) return;
      lines[m[2]] = { depth: +m[1], score: m[3] === 'cp' ? { cp: +m[4] } : { mate: +m[4] }, pv: l.split(' pv ')[1].trim().split(/\s+/) };
    });
    this.send(`position fen ${fen}`);
    // A node cap (not a time cap, which would vary run to run) stops rare hard positions:
    // one took 12 s / 7.4M nodes at depth 16 while the median is under 1 s / 0.6M nodes
    this.send(`go depth ${depth}${nodes ? ` nodes ${nodes}` : ''}`);
    await done;
    return { lines: Object.keys(lines).sort((a, b) => a - b).map((k) => lines[k]) };
  }

  quit() { try { this.send('quit'); } catch {} setTimeout(() => { if (!this.dead) this.proc.kill(); }, 500); }
}

export class EnginePool {
  constructor(size = defaultPoolSize()) {
    this.engines = Array.from({ length: size }, () => new Engine());
    this.size = size;
  }

  /** Analyse many FENs; results come back in the same order. onEach(doneCount) after each one. */
  async analyzeAll(fens, opts, onEach) {
    const results = new Array(fens.length);
    let next = 0, done = 0;
    const run = async (engine) => {
      while (next < fens.length) {
        const i = next++;
        results[i] = await engine.analyze(fens[i], opts);
        done += 1;
        if (onEach) onEach(done);
      }
    };
    await Promise.all(this.engines.map(run));
    return results;
  }

  quit() { this.engines.forEach((e) => e.quit()); }
}

export function defaultPoolSize() {
  const env = Number(process.env.ENGINE_POOL);
  if (env > 0) return env;
  return Math.max(1, Math.min(12, Math.floor(os.cpus().length / 2)));
}

// ---- score helpers (shared formulas, Lichess win% model) ----

export function winPct(score) {
  if ('mate' in score) return score.mate > 0 ? 100 : 0;
  const cp = Math.max(-1500, Math.min(1500, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function negate(score) {
  return 'mate' in score ? { mate: -score.mate } : { cp: -score.cp };
}
