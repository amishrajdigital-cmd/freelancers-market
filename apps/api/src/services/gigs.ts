import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../lib/errors';
import type {
  CreateGigInput,
  FreelancerListQuery,
  GigListQuery,
  GigPackageInput,
  GigStatusInput,
  UpdateGigInput
} from '../validation/gigs';

export type GigStatus = 'draft' | 'active' | 'paused' | 'removed';

export interface GigRecord {
  id: string;
  freelancer_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string;
  price_cents: number;
  delivery_days: number;
  revisions: number;
  cover_image_path: string | null;
  status: GigStatus;
  avg_rating: number | null;
  review_count: number;
  created_at: string;
  updated_at: string;
}

export interface GigListItem {
  id: string;
  slug: string;
  title: string;
  price_cents: number;
  delivery_days: number;
  revisions: number;
  cover_image_path: string | null;
  avg_rating: number | null;
  review_count: number;
  category_id: string | null;
  created_at: string;
  freelancer: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    is_verified: boolean;
    headline: string | null;
    city: string | null;
    country: string | null;
  };
}

export interface GigPackageRecord extends GigPackageInput {
  id: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
}

export interface SkillRecord {
  id: string;
  name: string;
  slug: string;
}

export interface FreelancerDiscoveryItem {
  id: string;
  full_name: string | null;
  headline: string | null;
  avatar_url: string | null;
  hourly_rate_cents: number | null;
  is_verified: boolean;
  city: string | null;
  country: string | null;
  skills: SkillRecord[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface GigCreateResult {
  id: string;
  slug: string;
  status: GigStatus;
  price_cents: number;
}

export interface GigStore {
  listGigs(query: GigListQuery): Promise<Paginated<GigListItem>>;
  getGigBySlug(slug: string): Promise<{ gig: GigRecord; packages: GigPackageRecord[] } | null>;
  getGigById(id: string): Promise<GigRecord | null>;
  getOwnGig(
    ownerId: string,
    gigId: string
  ): Promise<{ gig: GigRecord; packages: GigPackageRecord[]; skill_ids: string[] } | null>;
  listOwnGigs(freelancerId: string, page: number, pageSize: number): Promise<Paginated<GigRecord>>;
  createGig(freelancerId: string, input: CreateGigInput): Promise<GigCreateResult>;
  updateGig(
    ownerId: string,
    gigId: string,
    input: UpdateGigInput
  ): Promise<{ id: string }>;
  setGigStatus(ownerId: string, gigId: string, input: GigStatusInput): Promise<{ id: string; status: GigStatus }>;
  replacePackages(
    ownerId: string,
    gigId: string,
    packages: GigPackageInput[]
  ): Promise<{ id: string; price_cents: number }>;
  saveGig(userId: string, gigId: string): Promise<void>;
  unsaveGig(userId: string, gigId: string): Promise<void>;
  listSavedGigs(userId: string, page: number, pageSize: number): Promise<Paginated<GigListItem>>;
  listCategories(): Promise<CategoryRecord[]>;
  listSkills(): Promise<SkillRecord[]>;
  listFreelancers(query: FreelancerListQuery): Promise<Paginated<FreelancerDiscoveryItem>>;
}

const GIG_LIST_COLUMNS = `
  id, slug, title, price_cents, delivery_days, revisions, cover_image_path,
  avg_rating, review_count, category_id, created_at,
  freelancer:profiles!gigs_freelancer_id_fkey (id, full_name, avatar_url, is_verified, headline, city, country)
`;

const GIG_FULL_COLUMNS = `
  id, freelancer_id, category_id, title, slug, description, price_cents,
  delivery_days, revisions, cover_image_path, status, avg_rating, review_count,
  created_at, updated_at
`;

/**
 * Maps PostgreSQL errors raised by the privileged RPCs to HTTP responses.
 * The RPC message codes are the contract documented in migration 0006.
 */
export function mapGigRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (message.includes('GIG_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Gig not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
  }
  if (message.includes('CONCURRENT_UPDATE')) {
    return new ApiError(409, 'CONCURRENT_UPDATE', 'The listing changed since you loaded it');
  }
  if (message.includes('NO_PACKAGES')) {
    return new ApiError(422, 'NO_PACKAGES', 'A listing needs at least one package to be active');
  }
  if (message.includes('INVALID_TRANSITION')) {
    return new ApiError(422, 'INVALID_TRANSITION', 'This status change is not allowed');
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'GIG_RPC_ERROR', 'The operation could not be completed');
}

export class SupabaseGigStore implements GigStore {
  constructor(private readonly admin: SupabaseClient) {}

  async listGigs(query: GigListQuery): Promise<Paginated<GigListItem>> {
    // Every listing query (with or without `q`) goes through the search_gigs RPC:
    // it is the only path that supports all filter combinations (category, skill,
    // price, rating, delivery) together with all four sort modes, exact counts
    // and pagination.
    //
    // Authorization boundary: `this.admin` is the service-role client, whose
    // Postgres role has BYPASSRLS — RLS does NOT constrain this execution
    // context, SECURITY INVOKER notwithstanding. (SECURITY INVOKER still
    // matters: if the same function is ever invoked by anon/authenticated
    // roles directly, RLS applies — unlike a SECURITY DEFINER function, which
    // would bypass RLS for every caller.) What actually restricts this read:
    // the function body itself filters `status = 'active'` at the data level,
    // it returns only public card fields, and the service-role key never
    // leaves this process (see docs/SECURITY.md).
    const { data, error } = await this.admin.rpc('search_gigs', {
      p_query: query.q ?? null,
      p_category_slug: query.category ?? null,
      p_skill_slug: query.skill ?? null,
      p_min_price_cents: query.min_price ?? null,
      p_max_price_cents: query.max_price ?? null,
      p_min_rating: query.min_rating ?? null,
      p_delivery_days: query.delivery_days ?? null,
      p_sort: query.sort,
      p_page: query.page,
      p_page_size: query.page_size
    });
    if (error) {
      throw mapGigRpcError(error);
    }
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    let total = rows[0] !== undefined ? Number(rows[0].o_total_count) : 0;
    if (rows.length === 0 && query.page > 1) {
      // The count window only materializes on returned rows, so a page beyond
      // the last result would lose the exact total. (An empty page 1 means
      // zero matches, so no recovery is needed there.) Recover the exact
      // total with one count-only call (first row of the first page).
      const countResult = await this.admin.rpc('search_gigs', {
        p_query: query.q ?? null,
        p_category_slug: query.category ?? null,
        p_skill_slug: query.skill ?? null,
        p_min_price_cents: query.min_price ?? null,
        p_max_price_cents: query.max_price ?? null,
        p_min_rating: query.min_rating ?? null,
        p_delivery_days: query.delivery_days ?? null,
        p_sort: query.sort,
        p_page: 1,
        p_page_size: 1
      });
      if (countResult.error) {
        throw mapGigRpcError(countResult.error);
      }
      const countRows = (countResult.data ?? []) as Array<Record<string, unknown>>;
      total = countRows[0] !== undefined ? Number(countRows[0].o_total_count) : 0;
    }
    return {
      items: rows.map(mapSearchRow),
      total,
      page: query.page,
      page_size: query.page_size
    };
  }

  async getGigBySlug(slug: string): Promise<{ gig: GigRecord; packages: GigPackageRecord[] } | null> {
    const { data, error } = await this.admin
      .from('gigs')
      .select(GIG_FULL_COLUMNS)
      .eq('slug', slug)
      .maybeSingle();
    if (error) {
      throw mapGigRpcError(error);
    }
    if (!data) {
      return null;
    }
    const packages = await this.listPackages(data.id);
    return { gig: data as unknown as GigRecord, packages };
  }

  async getGigById(id: string): Promise<GigRecord | null> {
    const { data, error } = await this.admin
      .from('gigs')
      .select(GIG_FULL_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) {
      throw mapGigRpcError(error);
    }
    return (data as unknown as GigRecord) ?? null;
  }

  async getOwnGig(
    ownerId: string,
    gigId: string
  ): Promise<{ gig: GigRecord; packages: GigPackageRecord[]; skill_ids: string[] } | null> {
    const gig = await this.getGigById(gigId);
    if (!gig || gig.freelancer_id !== ownerId) {
      return null;
    }
    const packages = await this.listPackages(gig.id);
    const { data: skillRows, error } = await this.admin
      .from('gig_skills')
      .select('skill_id')
      .eq('gig_id', gig.id);
    if (error) {
      throw mapGigRpcError(error);
    }
    const skill_ids = ((skillRows ?? []) as { skill_id: string }[]).map((row) => row.skill_id);
    return { gig, packages, skill_ids };
  }

  private async listPackages(gigId: string): Promise<GigPackageRecord[]> {
    const { data, error } = await this.admin
      .from('gig_packages')
      .select('id, tier, name, description, price_cents, delivery_days, revisions, features')
      .eq('gig_id', gigId)
      .order('price_cents', { ascending: true });
    if (error) {
      throw mapGigRpcError(error);
    }
    return (data ?? []) as unknown as GigPackageRecord[];
  }

  async listOwnGigs(freelancerId: string, page: number, pageSize: number): Promise<Paginated<GigRecord>> {
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('gigs')
      .select(GIG_FULL_COLUMNS, { count: 'exact' })
      .eq('freelancer_id', freelancerId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapGigRpcError(error);
    }
    return { items: (data ?? []) as unknown as GigRecord[], total: count ?? 0, page, page_size: pageSize };
  }

  async createGig(freelancerId: string, input: CreateGigInput): Promise<GigCreateResult> {
    const { data, error } = await this.admin.rpc('create_gig', {
      p_owner: freelancerId,
      p_payload: {
        title: input.title,
        description: input.description,
        category_id: input.category_id ?? null,
        skill_ids: input.skill_ids ?? null,
        cover_image_path: input.cover_image_path ?? null,
        status: input.status,
        packages: input.packages
      }
    });
    if (error) {
      throw mapGigRpcError(error);
    }
    const result = data as { id: string; slug: string; status: GigStatus; price_cents: number };
    return { id: result.id, slug: result.slug, status: result.status, price_cents: result.price_cents };
  }

  async updateGig(ownerId: string, gigId: string, input: UpdateGigInput): Promise<{ id: string }> {
    const { data, error } = await this.admin.rpc('update_gig', {
      p_owner: ownerId,
      p_gig_id: gigId,
      p_fields: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category_id !== undefined ? { category_id: input.category_id } : {}),
        ...(input.delivery_days !== undefined ? { delivery_days: input.delivery_days } : {}),
        ...(input.revisions !== undefined ? { revisions: input.revisions } : {}),
        ...(input.cover_image_path !== undefined ? { cover_image_path: input.cover_image_path } : {})
      },
      p_skill_ids: input.skill_ids ?? null,
      p_expected_updated_at: input.expected_updated_at ?? null
    });
    if (error) {
      throw mapGigRpcError(error);
    }
    return { id: (data as { id: string }).id };
  }

