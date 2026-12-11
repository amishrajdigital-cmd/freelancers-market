import { afterEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.stubGlobal('window', {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key)
  }
});

const { apiFetch } = await import('../lib/api');

interface RecordedRequest {
  url: string;
  init: RequestInit;
}

function stubFetch(response: { status: number; body?: unknown }) {
  const requests: RecordedRequest[] = [];
  const fetchMock = vi.fn(async (url: string | URL, init: RequestInit = {}) => {
    requests.push({ url: String(url), init });
    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      json: async () => response.body
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return { requests, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  store.clear();
});

describe('apiFetch request encoding', () => {
  it('stringifies an object body exactly once so the server receives a JSON object', async () => {
    const { requests } = stubFetch({ status: 200, body: { ok: true } });
    await apiFetch('/gigs/gig-1/status', {
      method: 'POST',
      body: { status: 'paused', expected_updated_at: '2026-01-01T00:00:00.000Z' }
    });
    expect(requests).toHaveLength(1);
    const sent = JSON.parse(String(requests[0]?.init.body ?? "{}"));
    expect(sent).toEqual({
      status: 'paused',
      expected_updated_at: '2026-01-01T00:00:00.000Z'
    });
  });

  it('regression: a pre-stringified body must not be re-encoded into a JSON string', async () => {
    const { requests } = stubFetch({ status: 200, body: { ok: true } });
    await apiFetch('/echo', { method: 'POST', body: { status: 'paused' } });
    const sent = JSON.parse(String(requests[0]?.init.body ?? "{}"));
    expect(typeof sent).toBe('object');
    expect(sent.status).toBe('paused');
  });
});
