import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { pool } from './db/pool.js';

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'unavailable', database: 'disconnected' });
  }
});

const server = app.listen(config.API_PORT, config.API_HOST, () => {
  console.info(`SellHub API listening on ${config.API_HOST}:${config.API_PORT}`);
});

async function shutdown(signal: string) {
  console.info(`${signal} received; closing API.`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
