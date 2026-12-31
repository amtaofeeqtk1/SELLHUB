import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { randomBytes, randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { withAuthorizedBusiness, withTenantTransaction } from './db/tenantTransaction.js';
import { clearSessionCookies, createPasswordReset, createSession, digestToken, passwordCheck, passwordHash, requireAuth, revokeSession } from './auth.js';

const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const passwordSchema = z.string().min(10).max(128);
const registerSchema = z.object({ email: emailSchema, password: passwordSchema, displayName: z.string().trim().min(2).max(100), businessName: z.string().trim().min(2).max(120) });
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
const businessPatchSchema = z.object({ name: z.string().trim().min(2).max(120), legalName: z.string().trim().max(160).nullable().optional(), phone: z.string().trim().max(40).nullable().optional() }).strict();
const memberAddSchema = z.object({ email: emailSchema, role: z.enum(['administrator', 'staff']) });
const roleSchema = z.object({ role: z.enum(['administrator', 'staff']) });

const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
const registerLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
const resetLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use((request, response, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && request.get('origin') !== config.WEB_ORIGIN) {
      return response.status(403).json({ error: 'Request origin is not allowed.' });
    }
    return next();
  });
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', async (_request, response) => {
    try { await pool.query('SELECT 1'); response.json({ status: 'ok', database: 'connected' }); }
    catch { response.status(503).json({ status: 'unavailable', database: 'disconnected' }); }
  });

  app.post('/auth/register', registerLimiter, async (request, response, next) => {
    try {
      const input = registerSchema.parse(request.body);
      const password = await passwordHash(input.password);
      const client = await pool.connect();
      let userId: string;
      try {
        await client.query('BEGIN');
        const created = await client.query('INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id', [input.email, password, input.displayName]);
        userId = created.rows[0].id;
        await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
        const rlsContext = await client.query('SELECT app_current_user_id() IS NOT NULL AS ready');
        if (!rlsContext.rows[0].ready) throw new Error('Registration tenant context was not established.');
        const slugBase = input.businessName.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'business';
        const slug = `${slugBase}-${randomBytes(3).toString('hex')}`;
        const businessId = randomUUID();
        await client.query('INSERT INTO businesses (id, name, slug) VALUES ($1, $2, $3)', [businessId, input.businessName, slug]);
        await client.query("INSERT INTO business_memberships (business_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')", [businessId, userId]);
        await client.query('INSERT INTO stores (business_id, display_name) VALUES ($1, $2)', [businessId, input.businessName]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
      await revokeSession(request);
      const csrfToken = await createSession(userId!, response);
      return response.status(201).json({ user: { email: input.email, displayName: input.displayName }, csrfToken });
    } catch (error) { return next(error); }
  });

  app.post('/auth/login', loginLimiter, async (request, response, next) => {
    try {
      const input = loginSchema.parse(request.body);
      const result = await pool.query('SELECT id, email, display_name, password_hash FROM users WHERE email = $1 AND deleted_at IS NULL', [input.email]);
      const row = result.rows[0];
      const valid = await passwordCheck(input.password, row?.password_hash);
      if (!row || !valid) return response.status(401).json({ error: 'Email or password is incorrect.' });
      await revokeSession(request);
      const csrfToken = await createSession(row.id, response);
      return response.json({ user: { id: row.id, email: row.email, displayName: row.display_name }, csrfToken });
    } catch (error) { return next(error); }
  });

  app.post('/auth/logout', requireAuth, async (request, response, next) => {
    try { await revokeSession(request); clearSessionCookies(response); return response.status(204).end(); }
    catch (error) { return next(error); }
  });

  app.get('/auth/me', requireAuth, async (request, response) => {
    const businesses = await withTenantTransaction(request.auth!.id, async (client) => {
      const result = await client.query(
        `SELECT b.id, b.name, b.legal_name AS "legalName", b.phone, b.slug, m.role
         FROM business_memberships m JOIN businesses b ON b.id = m.business_id
         WHERE m.user_id = $1 AND m.status = 'active' AND b.deleted_at IS NULL ORDER BY b.created_at`, [request.auth!.id],
      );
      return result.rows;
    });
    return response.json({ user: { id: request.auth!.id, email: request.auth!.email, displayName: request.auth!.display_name }, businesses, csrfToken: request.csrfToken });
  });

  app.post('/auth/forgot-password', resetLimiter, async (request, response, next) => {
    try {
      const parsed = z.object({ email: emailSchema }).safeParse(request.body);
      if (!parsed.success) return response.status(202).json({ message: 'If the account exists, reset instructions will be sent.' });
      if (config.NODE_ENV === 'production' && (!config.SMTP_URL || !config.SMTP_FROM)) return response.status(503).json({ error: 'Password reset delivery is not configured.' });
      const user = await pool.query('SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL', [parsed.data.email]);
      const token = user.rowCount ? await createPasswordReset(user.rows[0].id) : randomBytes(32).toString('base64url');
      const resetUrl = `${config.WEB_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
      if (user.rowCount && config.SMTP_URL && config.SMTP_FROM) {
        const transporter = nodemailer.createTransport(config.SMTP_URL);
        await transporter.sendMail({
          from: config.SMTP_FROM,
          to: parsed.data.email,
          subject: 'Reset your SellHub password',
          text: `Use this link within 30 minutes to reset your SellHub password: ${resetUrl}\nIf you did not request this, you can ignore this email.`,
          html: `<p>Use this link within 30 minutes to reset your SellHub password:</p><p><a href="${resetUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`,
        });
      }
      // Until SMTP is configured, development returns a usable link with the same response shape for all addresses.
      return response.status(202).json({ message: 'If the account exists, reset instructions will be sent.', ...(config.NODE_ENV !== 'production' ? { developmentResetUrl: resetUrl } : {}) });
    } catch (error) { return next(error); }
  });

  app.post('/auth/reset-password', resetLimiter, async (request, response, next) => {
    try {
      const input = z.object({ token: z.string().min(20).max(200), password: passwordSchema }).parse(request.body);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const found = await client.query("SELECT user_id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE", [digestToken(input.token)]);
        if (!found.rowCount) { await client.query('ROLLBACK'); return response.status(400).json({ error: 'Reset link is invalid or expired.' }); }
        const newHash = await passwordHash(input.password);
        const userId = found.rows[0].user_id;
        await client.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [newHash, userId]);
        await client.query('UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
        await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [userId]);
        await client.query('COMMIT');
        clearSessionCookies(response);
        return response.json({ message: 'Password updated. Please sign in again.' });
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    } catch (error) { return next(error); }
  });

  app.get('/businesses/:businessId', requireAuth, async (request, response, next) => {
    try {
      const businessId = String(request.params.businessId);
      const result = await withAuthorizedBusiness(request.auth!.id, businessId, async (client) => {
        const business = await client.query(
          `SELECT b.id, b.name, b.legal_name AS "legalName", b.phone, b.email, b.slug, m.role
           FROM businesses b JOIN business_memberships m ON m.business_id = b.id AND m.user_id = $1
           WHERE b.id = $2 AND b.deleted_at IS NULL`, [request.auth!.id, businessId],
        );
        return business.rows[0] ?? null;
      });
      if (!result) return response.status(404).json({ error: 'Business not found.' });
      return response.json({ business: result });
    } catch (error) { return next(error); }
  });

  app.patch('/businesses/:businessId', requireAuth, async (request, response, next) => {
    try {
      const input = businessPatchSchema.parse(request.body);
      const businessId = String(request.params.businessId);
      const result = await withAuthorizedBusiness(request.auth!.id, businessId, async (client) => {
        const member = await client.query('SELECT role FROM business_memberships WHERE business_id = $1 AND user_id = $2 AND status = $3', [businessId, request.auth!.id, 'active']);
        if (!['owner', 'administrator'].includes(member.rows[0]?.role)) return 'forbidden' as const;
        const updated = await client.query(
          `UPDATE businesses SET name = $1,
             legal_name = CASE WHEN $2 THEN $3 ELSE legal_name END,
             phone = CASE WHEN $4 THEN $5 ELSE phone END,
             updated_at = now()
           WHERE id = $6 RETURNING id, name, legal_name AS "legalName", phone, slug`,
          [input.name, input.legalName !== undefined, input.legalName ?? null, input.phone !== undefined, input.phone ?? null, businessId],
        );
        return updated.rows[0];
      });
      if (!result) return response.status(404).json({ error: 'Business not found.' });
      if (result === 'forbidden') return response.status(403).json({ error: 'You do not have permission to update this business.' });
      return response.json({ business: result });
    } catch (error) { return next(error); }
  });

  app.get('/businesses/:businessId/members', requireAuth, async (request, response, next) => {
    try {
      const businessId = String(request.params.businessId);
      const result = await withAuthorizedBusiness(request.auth!.id, businessId, async (client) => {
        const rows = await client.query(
          `SELECT m.id, m.role, m.status, m.created_at AS "createdAt", u.email, u.display_name AS "displayName"
           FROM business_memberships m JOIN users u ON u.id = m.user_id
           WHERE m.business_id = $1 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'administrator' THEN 1 ELSE 2 END, m.created_at`, [businessId],
        );
        return rows.rows;
      });
      if (!result) return response.status(404).json({ error: 'Business not found.' });
      return response.json({ members: result });
    } catch (error) { return next(error); }
  });

  app.post('/businesses/:businessId/members', requireAuth, async (request, response, next) => {
    try {
      const input = memberAddSchema.parse(request.body);
      const businessId = String(request.params.businessId);
      const result = await withAuthorizedBusiness(request.auth!.id, businessId, async (client) => {
        const actor = await client.query('SELECT role FROM business_memberships WHERE user_id = $1 AND business_id = $2 AND status = $3', [request.auth!.id, businessId, 'active']);
        if (!['owner', 'administrator'].includes(actor.rows[0]?.role) || (actor.rows[0]?.role === 'administrator' && input.role !== 'staff')) return 'forbidden' as const;
        const user = await client.query('SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL', [input.email]);
        if (!user.rowCount) return 'not-found' as const;
        const inserted = await client.query("INSERT INTO business_memberships (business_id, user_id, role, status) VALUES ($1, $2, $3, 'active') ON CONFLICT (business_id, user_id) DO NOTHING RETURNING id", [businessId, user.rows[0].id, input.role]);
        return inserted.rowCount ? 'created' as const : 'conflict' as const;
      });
      if (!result) return response.status(404).json({ error: 'Business not found.' });
      if (result === 'forbidden') return response.status(403).json({ error: 'You do not have permission to add this role.' });
      if (result === 'not-found') return response.status(404).json({ error: 'User account not found.' });
      if (result === 'conflict') return response.status(409).json({ error: 'User is already a member.' });
      return response.status(201).json({ message: 'Member added.' });
    } catch (error) { return next(error); }
  });

  app.patch('/businesses/:businessId/members/:membershipId', requireAuth, async (request, response, next) => {
    try {
      const input = roleSchema.parse(request.body);
      const businessId = String(request.params.businessId);
      const result = await withAuthorizedBusiness(request.auth!.id, businessId, async (client) => {
        const actor = await client.query('SELECT role FROM business_memberships WHERE user_id = $1 AND business_id = $2 AND status = $3', [request.auth!.id, businessId, 'active']);
        if (actor.rows[0]?.role !== 'owner') return 'forbidden' as const;
        const changed = await client.query("UPDATE business_memberships SET role = $1, updated_at = now() WHERE id = $2 AND business_id = $3 AND role <> 'owner' RETURNING id", [input.role, String(request.params.membershipId), businessId]);
        return changed.rowCount ? 'updated' as const : 'not-found' as const;
      });
      if (!result) return response.status(404).json({ error: 'Business not found.' });
      if (result === 'forbidden') return response.status(403).json({ error: 'Only an owner can change member roles.' });
      if (result === 'not-found') return response.status(404).json({ error: 'Member not found.' });
      return response.json({ message: 'Member role updated.' });
    } catch (error) { return next(error); }
  });

  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) return response.status(400).json({ error: 'Please check the submitted details.', details: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })) });
    const databaseError = error as { code?: string };
    if (databaseError.code === '23505') return response.status(409).json({ error: 'An account with that email already exists.' });
    console.error('API request failed', error);
    return response.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}

if (config.NODE_ENV !== 'test') {
  const app = createApp();
  const server = app.listen(config.API_PORT, config.API_HOST, () => console.info(`SellHub API listening on ${config.API_HOST}:${config.API_PORT}`));
  async function shutdown(signal: string) {
    console.info(`${signal} received; closing API.`);
    server.close(async () => { await pool.end(); process.exit(0); });
  }
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
