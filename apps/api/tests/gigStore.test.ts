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
