// Renders a video in its own process so the bot never freezes: node video-cli.js <report.json> <white|black>
import fs from 'node:fs';
import { renderVideo } from './video.js';

const [file, orientation] = process.argv.slice(2);
const out = await renderVideo(JSON.parse(fs.readFileSync(file, 'utf8')), { orientation });
process.stdout.write(out);
