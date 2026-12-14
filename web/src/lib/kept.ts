export const keptLimit = 20;

export async function keptThenFresh<T>(store: Map<string, T>, key: string, fetch: () => Promise<T>, show: (v: T) => void): Promise<void> {
  if (store.has(key)) show(store.get(key) as T);
  const fresh = await fetch();
  store.delete(key);
  store.set(key, fresh);
  if (store.size > keptLimit) store.delete(store.keys().next().value as string);
  show(fresh);
}
