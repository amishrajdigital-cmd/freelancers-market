import request from 'supertest';
import { describe, expect, it } from 'vitest';
import express from 'express';
import { createAuthLimiter } from '../src/middleware/rateLimit';

describe('rate limiting', () => {
  it('returns 429 once the request budget is exhausted', async () => {
    const app = express();
    app.use(createAuthLimiter({ windowMs: 60_000, max: 2 }));
    app.get('/ping', (_req, res) => {
      res.status(200).json({ ok: true });
    });

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);

    const third = await request(app).get('/ping');
    expect(third.status).toBe(429);
    expect(third.body.error).toMatchObject({ code: 'RATE_LIMITED' });
    expect(third.headers['ratelimit']).toContain('remaining=0');
  });
});
