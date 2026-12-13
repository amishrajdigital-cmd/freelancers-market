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
import type {
  OwnProposalListItem,
  ProjectCreateResult,
  ProjectDetailResult,
  ProjectListItem,
  ProjectRecord,
  ProjectStore,
  ProposalActionResult,
  ProposalCreateResult,
  ProposalListItem,
  ProposalRecord,
  SavedFreelancerItem
} from '../src/services/projects';
import type {
  DeliverableRecord,
  OrderCreateResult,
  OrderDetail,
  OrderListItem,
  OrderStatus,
  OrderStore,
  OrderTransitionResult
} from '../src/services/orders';
import type {
  ConversationListItem,
  MessagingStore,
  MessageRecord,
  NotificationRecord
} from '../src/services/messaging';
import type {
  CreateProjectInput,
  ProjectListQuery,
  ProjectStatusInput,
  SubmitProposalInput,
  UpdateProjectInput
} from '../src/validation/projects';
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

export const CAROL_ID = '33333333-3333-3333-3333-333333333333';

export interface FakeProject extends Record<string, unknown> {
  id: string;
  client_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  deadline: string | null;
  status: 'open' | 'in_progress' | 'closed' | 'cancelled';
  hired_freelancer_id: string | null;
  hired_at: string | null;
  created_at: string;
  updated_at: string;
}

