'use client';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const ACCESS_KEY = 'fm.access_token';
const REFRESH_KEY = 'fm.refresh_token';

export interface SessionTokens {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.localStorage.getItem(ACCESS_KEY);
}

export function storeSession(session: SessionTokens): void {
  window.localStorage.setItem(ACCESS_KEY, session.access_token);
  window.localStorage.setItem(REFRESH_KEY, session.refresh_token);
}

export function clearSession(): void {
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string;
}

async function rawFetch(path: string, options: ApiOptions) {
  const token = options.accessToken ?? getAccessToken();
  return fetch(`${API_URL}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let res = await rawFetch(path, options);

  if (res.status === 401 && getAccessToken() && !path.startsWith('/auth/')) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      res = await rawFetch(path, options);
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => null)) as
    | { error?: { code?: string; message?: string } }
    | null;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.code ?? 'REQUEST_FAILED',
      data?.error?.message ?? 'Something went wrong. Please try again.'
    );
  }
  return data as T;
}

export async function tryRefreshSession(): Promise<boolean> {
  const refreshToken =
    typeof window === 'undefined' ? null : window.localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) {
    return false;
  }
  const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken })
  });
  if (!res.ok) {
    clearSession();
    return false;
  }
  const data = (await res.json()) as { session: SessionTokens };
  storeSession(data.session);
  return true;
}
