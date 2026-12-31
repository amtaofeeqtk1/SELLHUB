import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from './db/pool.js';
import { config } from './config.js';

const SESSION_COOKIE = 'sellhub_session';
const CSRF_COOKIE = 'sellhub_csrf';
const SESSION_TTL_MS = config.SESSION_TTL_HOURS * 60 * 60 * 1000;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(32).toString('base64url');
const dummyPasswordHash = bcrypt.hashSync(randomToken(), 12);

export type AuthUser = { id: string; email: string; display_name: string };
declare global { namespace Express { interface Request { auth?: AuthUser; csrfToken?: string } } }

function cookieOptions(httpOnly: boolean) {
  return { httpOnly, secure: config.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: SESSION_TTL_MS };
}

export function setSessionCookies(response: Response, sessionToken: string, csrfToken: string) {
  response.cookie(SESSION_COOKIE, sessionToken, cookieOptions(true));
  response.cookie(CSRF_COOKIE, csrfToken, cookieOptions(false));
}
export function clearSessionCookies(response: Response) {
  response.clearCookie(SESSION_COOKIE, { ...cookieOptions(true), maxAge: undefined });
  response.clearCookie(CSRF_COOKIE, { ...cookieOptions(false), maxAge: undefined });
}
export function cookieValue(request: Request, name: string): string | undefined {
  const pair = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : undefined;
}

export async function createSession(userId: string, response: Response) {
  const token = randomToken();
  const csrf = randomToken();
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  await pool.query('INSERT INTO auth_sessions (user_id, token_hash, csrf_hash, expires_at) VALUES ($1, $2, $3, $4)', [userId, hash(token), hash(csrf), expires]);
  setSessionCookies(response, token, csrf);
  return csrf;
}

export async function requireAuth(request: Request, response: Response, next: NextFunction) {
  try {
    const token = cookieValue(request, SESSION_COOKIE);
    if (!token) return response.status(401).json({ error: 'Authentication required.' });
    const result = await pool.query(
      `SELECT u.id, u.email, u.display_name, s.csrf_hash
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`, [hash(token)],
    );
    if (!result.rowCount) {
      clearSessionCookies(response);
      return response.status(401).json({ error: 'Authentication required.' });
    }
    const csrf = cookieValue(request, CSRF_COOKIE);
    const csrfHeader = request.get('x-csrf-token');
    const unsafe = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
    if (!csrf || !safeEqual(hash(csrf), result.rows[0].csrf_hash.trim()) || (unsafe && (!csrfHeader || !safeEqual(csrf, csrfHeader)))) return response.status(403).json({ error: 'CSRF validation failed.' });
    request.auth = { id: result.rows[0].id, email: result.rows[0].email, display_name: result.rows[0].display_name };
    request.csrfToken = csrf;
    await pool.query('UPDATE auth_sessions SET last_seen_at = now() WHERE token_hash = $1', [hash(token)]);
    return next();
  } catch (error) { return next(error); }
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left); const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function revokeSession(request: Request) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (token) await pool.query('DELETE FROM auth_sessions WHERE token_hash = $1', [hash(token)]);
}

export async function passwordHash(password: string) { return bcrypt.hash(password, 12); }
export async function passwordCheck(password: string, encoded?: string) {
  const matches = await bcrypt.compare(password, encoded ?? dummyPasswordHash);
  return Boolean(encoded) && matches;
}
export function digestToken(token: string) { return hash(token); }

export async function createPasswordReset(userId: string) {
  const token = randomToken();
  await pool.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
  await pool.query("INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 minutes')", [userId, hash(token)]);
  return token;
}