export function projectFixture(overrides: Partial<FakeProject> = {}): FakeProject {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    client_id: ALICE_ID,
    category_id: null,
    title: 'Build a marketplace dashboard',
    slug: `project-${crypto.randomUUID().slice(0, 8)}`,
    description:
      'A complete description of the dashboard project with all of the requirements spelled out.',
    budget_min_cents: 100000,
    budget_max_cents: 300000,
    deadline: '2026-06-30',
    status: 'open',
    hired_freelancer_id: null,
    hired_at: null,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

export interface FakeProposal extends Record<string, unknown> {
  id: string;
  project_id: string;
  freelancer_id: string;
  cover_letter: string;
  bid_cents: number;
  delivery_days: number;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  created_at: string;
  updated_at: string;
}

export function proposalFixture(overrides: Partial<FakeProposal> = {}): FakeProposal {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    project_id: crypto.randomUUID(),
    freelancer_id: BOB_ID,
    cover_letter:
      'A cover letter long enough to satisfy the minimum length validation for proposals.',
    bid_cents: 150000,
    delivery_days: 10,
    status: 'pending',
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

export class FakeProjectStore implements ProjectStore {
  readonly projects = new Map<string, FakeProject>();
  readonly proposals = new Map<string, FakeProposal>();
  readonly savedFreelancers = new Map<string, Set<string>>();
  readonly calls: Array<{ method: string; args: unknown }> = [];

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private toListItem(project: FakeProject): ProjectListItem {
    return {
      id: project.id,
      slug: project.slug,
      title: project.title,
      description: project.description,
      budget_min_cents: project.budget_min_cents,
      budget_max_cents: project.budget_max_cents,
      deadline: project.deadline,
      created_at: project.created_at,
      client: {
        id: project.client_id,
        full_name: 'Alice Client',
        is_verified: false
      },
      skills: []
    };
  }

  private toProposalListItem(proposal: FakeProposal): ProposalListItem {
    return {
      ...proposal,
      freelancer: {
        id: proposal.freelancer_id,
        full_name: proposal.freelancer_id === BOB_ID ? 'Bob Freelancer' : 'Carol Freelancer',
        avatar_url: null,
        headline: 'Full-stack developer',
        country: null,
        is_verified: false
      }
    };
  }

  private toOwnProposalListItem(proposal: FakeProposal): OwnProposalListItem {
    const project = this.projects.get(proposal.project_id);
    return {
      ...proposal,
      project: {
        id: proposal.project_id,
        slug: project?.slug ?? '',
        title: project?.title ?? '',
        status: project?.status ?? 'open'
      }
    };
  }

  async listProjects(query: ProjectListQuery): Promise<Paginated<ProjectListItem>> {
    this.record('listProjects', query);
    const matches = [...this.projects.values()].filter((project) => {
      if (project.status !== 'open') return false;
      if (query.q) {
        const haystack = `${project.title} ${project.description}`.toLowerCase();
        if (!query.q.toLowerCase().split(/\s+/).every((word) => haystack.includes(word))) return false;
      }
      if (query.category && project.category_id !== query.category) return false;
      if (query.min_budget !== undefined && (project.budget_max_cents ?? 0) < query.min_budget) return false;
      if (query.max_budget !== undefined && (project.budget_min_cents ?? 0) > query.max_budget) return false;
      return true;
    });
    matches.sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)
    );
    const from = (query.page - 1) * query.page_size;
    return {
      items: matches.slice(from, from + query.page_size).map((project) => this.toListItem(project)),
      total: matches.length,
      page: query.page,
      page_size: query.page_size
    };
  }

  private toDetail(project: FakeProject): ProjectDetailResult {
    return { project: { ...project }, category: null, skills: [] };
  }

  async getProjectBySlug(slug: string): Promise<ProjectDetailResult | null> {
    this.record('getProjectBySlug', slug);
    for (const project of this.projects.values()) {
      if (project.slug === slug) {
        return this.toDetail(project);
      }
    }
    return null;
  }

  async getProjectById(id: string): Promise<ProjectDetailResult | null> {
    this.record('getProjectById', id);
    const project = this.projects.get(id);
    return project ? this.toDetail(project) : null;
  }

  async getOwnProject(clientId: string, projectId: string): Promise<ProjectDetailResult | null> {
    this.record('getOwnProject', { clientId, projectId });
    const project = this.projects.get(projectId);
    if (!project || project.client_id !== clientId) {
      return null;
    }
    return this.toDetail(project);
  }

  async listOwnProjects(
    clientId: string,
    page: number,
    pageSize: number
  ): Promise<Paginated<ProjectRecord>> {
    this.record('listOwnProjects', { clientId, page, pageSize });
    const items = [...this.projects.values()]
      .filter((project) => project.client_id === clientId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize).map((project) => ({ ...project })),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async createProject(clientId: string, input: CreateProjectInput): Promise<ProjectCreateResult> {
    this.record('createProject', { clientId, input });
    const project = projectFixture({
      client_id: clientId,
      title: input.title,
      description: input.description,
      category_id: input.category_id ?? null,
      budget_min_cents: input.budget_min_cents ?? null,
      budget_max_cents: input.budget_max_cents ?? null,
      deadline: input.deadline ?? null,
      status: input.status
    });
    this.projects.set(project.id, project);
    return { id: project.id, slug: project.slug, status: project.status };
  }

  async updateProject(
    clientId: string,
    projectId: string,
    input: UpdateProjectInput
  ): Promise<ProjectRecord> {
    this.record('updateProject', { clientId, projectId, input });
    const project = this.projects.get(projectId);
    if (!project || project.client_id !== clientId) {
      throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    }
    if (project.status === 'in_progress') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Hired projects are locked');
    }
    if (input.expected_updated_at && input.expected_updated_at !== project.updated_at) {
      throw new ApiError(409, 'CONCURRENT_UPDATE', 'The project changed since you loaded it');
    }
    const fields = { ...input } as Partial<UpdateProjectInput> & Record<string, unknown>;
    delete fields.expected_updated_at;
    delete fields.skill_ids;
    Object.assign(project, fields, { updated_at: new Date().toISOString() });
    return { ...project };
  }

  async setProjectStatus(
    clientId: string,
    projectId: string,
    input: ProjectStatusInput
  ): Promise<ProjectRecord> {
    this.record('setProjectStatus', { clientId, projectId, input });
    const project = this.projects.get(projectId);
    if (!project || project.client_id !== clientId) {
      throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    }
    if (input.expected_updated_at && input.expected_updated_at !== project.updated_at) {
      throw new ApiError(409, 'CONCURRENT_UPDATE', 'The project changed since you loaded it');
    }
    const allowed =
      (project.status === 'open' && (input.status === 'closed' || input.status === 'cancelled')) ||
      (project.status === 'closed' && input.status === 'open') ||
      (project.status === 'in_progress' && (input.status === 'closed' || input.status === 'cancelled'));
    if (!allowed) {
      throw new ApiError(
        422,
        'VALIDATION_ERROR',
        `Transition ${project.status} -> ${input.status} is not allowed`
      );
    }
    project.status = input.status;
    project.updated_at = new Date().toISOString();
    return { ...project };
  }

  async listProposals(projectId: string): Promise<ProposalListItem[]> {
    this.record('listProposals', projectId);
    return [...this.proposals.values()]
      .filter((proposal) => proposal.project_id === projectId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
      .map((proposal) => this.toProposalListItem(proposal));
  }

  async getProposalById(proposalId: string): Promise<ProposalRecord | null> {
    this.record('getProposalById', proposalId);
    const proposal = this.proposals.get(proposalId);
    return proposal ? { ...proposal } : null;
  }

  async getOwnProposalForProject(
    freelancerId: string,
    projectId: string
  ): Promise<ProposalRecord | null> {
    this.record('getOwnProposalForProject', { freelancerId, projectId });
    for (const proposal of this.proposals.values()) {
      if (proposal.project_id === projectId && proposal.freelancer_id === freelancerId) {
        return { ...proposal };
      }
    }
    return null;
  }

  async submitProposal(
    freelancerId: string,
    projectId: string,
    input: SubmitProposalInput
  ): Promise<ProposalCreateResult> {
    this.record('submitProposal', { freelancerId, projectId, input });
    const project = this.projects.get(projectId);
    if (!project) {
      throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    }
    if (project.client_id === freelancerId) {
      throw new ApiError(403, 'FORBIDDEN', 'You cannot propose on your own project');
    }
    if (project.status !== 'open') {
      throw new ApiError(422, 'PROJECT_NOT_OPEN', 'This project is not open for proposals');
    }
    for (const proposal of this.proposals.values()) {
      if (proposal.project_id === projectId && proposal.freelancer_id === freelancerId) {
        throw new ApiError(
          422,
          'PROPOSAL_EXISTS',
          'You already submitted a proposal for this project'
        );
      }
    }
    const proposal = proposalFixture({
      project_id: projectId,
      freelancer_id: freelancerId,
      cover_letter: input.cover_letter,
      bid_cents: input.bid_cents,
      delivery_days: input.delivery_days
    });
    this.proposals.set(proposal.id, proposal);
    return { id: proposal.id, status: proposal.status };
  }

  async listOwnProposals(freelancerId: string): Promise<OwnProposalListItem[]> {
    this.record('listOwnProposals', freelancerId);
    return [...this.proposals.values()]
      .filter((proposal) => proposal.freelancer_id === freelancerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
      .map((proposal) => this.toOwnProposalListItem(proposal));
  }

  async withdrawProposal(freelancerId: string, proposalId: string): Promise<void> {
    this.record('withdrawProposal', { freelancerId, proposalId });
    const proposal = this.proposals.get(proposalId);
    if (!proposal || proposal.freelancer_id !== freelancerId) {
      throw new ApiError(404, 'NOT_FOUND', 'Proposal not found');
    }
    if (proposal.status !== 'pending') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Only pending proposals can be withdrawn');
    }
    proposal.status = 'withdrawn';
    proposal.updated_at = new Date().toISOString();
  }

  async acceptProposal(
    clientId: string,
    proposalId: string,
    expectedUpdatedAt?: string
  ): Promise<ProposalActionResult> {
    this.record('acceptProposal', { clientId, proposalId, expectedUpdatedAt });
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new ApiError(404, 'NOT_FOUND', 'Proposal not found');
    }
    const project = this.projects.get(proposal.project_id);
    if (!project || project.client_id !== clientId) {
      throw new ApiError(404, 'NOT_FOUND', 'Proposal not found');
    }
    if (proposal.status !== 'pending') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Only pending proposals can be accepted');
    }
    if (project.status !== 'open') {
      throw new ApiError(422, 'PROJECT_NOT_OPEN', 'This project is not open for proposals');
    }
    if (expectedUpdatedAt && expectedUpdatedAt !== project.updated_at) {
      throw new ApiError(409, 'CONCURRENT_UPDATE', 'The project changed since you loaded it');
    }
    proposal.status = 'accepted';
    proposal.updated_at = new Date().toISOString();
    for (const other of this.proposals.values()) {
      if (other.project_id === project.id && other.id !== proposal.id && other.status === 'pending') {
        other.status = 'rejected';
        other.updated_at = new Date().toISOString();
      }
    }
    project.status = 'in_progress';
    project.hired_freelancer_id = proposal.freelancer_id;
    project.hired_at = new Date().toISOString();
    project.updated_at = new Date().toISOString();
    return {
      project_id: project.id,
      proposal_id: proposal.id,
      freelancer_id: proposal.freelancer_id,
      bid_cents: proposal.bid_cents,
      delivery_days: proposal.delivery_days,
      status: 'accepted'
    };
  }

  async rejectProposal(clientId: string, proposalId: string): Promise<void> {
    this.record('rejectProposal', { clientId, proposalId });
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new ApiError(404, 'NOT_FOUND', 'Proposal not found');
    }
    const project = this.projects.get(proposal.project_id);
    if (!project || project.client_id !== clientId) {
      throw new ApiError(404, 'NOT_FOUND', 'Proposal not found');
    }
    if (proposal.status !== 'pending') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Only pending proposals can be rejected');
    }
    proposal.status = 'rejected';
    proposal.updated_at = new Date().toISOString();
  }

  async saveFreelancer(userId: string, freelancerId: string): Promise<void> {
    this.record('saveFreelancer', { userId, freelancerId });
    if (userId === freelancerId) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Cannot save yourself');
    }
    if (freelancerId === 'unknown-freelancer') {
      throw new ApiError(404, 'NOT_FOUND', 'Freelancer not found');
    }
    const set = this.savedFreelancers.get(userId) ?? new Set<string>();
    set.add(freelancerId);
    this.savedFreelancers.set(userId, set);
  }

  async unsaveFreelancer(userId: string, freelancerId: string): Promise<void> {
    this.record('unsaveFreelancer', { userId, freelancerId });
    this.savedFreelancers.get(userId)?.delete(freelancerId);
  }

  async listSavedFreelancers(
    userId: string,
    page: number,
    pageSize: number
  ): Promise<Paginated<SavedFreelancerItem>> {
    this.record('listSavedFreelancers', { userId, page, pageSize });
    const ids = this.savedFreelancers.get(userId) ?? new Set<string>();
    const items: SavedFreelancerItem[] = [...ids].map((id) => ({
      id,
      full_name: 'Bob Freelancer',
      headline: 'Full-stack developer',
      avatar_url: null,
      country: null,
      hourly_rate_cents: 500000,
      is_verified: false
    }));
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize),
      total: items.length,
      page,
      page_size: pageSize
    };
  }
}

