export function examplesPath(base: string, naming: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(naming)) query.set(key, String(value));
  return `${base}/config/naming/examples?${query}`;
}
