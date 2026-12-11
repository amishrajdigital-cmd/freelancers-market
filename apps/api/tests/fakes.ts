import type { AuthApi, AuthResult, RegisterInput, SessionTokens } from '../src/services/auth';
import type {
  EducationRecord,
  PortfolioRecord,
  ProfileRecord,
  ProfileStore,
  ProfileUpdate,
  SkillRecord
} from '../src/services/profiles';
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