  async setGigStatus(
    ownerId: string,
    gigId: string,
    input: GigStatusInput
  ): Promise<{ id: string; status: GigStatus }> {
    const { data, error } = await this.admin.rpc('set_gig_status', {
      p_owner: ownerId,
      p_gig_id: gigId,
      p_new: input.status,
      p_expected_updated_at: input.expected_updated_at ?? null
    });
    if (error) {
      throw mapGigRpcError(error);
    }
    const result = data as { id: string; status: GigStatus };
    return { id: result.id, status: result.status };
  }

  async replacePackages(
    ownerId: string,
    gigId: string,
    packages: GigPackageInput[]
  ): Promise<{ id: string; price_cents: number }> {
    const { data, error } = await this.admin.rpc('replace_gig_packages', {
      p_owner: ownerId,
      p_gig_id: gigId,
      p_packages: packages
    });
    if (error) {
      throw mapGigRpcError(error);
    }
    const result = data as { id: string; price_cents: number };
    return { id: result.id, price_cents: result.price_cents };
  }

  async saveGig(userId: string, gigId: string): Promise<void> {
    const gig = await this.getGigById(gigId);
    if (!gig || gig.status !== 'active') {
      throw new ApiError(404, 'NOT_FOUND', 'Gig not found');
    }
    const { error } = await this.admin
      .from('saved_gigs')
      .upsert({ user_id: userId, gig_id: gigId }, { onConflict: 'user_id,gig_id' });
    if (error) {
      throw mapGigRpcError(error);
    }
  }

