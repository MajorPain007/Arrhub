import { sabCall, type Call } from './activity.ts';
import { t, type Key } from './i18n.ts';
import { listOf, sabDefault, SabLoginNeeded, sabRun, sabWeb, sabWebAction } from './sab.ts';

export type RssFilter = { enabled: boolean; type: string; text: string; cat: string; pp: string; script: string; priority: string };

export type RssFeed = { name: string; uris: string[]; enable: boolean; fetchDuplicates: boolean; cat: string; pp: string; script: string; priority: string; filters: RssFilter[] };

export type RssItem = { url: string; nzbname: string; added: string; rule: string; size: string; title: string; cat: string; age: string; source: string };

const typeKeys: [string, string][] = [['A', 'accept'], ['M', 'requires'], ['R', 'reject'], ['C', 'requiresCat'], ['>', 'atLeast'], ['<', 'atMost'], ['F', 'from'], ['S', 'fromShow'], ['G', 'age']];

export const filterTypes = () => typeKeys.map(([value, key]) => ({ value, name: t(`sab.rss.type.${key}` as Key) }));

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const orDefault = (v: unknown) => str(v) || sabDefault;

export const newFilter = (): RssFilter => ({ enabled: true, type: 'A', text: '', cat: sabDefault, pp: '', script: sabDefault, priority: '-100' });

export const filterKey = (f: RssFilter): string => JSON.stringify([f.enabled, f.type, f.text, f.cat, f.pp, f.script, f.priority]);

export function feedsOf(answer: unknown): RssFeed[] {
  return listOf(answer, 'rss').map((f) => ({
    name: str(f.name),
    uris: Array.isArray(f.uri) ? f.uri.map(str) : [str(f.uri)].filter(Boolean),
    enable: f.enable === 1 || f.enable === '1' || f.enable === true,
    fetchDuplicates: f.fetch_duplicates === 1 || f.fetch_duplicates === '1' || f.fetch_duplicates === true,
    cat: str(f.cat),
    pp: str(f.pp),
    script: str(f.script),
    priority: str(f.priority ?? '-100'),
    filters: Object.keys(f)
      .filter((k) => /^filter\d+$/.test(k) && Array.isArray(f[k]))
      .sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)))
      .map((k) => {
        const [cat, pp, script, type, text, priority, enabled] = (f[k] as unknown[]).map(str);
        return { enabled: enabled === '1', type, text, cat: orDefault(cat), pp, script: orDefault(script), priority: priority || '-100' };
      }),
  }));
}

export const feedCall = (instance: string, name: string, fields: [string, string][]): Call => sabCall(instance, [['mode', 'set_config'], ['section', 'rss'], ['keyword', name], ...fields]);

export const feedEditFields = (uri: string, fetchDuplicates: boolean): [string, string][] => [
  ...(uri.trim() ? [['uri', uri.trim()] as [string, string]] : []),
  ['fetch_duplicates', fetchDuplicates ? '1' : '0'],
];

export const feedDefaults = (f: Pick<RssFeed, 'cat' | 'pp' | 'script' | 'priority'>): [string, string][] => [['cat', f.cat], ['pp', f.pp], ['script', f.script], ['priority', f.priority]];

export function filterCall(instance: string, feed: RssFeed, index: number, f: RssFilter, newIndex?: number): Call {
  return feedCall(instance, feed.name, [
    ['filter_action', index >= feed.filters.length ? 'add' : 'update'], ['index', String(index)], ['filter_type', f.type], ['filter_text', f.text.trim()],
    ['cat', f.cat], ['pp', f.pp], ['script', f.script], ['priority', f.priority], ['enabled', f.enabled ? '1' : '0'],
    ...(newIndex === undefined ? [] : [['new_index', String(newIndex)] as [string, string]]),
  ]);
}

export function moveOf(order: unknown, index: number): number | undefined {
  const n = order === null || order === undefined || String(order).trim() === '' ? NaN : Number(order);
  return Number.isInteger(n) && n >= 0 && n !== index ? n : undefined;
}

export const deleteFilterCall = (instance: string, feed: string, index: number): Call => feedCall(instance, feed, [['filter_action', 'delete'], ['index', String(index)]]);

