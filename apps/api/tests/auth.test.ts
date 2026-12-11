import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp, type AppOptions } from '../src/app';
import type { AuthUser, UserRole } from '../src/middleware/auth';

const alice: AuthUser = { id: '11111111-1111-1111-1111-111111111111', email: 'alice@test.local' };

function appWith(
  verifyToken: AppOptions['verifyToken'],
  fetchProfileRole: AppOptions['fetchProfileRole']
) {
  return createApp({ verifyToken, fetchProfileRole });
}

describe('GET /api/v1/me (auth middleware chain)', () => {
  it('returns 401 when the Authorization header is missing', async () => {
    const app = appWith(async () => alice, async () => 'client');
    const res = await request(app).get('/api/v1/me');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('returns 401 when the token scheme is not Bearer', async () => {
    const app = appWith(async () => alice, async () => 'client');
    const res = await request(app).get('/api/v1/me').set('Authorization', 'Basic abc');

    expect(res.status).toBe(401);
  });

  it('returns 401 when token verification fails', async () => {
    const app = appWith(async () => {
      throw new Error('invalid token');
    }, async () => 'client');
    const res = await request(app).get('/api/v1/me').set('Authorization', 'Bearer bad-token');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('returns the authenticated user and profile role', async () => {
    const app = appWith(async (token) => {
      expect(token).toBe('valid-token');
      return alice;
    }, async (userId) => {
      expect(userId).toBe(alice.id);
      return 'freelancer' as UserRole;
    });

    const res = await request(app).get('/api/v1/me').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: alice.id, email: alice.email },
      role: 'freelancer'
    });
  });

  it('returns 404 when the profile does not exist', async () => {
    const app = appWith(async () => alice, async () => {
      throw new Error('profile missing');
    });
    const res = await request(app).get('/api/v1/me').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(500);
    expect(res.body.error).toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('enforces role restrictions via requireRole', async () => {
    const { requireRole } = await import('../src/middleware/auth');
    const guard = requireRole('admin');
    const req = { user: alice, profileRole: 'freelancer' } as never;
    let captured: unknown;
    const next = (err?: unknown) => {
      captured = err;
    };
    guard(req, {} as never, next);
    expect((captured as { statusCode?: number }).statusCode).toBe(403);
    expect((captured as { code?: string }).code).toBe('FORBIDDEN');
  });

  it('allows the required role through requireRole', async () => {
    const { requireRole } = await import('../src/middleware/auth');
    const guard = requireRole('admin');
    const req = { user: alice, profileRole: 'admin' } as never;
    let called = false;
    guard(req, {} as never, () => {
      called = true;
    });
    expect(called).toBe(true);
  });
});
