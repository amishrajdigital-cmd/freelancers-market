import type { AuthApi, AuthResult, RegisterInput, SessionTokens } from '../src/services/auth';
import type {
  EducationRecord,
  PortfolioRecord,
  ProfileRecord,
  ProfileStore,
  ProfileUpdate,
  SkillRecord
} from '../src/services/profiles';
import type {
  CategoryRecord,
  FreelancerDiscoveryItem,
  GigCreateResult,
  GigListItem,
  GigPackageRecord,
  GigRecord,
  GigStatus,
  GigStore,
  Paginated
} from '../src/services/gigs';
import type {
  CreateGigInput,
  FreelancerListQuery,
  GigListQuery,
  GigPackageInput,
  GigStatusInput,
  UpdateGigInput
} from '../src/validation/gigs';
import type { AuthUser, ProfileContext, UserRole } from '../src/middleware/auth';
import { ApiError } from '../src/lib/errors';

export const ALICE_ID = '11111111-1111-1111-1111-111111111111';
export const BOB_ID = '22222222-2222-2222-2222-222222222222';

export class FakeAuthApi implements AuthApi {
  readonly users = new Map<string, { id: string; email: string; password: string }>();
  readonly sessions = new Map<string, { userId: string; refresh: string }>();
  private counter = 0;
  revokedTokens = new Set<string>();

  register(input: RegisterInput): Promise<AuthResult> {
    for (const user of this.users.values()) {
      if (user.email === input.email) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      }
    }
    const id = crypto.randomUUID();
    this.users.set(id, { id, email: input.email, password: input.password });
    return Promise.resolve({
      user: { id, email: input.email },
      session: this.issue(id),
      email_confirmed: true
    });
  }

  login(input: { email: string; password: string }): Promise<AuthResult> {
    for (const user of this.users.values()) {
      if (user.email === input.email) {
        if (user.password !== input.password) {
          throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
        }
        return Promise.resolve({
          user: { id: user.id, email: user.email },
          session: this.issue(user.id),
          email_confirmed: true
        });
      }
    }
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  refreshSession(refreshToken: string): Promise<SessionTokens> {
    for (const [access, session] of this.sessions) {
      if (session.refresh === refreshToken && !this.revokedTokens.has(access)) {
        const fresh = this.issue(session.userId);
        this.revokedTokens.add(access);
        return Promise.resolve(fresh);
      }
    }
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Session could not be refreshed');
  }

  async sendPasswordReset(): Promise<void> {
    return undefined;
  }

  verifyResetToken(token: string): Promise<AuthUser> {
    const session = this.sessions.get(token);
    if (!session || this.revokedTokens.has(token)) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Reset token is invalid or expired');
    }
    const user = this.users.get(session.userId);
    if (!user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Reset token is invalid or expired');
    }
    return Promise.resolve({ id: user.id, email: user.email });
  }

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    const user = this.users.get(userId);
    if (!user) {
      throw new ApiError(400, 'PASSWORD_UPDATE_FAILED', 'User not found');
    }
    user.password = newPassword;
  }

  async signOut(accessToken: string): Promise<void> {
    this.revokedTokens.add(accessToken);
  }

  private issue(userId: string): SessionTokens {
    this.counter += 1;
    const access = `access-${this.counter}-${userId}`;
    const refresh = `refresh-${this.counter}-${userId}`;
    this.sessions.set(access, { userId, refresh });
    return { access_token: access, refresh_token: refresh, expires_at: 4_000_000_000 };
  }

  tokenFor(userId: string): string {
    for (const [access, session] of this.sessions) {
      if (session.userId === userId && !this.revokedTokens.has(access)) {
        return access;
      }
    }
    throw new Error(`no active session for ${userId}`);
  }
}

export function profileFixture(
  id: string,
  role: UserRole,
  overrides: Partial<ProfileRecord> = {}
): ProfileRecord {
  return {
    id,
    role,
    status: 'active',
    full_name: role === 'freelancer' ? 'Bob Freelancer' : 'Alice Client',
    headline: role === 'freelancer' ? 'Full-stack developer' : null,
    bio: null,
    avatar_url: null,
    country: null,
    city: null,
    industry: null,
    company_name: null,
    company_description: null,
    company_logo_path: null,
    website: null,
    hourly_rate_cents: role === 'freelancer' ? 500_00 : null,
    experience_level: role === 'freelancer' ? 'expert' : null,
    languages: [],
    availability: 'available',
    is_verified: false,
    created_at: '2025-01-01T00:00:00.000Z',
    ...overrides
  };
}

