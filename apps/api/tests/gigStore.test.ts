import { describe, expect, it } from 'vitest';
import { SupabaseGigStore } from '../src/services/gigs';
import type { GigListItem } from '../src/services/gigs';
import type { GigListQuery } from '../src/validation/gigs';

interface RpcCall {
  fn: string;
  args: Record<string, unknown>;
}

type RpcResult = { data: unknown; error: null } | { data: null; error: { message: string } };

function fakeAdmin(script: RpcResult[]) {
  const calls: RpcCall[] = [];
  return {
    calls,
    admin: {
      rpc(fn: string, args: Record<string, unknown>): RpcResult {
        calls.push({ fn, args });
        const next = script[calls.length - 1];
        if (!next) {
          throw new Error(`unexpected rpc call #${calls.length}`);
        }
        return next;
      }
    }
  };
}

const baseQuery: GigListQuery = {
  sort: 'newest',
  page: 2,
  page_size: 24
};

const countRow = {
  o_id: 'g1',
  o_slug: 'gig-1',
  o_title: 'I will build your Next.js app',
  o_price_cents: 50000,
  o_delivery_days: 7,
  o_revisions: 1,
  o_cover_image_path: null,
  o_avg_rating: 4.5,
  o_review_count: 3,
  o_category_id: null,
  o_created_at: '2024-03-01T00:00:00Z',
  o_total_count: 5,
  o_freelancer_id: 'f1',
  o_freelancer_name: 'Bob',
  o_freelancer_avatar: null,
  o_freelancer_verified: true,
  o_freelancer_headline: null,
  o_freelancer_city: null,
  o_freelancer_country: null
};

describe('SupabaseGigStore.listGigs pagination', () => {
  it('recovers the exact total when a page beyond the last result is empty', async () => {
    const { admin, calls } = fakeAdmin([
      { data: [], error: null },
      { data: [countRow], error: null }
    ]);
    const store = new SupabaseGigStore(admin as never);
    const result = await store.listGigs(baseQuery);
    expect(result.items).toEqual([]);
    expect(result.total).toBe(5);
    expect(result.page).toBe(2);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.args.p_page).toBe(2);
    expect(calls[1]?.args.p_page).toBe(1);
    expect(calls[1]?.args.p_page_size).toBe(1);
  });

  it('does not make a follow-up call when page 1 matches nothing', async () => {
    const { admin, calls } = fakeAdmin([{ data: [], error: null }]);
    const store = new SupabaseGigStore(admin as never);
    const result = await store.listGigs({ ...baseQuery, page: 1 });
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it('does not make a follow-up call when the page returns rows', async () => {
    const { admin, calls } = fakeAdmin([{ data: [countRow], error: null }]);
    const store = new SupabaseGigStore(admin as never);
    const result = await store.listGigs({ ...baseQuery, page: 1 });
    expect(result.total).toBe(5);
    expect(result.items).toHaveLength(1);
    expect((result.items[0] as GigListItem).id).toBe('g1');
    expect(calls).toHaveLength(1);
  });
});

interface FromCall {
  op: string;
  value: string;
}

interface SavedListResult {
  data: unknown;
  error: { message: string } | null;
  count: number | null;
}

function fakeSavedListAdmin(result: SavedListResult) {
  const calls: FromCall[] = [];
  const builder: Record<string, unknown> = {
    select(selection: string) {
      calls.push({ op: 'select', value: selection });
      return builder;
    },
    eq(column: string) {
      calls.push({ op: 'eq', value: column });
      return builder;
    },
    order(column: string) {
      calls.push({ op: 'order', value: column });
      return builder;
    },
    range(from: number) {
      calls.push({ op: 'range', value: String(from) });
      return builder;
    },
    then(
      resolve: (value: SavedListResult) => unknown,
      reject?: (reason: unknown) => unknown
    ) {
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return {
    calls,
    admin: {
      from(table: string) {
        calls.push({ op: 'from', value: table });
        return builder;
      }
    }
  };
}

describe('SupabaseGigStore.saveGig', () => {
  it('calls the save_gig RPC with the API-verified user and gig ids', async () => {
    const { admin, calls } = fakeAdmin([{ data: null, error: null }]);
    const store = new SupabaseGigStore(admin as never);
    await expect(store.saveGig('u1', 'g1')).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.fn).toBe('save_gig');
    expect(calls[0]?.args).toEqual({ p_user_id: 'u1', p_gig_id: 'g1' });
  });

  it('maps save_gig GIG_NOT_FOUND to HTTP 404', async () => {
    const { admin } = fakeAdmin([
      { data: null, error: { message: 'GIG_NOT_FOUND: gig does not exist or is not active' } }
    ]);
    const store = new SupabaseGigStore(admin as never);
    await expect(store.saveGig('u1', 'g1')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('SupabaseGigStore.listSavedGigs', () => {
  it('uses an inner join so deleted gigs are excluded from rows and totals', async () => {
    const { admin, calls } = fakeSavedListAdmin({ data: [], error: null, count: 0 });
    const store = new SupabaseGigStore(admin as never);
    const result = await store.listSavedGigs('u1', 1, 24);
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
    const fromCall = calls.find((call) => call.op === 'from');
    expect(fromCall?.value).toBe('saved_gigs');
    const selectCall = calls.find((call) => call.op === 'select');
    expect(selectCall?.value).toContain('gigs!inner');
  });

  it('selects the gig status so the UI can mark unavailable listings', async () => {
    const { admin, calls } = fakeSavedListAdmin({ data: [], error: null, count: 0 });
    const store = new SupabaseGigStore(admin as never);
    await store.listSavedGigs('u1', 1, 24);
    const selectCall = calls.find((call) => call.op === 'select');
    expect(selectCall?.value).toContain('status');
  });

  it('maps store errors to the shared gig error mapping', async () => {
    const { admin } = fakeSavedListAdmin({
      data: null,
      error: { message: 'connection failure' },
      count: null
    });
    const store = new SupabaseGigStore(admin as never);
    await expect(store.listSavedGigs('u1', 1, 24)).rejects.toMatchObject({ statusCode: 500 });
  });
});
