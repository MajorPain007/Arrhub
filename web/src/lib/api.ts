const maxMessage = 200;

export class ApiError extends Error {
  status: number;
  failures: unknown[];

  constructor(status: number, message: string, failures: unknown[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.failures = failures;
  }
}

let unauthorized = () => {};

export function onUnauthorized(fn: () => void) {
  unauthorized = fn;
}

export function messageOf(e: unknown): string {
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

export async function request<T = void>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { 'X-Arrhub': '1' };
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined || form ? body : JSON.stringify(body), credentials: 'same-origin', signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, `arrhub is not reachable: ${messageOf(e)}`);
  }
  const type = res.headers.get('Content-Type');
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && !path.startsWith('/api/i/')) unauthorized();
    const body = await res.text();
    throw new ApiError(res.status, errorMessage(res.status, res.statusText, type, body), failuresOf(type, body));
  }
  if (res.status === 204) return undefined as T;
  return (type?.includes('json') ? res.json() : res.text()) as Promise<T>;
}
