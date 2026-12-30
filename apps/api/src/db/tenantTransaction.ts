import type { PoolClient } from 'pg';
import { pool } from './pool.js';

/**
 * Run a tenant query in a transaction with RLS identity scoped to this connection.
 * Call only after application authorization confirms the user's business membership.
 */
export async function withTenantTransaction<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
