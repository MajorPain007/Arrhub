import { infoFor, rankOf } from './fieldinfo.ts';
import { hostLocked } from './host.ts';

export type Config = Record<string, unknown>;
export type Option = { value: string | number; name: string };
export type CfgField = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'checkbox' | 'select' | 'secret';
  options?: Option[];
  locked: boolean;
  help?: string;
  warn?: string;
  unit?: string;
  advanced: boolean;
  group: string;
};

const pairs = (...items: [string | number, string][]): Option[] => items.map(([value, name]) => ({ value, name }));

const choices: Record<string, Option[]> = {
  downloadPropersAndRepacks: pairs(['preferAndUpgrade', 'Prefer and Upgrade'], ['doNotUpgrade', 'Do not Upgrade Automatically'], ['doNotPrefer', 'Do not Prefer']),
  rescanAfterRefresh: pairs(['always', 'Always'], ['afterManual', 'After Manual Refresh'], ['never', 'Never']),
  episodeTitleRequired: pairs(['always', 'Always'], ['bulkSeasonReleases', 'Only for Bulk Season Releases'], ['never', 'Never']),
  authenticationMethod: pairs(['none', 'None'], ['basic', 'Basic (Browser Popup)'], ['forms', 'Forms (Login Page)'], ['external', 'External']),
  authenticationRequired: pairs(['enabled', 'Enabled'], ['disabledForLocalAddresses', 'Disabled for Local Addresses']),
  logLevel: pairs(['info', 'Info'], ['debug', 'Debug'], ['trace', 'Trace']),
  certificateValidation: pairs(['enabled', 'Enabled'], ['disabledForLocalAddresses', 'Disabled for Local Addresses'], ['disabled', 'Disabled']),
  proxyType: pairs(['http', 'HTTP(S)'], ['socks4', 'SOCKS4'], ['socks5', 'SOCKS5']),
  updateMechanism: pairs(['builtIn', 'Built-in'], ['script', 'Script'], ['external', 'External'], ['apt', 'Apt'], ['docker', 'Docker']),
  theme: pairs(['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']),
  movieRuntimeFormat: pairs(['hoursMinutes', '1h 15m'], ['minutes', '75 mins']),
  timeFormat: pairs(['h(:mm)a', '5pm/5:30pm'], ['HH:mm', '17:00/17:30']),
  shortDateFormat: pairs(['MMM D YYYY', 'Mar 25 2014'], ['DD MMM YYYY', '25 Mar 2014'], ['MM/D/YYYY', '03/25/2014'], ['MM/DD/YYYY', '03/25/2014'], ['DD/MM/YYYY', '25/03/2014'], ['YYYY-MM-DD', '2014-03-25']),
  longDateFormat: pairs(['dddd, MMMM D YYYY', 'Tuesday, March 25, 2014'], ['dddd, D MMMM YYYY', 'Tuesday, 25 March, 2014']),
  calendarWeekColumnHeader: pairs(['ddd M/D', 'Tue 3/25'], ['ddd MM/DD', 'Tue 03/25'], ['ddd D/M', 'Tue 25/3'], ['ddd DD/MM', 'Tue 25/03']),
  firstDayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, value) => ({ value, name })),
  multiEpisodeStyle: ['Extend', 'Duplicate', 'Repeat', 'Scene', 'Range', 'Prefixed Range'].map((name, value) => ({ value, name })),
};

const colons: [string, string][] = [
  ['delete', 'Delete'],
  ['dash', 'Replace with Dash'],
  ['spaceDash', 'Replace with Space Dash'],
  ['spaceDashSpace', 'Replace with Space Dash Space'],
  ['smart', 'Smart Replace'],
];

const syncLevels: Record<string, Option[]> = {
  sonarr: pairs(['disabled', 'Disabled'], ['logOnly', 'Log Only'], ['keepAndUnmonitor', 'Keep and Unmonitor Series'], ['keepAndTag', 'Keep and Tag Series']),
  radarr: pairs(['disabled', 'Disabled'], ['logOnly', 'Log Only'], ['keepAndUnmonitor', 'Keep and Unmonitor Movie'], ['removeAndKeep', 'Remove Movie and Keep Files'], ['removeAndDelete', 'Remove Movie and Delete Files']),
};