export interface FakeOrder extends Record<string, unknown> {
  id: string;
  gig_id: string;
  client_id: string;
  freelancer_id: string;
  amount_cents: number;
  platform_fee_cents: number;
  status: OrderStatus;
  started_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export function orderFixture(overrides: Partial<FakeOrder> = {}): FakeOrder {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    gig_id: crypto.randomUUID(),
    client_id: ALICE_ID,
    freelancer_id: BOB_ID,
    amount_cents: 250000,
    platform_fee_cents: 0,
    status: 'pending',
    started_at: null,
    delivered_at: null,
    completed_at: null,
    cancelled_at: null,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

export class FakeOrderStore implements OrderStore {
  readonly orders = new Map<string, FakeOrder>();
  readonly deliverables = new Map<string, DeliverableRecord & { order_id: string }>();
  readonly calls: Array<{ method: string; args: unknown }> = [];
  nextTransitionError: Error | null = null;

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private toListItem(order: FakeOrder): OrderListItem {
    return {
      ...order,
      gig: { id: order.gig_id, title: 'Test Gig', slug: 'test-gig' },
      counterparty:
        order.client_id === ALICE_ID
          ? { id: order.freelancer_id, full_name: 'Bob Freelancer', avatar_url: null }
          : { id: order.client_id, full_name: 'Alice Client', avatar_url: null }
    };
  }

  async createOrder(clientId: string, input: { gig_id: string; package_id: string }): Promise<OrderCreateResult> {
    this.record('createOrder', { clientId, input });
    const now = new Date().toISOString();
    const order = orderFixture({
      gig_id: input.gig_id,
      client_id: clientId,
      created_at: now,
      updated_at: now
    });
    this.orders.set(order.id, order);
    return {
      id: order.id,
      gig_id: order.gig_id,
      freelancer_id: order.freelancer_id,
      amount_cents: order.amount_cents,
      platform_fee_cents: order.platform_fee_cents,
      status: order.status
    };
  }

  async transitionOrder(
    actorId: string,
    orderId: string,
    input: { action: string; expected_updated_at?: string }
  ): Promise<OrderTransitionResult> {
    this.record('transitionOrder', { actorId, orderId, input });
    const order = this.orders.get(orderId);
    if (!order || (order.client_id !== actorId && order.freelancer_id !== actorId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    }
    if (this.nextTransitionError) {
      const error = this.nextTransitionError;
      this.nextTransitionError = null;
      throw error;
    }
    const isClient = order.client_id === actorId;
    const isFreelancer = order.freelancer_id === actorId;
    if (
      (input.action === 'start' && !isClient) ||
      (input.action === 'deliver' && !isFreelancer) ||
      (input.action === 'accept' && !isClient)
    ) {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
    }
    const allowed =
      (input.action === 'start' && order.status === 'pending') ||
      (input.action === 'deliver' && order.status === 'in_progress') ||
      (input.action === 'accept' && order.status === 'delivered') ||
      (input.action === 'cancel' && ['pending', 'in_progress'].includes(order.status)) ||
      (input.action === 'dispute' && ['in_progress', 'delivered'].includes(order.status));
    if (!allowed) {
      throw new ApiError(
        422,
        'INVALID_TRANSITION',
        `Cannot ${input.action} an order in status ${order.status}`
      );
    }
    const statusByAction: Record<string, OrderStatus> = {
      start: 'in_progress',
      deliver: 'delivered',
      accept: 'completed',
      cancel: 'cancelled',
      dispute: 'disputed'
    };
    const now = new Date().toISOString();
    order.status = statusByAction[input.action] ?? order.status;
    order.updated_at = now;
    if (input.action === 'start') order.started_at = now;
    if (input.action === 'deliver') order.delivered_at = now;
    if (input.action === 'accept') order.completed_at = now;
    if (input.action === 'cancel') order.cancelled_at = now;
    return { id: order.id, status: order.status, updated_at: order.updated_at };
  }

  async getOrderForUser(userId: string, orderId: string): Promise<OrderDetail | null> {
    this.record('getOrderForUser', { userId, orderId });
    const order = this.orders.get(orderId);
    if (!order || (order.client_id !== userId && order.freelancer_id !== userId)) {
      return null;
    }
    return {
      ...order,
      gig: { id: order.gig_id, title: 'Test Gig', slug: 'test-gig' },
      deliverables: [...this.deliverables.values()]
        .filter((d) => d.order_id === orderId)
        .map((d) => ({ ...d }))
    };
  }

  async listOrdersForUser(
    userId: string,
    role: 'client' | 'freelancer',
    query: { status?: string; page: number; page_size: number }
  ): Promise<Paginated<OrderListItem>> {
    this.record('listOrdersForUser', { userId, role, query });
    const matches = [...this.orders.values()].filter(
      (order) =>
        order[role === 'client' ? 'client_id' : 'freelancer_id'] === userId &&
        (!query.status || order.status === query.status)
    );
    matches.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const from = (query.page - 1) * query.page_size;
    return {
      items: matches.slice(from, from + query.page_size).map((order) => this.toListItem(order)),
      total: matches.length,
      page: query.page,
      page_size: query.page_size
    };
  }

  async addDeliverable(
    freelancerId: string,
    orderId: string,
    input: { file_path: string; note?: string }
  ): Promise<DeliverableRecord> {
    this.record('addDeliverable', { freelancerId, orderId, input });
    const order = this.orders.get(orderId);
    if (!order || order.freelancer_id !== freelancerId) {
      throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    }
    if (order.status !== 'in_progress' && order.status !== 'delivered') {
      throw new ApiError(
        422,
        'INVALID_TRANSITION',
        'Deliverables require an in_progress or delivered order'
      );
    }
    const deliverable = {
      id: crypto.randomUUID(),
      order_id: orderId,
      file_path: input.file_path,
      note: input.note ?? null,
      delivered_at: new Date().toISOString()
    };
    this.deliverables.set(deliverable.id, deliverable);
    return deliverable;
  }
}

export interface FakeConversation {
  id: string;
  participants: string[];
  last_message_at: string | null;
  created_at: string;
}

export class FakeMessagingStore implements MessagingStore {
  readonly users = new Set<string>();
  readonly conversations = new Map<string, FakeConversation>();
  readonly messages = new Map<string, MessageRecord>();
  readonly notifications = new Map<string, NotificationRecord & { user_id: string }>();
  readonly calls: Array<{ method: string; args: unknown }> = [];

  private record(method: string, args: unknown): void {
    this.calls.push({ method, args });
  }

  private conversationIdFor(a: string, b: string): string {
    return `conv-${[a, b].sort().join('-')}`;
  }

  seedConversation(participants: [string, string]): FakeConversation {
    const id = this.conversationIdFor(participants[0], participants[1]);
    const conversation: FakeConversation = {
      id,
      participants,
      last_message_at: null,
      created_at: new Date().toISOString()
    };
    this.conversations.set(id, conversation);
    return conversation;
  }

  seedNotification(userId: string, overrides: Partial<NotificationRecord> = {}): NotificationRecord & { user_id: string } {
    const notification = {
      id: crypto.randomUUID(),
      user_id: userId,
      type: 'order.placed',
      payload: {},
      read_at: null,
      created_at: new Date().toISOString(),
      ...overrides
    };
    this.notifications.set(notification.id, notification);
    return notification;
  }

  async startConversation(
    userId: string,
    otherUserId: string
  ): Promise<{ conversation_id: string; created: boolean }> {
    this.record('startConversation', { userId, otherUserId });
    if (userId === otherUserId) {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
    }
    if (!this.users.has(otherUserId)) {
      throw new ApiError(404, 'NOT_FOUND', 'User not found');
    }
    const id = this.conversationIdFor(userId, otherUserId);
    const existing = this.conversations.get(id);
    if (existing) {
      return { conversation_id: id, created: false };
    }
    this.seedConversation([userId, otherUserId]);
    return { conversation_id: id, created: true };
  }

  async listConversations(
    userId: string,
    page: number,
    pageSize: number
  ): Promise<{ items: ConversationListItem[]; total: number; page: number; page_size: number }> {
    this.record('listConversations', { userId, page, pageSize });
    const items: ConversationListItem[] = [...this.conversations.values()]
      .filter((conversation) => conversation.participants.includes(userId))
      .map((conversation) => {
        const otherId = conversation.participants.find((id) => id !== userId) ?? '';
        return {
          id: conversation.id,
          last_message_at: conversation.last_message_at,
          created_at: conversation.created_at,
          other_participant: {
            id: otherId,
            full_name: otherId === ALICE_ID ? 'Alice Client' : 'Bob Freelancer',
            avatar_url: null
          }
        };
      })
      .sort((a, b) =>
        (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at)
      );
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async listMessages(
    userId: string,
    conversationId: string,
    page: number,
    pageSize: number
  ): Promise<{ items: MessageRecord[]; total: number; page: number; page_size: number } | null> {
    this.record('listMessages', { userId, conversationId, page, pageSize });
    const conversation = this.conversations.get(conversationId);
    if (!conversation || !conversation.participants.includes(userId)) {
      return null;
    }
    const items = [...this.messages.values()]
      .filter((message) => message.conversation_id === conversationId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async sendMessage(userId: string, conversationId: string, body: string): Promise<MessageRecord> {
    this.record('sendMessage', { userId, conversationId });
    const conversation = this.conversations.get(conversationId);
    if (!conversation || !conversation.participants.includes(userId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Conversation not found');
    }
    const message: MessageRecord = {
      id: crypto.randomUUID(),
      conversation_id: conversationId,
      sender_id: userId,
      body,
      created_at: new Date().toISOString()
    };
    this.messages.set(message.id, message);
    conversation.last_message_at = message.created_at;
    for (const participant of conversation.participants) {
      if (participant !== userId) {
        this.seedNotification(participant, {
          type: 'message.received',
          payload: { conversation_id: conversationId, message_id: message.id }
        });
      }
    }
    return message;
  }

  async listNotifications(
    userId: string,
    page: number,
    pageSize: number
  ): Promise<{ items: NotificationRecord[]; total: number; page: number; page_size: number }> {
    this.record('listNotifications', { userId, page, pageSize });
    const items = [...this.notifications.values()]
      .filter((notification) => notification.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const from = (page - 1) * pageSize;
    return {
      items: items.slice(from, from + pageSize),
      total: items.length,
      page,
      page_size: pageSize
    };
  }

  async markNotificationsRead(userId: string, ids?: string[]): Promise<number> {
    this.record('markNotificationsRead', { userId, ids });
    let updated = 0;
    for (const notification of this.notifications.values()) {
      if (notification.user_id !== userId || notification.read_at) continue;
      if (ids && ids.length > 0 && !ids.includes(notification.id)) continue;
      notification.read_at = new Date().toISOString();
      updated += 1;
    }
    return updated;
  }
}
