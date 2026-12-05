export function known(allowed: string[], raw: string | null, fallback: string[]): string[] {
  try {
    const list = JSON.parse(raw ?? 'null');
    if (Array.isArray(list)) return [...new Set(list)].filter((k): k is string => allowed.includes(k));
  } catch {}
  return fallback;
}

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
