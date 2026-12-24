import { has, t } from './i18n.ts';

const maxMessage = 200;

export class ApiError extends Error {
  status: number;
  failures: unknown[];
  code?: string;
  args?: Record<string, string>;

  constructor(status: number, message: string, failures: unknown[] = [], code?: string, args?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.failures = failures;
    this.code = code;
    this.args = args;
  }
}

let unauthorized = () => {};
type Failure = (method: string, path: string, status: number, message: string) => void;

let failed: Failure = () => {};

export function onUnauthorized(fn: () => void) {
  unauthorized = fn;
}

export function onFailure(fn: Failure) {
  failed = fn;
}

export function messageOf(e: unknown): string {
  const key = e instanceof ApiError && `error.${e.code}`;
  if (key && has(key)) return t(key, e.args);
  return e instanceof Error ? e.message : String(e);
}

function appErrors(list: unknown[]): string {
  return list
    .map((e) => {
      const { errorMessage: m, propertyName: field } = (e ?? {}) as { errorMessage?: unknown; propertyName?: unknown };
      if (typeof m !== 'string' || !m) return '';
      return typeof field === 'string' && field ? `${field}: ${m}` : m;
    })
    .filter(Boolean)
    .join('; ')
    .slice(0, maxMessage);
}

export function errorMessage(status: number, statusText: string, contentType: string | null, body: string): string {
  const fallback = `HTTP ${status} ${statusText}`.trim();
  if (contentType?.includes('json')) {
    try {
      const json = JSON.parse(body);
      if (Array.isArray(json)) return appErrors(json) || fallback;
      const err = json?.error ?? json?.message;
      return typeof err === 'string' && err ? err : fallback;
    } catch {
      return fallback;
    }
  }
  const text = body.trim();
  if (contentType?.startsWith('text/plain') && text) return text.slice(0, maxMessage);
  return fallback;
}

export function failuresOf(contentType: string | null, body: string): unknown[] {
  if (!contentType?.includes('json')) return [];
  try {
    const json = JSON.parse(body);
    return Array.isArray(json) ? json : [];
  } catch {
    return [];
  }
}

function codeOf(contentType: string | null, body: string): { code?: string; args?: Record<string, string> } {
  if (!contentType?.includes('json')) return {};
  try {
    const { code, args } = JSON.parse(body) ?? {};
    return typeof code === 'string' ? { code, args } : {};
  } catch {
    return {};
  }
}

export async function request<T = void>(method: string, path: string, body?: unknown, signal?: AbortSignal, risky = false): Promise<T> {
  const headers: Record<string, string> = { 'X-Arrhub': '1' };
  if (risky) headers['X-Arrhub-Confirm'] = 'risky';
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined || form ? body : JSON.stringify(body), credentials: 'same-origin', signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    failed(method, path, 0, messageOf(e));
    throw new ApiError(0, t('api.offline', { reason: messageOf(e) }));
  }
  const type = res.headers.get('Content-Type');
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && !path.startsWith('/api/i/')) unauthorized();
    const body = await res.text();
    const { code, args } = codeOf(type, body);
    const message = errorMessage(res.status, res.statusText, type, body);
    failed(method, path, res.status, message);
    throw new ApiError(res.status, message, failuresOf(type, body), code, args);
  }
  if (res.status === 204) return undefined as T;
  if (type?.startsWith('text/html')) throw new ApiError(res.status, t('api.html'));
  return (type?.includes('json') ? res.json() : res.text()) as Promise<T>;
}
