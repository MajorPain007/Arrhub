import { request, ApiError, messageOf } from './api.ts';
import { profileScores, releaseRows, releasesUrl, type ReleaseRecord, type ReleaseTarget } from './releases.ts';
import { addSearch, canStart, failSearch, finishSearch, pillText, removeSearch, searchError, type SearchEntry } from './searches.ts';
import { toast } from './toast.svelte.ts';
import type { ArrType } from './wanted.ts';
import { t } from './i18n.ts';

export const searches = $state<{ list: SearchEntry[]; shown: number | null }>({ list: [], shown: null });

const stops = new Map<number, AbortController>();
let next = 1;

const same = (a: ReleaseTarget, b: ReleaseTarget) => JSON.stringify(a) === JSON.stringify(b);

export function openSearch(id: number) {
  searches.shown = id;
}

export function minimizeSearch() {
  searches.shown = null;
}

export function closeSearch(id: number) {
  stops.get(id)?.abort();
  stops.delete(id);
  searches.list = removeSearch(searches.list, id);
  if (searches.shown === id) searches.shown = null;
}

export function closeSearches() {
  for (const s of searches.list) closeSearch(s.id);
}

async function run(id: number, instance: string, target: ReleaseTarget, stop: AbortController) {
  const started = Date.now();
  try {
    const [raw, scores] = await Promise.all([
      request<ReleaseRecord[]>('GET', releasesUrl(instance, target), undefined, stop.signal),
      profileScores((url) => request('GET', url, undefined, stop.signal), instance, target).catch(() => undefined),
    ]);
    const rows = releaseRows(raw, scores);
    if (stop.signal.aborted) return;
    searches.list = finishSearch(searches.list, id, rows);
    const entry = searches.list.find((s) => s.id === id);
    if (entry && searches.shown !== id) toast(pillText(entry), true, { label: t('search.open'), run: () => openSearch(id) });
  } catch (e) {
    if (stop.signal.aborted) return;
    searches.list = failSearch(searches.list, id, searchError(e instanceof ApiError ? e : { message: messageOf(e) }, Date.now() - started));
    const entry = searches.list.find((s) => s.id === id);
    if (entry && searches.shown !== id) toast(pillText(entry), false, { label: t('search.open'), run: () => openSearch(id) });
  } finally {
    stops.delete(id);
  }
}

export function startSearch(instance: string, type: ArrType, target: ReleaseTarget, title: string) {
  const old = searches.list.find((s) => s.instance === instance && same(s.target, target));
  if (old?.state === 'running') return openSearch(old.id);
  if (old) closeSearch(old.id);
  if (!canStart(searches.list)) return toast(t('search.tooMany'));
  const id = next++;
  const stop = new AbortController();
  stops.set(id, stop);
  searches.list = addSearch(searches.list, { id, instance, type, target, title, state: 'running', rows: [], error: '' });
  searches.shown = id;
  void run(id, instance, target, stop);
}
