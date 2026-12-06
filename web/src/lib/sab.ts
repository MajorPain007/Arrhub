import { sabCall, type Call } from './activity.ts';

export const nzbMaxBytes = 10 * 1024 * 1024;

export type NzbOptions = { name: string; category: string; priority: string };

export function nzbFileProblem(file: { name: string; size: number }): string {
  return file.size > nzbMaxBytes ? `${file.name} is larger than 10 MB and cannot be added through arrhub. Add it in SABnzbd itself.` : '';
}

function nzbParams(o: NzbOptions): [string, string][] {
  const out: [string, string][] = [];
  if (o.name) out.push(['nzbname', o.name]);
  if (o.category) out.push(['cat', o.category]);
  if (o.priority) out.push(['priority', o.priority]);
  return out;
}

export function addUrlCall(instance: string, url: string, o: NzbOptions): Call {
  return sabCall(instance, [['mode', 'addurl'], ['name', url.trim()], ...nzbParams(o)]);
}

export function addFileCall(instance: string, file: Blob, filename: string, o: NzbOptions): Call {
  const body = new FormData();
  body.append('name', file, filename);
  return { ...sabCall(instance, [['mode', 'addfile'], ...nzbParams(o)]), method: 'POST', body };
}

export function addedProblem(answer: unknown): string {
  const a = answer as { status?: unknown; error?: unknown } | null | undefined;
  if (a && typeof a === 'object' && a.status === true) return '';
  return a && typeof a === 'object' && typeof a.error === 'string' && a.error ? a.error : 'SABnzbd did not accept the NZB';
}

const opts = (...pairs: [string, string][]) => pairs.map(([value, name]) => ({ value, name }));

export const nzbPriorities = opts(['-100', 'Default'], ['-2', 'Paused'], ['-1', 'Low'], ['0', 'Normal'], ['1', 'High'], ['2', 'Force']);
