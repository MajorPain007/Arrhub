export const sections = ['recent', 'coming', 'needs', 'stats', 'apps'] as const;

export type Layout = { order: string[]; hidden: string[] };

export const defaultLayout = (): Layout => ({ order: [...sections], hidden: [] });

const known = (id: unknown): id is string => typeof id === 'string' && (sections as readonly string[]).includes(id);

const clean = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.filter(known))] : []);

export function normalize(raw: unknown): Layout {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const order = clean(r.order);
  return { order: [...order, ...sections.filter((s) => !order.includes(s))], hidden: clean(r.hidden) };
}

const copy = (l: Layout): Layout => ({ order: [...l.order], hidden: [...l.hidden] });

export function moveBy(l: Layout, id: string, delta: -1 | 1): Layout {
  const from = l.order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= l.order.length) return copy(l);
  const order = [...l.order];
  [order[from], order[to]] = [order[to], order[from]];
  return { ...l, order };
}

export function moveByKey(l: Layout, id: string, key: string): Layout | null {
  return key === 'ArrowUp' ? moveBy(l, id, -1) : key === 'ArrowDown' ? moveBy(l, id, 1) : null;
}

export function toggle(l: Layout, id: string): Layout {
  if (!l.order.includes(id)) return copy(l);
  return { ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((h) => h !== id) : [...l.hidden, id] };
}

export const visible = (l: Layout): string[] => l.order.filter((s) => !l.hidden.includes(s));

export function same(a: Layout, b: Layout): boolean {
  return a.order.join() === b.order.join() && [...a.hidden].sort().join() === [...b.hidden].sort().join();
}

export function moveTo(l: Layout, id: string, index: number): Layout {
  const from = l.order.indexOf(id);
  if (from < 0) return copy(l);
  const order = l.order.filter((s) => s !== id);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
  return { ...l, order };
}

export async function resolveLayout(load: () => Promise<unknown>): Promise<{ layout: Layout; failed: boolean }> {
  try {
    return { layout: normalize(await load()), failed: false };
  } catch {
    return { layout: defaultLayout(), failed: true };
  }
}

export const canCustomize = (state: { failed: boolean }): boolean => !state.failed;
