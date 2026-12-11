import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../lib/errors';

export interface SessionTokens {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
}

export interface AuthResult {
  user: { id: string; email?: string };
  session?: SessionTokens;
  email_confirmed: boolean;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  role: 'client' | 'freelancer';
}

export interface AuthApi {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: { email: string; password: string }): Promise<AuthResult>;
  refreshSession(refreshToken: string): Promise<SessionTokens>;
  sendPasswordReset(email: string): Promise<void>;
  verifyResetToken(token: string): Promise<{ id: string; email?: string }>;
  updatePassword(userId: string, newPassword: string): Promise<void>;
  signOut(accessToken: string): Promise<void>;
}

function toSession(session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
} | null): SessionTokens | undefined {
  if (!session) {
    return undefined;
  }
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at
  };
}

export class SupabaseAuthApi implements AuthApi {
  constructor(
    private readonly anonClient: SupabaseClient,
    private readonly adminClient: SupabaseClient
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const { data, error } = await this.anonClient.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { full_name: input.fullName, role: input.role } }
    });

    if (error) {
      if (error.status === 422 || /already registered/i.test(error.message)) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
      }
      throw new ApiError(400, 'SIGNUP_FAILED', error.message);
    }

    if (!data.user) {
      throw new ApiError(500, 'SIGNUP_FAILED', 'Registration failed');
    }

    return {
      user: { id: data.user.id, email: data.user.email ?? input.email },
      session: toSession(data.session),
      email_confirmed: Boolean(data.session)
    };
  }

  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const { data, error } = await this.anonClient.auth.signInWithPassword({
      email: input.email,
      password: input.password
    });

    if (error || !data.user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    return {
      user: { id: data.user.id, email: data.user.email ?? input.email },
      session: toSession(data.session),
      email_confirmed: Boolean(data.session)
    };
  }

  async refreshSession(refreshToken: string): Promise<SessionTokens> {
    const { data, error } = await this.anonClient.auth.refreshSession({
      refresh_token: refreshToken
    });

    if (error || !data.session) {
      throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Session could not be refreshed');
    }

    return toSession(data.session) as SessionTokens;
  }

  async sendPasswordReset(email: string): Promise<void> {
    // Intentionally swallows errors so the endpoint cannot be used to
    // enumerate registered email addresses.
    await this.anonClient.auth.resetPasswordForEmail(email).catch(() => undefined);
  }

  async verifyResetToken(token: string): Promise<{ id: string; email?: string }> {
    const { data, error } = await this.anonClient.auth.getUser(token);
    if (error || !data.user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Reset token is invalid or expired');
    }
    return { id: data.user.id, email: data.user.email ?? undefined };
  }

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    const { error } = await this.adminClient.auth.admin.updateUserById(userId, {
      password: newPassword
    });
    if (error) {
      throw new ApiError(400, 'PASSWORD_UPDATE_FAILED', error.message);
    }
  }

  async signOut(accessToken: string): Promise<void> {
    await this.adminClient.auth.admin.signOut(accessToken).catch(() => undefined);
  }
}
