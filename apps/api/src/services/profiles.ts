import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, notFoundError } from '../lib/errors';
import type { UserRole } from '../middleware/auth';

export type AccountStatus = 'active' | 'suspended' | 'deactivated';
export type Availability = 'available' | 'limited' | 'unavailable';
export type ExperienceLevel = 'entry' | 'intermediate' | 'expert';

export interface ProfileRecord {
  id: string;
  role: UserRole;
  status: AccountStatus;
  full_name: string | null;
  headline: string | null;
  bio: string | null;
  avatar_url: string | null;
  country: string | null;
  city: string | null;
  industry: string | null;
  company_name: string | null;
  company_description: string | null;
  company_logo_path: string | null;
  website: string | null;
  hourly_rate_cents: number | null;
  experience_level: ExperienceLevel | null;
  languages: string[];
  availability: Availability;
  is_verified: boolean;
  created_at: string;
}

export interface EducationRecord {
  id: string;
  freelancer_id: string;
  school: string;
  degree: string | null;
  field_of_study: string | null;
  start_year: number | null;
  end_year: number | null;
}

export interface PortfolioRecord {
  id: string;
  freelancer_id: string;
  title: string;
  description: string | null;
  image_path: string | null;
  project_url: string | null;
}

export interface SkillRecord {
  id: string;
  name: string;
  slug: string;
}

export interface ProfileUpdate {
  full_name?: string;
  headline?: string;
  bio?: string;
  country?: string;
  city?: string;
  industry?: string;
  company_name?: string;
  company_description?: string;
  website?: string;
  hourly_rate_cents?: number;
  experience_level?: ExperienceLevel;
  languages?: string[];
  availability?: Availability;
}

export interface ProfileStore {
  getProfile(userId: string): Promise<ProfileRecord | null>;
  updateProfile(userId: string, patch: ProfileUpdate): Promise<ProfileRecord>;
  setStatus(userId: string, status: AccountStatus): Promise<void>;
  listSkills(userId: string): Promise<SkillRecord[]>;
  replaceSkills(userId: string, skillSlugs: string[]): Promise<SkillRecord[]>;
  listEducation(userId: string): Promise<EducationRecord[]>;
  createEducation(
    userId: string,
    input: Omit<EducationRecord, 'id' | 'freelancer_id'>
  ): Promise<EducationRecord>;
  deleteEducation(userId: string, educationId: string): Promise<boolean>;
  listPortfolio(userId: string): Promise<PortfolioRecord[]>;
  createPortfolio(
    userId: string,
    input: Omit<PortfolioRecord, 'id' | 'freelancer_id'>
  ): Promise<PortfolioRecord>;
  deletePortfolio(userId: string, itemId: string): Promise<boolean>;
}

const PROFILE_COLUMNS =
  'id, role, status, full_name, headline, bio, avatar_url, country, city, industry, company_name, company_description, company_logo_path, website, hourly_rate_cents, experience_level, languages, availability, is_verified, created_at';

export class SupabaseProfileStore implements ProfileStore {
  constructor(private readonly admin: SupabaseClient) {}