export const rssNowCall = (instance: string): Call => sabCall(instance, [['mode', 'rss_now']]);

async function webOrApi(instance: string, path: string, params: [string, string][], fallback: Call): Promise<void> {
  try {
    await sabWebAction(instance, path, params);
  } catch (e) {
    if (!(e instanceof SabLoginNeeded)) throw e;
    await sabRun(fallback);
  }
}

export const addFeed = (instance: string, name: string, uri: string, enable: boolean): Promise<void> =>
  webOrApi(instance, 'config/rss/add_rss_feed', [['feed_new_name', name], ['uri', uri], ['enable', enable ? '1' : '0']], feedCall(instance, name, [['uri', uri], ['enable', enable ? '1' : '0']]));

export const deleteFeed = (instance: string, name: string): Promise<void> =>
  webOrApi(instance, 'config/rss/del_rss_feed', [['feed', name]], sabCall(instance, [['mode', 'del_config'], ['section', 'rss'], ['keyword', name]]));

export async function readFeed(instance: string, feed: string): Promise<void> {
  const errors = (await sabWebAction(instance, 'config/rss/test_rss_feed', [['feed', feed]])).trim();
  if (errors) throw new Error(errors);
}

export const forceDownload = (instance: string, feed: string) => sabWebAction(instance, 'config/rss/download_rss_feed', [['feed', feed]]);

export const clearDownloaded = (instance: string, feed: string) => sabWebAction(instance, 'config/rss/clean_rss_jobs', [['feed', feed]]);

export const downloadItem = (instance: string, feed: string, item: Pick<RssItem, 'url' | 'nzbname'>) =>
  sabWebAction(instance, 'config/rss/download', [['feed', feed], ['url', item.url], ['nzbname', item.nzbname]]);

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", raquo: '»', nbsp: ' ' };

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(Number(e[1].toLowerCase() === 'x' ? `0${e.slice(1)}` : e.slice(1))) : (entities[e.toLowerCase()] ?? m));

const text = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const input = (row: string, name: string) => decode(new RegExp(`name="${name}"[^>]*?value="([^"]*)"`).exec(row)?.[1] ?? '');

function itemsOf(html: string, tab: string, done: boolean): RssItem[] {
  const start = html.indexOf(`id="${tab}"`);
  if (start < 0) return [];
  const end = html.indexOf('id="rss-tab-', start + tab.length);
  const pane = html.slice(start, end < 0 ? undefined : end);
  return pane.split('<tr class="infoTableSeperator">').slice(1).map((row) => {
    const cells = [...row.split('</tr>')[0].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/g)];
    const [first, rule, size, title, cat, age, source] = cells;
    return {
      url: done ? '' : input(row, 'url'),
      nzbname: done ? '' : input(row, 'nzbname'),
      added: done ? text(first?.[2] ?? '') : '',
      rule: text(rule?.[2] ?? ''),
      size: text(size?.[2] ?? ''),
      title: text(title?.[2] ?? ''),
      cat: text(cat?.[2] ?? ''),
      age: text(age?.[2] ?? ''),
      source: decode(/title="([^"]*)"/.exec(source?.[1] ?? '')?.[1] ?? ''),
    };
  });
}

export function resultsOf(html: string): { error: string; matched: RssItem[]; unmatched: RssItem[]; downloaded: RssItem[] } {
  const error = /glyphicon-exclamation-sign"><\/span>([^<]*)</.exec(html)?.[1] ?? '';
  return { error: text(error), matched: itemsOf(html, 'rss-tab-matched', false), unmatched: itemsOf(html, 'rss-tab-not-matched', false), downloaded: itemsOf(html, 'rss-tab-done', true) };
}

export const nextScanOf = (html: string): string => {
  const label = /id="rss_rate"[\s\S]*?<span class="config narrow">([^<]*)<\/span>/.exec(html)?.[1] ?? '';
  return /^[^:]*:\s*(.+)$/.exec(text(label))?.[1] ?? '';
};

export const resultsPage = async (instance: string, feed: string) => resultsOf(await sabWeb(instance, 'config/rss', [['feed', feed]]));