function optionsFor(key: string, type: string, value: unknown): Option[] | undefined {
  if (key === 'colonReplacementFormat') {
    if (type === 'sonarr') return [...colons.map(([, name], i) => ({ value: i, name })), { value: 5, name: 'Custom' }];
    return pairs(...colons);
  }
  if (key === 'fileDate') return type === 'sonarr' ? pairs(['none', 'None'], ['localAirDate', 'Local Air Date'], ['utcAirDate', 'UTC Air Date']) : pairs(['none', 'None'], ['cinemas', 'In Cinemas Date'], ['release', 'Physical Release Date']);
  const list = key === 'listSyncLevel' ? syncLevels[type] : choices[key];
  return list && typeof value === typeof list[0].value ? list : undefined;
}

const secrets = new Set(['apiKey', 'password', 'passwordConfirmation', 'sslCertPassword', 'proxyPassword', 'oidcClientSecret']);

function labelOf(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function fieldsOf(config: Config, type: string, lock: (key: string) => boolean = () => false, path = ''): CfgField[] {
  return Object.keys(config)
    .filter((key) => key !== 'id')
    .map((key, order) => {
      const v = config[key];
      const options = optionsFor(key, type, v);
      const kind = secrets.has(key) ? 'secret' : options ? 'select' : typeof v === 'boolean' ? 'checkbox' : typeof v === 'number' ? 'number' : 'text';
      const info = infoFor(path, key, type);
      return { order, rank: rankOf(path, key, type), field: { key, label: info?.label ?? labelOf(key), kind, options, locked: lock(key), help: info?.help, warn: info?.warn, unit: info?.unit, advanced: info?.advanced ?? true, group: info?.group ?? 'Other' } as CfgField };
    })
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map((x) => x.field);
}

const whenOf: Record<string, (c: Config) => boolean> = {
  proxyType: (c) => c.proxyEnabled === true,
  proxyHostname: (c) => c.proxyEnabled === true,
  proxyPort: (c) => c.proxyEnabled === true,
  proxyUsername: (c) => c.proxyEnabled === true,
  proxyPassword: (c) => c.proxyEnabled === true,
  proxyBypassFilter: (c) => c.proxyEnabled === true,
  proxyBypassLocalAddresses: (c) => c.proxyEnabled === true,
  standardEpisodeFormat: (c) => c.renameEpisodes === true,
  dailyEpisodeFormat: (c) => c.renameEpisodes === true,
  animeEpisodeFormat: (c) => c.renameEpisodes === true,
  standardMovieFormat: (c) => c.renameMovies === true,
  customColonReplacementFormat: (c) => Number(c.colonReplacementFormat) === 5,
  listSyncTag: (c) => c.listSyncLevel === 'keepAndTag',
  scriptImportPath: (c) => c.useScriptImport === true,
  extraFileExtensions: (c) => c.importExtraFiles === true,
};

export const shownFields = (fields: CfgField[], draft: Config, advanced: boolean): CfgField[] => fields.filter((f) => (advanced || !f.advanced) && (whenOf[f.key]?.(draft) ?? true));

export function groupsOf(fields: CfgField[]): { title: string; fields: CfgField[] }[] {
  const out: { title: string; fields: CfgField[] }[] = [];
  for (const f of fields) {
    const g = out.find((x) => x.title === f.group);
    if (g) g.fields.push(f);
    else out.push({ title: f.group, fields: [f] });
  }
  return out.sort((a, b) => Number(a.title === 'Other') - Number(b.title === 'Other'));
}

export const hostFieldsOf = (config: Config, type: string): CfgField[] => fieldsOf(config, type, hostLocked, 'host');

export const shownValue = (v: unknown): string => (v === '' || v === null || v === undefined ? '–' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));

export const shownChoice = (f: CfgField, v: unknown): string => f.options?.find((o) => o.value === v)?.name ?? shownValue(v);

export function draftOfConfig(config: Config): Config {
  return Object.fromEntries(Object.entries(config).map(([k, v]) => [k, typeof v === 'boolean' ? v : (v ?? '')]));
}

export function toConfig(config: Config, draft: Config): Config {
  const out: Config = { ...config };
  for (const key of Object.keys(config)) {
    if (!(key in draft)) continue;
    const v = draft[key];
    const was = config[key];
    out[key] = typeof was === 'number' ? (v === '' ? null : Number(v)) : typeof was === 'boolean' ? v === true : v;
  }
  return out;
}