export class FakeProfileStore implements ProfileStore {
  readonly profiles = new Map<string, ProfileRecord>();
  readonly skillsByUser = new Map<string, SkillRecord[]>();
  readonly educationByUser = new Map<string, EducationRecord[]>();
  readonly portfolioByUser = new Map<string, PortfolioRecord[]>();
  readonly knownSkills: SkillRecord[] = [
    { id: 's1', name: 'React', slug: 'react' },
    { id: 's2', name: 'Node.js', slug: 'nodejs' },
    { id: 's3', name: 'Figma', slug: 'figma' }
  ];
  private counter = 0;

  getProfile(userId: string): Promise<ProfileRecord | null> {
    return Promise.resolve(this.profiles.get(userId) ?? null);
  }

  updateProfile(userId: string, patch: ProfileUpdate): Promise<ProfileRecord> {
    const profile = this.profiles.get(userId);
    if (!profile) {
      return Promise.reject(new ApiError(500, 'PROFILE_UPDATE_FAILED', 'missing'));
    }
    const updated = { ...profile, ...patch } as ProfileRecord;
    this.profiles.set(userId, updated);
    return Promise.resolve(updated);
  }

  async setStatus(userId: string, status: ProfileRecord['status']): Promise<void> {
    const profile = this.profiles.get(userId);
    if (profile) {
      this.profiles.set(userId, { ...profile, status });
    }
  }

  listSkills(userId: string): Promise<SkillRecord[]> {
    return Promise.resolve(this.skillsByUser.get(userId) ?? []);
  }

  replaceSkills(userId: string, skillSlugs: string[]): Promise<SkillRecord[]> {
    const matched = this.knownSkills.filter((s) => skillSlugs.includes(s.slug));
    if (matched.length !== skillSlugs.length) {
      const found = new Set(matched.map((s) => s.slug));
      const missing = skillSlugs.filter((slug) => !found.has(slug));
      throw new ApiError(400, 'UNKNOWN_SKILL', `Unknown skills: ${missing.join(', ')}`);
    }
    this.skillsByUser.set(userId, matched);
    return Promise.resolve(matched);
  }

  listEducation(userId: string): Promise<EducationRecord[]> {
    return Promise.resolve(this.educationByUser.get(userId) ?? []);
  }

  createEducation(
    userId: string,
    input: Omit<EducationRecord, 'id' | 'freelancer_id'>
  ): Promise<EducationRecord> {
    this.counter += 1;
    const record: EducationRecord = { id: `edu-${this.counter}`, freelancer_id: userId, ...input };
    const list = this.educationByUser.get(userId) ?? [];
    list.push(record);
    this.educationByUser.set(userId, list);
    return Promise.resolve(record);
  }

  deleteEducation(userId: string, educationId: string): Promise<boolean> {
    const list = this.educationByUser.get(userId) ?? [];
    const next = list.filter((e) => e.id !== educationId);
    this.educationByUser.set(userId, next);
    return Promise.resolve(next.length !== list.length);
  }

  listPortfolio(userId: string): Promise<PortfolioRecord[]> {
    return Promise.resolve(this.portfolioByUser.get(userId) ?? []);
  }

  createPortfolio(
    userId: string,
    input: Omit<PortfolioRecord, 'id' | 'freelancer_id'>
  ): Promise<PortfolioRecord> {
    this.counter += 1;
    const record: PortfolioRecord = { id: `pf-${this.counter}`, freelancer_id: userId, ...input };
    const list = this.portfolioByUser.get(userId) ?? [];
    list.push(record);
    this.portfolioByUser.set(userId, list);
    return Promise.resolve(record);
  }

  deletePortfolio(userId: string, itemId: string): Promise<boolean> {
    const list = this.portfolioByUser.get(userId) ?? [];
    const next = list.filter((p) => p.id !== itemId);
    this.portfolioByUser.set(userId, next);
    return Promise.resolve(next.length !== list.length);
  }
}

export function makeAppDeps() {
  const authApi = new FakeAuthApi();
  const profileStore = new FakeProfileStore();
  const fetchProfile: (userId: string) => Promise<ProfileContext | null> = async (userId) => {
    const profile = profileStore.profiles.get(userId);
    return profile ? { role: profile.role, status: profile.status } : null;
  };
  return { authApi, profileStore, fetchProfile };
}

export interface FakeGig extends Record<string, unknown> {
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
  status: 'draft' | 'active' | 'paused' | 'removed';
  avg_rating: number | null;
  review_count: number;
  created_at: string;
  updated_at: string;
}

