import { onFailure } from './api.ts';
import { read, write } from './pick.ts';
import { poll } from './poll.ts';

export type Kind = 'guard' | 'error' | 'rejection' | 'request' | 'crash';
export type Report = { kind: Kind; page: string; message: string; stack: string };
export type Entry = Report & { version: string; browser: string; count: number; first: string; last: string };
export type Beat = { page: string; time: number; visible: boolean; clean: boolean; memory?: { used: number; limit: number } };

export const clientLogPath = '/api/diagnostics/clientlog';
export const limits = { page: 300, message: 2000, stack: 8000 };
export const staleAfter = 90_000;
const perMinute = 10;
const beatEvery = 30_000;
const beatsKey = 'arrhub.beats';
const tabKey = 'arrhub.tab';
const megabyte = 1024 * 1024;

export function reportOf(kind: Kind, e: unknown, page: string): Report {
  let message: string;
  let stack = '';
  if (e instanceof Error) {
    message = e.message || e.name;
    stack = e.stack ?? '';
  } else if (typeof e === 'string') {
    message = e;
  } else {
    message = (e !== null && typeof e === 'object' && JSON.stringify(e)) || String(e);
  }
  return { kind, page: page.slice(0, limits.page), message: message.slice(0, limits.message), stack: stack.slice(0, limits.stack) };
}

export function reportGate() {
  let minute = -1;
  const seen = new Set<string>();
  return (r: Report, now: number): boolean => {
    const m = Math.floor(now / 60_000);
    if (m !== minute) {
      minute = m;
      seen.clear();
    }
    const key = [r.kind, r.page, r.message, r.stack].join('\n');
    if (seen.has(key) || seen.size >= perMinute) return false;
    seen.add(key);
    return true;
  };
}

export function reportable(status: number, path: string): boolean {
  if (path.startsWith(clientLogPath)) return false;
  if (path.startsWith('/api/i/') && (status === 502 || status === 504)) return false;
  return status === 0 || status >= 500;
}

function isBeat(b: unknown): b is Beat {
  const v = b as Beat;
  return typeof v === 'object' && v !== null && typeof v.page === 'string' && typeof v.time === 'number' && typeof v.visible === 'boolean' && typeof v.clean === 'boolean';
}

export function crashed(beats: Record<string, Beat>, own: string, now: number): { crashes: Beat[]; keep: Record<string, Beat> } {
  const crashes: Beat[] = [];
  const keep: Record<string, Beat> = {};
  for (const [id, b] of Object.entries(beats)) {
    if (!isBeat(b) || b.clean) continue;
    if (id !== own && now - b.time <= staleAfter) keep[id] = b;
    else if (b.visible) crashes.push(b);
  }
  return { crashes, keep };
}

export function crashReport(b: Beat): Report {
  const memory = b.memory ? `, memory ${b.memory.used} MB of ${b.memory.limit} MB` : '';
  return { kind: 'crash', page: b.page.slice(0, limits.page), message: 'tab probably crashed or was ended by the browser', stack: `last sign of life ${new Date(b.time).toISOString()}${memory}` };
}

const addresses = /\b[a-z][a-z0-9+.-]*:\/\/[^/\s"'<>()]+|\[[0-9a-f:.]+\](?::\d+)?|\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/gi;

const hideAddresses = (s: string) => s.replace(addresses, '(address)');

export function reportText(entries: Entry[]): string {
  const blocks = entries.map((e, i) =>
    [
      `${i + 1}. ${e.kind}, ${e.count}x, last ${e.last}, first ${e.first}`,
      `page: ${hideAddresses(e.page)}`,
      `version: ${e.version}`,
      `browser: ${e.browser}`,
      `message: ${hideAddresses(e.message)}`,
      ...(e.stack ? ['stack:', hideAddresses(e.stack)] : []),
    ].join('\n'),
  );
  return [`arrhub browser errors (${entries.length})`, ...blocks].join('\n\n') + '\n';
}

const gate = reportGate();

function send(r: Report) {
  if (!gate(r, Date.now())) return;
  fetch(clientLogPath, { method: 'POST', headers: { 'X-Arrhub': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(r), credentials: 'same-origin', keepalive: true }).catch(() => {});
}

export function reportError(kind: Kind, e: unknown) {
  send(reportOf(kind, e, location.hash));
}

export const aborted = (status: number, leaving: number, now: number) => status === 0 && now - leaving < 5_000;

export function watchErrors() {
  addEventListener('error', (e) => reportError('error', e.error ?? e.message));
  addEventListener('unhandledrejection', (e) => reportError('rejection', e.reason));
  let leaving = 0;
  addEventListener('beforeunload', () => (leaving = Date.now()));
  onFailure((method, path, status, message) => {
    if (reportable(status, path) && !aborted(status, leaving, Date.now())) reportError('request', `${method} ${path.split('?')[0]}: ${message}`);
  });
}

function storedBeats(): Record<string, Beat> {
  try {
    const v = JSON.parse(read(beatsKey) ?? '{}');
    return typeof v === 'object' && v !== null ? v : {};
  } catch {
    return {};
  }
}

function memoryNow(): Beat['memory'] {
  const m = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  return m && { used: Math.round(m.usedJSHeapSize / megabyte), limit: Math.round(m.jsHeapSizeLimit / megabyte) };
}

function tabId(): string {
  let id = sessionStorage.getItem(tabKey);
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    sessionStorage.setItem(tabKey, id);
  }
  return id;
}

export function watchSession(): () => void {
  let own: string;
  try {
    own = tabId();
  } catch {
    return () => {};
  }
  const { crashes, keep } = crashed(storedBeats(), own, Date.now());
  crashes.forEach((b) => send(crashReport(b)));
  const beat = (clean = false, beats = storedBeats()) =>
    write(beatsKey, { ...beats, [own]: { page: location.hash.slice(0, limits.page), time: Date.now(), visible: document.visibilityState === 'visible', clean, memory: memoryNow() } });
  write(beatsKey, keep);
  const live = () => beat();
  const end = () => beat(true);
  const stop = poll(async () => beat(), beatEvery);
  addEventListener('hashchange', live);
  addEventListener('pageshow', live);
  addEventListener('pagehide', end);
  document.addEventListener('visibilitychange', live);
  return () => {
    stop();
    removeEventListener('hashchange', live);
    removeEventListener('pageshow', live);
    removeEventListener('pagehide', end);
    document.removeEventListener('visibilitychange', live);
    end();
  };
}