  async unsaveGig(userId: string, gigId: string): Promise<void> {
    const { error } = await this.admin
      .from('saved_gigs')
      .delete()
      .eq('user_id', userId)
      .eq('gig_id', gigId);
    if (error) {
      throw mapGigRpcError(error);
    }
  }

  async listSavedGigs(userId: string, page: number, pageSize: number): Promise<Paginated<GigListItem>> {
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('saved_gigs')
      .select(`created_at, gig:gigs (${GIG_LIST_COLUMNS.trim()})`, { count: 'exact' })
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapGigRpcError(error);
    }
    const rows = data as unknown as Array<{ gig: unknown }> | null;
    const items = (rows ?? [])
      .map((row) => row.gig)
      .filter((gig): gig is Record<string, unknown> => Boolean(gig))
      .map(mapEmbeddedRow);
    return { items, total: count ?? 0, page, page_size: pageSize };
  }

  async listCategories(): Promise<CategoryRecord[]> {
    const { data, error } = await this.admin
      .from('categories')
      .select('id, name, slug')
      .order('name', { ascending: true });
    if (error) {
      throw mapGigRpcError(error);
    }
    return (data ?? []) as unknown as CategoryRecord[];
  }

  async listSkills(): Promise<SkillRecord[]> {
    const { data, error } = await this.admin
      .from('skills')
      .select('id, name, slug')
      .order('name', { ascending: true });
    if (error) {
      throw mapGigRpcError(error);
    }
    return (data ?? []) as unknown as SkillRecord[];
  }

  async listFreelancers(query: FreelancerListQuery): Promise<Paginated<FreelancerDiscoveryItem>> {
    const from = (query.page - 1) * query.page_size;
    let builder = this.admin
      .from('profiles')
      .select(
        `id, full_name, headline, avatar_url, hourly_rate_cents, is_verified, city, country,
         skills:freelancer_skills (skill:skills (id, name, slug))`,
        { count: 'exact' }
      )
      .eq('role', 'freelancer')
      .eq('status', 'active');
    if (query.q) {
      builder = builder.or(`full_name.ilike.%${escapeIlike(query.q)}%,headline.ilike.%${escapeIlike(query.q)}%`);
    }
    if (query.skill) {
      builder = builder.eq('freelancer_skills.skills.slug', query.skill);
    }
    builder = builder.order('is_verified', { ascending: false }).order('created_at', { ascending: false });
    const { data, error, count } = await builder.range(from, from + query.page_size - 1);
    if (error) {
      throw mapGigRpcError(error);
    }
    const rows = data as unknown as Array<{
      id: string;
      full_name: string | null;
      headline: string | null;
      avatar_url: string | null;
      hourly_rate_cents: number | null;
      is_verified: boolean;
      city: string | null;
      country: string | null;
      skills: Array<{ skill: SkillRecord | null }>;
    }> | null;
    const items = (rows ?? []).map((r) => {
      return {
        id: r.id,
        full_name: r.full_name,
        headline: r.headline,
        avatar_url: r.avatar_url,
        hourly_rate_cents: r.hourly_rate_cents,
        is_verified: r.is_verified,
        city: r.city,
        country: r.country,
        skills: (r.skills ?? [])
          .map((entry) => entry.skill)
          .filter((skill): skill is SkillRecord => Boolean(skill))
      };
    });
    return { items, total: count ?? 0, page: query.page, page_size: query.page_size };
  }
}

