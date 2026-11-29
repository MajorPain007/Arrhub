export type Instance = {
  id: string;
  type: string;
  name: string;
  short: string;
  url: string;
  source: 'env' | 'file';
  locked: boolean;
  hideCalendar: boolean;
  hideDashboard: boolean;
};

export type InstanceCheck = {
  id: string;
  type: string;
  name: string;
  reachable: boolean;
  version: string;
  responseMs: number;
  error: string;
  detail: string;
};

export type Lock = { ip: string; kind: 'login' | 'token'; seconds: number };

export type Diag = {
  version: string;
  loginMode: string;
  configPath: string;
  notices: string[];
  instances: InstanceCheck[];
  locks: Lock[];
  client: { address: string; peer: string };
  trustedProxies: string[];
};

export const onDashboard = <T extends { hideDashboard?: boolean }>(list: T[]): T[] => list.filter((i) => !i.hideDashboard);

export type Group = { type: string; label: string; instances: Instance[] };

export const typeLabels: Record<string, string> = {
  sonarr: 'Sonarr',
  radarr: 'Radarr',
  sabnzbd: 'SABnzbd',
  prowlarr: 'Prowlarr',
  seerr: 'Seerr',
};

export function groupByType(list: Instance[]): Group[] {
  return Object.entries(typeLabels)
    .map(([type, label]) => ({
      type,
      label,
      instances: list.filter((i) => i.type === type).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    }))
    .filter((g) => g.instances.length > 0);
}

const defaultPorts: Record<string, number> = { sonarr: 8989, radarr: 7878, sabnzbd: 8080, prowlarr: 9696, seerr: 5055 };

export function urlExample(type: string): string {
  return `http://${type}:${defaultPorts[type]}`;
}

export function keyKept(oldURL: string, newURL: string): boolean {
  try {
    const a = new URL(oldURL);
    const b = new URL(newURL);
    return a.protocol === b.protocol && a.host === b.host;
  } catch {
    return false;
  }
}
