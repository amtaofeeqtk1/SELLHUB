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

/** Verify membership before entering RLS scope, then execute all protected work on that client. */
export async function withAuthorizedBusiness<T>(userId: string, businessId: string, work: (client: PoolClient) => Promise<T>): Promise<T | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const membership = await client.query(
      "SELECT role FROM business_memberships WHERE user_id = $1 AND business_id = $2 AND status = 'active'",
      [userId, businessId],
    );
    if (!membership.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query("SELECT set_config('app.business_id', $1, true)", [businessId]);
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
