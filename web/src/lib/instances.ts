export type Instance = {
  id: string;
  type: string;
  name: string;
  url: string;
  source: 'env' | 'file';
  locked: boolean;
};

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
