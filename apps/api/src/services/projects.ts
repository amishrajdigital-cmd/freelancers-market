import type { SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from '../lib/errors';
import type {
  CreateProjectInput,
  ProjectListQuery,
  ProjectStatusInput,
  SubmitProposalInput,
  UpdateProjectInput
} from '../validation/projects';
import type { Paginated } from './gigs';

export type ProjectStatus = 'open' | 'in_progress' | 'closed' | 'cancelled';
export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

export interface ProjectRecord {
  id: string;
  client_id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  deadline: string | null;
  status: ProjectStatus;
  hired_freelancer_id: string | null;
  hired_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectListItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  deadline: string | null;
  created_at: string;
  client: {
    id: string;
    full_name: string | null;
    is_verified: boolean;
  };
  skills: { id: string; name: string }[];
}

export interface ProposalRecord {
  id: string;
  project_id: string;
  freelancer_id: string;
  cover_letter: string;
  bid_cents: number;
  delivery_days: number;
  status: ProposalStatus;
  created_at: string;
  updated_at: string;
}

export interface ProposalListItem extends ProposalRecord {
  freelancer: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    headline: string | null;
    country: string | null;
    is_verified: boolean;
  };
}

export interface OwnProposalListItem extends ProposalRecord {
  project: {
    id: string;
    slug: string;
    title: string;
    status: ProjectStatus;
  };
}

export interface SavedFreelancerItem {
  id: string;
  full_name: string | null;
  headline: string | null;
  avatar_url: string | null;
  country: string | null;
  hourly_rate_cents: number | null;
  is_verified: boolean;
}

export interface ProjectDetailResult {
  project: ProjectRecord;
  category: { id: string; name: string; slug: string } | null;
  skills: { id: string; name: string }[];
}

export interface ProjectCreateResult {
  id: string;
  slug: string;
  status: ProjectStatus;
}

export interface ProposalCreateResult {
  id: string;
  status: ProposalStatus;
}

export interface ProposalActionResult {
  project_id: string;
  proposal_id: string;
  freelancer_id: string;
  bid_cents: number;
  delivery_days: number;
  status: ProposalStatus;
}

const PROJECT_FULL_COLUMNS = `
  id, client_id, category_id, title, slug, description, budget_min_cents,
  budget_max_cents, deadline, status, hired_freelancer_id, hired_at,
  created_at, updated_at
`;

const PROPOSAL_COLUMNS = `
  id, project_id, freelancer_id, cover_letter, bid_cents, delivery_days,
  status, created_at, updated_at
`;

/**
 * Maps PostgreSQL errors raised by the privileged RPCs to HTTP responses.
 * The RPC message codes are the contract documented in migration 0009.
 */
export function mapProjectRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (message.includes('PROJECT_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Project not found');
  }
  if (message.includes('PROPOSAL_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Proposal not found');
  }
  if (message.includes('FREELANCER_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Freelancer not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
  }
  if (message.includes('CONCURRENT_UPDATE')) {
    return new ApiError(409, 'CONCURRENT_UPDATE', 'The project changed since you loaded it');
  }
  if (message.includes('PROJECT_NOT_OPEN')) {
    return new ApiError(422, 'PROJECT_NOT_OPEN', 'This project is not open for proposals');
  }
  if (message.includes('PROPOSAL_EXISTS')) {
    return new ApiError(422, 'PROPOSAL_EXISTS', 'You already submitted a proposal for this project');
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'PROJECT_RPC_ERROR', 'The operation could not be completed');
}