export function gigFixture(overrides: Partial<FakeGig> = {}): FakeGig {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    freelancer_id: BOB_ID,
    category_id: null,
    title: 'I will build your Next.js app',
    slug: `gig-${crypto.randomUUID().slice(0, 8)}`,
    description:
      'A complete description of the Next.js development service offered in this gig listing.',
    price_cents: 50000,
    delivery_days: 7,
    revisions: 1,
    cover_image_path: null,
    status: 'active',
    avg_rating: null,
    review_count: 0,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

export function gigPackageFixture(tier: 'basic' | 'standard' | 'premium' = 'basic') {
  return {
    tier,
    name: tier === 'basic' ? 'Basic' : tier === 'standard' ? 'Standard' : 'Premium',
    description: 'A valid package description for testing purposes.',
    price_cents: tier === 'basic' ? 40000 : tier === 'standard' ? 80000 : 150000,
    delivery_days: 5,
    revisions: 1,
    features: ['1 page']
  };
}

export class FakeGigStore implements GigStore {
  readonly gigs = new Map<string, FakeGig>();
  readonly savedByUser = new Map<string, Set<string>>();
  readonly categories = new Map<string, string>();
  readonly skillsByGig = new Map<string, string[]>();
  readonly calls: Array<{ method: string; args: unknown }> = [];

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private toListItem(gig: FakeGig): GigListItem {
    return {
      id: gig.id,
      slug: gig.slug,
      title: gig.title,
      status: gig.status,
      price_cents: gig.price_cents,
      delivery_days: gig.delivery_days,
      revisions: gig.revisions,
      cover_image_path: gig.cover_image_path,
      avg_rating: gig.avg_rating,
      review_count: gig.review_count,
      category_id: gig.category_id,
      created_at: gig.created_at,
      freelancer: {
        id: gig.freelancer_id,
        full_name: 'Bob Freelancer',
        avatar_url: null,
        is_verified: false,
        headline: null,
        city: null,
        country: null
      }
    };
  }

  async listGigs(query: GigListQuery): Promise<Paginated<GigListItem>> {
    this.record('listGigs', query);
    const categoryId = query.category ? (this.categories.get(query.category) ?? '__missing__') : null;
    const matches = [...this.gigs.values()].filter((gig) => {
      if (gig.status !== 'active') return false;
      if (categoryId !== null && gig.category_id !== categoryId) return false;
      if (query.skill && !(this.skillsByGig.get(gig.id) ?? []).includes(query.skill)) return false;
      if (query.min_price !== undefined && gig.price_cents < query.min_price) return false;
      if (query.max_price !== undefined && gig.price_cents > query.max_price) return false;
      if (query.min_rating !== undefined && (gig.avg_rating === null || gig.avg_rating < query.min_rating))
        return false;
      if (query.delivery_days !== undefined && gig.delivery_days > query.delivery_days) return false;
      return true;
    });
    const byNewest = (a: FakeGig, b: FakeGig) =>
      b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);
    matches.sort((a, b) => {
      switch (query.sort) {
        case 'price_asc':
          return a.price_cents - b.price_cents || byNewest(a, b);
        case 'price_desc':
          return b.price_cents - a.price_cents || byNewest(a, b);
        case 'rating': {
          const ar = a.avg_rating ?? -1;
          const br = b.avg_rating ?? -1;
          return br - ar || b.review_count - a.review_count || byNewest(a, b);
        }
        default:
          return byNewest(a, b);
      }
    });
    const from = (query.page - 1) * query.page_size;
    return {
      items: matches.slice(from, from + query.page_size).map((gig) => this.toListItem(gig)),
      total: matches.length,
      page: query.page,
      page_size: query.page_size
    };
  }

  async getGigBySlug(slug: string): Promise<{ gig: GigRecord; packages: GigPackageRecord[] } | null> {
    this.record('getGigBySlug', slug);
    for (const gig of this.gigs.values()) {
      if (gig.slug === slug) {
        return { gig: { ...gig }, packages: [] };
      }
    }
    return null;
  }

  async getGigById(id: string): Promise<GigRecord | null> {
    this.record('getGigById', id);
    const gig = this.gigs.get(id);
    return gig ? { ...gig } : null;
  }

  async getOwnGig(
    ownerId: string,
    gigId: string
  ): Promise<{ gig: GigRecord; packages: GigPackageRecord[]; skill_ids: string[] } | null> {
    this.record('getOwnGig', { ownerId, gigId });
    const gig = this.gigs.get(gigId);
    if (!gig || gig.freelancer_id !== ownerId) {
      return null;
    }
    return { gig: { ...gig }, packages: [], skill_ids: [] };
  }

  async listOwnGigs(freelancerId: string, page: number, pageSize: number): Promise<Paginated<GigRecord>> {
    this.record('listOwnGigs', { freelancerId, page, pageSize });
    const items = [...this.gigs.values()].filter((gig) => gig.freelancer_id === freelancerId);
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize).map((gig) => ({ ...gig })),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async createGig(freelancerId: string, input: CreateGigInput): Promise<GigCreateResult> {
    this.record('createGig', { freelancerId, input });
    const gig = gigFixture({
      freelancer_id: freelancerId,
      title: input.title,
      description: input.description,
      category_id: input.category_id ?? null,
      status: input.status,
      price_cents: Math.min(...input.packages.map((p) => p.price_cents))
    });
    this.gigs.set(gig.id, gig);
    return { id: gig.id, slug: gig.slug, status: gig.status, price_cents: gig.price_cents };
  }

  async updateGig(ownerId: string, gigId: string, input: UpdateGigInput): Promise<{ id: string }> {
    this.record('updateGig', { ownerId, gigId, input });
    const gig = this.gigs.get(gigId);
    if (!gig || gig.freelancer_id !== ownerId) {
      throw new ApiError(404, 'NOT_FOUND', 'Gig not found');
    }
    if (input.expected_updated_at && input.expected_updated_at !== gig.updated_at) {
      throw new ApiError(409, 'CONCURRENT_UPDATE', 'The listing changed since you loaded it');
    }
    return { id: gigId };
  }

  async setGigStatus(ownerId: string, gigId: string, input: GigStatusInput): Promise<{ id: string; status: GigStatus }> {
    this.record('setGigStatus', { ownerId, gigId, input });
    const gig = this.gigs.get(gigId);
    if (!gig || gig.freelancer_id !== ownerId) {
      throw new ApiError(404, 'NOT_FOUND', 'Gig not found');
    }
    if (input.expected_updated_at && input.expected_updated_at !== gig.updated_at) {
      throw new ApiError(409, 'CONCURRENT_UPDATE', 'The listing changed since you loaded it');
    }
    if (gig.status !== input.status) {
      if (gig.status === 'removed') {
        throw new ApiError(422, 'INVALID_TRANSITION', 'Removed listings are terminal');
      }
      if (gig.status === 'draft' && input.status === 'paused') {
        throw new ApiError(422, 'INVALID_TRANSITION', 'This status change is not allowed');
      }
    }
    gig.status = input.status;
    return { id: gigId, status: input.status };
  }

  async replacePackages(
    ownerId: string,
    gigId: string,
    packages: GigPackageInput[]
  ): Promise<{ id: string; price_cents: number }> {
    this.record('replacePackages', { ownerId, gigId, packages });
    const gig = this.gigs.get(gigId);
    if (!gig || gig.freelancer_id !== ownerId) {
      throw new ApiError(404, 'NOT_FOUND', 'Gig not found');
    }
    const basic = packages.find((p) => p.tier === 'basic');
    if (!basic || basic.price_cents <= 0) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'A basic package is required');
    }
    gig.price_cents = basic.price_cents;
    return { id: gigId, price_cents: basic.price_cents };
  }

  async saveGig(userId: string, gigId: string): Promise<void> {
    this.record('saveGig', { userId, gigId });
    const gig = this.gigs.get(gigId);
    if (!gig || gig.status !== 'active') {
      throw new ApiError(404, 'NOT_FOUND', 'Gig not found');
    }
    const set = this.savedByUser.get(userId) ?? new Set<string>();
    set.add(gigId);
    this.savedByUser.set(userId, set);
  }

  async unsaveGig(userId: string, gigId: string): Promise<void> {
    this.record('unsaveGig', { userId, gigId });
    this.savedByUser.get(userId)?.delete(gigId);
  }

  async listSavedGigs(userId: string, page: number, pageSize: number): Promise<Paginated<GigListItem>> {
    this.record('listSavedGigs', { userId, page, pageSize });
    const ids = this.savedByUser.get(userId) ?? new Set<string>();
    const items = [...ids]
      .map((id) => this.gigs.get(id))
      .filter((gig): gig is FakeGig => Boolean(gig));
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize).map((gig) => this.toListItem(gig)),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async listCategories(): Promise<CategoryRecord[]> {
    this.record('listCategories', undefined);
    return [
      { id: 'cat-1', name: 'Development & IT', slug: 'development-it' }
    ];
  }

  async listSkills(): Promise<SkillRecord[]> {
    this.record('listSkills', undefined);
    return [{ id: 'skill-1', name: 'React', slug: 'react' }];
  }

  async listFreelancers(query: FreelancerListQuery): Promise<Paginated<FreelancerDiscoveryItem>> {
    this.record('listFreelancers', query);
    const freelancerIds = new Set(
      [...this.gigs.values()].filter((gig) => gig.status === 'active').map((gig) => gig.freelancer_id)
    );
    const items: FreelancerDiscoveryItem[] = [...freelancerIds].map((id) => ({
      id,
      full_name: 'Bob Freelancer',
      headline: 'Full-stack developer',
      avatar_url: null,
      hourly_rate_cents: 500000,
      is_verified: false,
      city: null,
      country: null,
      skills: [{ id: 'skill-1', name: 'React', slug: 'react' }]
    }));
    const from = (query.page - 1) * query.page_size;
    return {
      items: items.slice(from, from + query.page_size),
      total: items.length,
      page: query.page,
      page_size: query.page_size
    };
  }
}
