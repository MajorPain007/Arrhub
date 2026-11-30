export async function keptThenFresh<T>(store: Map<string, T>, key: string, fetch: () => Promise<T>, show: (v: T) => void): Promise<void> {
  if (store.has(key)) show(store.get(key) as T);
  const fresh = await fetch();
  store.set(key, fresh);
  show(fresh);
}