export interface ProjectStore {
  listProjects(query: ProjectListQuery): Promise<Paginated<ProjectListItem>>;
  getProjectBySlug(slug: string): Promise<ProjectDetailResult | null>;
  getProjectById(id: string): Promise<ProjectDetailResult | null>;
  getOwnProject(clientId: string, projectId: string): Promise<ProjectDetailResult | null>;
  listOwnProjects(clientId: string, page: number, pageSize: number): Promise<Paginated<ProjectRecord>>;
  createProject(clientId: string, input: CreateProjectInput): Promise<ProjectCreateResult>;
  updateProject(clientId: string, projectId: string, input: UpdateProjectInput): Promise<ProjectRecord>;
  setProjectStatus(clientId: string, projectId: string, input: ProjectStatusInput): Promise<ProjectRecord>;
  listProposals(projectId: string): Promise<ProposalListItem[]>;
  getProposalById(proposalId: string): Promise<ProposalRecord | null>;
  getOwnProposalForProject(freelancerId: string, projectId: string): Promise<ProposalRecord | null>;
  submitProposal(freelancerId: string, projectId: string, input: SubmitProposalInput): Promise<ProposalCreateResult>;
  listOwnProposals(freelancerId: string): Promise<OwnProposalListItem[]>;
  withdrawProposal(freelancerId: string, proposalId: string): Promise<void>;
  acceptProposal(clientId: string, proposalId: string, expectedUpdatedAt?: string): Promise<ProposalActionResult>;
  rejectProposal(clientId: string, proposalId: string): Promise<void>;
  saveFreelancer(userId: string, freelancerId: string): Promise<void>;
  unsaveFreelancer(userId: string, freelancerId: string): Promise<void>;
  listSavedFreelancers(userId: string, page: number, pageSize: number): Promise<Paginated<SavedFreelancerItem>>;
}

export class SupabaseProjectStore implements ProjectStore {
  constructor(private readonly admin: SupabaseClient) {}