function mapSearchRow(row: Record<string, unknown>): GigListItem {
  return {
    id: row.o_id as string,
    slug: row.o_slug as string,
    title: row.o_title as string,
    price_cents: row.o_price_cents as number,
    delivery_days: row.o_delivery_days as number,
    revisions: row.o_revisions as number,
    cover_image_path: row.o_cover_image_path as string | null,
    avg_rating: row.o_avg_rating === null ? null : Number(row.o_avg_rating),
    review_count: row.o_review_count as number,
    category_id: row.o_category_id as string | null,
    created_at: row.o_created_at as string,
    freelancer: {
      id: row.o_freelancer_id as string,
      full_name: row.o_freelancer_name as string | null,
      avatar_url: row.o_freelancer_avatar as string | null,
      is_verified: row.o_freelancer_verified as boolean,
      headline: row.o_freelancer_headline as string | null,
      city: row.o_freelancer_city as string | null,
      country: row.o_freelancer_country as string | null
    }
  };
}

function mapEmbeddedRow(row: Record<string, unknown>): GigListItem {
  const freelancer = (row.freelancer ?? {}) as Record<string, unknown>;
  return {
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    price_cents: row.price_cents as number,
    delivery_days: row.delivery_days as number,
    revisions: row.revisions as number,
    cover_image_path: row.cover_image_path as string | null,
    avg_rating: row.avg_rating === null || row.avg_rating === undefined ? null : Number(row.avg_rating),
    review_count: (row.review_count as number) ?? 0,
    category_id: row.category_id as string | null,
    created_at: row.created_at as string,
    freelancer: {
      id: freelancer.id as string,
      full_name: (freelancer.full_name as string | null) ?? null,
      avatar_url: (freelancer.avatar_url as string | null) ?? null,
      is_verified: (freelancer.is_verified as boolean) ?? false,
      headline: (freelancer.headline as string | null) ?? null,
      city: (freelancer.city as string | null) ?? null,
      country: (freelancer.country as string | null) ?? null
    }
  };
}

function escapeIlike(value: string): string {
  return value.replace(/[%_,()]/g, '');
}
