// Runs video-cli.js as a child process and returns the MP4 path.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('./video-cli.js', import.meta.url));

export function renderVideoInProcess(report, { orientation = 'white' } = {}) {
  const tmp = path.join(os.tmpdir(), `recap-${report.id}-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify(report));
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [CLI, tmp, orientation], { windowsHide: true, timeout: 120000, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      fs.rm(tmp, { force: true }, () => {});
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout.trim());
    });
  });
}