  async getProfile(userId: string): Promise<ProfileRecord | null> {
    const { data, error } = await this.admin
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      throw new ApiError(500, 'PROFILE_QUERY_FAILED', error.message);
    }
    return (data as ProfileRecord | null) ?? null;
  }

  async updateProfile(userId: string, patch: ProfileUpdate): Promise<ProfileRecord> {
    const { data, error } = await this.admin
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .select(PROFILE_COLUMNS)
      .single();
    if (error) {
      throw new ApiError(500, 'PROFILE_UPDATE_FAILED', error.message);
    }
    return data as ProfileRecord;
  }

  async setStatus(userId: string, status: AccountStatus): Promise<void> {
    const { error } = await this.admin.from('profiles').update({ status }).eq('id', userId);
    if (error) {
      throw new ApiError(500, 'PROFILE_UPDATE_FAILED', error.message);
    }
  }

  async listSkills(userId: string): Promise<SkillRecord[]> {
    const { data, error } = await this.admin
      .from('freelancer_skills')
      .select('skills (id, name, slug)')
      .eq('freelancer_id', userId);
    if (error) {
      throw new ApiError(500, 'SKILLS_QUERY_FAILED', error.message);
    }
    return (data ?? [])
      .map((row) => (row as unknown as { skills: SkillRecord | null }).skills)
      .filter((s): s is SkillRecord => s !== null);
  }

  async replaceSkills(userId: string, skillSlugs: string[]): Promise<SkillRecord[]> {
    const { data: known, error: knownError } = await this.admin
      .from('skills')
      .select('id, name, slug')
      .in('slug', skillSlugs);
    if (knownError) {
      throw new ApiError(500, 'SKILLS_QUERY_FAILED', knownError.message);
    }
    const matched = (known ?? []) as SkillRecord[];
    if (matched.length !== skillSlugs.length) {
      const found = new Set(matched.map((s) => s.slug));
      const missing = skillSlugs.filter((slug) => !found.has(slug));
      throw new ApiError(400, 'UNKNOWN_SKILL', `Unknown skills: ${missing.join(', ')}`);
    }

    const { error: deleteError } = await this.admin
      .from('freelancer_skills')
      .delete()
      .eq('freelancer_id', userId);
    if (deleteError) {
      throw new ApiError(500, 'SKILLS_UPDATE_FAILED', deleteError.message);
    }

    if (matched.length > 0) {
      const { error: insertError } = await this.admin
        .from('freelancer_skills')
        .insert(matched.map((s) => ({ freelancer_id: userId, skill_id: s.id })));
      if (insertError) {
        throw new ApiError(500, 'SKILLS_UPDATE_FAILED', insertError.message);
      }
    }
    return matched;
  }

  async listEducation(userId: string): Promise<EducationRecord[]> {
    const { data, error } = await this.admin
      .from('profile_education')
      .select('id, freelancer_id, school, degree, field_of_study, start_year, end_year')
      .eq('freelancer_id', userId)
      .order('start_year', { ascending: false, nullsFirst: false });
    if (error) {
      throw new ApiError(500, 'EDUCATION_QUERY_FAILED', error.message);
    }
    return (data ?? []) as EducationRecord[];
  }

  async createEducation(
    userId: string,
    input: Omit<EducationRecord, 'id' | 'freelancer_id'>
  ): Promise<EducationRecord> {
    const { data, error } = await this.admin
      .from('profile_education')
      .insert({ ...input, freelancer_id: userId })
      .select('id, freelancer_id, school, degree, field_of_study, start_year, end_year')
      .single();
    if (error) {
      throw new ApiError(400, 'EDUCATION_CREATE_FAILED', error.message);
    }
    return data as EducationRecord;
  }

  async deleteEducation(userId: string, educationId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('profile_education')
      .delete()
      .eq('id', educationId)
      .eq('freelancer_id', userId)
      .select('id');
    if (error) {
      throw new ApiError(500, 'EDUCATION_DELETE_FAILED', error.message);
    }
    return ((data as { id: string }[] | null) ?? []).length > 0;
  }

  async listPortfolio(userId: string): Promise<PortfolioRecord[]> {
    const { data, error } = await this.admin
      .from('portfolio_items')
      .select('id, freelancer_id, title, description, image_path, project_url, display_order')
      .eq('freelancer_id', userId)
      .order('display_order');
    if (error) {
      throw new ApiError(500, 'PORTFOLIO_QUERY_FAILED', error.message);
    }
    return (data ?? []) as PortfolioRecord[];
  }

  async createPortfolio(
    userId: string,
    input: Omit<PortfolioRecord, 'id' | 'freelancer_id'>
  ): Promise<PortfolioRecord> {
    const { data, error } = await this.admin
      .from('portfolio_items')
      .insert({ ...input, freelancer_id: userId })
      .select('id, freelancer_id, title, description, image_path, project_url')
      .single();
    if (error) {
      throw new ApiError(400, 'PORTFOLIO_CREATE_FAILED', error.message);
    }
    return data as PortfolioRecord;
  }

  async deletePortfolio(userId: string, itemId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('portfolio_items')
      .delete()
      .eq('id', itemId)
      .eq('freelancer_id', userId)
      .select('id');
    if (error) {
      throw new ApiError(500, 'PORTFOLIO_DELETE_FAILED', error.message);
    }
    return ((data as { id: string }[] | null) ?? []).length > 0;
  }
}

export async function requireProfile(
  store: ProfileStore,
  userId: string
): Promise<ProfileRecord> {
  const profile = await store.getProfile(userId);
  if (!profile) {
    throw notFoundError('Profile not found');
  }
  return profile;
}

export function computeCompletion(profile: ProfileRecord, extras: {
  skills: SkillRecord[];
  education: EducationRecord[];
  portfolio: PortfolioRecord[];
}): { percent: number; missing: string[] } {
  const missing: string[] = [];

  if (!profile.full_name) {
    missing.push('full_name');
  }
  if (!profile.avatar_url) {
    missing.push('profile_photo');
  }

  if (profile.role === 'freelancer') {
    if (!profile.headline) {
      missing.push('headline');
    }
    if (!profile.bio || profile.bio.length < 50) {
      missing.push('bio');
    }
    if (profile.hourly_rate_cents === null) {
      missing.push('hourly_rate');
    }
    if (!profile.experience_level) {
      missing.push('experience_level');
    }
    if (profile.languages.length === 0) {
      missing.push('languages');
    }
    if (!profile.country) {
      missing.push('location');
    }
    if (extras.skills.length === 0) {
      missing.push('skills');
    }
    if (extras.education.length === 0) {
      missing.push('education');
    }
    if (extras.portfolio.length === 0) {
      missing.push('portfolio');
    }
    const total = 11;
    return { percent: Math.round(((total - missing.length) / total) * 100), missing };
  }

  if (!profile.company_name) {
    missing.push('company_name');
  }
  if (!profile.company_description) {
    missing.push('company_description');
  }
  if (!profile.industry) {
    missing.push('industry');
  }
  if (!profile.website) {
    missing.push('website');
  }
  if (!profile.country) {
    missing.push('location');
  }
  const total = 7;
  return { percent: Math.round(((total - missing.length) / total) * 100), missing };
}
