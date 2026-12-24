import { addUrls, lookupResults, type Result } from './add.ts';
import type { Instance } from './instances.ts';
import type { ArrType } from './wanted.ts';

export type Choice = { instance: Instance; result: Result };
export type Found = Result & { type: ArrType; choices: Choice[] };
export type Search = { found: Found[]; failed: { name: string; reason: unknown }[] };

const foundLimit = 20;

export const searchedInstances = (instances: Instance[]): Instance[] => instances.filter((i) => i.type === 'sonarr' || i.type === 'radarr');

export function isAnime(raw: Record<string, unknown>): boolean {
  const genres = Array.isArray(raw.genres) ? raw.genres.map((g) => String(g).toLowerCase()) : [];
  return genres.includes('anime') || (genres.includes('animation') && (raw.originalLanguage as { name?: string } | undefined)?.name === 'Japanese');
}

const forAnime = (i: Instance): boolean => /anime/i.test(`${i.id} ${i.name}`);

export function suggested(f: Found): Choice {
  const anime = isAnime(f.raw);
  return f.choices.find((c) => forAnime(c.instance) === anime) ?? f.choices[0];
}

export const inLibrary = (f: Found): Choice | undefined => f.choices.find((c) => c.result.id > 0);

export function mergeFound(term: string, answers: { instance: Instance; raw: Record<string, unknown>[] }[]): Found[] {
  const wanted = term.trim().toLowerCase();
  const byKey = new Map<string, Found>();
  const rank = new Map<string, number>();
  for (const { instance, raw } of answers) {
    const type = instance.type as ArrType;
    lookupResults(type, raw, instance.id).forEach((result, n) => {
      const key = `${type}/${result.key}`;
      const known = byKey.get(key);
      if (known) known.choices.push({ instance, result });
      else byKey.set(key, { ...result, key, type, choices: [{ instance, result }] });
      const place = result.title.toLowerCase() === wanted ? n - raw.length : n;
      rank.set(key, Math.min(rank.get(key) ?? place, place));
    });
  }
  return [...byKey.values()].sort((a, b) => rank.get(a.key)! - rank.get(b.key)!).slice(0, foundLimit);
}

export async function searchMedia(instances: Instance[], term: string, get: (url: string) => Promise<Record<string, unknown>[]>): Promise<Search> {
  const targets = searchedInstances(instances);
  const settled = await Promise.allSettled(targets.map((i) => get(addUrls(i.type as ArrType, i.id).lookup + encodeURIComponent(term.trim()))));
  const answers = settled.flatMap((s, n) => (s.status === 'fulfilled' ? [{ instance: targets[n], raw: s.value }] : []));
  const failed = settled.flatMap((s, n) => (s.status === 'rejected' ? [{ name: targets[n].name, reason: s.reason }] : []));
  return { found: mergeFound(term, answers), failed };
}
