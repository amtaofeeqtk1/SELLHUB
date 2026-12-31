import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to an isolated PostgreSQL test database before running integration tests.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
const [{ createApp }, { pool }, { withAuthorizedBusiness }] = await Promise.all([
  import('../dist/server.js'), import('../dist/db/pool.js'), import('../dist/db/tenantTransaction.js'),
]);

const app = createApp();
const origin = 'http://localhost:5173';
const post = (agent, path, body, csrf) => {
  let call = agent.post(path).set('Origin', origin).send(body);
  if (csrf) call = call.set('x-csrf-token', csrf);
  return call;
};

test('Phase 2 auth, roles, and tenant isolation', async (t) => {
  t.after(async () => { await pool.end(); });
  const owner = request.agent(app);
  const other = request.agent(app);
  const outsider = request.agent(app);
  const staffAgent = request.agent(app);
  const runId = randomUUID();
  const ownerData = { email: `owner-${runId}@example.test`, password: 'correct-horse-battery-7', displayName: 'Ada Merchant', businessName: 'Ada Goods' };
  const otherData = { email: `other-${runId}@example.test`, password: 'correct-horse-battery-8', displayName: 'Sam Shop', businessName: 'Sam Store' };

  const registeredOwner = await post(owner, '/auth/register', ownerData);
  assert.equal(registeredOwner.status, 201, JSON.stringify(registeredOwner.body));
  assert.equal(registeredOwner.body.user.email, ownerData.email);
  assert.equal(JSON.stringify(registeredOwner.body).includes(ownerData.password), false);
  const registeredOther = await post(other, '/auth/register', otherData);
  assert.equal(registeredOther.status, 201);
  const initialSessionCookie = registeredOwner.headers['set-cookie'].find((cookie) => cookie.startsWith('sellhub_session=')).split(';')[0];
  const rotatedLogin = await post(owner, '/auth/login', { email: ownerData.email, password: ownerData.password });
  assert.equal(rotatedLogin.status, 200);
  const rotatedSessionCookie = rotatedLogin.headers['set-cookie'].find((cookie) => cookie.startsWith('sellhub_session=')).split(';')[0];
  assert.notEqual(initialSessionCookie, rotatedSessionCookie);
  const ownerCsrf = rotatedLogin.body.csrfToken;
  const otherCsrf = registeredOther.body.csrfToken;
  const ownerBusiness = (await owner.get('/auth/me')).body.businesses[0];
  const otherBusiness = (await other.get('/auth/me')).body.businesses[0];
  assert.equal(ownerBusiness.role, 'owner');
  assert.equal((await post(outsider, '/auth/register', ownerData)).status, 409);

  const stored = await pool.query('SELECT password_hash FROM users WHERE email = $1', [ownerData.email]);
  assert.match(stored.rows[0].password_hash, /^\$2[aby]\$12\$/);
  const wrong = await post(outsider, '/auth/login', { email: ownerData.email, password: 'wrong-password-123' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, 'Email or password is incorrect.');
  const correct = await post(outsider, '/auth/login', { email: ownerData.email, password: ownerData.password });
  assert.equal(correct.status, 200);
  const outsiderCsrf = correct.body.csrfToken;

  const noCsrf = await outsider.patch(`/businesses/${ownerBusiness.id}`).set('Origin', origin).send({ name: 'Tampered' });
  assert.equal(noCsrf.status, 403);
  const foreign = await outsider.get(`/businesses/${otherBusiness.id}`);
  assert.equal(foreign.status, 404);
  const ownProfile = await outsider.get(`/businesses/${ownerBusiness.id}`);
  assert.equal(ownProfile.status, 200);
  const updatedProfile = await outsider.patch(`/businesses/${ownerBusiness.id}`).set('Origin', origin).set('x-csrf-token', outsiderCsrf).send({ name: 'Ada Goods Studio', legalName: null, phone: '+2348000000000' });
  assert.equal(updatedProfile.status, 200);

  const added = await post(owner, `/businesses/${ownerBusiness.id}/members`, { email: otherData.email, role: 'staff' }, ownerCsrf);
  assert.equal(added.status, 201);
  const thirdData = { email: `staff-${runId}@example.test`, password: 'correct-horse-battery-9', displayName: 'Tomi Staff', businessName: 'Tomi Shop' };
  assert.equal((await post(staffAgent, '/auth/register', thirdData)).status, 201);
  assert.equal((await post(owner, `/businesses/${ownerBusiness.id}/members`, { email: thirdData.email, role: 'staff' }, ownerCsrf)).status, 201);
  const staffUpdate = await staffAgent.patch(`/businesses/${ownerBusiness.id}`).set('Origin', origin).set('x-csrf-token', (await staffAgent.get('/auth/me')).body.csrfToken).send({ name: 'Staff should not update' });
  assert.equal(staffUpdate.status, 403);
  const memberResponse = await owner.get(`/businesses/${ownerBusiness.id}/members`);
  assert.equal(memberResponse.status, 200);
  const staff = memberResponse.body.members.find((member) => member.email === otherData.email);
  assert.equal(staff.role, 'staff');
  const upgraded = await outsider.patch(`/businesses/${ownerBusiness.id}/members/${staff.id}`).set('Origin', origin).set('x-csrf-token', outsiderCsrf).send({ role: 'administrator' });
  assert.equal(upgraded.status, 200);
  const forbiddenGrant = await post(other, `/businesses/${ownerBusiness.id}/members`, { email: `outsider-${runId}@example.test`, role: 'administrator' }, otherCsrf);
  assert.equal(forbiddenGrant.status, 403);
  const adminSettings = await other.patch(`/businesses/${ownerBusiness.id}`).set('Origin', origin).set('x-csrf-token', otherCsrf).send({ name: 'Admin managed profile' });
  assert.equal(adminSettings.status, 200);
  const adminRoleChange = await other.patch(`/businesses/${ownerBusiness.id}/members/${staff.id}`).set('Origin', origin).set('x-csrf-token', otherCsrf).send({ role: 'staff' });
  assert.equal(adminRoleChange.status, 403);

  await withAuthorizedBusiness(registeredOther.body.user.id ?? (await pool.query('SELECT id FROM users WHERE email = $1', [otherData.email])).rows[0].id, otherBusiness.id, async (client) => {
    await client.query("INSERT INTO products (business_id, name, unit_price_kobo, status) VALUES ($1, 'Private item', 500, 'active')", [otherBusiness.id]);
  });
  const outsiderId = (await pool.query('SELECT id FROM users WHERE email = $1', [ownerData.email])).rows[0].id;
  const hidden = await withAuthorizedBusiness(outsiderId, ownerBusiness.id, (client) => client.query('SELECT id FROM products WHERE business_id = $1', [otherBusiness.id]));
  assert.equal(hidden.rows.length, 0);
  const outsideTenant = await pool.query('SELECT id FROM products WHERE business_id = $1', [otherBusiness.id]);
  assert.equal(outsideTenant.rows.length, 0);

  const reset = await post(owner, '/auth/forgot-password', { email: ownerData.email });
  assert.equal(reset.status, 202);
  const resetUrl = new URL(reset.body.developmentResetUrl);
  const resetResult = await post(owner, '/auth/reset-password', { token: resetUrl.searchParams.get('token'), password: 'updated-password-9' });
  assert.equal(resetResult.status, 200);
  assert.equal((await owner.get('/auth/me')).status, 401);
  const oldPassword = await post(owner, '/auth/login', { email: ownerData.email, password: ownerData.password });
  assert.equal(oldPassword.status, 401);
  const newPassword = await post(owner, '/auth/login', { email: ownerData.email, password: 'updated-password-9' });
  assert.equal(newPassword.status, 200);
  const newCsrf = newPassword.body.csrfToken;
  const logout = await post(owner, '/auth/logout', {}, newCsrf);
  assert.equal(logout.status, 204);
  assert.equal((await owner.get('/auth/me')).status, 401);

  const expiryUser = request.agent(app);
  const expiryLogin = await post(expiryUser, '/auth/login', { email: otherData.email, password: otherData.password });
  assert.equal(expiryLogin.status, 200);
  await pool.query("UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [otherData.email]);
  assert.equal((await expiryUser.get('/auth/me')).status, 401);

  const limitedUser = request.agent(app);
  const attempts = await Promise.all(Array.from({ length: 5 }, () => post(limitedUser, '/auth/login', { email: `missing-${runId}@example.test`, password: 'wrong-password-123' })));
  assert.equal(attempts.at(-1).status, 429);
});
