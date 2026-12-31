import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;
const pool = new Pool({
  connectionString: config.MIGRATION_DATABASE_URL ?? config.DATABASE_URL,
  ssl: config.DATABASE_SSL ? { rejectUnauthorized: true } : undefined,
  max: 1,
  connectionTimeoutMillis: 5_000,
});

const migrationsDirectory = fileURLToPath(new URL('../../migrations/', import.meta.url));
const client = await pool.connect();

try {
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const applied = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
  const appliedNames = new Set(applied.rows.map((row) => row.name));
  const files = (await readdir(migrationsDirectory)).filter((file) => file.endsWith('.sql')).sort();

  for (const file of files) {
    if (appliedNames.has(file)) continue;
    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
    console.info(`Applying ${file}`);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
  console.info('Database schema is up to date.');
} finally {
  client.release();
  await pool.end();
}
