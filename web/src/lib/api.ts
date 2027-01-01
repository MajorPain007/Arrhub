import { has, t } from './i18n.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  args?: Record<string, string>;

  constructor(status: number, message: string, code?: string, args?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.args = args;
  }
}

let unauthorized = () => {};

export function onUnauthorized(fn: () => void) {
  unauthorized = fn;
}

export type Problem = { error: string; code?: string; args?: Record<string, string> };

export function explain({ error, code, args }: Problem): string {
  const key = `error.${code}`;
  return has(key) ? t(key, args) : error;
}

export function messageOf(e: unknown): string {
  if (e instanceof ApiError) return explain({ error: e.message, code: e.code, args: e.args });
  return e instanceof Error ? e.message : String(e);
}

export async function request<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Arrhub': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: JSON.stringify(body), credentials: 'same-origin' });
  } catch (e) {
    throw new ApiError(0, t('api.offline', { reason: messageOf(e) }));
  }
  if (res.status === 204) return undefined as T;
  const json = res.headers.get('Content-Type')?.includes('json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) unauthorized();
    throw new ApiError(res.status, json?.error || `HTTP ${res.status} ${res.statusText}`.trim(), json?.code, json?.args);
  }
  if (json === null) throw new ApiError(res.status, t('api.html'));
  return json as T;
}