  async listProjects(query: ProjectListQuery): Promise<Paginated<ProjectListItem>> {
    // Authorization boundary: `this.admin` is the service-role client, whose
    // Postgres role has BYPASSRLS — RLS does not constrain this execution
    // context, SECURITY INVOKER notwithstanding. What restricts this read:
    // the function body filters `status = 'open'` at the data level, it
    // returns only public card fields, and the service-role key never leaves
    // this process (see docs/SECURITY.md).
    const { data, error } = await this.admin.rpc('search_projects', {
      p_query: query.q ?? null,
      p_category_slug: query.category ?? null,
      p_skill_slug: query.skill ?? null,
      p_min_budget_cents: query.min_budget ?? null,
      p_max_budget_cents: query.max_budget ?? null,
      p_sort: query.sort,
      p_page: query.page,
      p_page_size: query.page_size
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    let total = rows[0] !== undefined ? Number(rows[0].o_total_count) : 0;
    if (rows.length === 0 && query.page > 1) {
      // The count window only materializes on returned rows, so a page beyond
      // the last result would lose the exact total. Recover it with one
      // count-only call (first row of the first page).
      const countResult = await this.admin.rpc('search_projects', {
        p_query: query.q ?? null,
        p_category_slug: query.category ?? null,
        p_skill_slug: query.skill ?? null,
        p_min_budget_cents: query.min_budget ?? null,
        p_max_budget_cents: query.max_budget ?? null,
        p_sort: query.sort,
        p_page: 1,
        p_page_size: 1
      });
      if (countResult.error) {
        throw mapProjectRpcError(countResult.error);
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

  async getProjectBySlug(slug: string): Promise<ProjectDetailResult | null> {
    return this.fetchProject('slug', slug);
  }

  async getProjectById(id: string): Promise<ProjectDetailResult | null> {
    return this.fetchProject('id', id);
  }

  async getOwnProject(
    clientId: string,
    projectId: string
  ): Promise<ProjectDetailResult | null> {
    const result = await this.fetchProject('id', projectId);
    if (!result || result.project.client_id !== clientId) {
      return null;
    }
    return result;
  }

  private async fetchProject(column: 'id' | 'slug', value: string): Promise<ProjectDetailResult | null> {
    const { data, error } = await this.admin
      .from('projects')
      .select(
        `${PROJECT_FULL_COLUMNS.trim()}, categories ( id, name, slug ), project_skills ( skills ( id, name ) )`
      )
      .eq(column, value)
      .maybeSingle();
    if (error) {
      throw mapProjectRpcError(error);
    }
    if (!data) {
      return null;
    }
    const row = data as unknown as Record<string, unknown>;
    const skills = ((row.project_skills ?? []) as { skills: { id: string; name: string } | null }[])
      .map((entry) => entry.skills)
      .filter((skill): skill is { id: string; name: string } => Boolean(skill));
    return {
      project: row as unknown as ProjectRecord,
      category: (row.categories as ProjectDetailResult['category']) ?? null,
      skills
    };
  }

  async listOwnProjects(clientId: string, page: number, pageSize: number): Promise<Paginated<ProjectRecord>> {
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('projects')
      .select(PROJECT_FULL_COLUMNS.trim(), { count: 'exact' })
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapProjectRpcError(error);
    }
    return { items: (data ?? []) as unknown as ProjectRecord[], total: count ?? 0, page, page_size: pageSize };
  }

  async createProject(clientId: string, input: CreateProjectInput): Promise<ProjectCreateResult> {
    const { data, error } = await this.admin.rpc('create_project', {
      p_owner: clientId,
      p_payload: {
        title: input.title,
        description: input.description,
        category_id: input.category_id ?? null,
        skill_ids: input.skill_ids ?? null,
        budget_min_cents: input.budget_min_cents ?? null,
        budget_max_cents: input.budget_max_cents ?? null,
        deadline: input.deadline ?? null,
        status: input.status
      }
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const result = data as { id: string; slug: string; status: ProjectStatus };
    return { id: result.id, slug: result.slug, status: result.status };
  }

  async updateProject(
    clientId: string,
    projectId: string,
    input: UpdateProjectInput
  ): Promise<ProjectRecord> {
    const { expected_updated_at: expected, skill_ids: skillIds, ...fields } = input;
    const { error } = await this.admin.rpc('update_project', {
      p_owner: clientId,
      p_project_id: projectId,
      p_fields: Object.keys(fields).length > 0 ? fields : null,
      p_skill_ids: skillIds ?? null,
      p_expected_updated_at: expected ?? null
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const refreshed = await this.getProjectById(projectId);
    if (!refreshed) {
      throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    }
    return refreshed.project;
  }

  async setProjectStatus(
    clientId: string,
    projectId: string,
    input: ProjectStatusInput
  ): Promise<ProjectRecord> {
    const { error } = await this.admin.rpc('set_project_status', {
      p_owner: clientId,
      p_project_id: projectId,
      p_new: input.status,
      p_expected_updated_at: input.expected_updated_at ?? null
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const refreshed = await this.getProjectById(projectId);
    if (!refreshed) {
      throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    }
    return refreshed.project;
  }

  async listProposals(projectId: string): Promise<ProposalListItem[]> {
    const { data, error } = await this.admin
      .from('proposals')
      .select(
        `id, project_id, freelancer_id, cover_letter, bid_cents, delivery_days, status, created_at, updated_at,
         freelancer:profiles!proposals_freelancer_id_fkey ( id, full_name, avatar_url, headline, country, is_verified )`
      )
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });
    if (error) {
      throw mapProjectRpcError(error);
    }
    return (data ?? []) as unknown as ProposalListItem[];
  }

  async getProposalById(proposalId: string): Promise<ProposalRecord | null> {
    const { data, error } = await this.admin
      .from('proposals')
      .select(PROPOSAL_COLUMNS.trim())
      .eq('id', proposalId)
      .maybeSingle();
    if (error) {
      throw mapProjectRpcError(error);
    }
    return (data as unknown as ProposalRecord) ?? null;
  }

  async getOwnProposalForProject(freelancerId: string, projectId: string): Promise<ProposalRecord | null> {
    const { data, error } = await this.admin
      .from('proposals')
      .select(PROPOSAL_COLUMNS.trim())
      .eq('project_id', projectId)
      .eq('freelancer_id', freelancerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      throw mapProjectRpcError(error);
    }
    return (data as unknown as ProposalRecord) ?? null;
  }

  async submitProposal(
    freelancerId: string,
    projectId: string,
    input: SubmitProposalInput
  ): Promise<ProposalCreateResult> {
    const { data, error } = await this.admin.rpc('submit_proposal', {
      p_freelancer: freelancerId,
      p_project_id: projectId,
      p_cover_letter: input.cover_letter,
      p_bid_cents: input.bid_cents,
      p_delivery_days: input.delivery_days
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const result = data as { id: string; status: ProposalStatus };
    return { id: result.id, status: result.status };
  }

  async listOwnProposals(freelancerId: string): Promise<OwnProposalListItem[]> {
    const { data, error } = await this.admin
      .from('proposals')
      .select(
        `id, project_id, freelancer_id, cover_letter, bid_cents, delivery_days, status, created_at, updated_at,
         project:projects ( id, slug, title, status )`
      )
      .eq('freelancer_id', freelancerId)
      .order('created_at', { ascending: false });
    if (error) {
      throw mapProjectRpcError(error);
    }
    return (data ?? []) as unknown as OwnProposalListItem[];
  }

  async withdrawProposal(freelancerId: string, proposalId: string): Promise<void> {
    const { error } = await this.admin.rpc('withdraw_proposal', {
      p_freelancer: freelancerId,
      p_proposal_id: proposalId
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
  }

  async acceptProposal(
    clientId: string,
    proposalId: string,
    expectedUpdatedAt?: string
  ): Promise<ProposalActionResult> {
    const { data, error } = await this.admin.rpc('accept_proposal', {
      p_client: clientId,
      p_proposal_id: proposalId,
      p_expected_updated_at: expectedUpdatedAt ?? null
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
    const result = data as ProposalActionResult;
    return {
      project_id: result.project_id,
      proposal_id: result.proposal_id,
      freelancer_id: result.freelancer_id,
      bid_cents: result.bid_cents,
      delivery_days: result.delivery_days,
      status: result.status
    };
  }

  async rejectProposal(clientId: string, proposalId: string): Promise<void> {
    const { error } = await this.admin.rpc('reject_proposal', {
      p_client: clientId,
      p_proposal_id: proposalId
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
  }

  async saveFreelancer(userId: string, freelancerId: string): Promise<void> {
    const { error } = await this.admin.rpc('save_freelancer', {
      p_user_id: userId,
      p_freelancer_id: freelancerId
    });
    if (error) {
      throw mapProjectRpcError(error);
    }
  }

  async unsaveFreelancer(userId: string, freelancerId: string): Promise<void> {
    const { error } = await this.admin
      .from('saved_freelancers')
      .delete()
      .eq('user_id', userId)
      .eq('freelancer_id', freelancerId);
    if (error) {
      throw mapProjectRpcError(error);
    }
  }

  async listSavedFreelancers(userId: string, page: number, pageSize: number): Promise<Paginated<SavedFreelancerItem>> {
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('saved_freelancers')
      .select(
        `created_at, freelancer:profiles!saved_freelancers_freelancer_id_fkey ( id, full_name, headline, avatar_url, country, hourly_rate_cents, is_verified, status )`,
        { count: 'exact' }
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapProjectRpcError(error);
    }
    const rows = (data ?? []) as unknown as Array<{ freelancer: Record<string, unknown> | null }>;
    const items = rows
      .map((row) => row.freelancer)
      .filter((freelancer): freelancer is Record<string, unknown> => Boolean(freelancer))
      .filter((freelancer) => freelancer.status === 'active')
      .map((freelancer) => ({
        id: freelancer.id as string,
        full_name: (freelancer.full_name as string | null) ?? null,
        headline: (freelancer.headline as string | null) ?? null,
        avatar_url: (freelancer.avatar_url as string | null) ?? null,
        country: (freelancer.country as string | null) ?? null,
        hourly_rate_cents: (freelancer.hourly_rate_cents as number | null) ?? null,
        is_verified: (freelancer.is_verified as boolean) ?? false
      }));
    return { items, total: count ?? 0, page, page_size: pageSize };
  }
}

function mapSearchRow(row: Record<string, unknown>): ProjectListItem {
  return {
    id: row.o_id as string,
    slug: row.o_slug as string,
    title: row.o_title as string,
    description: row.o_description as string,
    budget_min_cents: (row.o_budget_min_cents as number | null) ?? null,
    budget_max_cents: (row.o_budget_max_cents as number | null) ?? null,
    deadline: (row.o_deadline as string | null) ?? null,
    created_at: row.o_created_at as string,
    client: {
      id: row.o_client_id as string,
      full_name: (row.o_client_name as string | null) ?? null,
      is_verified: (row.o_client_verified as boolean) ?? false
    },
    skills: Array.isArray(row.o_skill_names) ? (row.o_skill_names as { id: string; name: string }[]) : []
  };
}
