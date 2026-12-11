// Entry point: `npm run worker`. Separate process from the bot.
import { EnginePool } from '../analysis/engine.js';
import { createWorker } from './service.js';

const port = Number(process.env.WORKER_PORT) || 8788;
const pool = new EnginePool();
const server = createWorker({ pool });
server.listen(port, '127.0.0.1', () => console.log(`[worker] listening on 127.0.0.1:${port}, ${pool.size} engines`));

const stop = () => { pool.quit(); server.close(); setTimeout(() => process.exit(0), 600); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
