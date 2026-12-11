import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { ALICE_ID, makeAppDeps, profileFixture } from './fakes';
import type { FakeProfileStore } from './fakes';

describe('auth endpoints (/api/v1/auth)', () => {
  let authApi: ReturnType<typeof makeAppDeps>['authApi'];
  let profileStore: FakeProfileStore;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    const deps = makeAppDeps();
    authApi = deps.authApi;
    profileStore = deps.profileStore;
    profileStore.profiles.set(ALICE_ID, profileFixture(ALICE_ID, 'client'));
    app = createApp({
      authApi,
      profileStore,
      verifyToken: (token: string) => authApi.verifyResetToken(token)
    });
  });

  describe('POST /register', () => {
    it('registers a new account and returns a session', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'new@test.local', password: 'password123', full_name: 'New User', role: 'freelancer' });

      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe('new@test.local');
      expect(res.body.session.access_token).toEqual(expect.any(String));
    });

    it('rejects weak passwords with 400', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'weak@test.local', password: 'short', full_name: 'Weak User', role: 'client' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects admin self-assignment with 400', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'admin@test.local', password: 'password123', full_name: 'Sneaky User', role: 'admin' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects duplicate emails with 409', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'dup@test.local', password: 'password123', full_name: 'First', role: 'client' });
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'dup@test.local', password: 'password123', full_name: 'Second', role: 'client' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('rejects unknown fields (mass-assignment protection) with 400', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'mass@test.local',
          password: 'password123',
          full_name: 'Mass Assign',
          role: 'client',
          is_verified: true,
          status: 'active'
        });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /login', () => {
    it('logs in with valid credentials and returns the role', async () => {
      const reg = await authApi.register({
        email: 'login@test.local',
        password: 'password123',
        fullName: 'Login User',
        role: 'freelancer'
      });
      profileStore.profiles.set(reg.user.id, profileFixture(reg.user.id, 'freelancer'));

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'login@test.local', password: 'password123' });

      expect(res.status).toBe(200);
      expect(res.body.role).toBe('freelancer');
      expect(res.body.session.refresh_token).toEqual(expect.any(String));
    });

    it('returns 401 for invalid credentials', async () => {
      await authApi.register({
        email: 'valid@test.local',
        password: 'password123',
        fullName: 'Valid',
        role: 'client'
      });
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'valid@test.local', password: 'wrong-password' });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('blocks login for deactivated accounts with 403', async () => {
      const reg = await authApi.register({
        email: 'gone@test.local',
        password: 'password123',
        fullName: 'Gone',
        role: 'client'
      });
      profileStore.profiles.set(
        reg.user.id,
        profileFixture(reg.user.id, 'client', { status: 'deactivated' })
      );

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'gone@test.local', password: 'password123' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_DEACTIVATED');
    });
  });

  describe('POST /refresh', () => {
    it('issues a new session and invalidates the old access token', async () => {
      const reg = await authApi.register({
        email: 'refresh@test.local',
        password: 'password123',
        fullName: 'Refresh',
        role: 'client'
      });
      const oldAccess = reg.session!.access_token;
      const refresh = reg.session!.refresh_token;

      const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: refresh });
      expect(res.status).toBe(200);
      expect(res.body.session.access_token).not.toBe(oldAccess);

      const reuse = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: refresh });
      expect(reuse.status).toBe(401);
    });

    it('returns 401 for an unknown refresh token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: 'bogus-refresh-token' });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /forgot-password', () => {
    it('always returns 200 (no account enumeration)', async () => {
      const known = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'known@test.local' });
      const unknown = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'unknown@test.local' });

      expect(known.status).toBe(200);
      expect(unknown.status).toBe(200);
      expect(known.body).toEqual(unknown.body);
    });
  });

  describe('POST /reset-password', () => {
    it('updates the password with a valid reset token', async () => {
      const reg = await authApi.register({
        email: 'reset@test.local',
        password: 'old-password',
        fullName: 'Reset',
        role: 'client'
      });
      profileStore.profiles.set(reg.user.id, profileFixture(reg.user.id, 'client'));

      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .set('Authorization', `Bearer ${reg.session!.access_token}`)
        .send({ password: 'new-password-123' });
      expect(res.status).toBe(200);

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'reset@test.local', password: 'new-password-123' });
      expect(login.status).toBe(200);

      const oldLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'reset@test.local', password: 'old-password' });
      expect(oldLogin.status).toBe(401);
    });

    it('rejects short passwords with 400', async () => {
      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .set('Authorization', 'Bearer anything')
        .send({ password: 'short' });
      expect(res.status).toBe(400);
    });

    it('rejects missing bearer token with 401', async () => {
      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ password: 'new-password-123' });
      expect(res.status).toBe(401);
    });

    it('rejects invalid tokens with 401', async () => {
      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .set('Authorization', 'Bearer invalid-token-value')
        .send({ password: 'new-password-123' });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /logout', () => {
    it('revokes the session', async () => {
      const reg = await authApi.register({
        email: 'logout@test.local',
        password: 'password123',
        fullName: 'Logout',
        role: 'client'
      });
      const access = reg.session!.access_token;

      const res = await request(app).post('/api/v1/auth/logout').set('Authorization', `Bearer ${access}`);
      expect(res.status).toBe(204);

      const reuse = await request(app)
        .post('/api/v1/auth/reset-password')
        .set('Authorization', `Bearer ${access}`)
        .send({ password: 'another-password' });
      expect(reuse.status).toBe(401);
    });

    it('returns 204 even without a token (idempotent)', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.status).toBe(204);
    });
  });
});
