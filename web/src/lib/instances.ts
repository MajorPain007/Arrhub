import { explain, type Problem } from './api.ts';
import { t } from './i18n.ts';

export type Instance = { id: string; type: string; name: string; url: string; locked: boolean };

export type Check = Problem & { version: string; errors: number; warnings: number };

export const apps: Record<string, { label: string; port: number }> = {
  sonarr: { label: 'Sonarr', port: 8989 },
  radarr: { label: 'Radarr', port: 7878 },
  sabnzbd: { label: 'SABnzbd', port: 8080 },
  prowlarr: { label: 'Prowlarr', port: 9696 },
};

const order = Object.keys(apps);

export function sorted(list: Instance[]): Instance[] {
  return [...list].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export const urlExample = (type: string): string => `http://${type}:${apps[type].port}`;

export function keyKept(oldURL: string, newURL: string): boolean {
  try {
    const a = new URL(oldURL);
    const b = new URL(newURL);
    return a.protocol === b.protocol && a.host === b.host;
  } catch {
    return false;
  }
}

export type State = 'ok' | 'warn' | 'err' | 'unknown';

export function stateOf(c: Check | undefined): State {
  if (!c) return 'unknown';
  if (c.error || c.errors > 0) return 'err';
  return c.warnings > 0 ? 'warn' : 'ok';
}

export function tipOf(name: string, c: Check | undefined): string {
  if (!c) return name;
  const counts = [c.errors ? t('health.errors', { count: c.errors }) : '', c.warnings ? t('health.warnings', { count: c.warnings }) : ''].filter(Boolean);
  return `${name} · ${explain(c) || counts.join(', ') || t('health.ok')}`;
}
