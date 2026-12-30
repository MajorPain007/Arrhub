import { infoFor, rankOf } from './fieldinfo.ts';
import { locale } from './format.ts';
import { t, type Key } from './i18n.ts';
import { hostRisky } from './host.ts';

export type Config = Record<string, unknown>;
export type Option = { value: string | number; name: string };
export type CfgField = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'checkbox' | 'select' | 'secret';
  options?: Option[];
  risky: boolean;
  help?: string;
  more?: string;
  warn?: string;
  note?: string;
  unit?: string;
  link?: string;
  advanced: boolean;
  group: string;
};

const opts = (name: string, values: (string | number)[]): Option[] => values.map((value) => ({ value, name: t(`cfg.${name}.${value}` as Key) }));

const choices: Record<string, (string | number)[]> = {
  downloadPropersAndRepacks: ['preferAndUpgrade', 'doNotUpgrade', 'doNotPrefer'],
  rescanAfterRefresh: ['always', 'afterManual', 'never'],
  episodeTitleRequired: ['always', 'bulkSeasonReleases', 'never'],
  authenticationMethod: ['none', 'basic', 'forms', 'external'],
  authenticationRequired: ['enabled', 'disabledForLocalAddresses'],
  logLevel: ['info', 'debug', 'trace'],
  certificateValidation: ['enabled', 'disabledForLocalAddresses', 'disabled'],
  proxyType: ['http', 'socks4', 'socks5'],
  updateMechanism: ['builtIn', 'script', 'external', 'apt', 'docker'],
  theme: ['auto', 'light', 'dark'],
  movieRuntimeFormat: ['hoursMinutes', 'minutes'],
  timeFormat: ['h(:mm)a', 'HH:mm'],
  shortDateFormat: ['MMM D YYYY', 'DD MMM YYYY', 'MM/D/YYYY', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'],
  longDateFormat: ['dddd, MMMM D YYYY', 'dddd, D MMMM YYYY'],
  calendarWeekColumnHeader: ['ddd M/D', 'ddd MM/DD', 'ddd D/M', 'ddd DD/MM'],
  firstDayOfWeek: [0, 1, 2, 3, 4, 5, 6],
  multiEpisodeStyle: [0, 1, 2, 3, 4, 5],
};

const countries = ['us', 'au', 'br', 'ca', 'fr', 'de', 'gb', 'in', 'ie', 'it', 'nz', 'ro', 'es'];

const colons = ['delete', 'dash', 'spaceDash', 'spaceDashSpace', 'smart'];

const syncLevels: Record<string, string[]> = {
  sonarr: ['disabled', 'logOnly', 'keepAndUnmonitor', 'keepAndTag'],
  radarr: ['disabled', 'logOnly', 'keepAndUnmonitor', 'removeAndKeep', 'removeAndDelete'],
};

export function optionsFor(key: string, type: string, value: unknown): Option[] | undefined {
  if (key === 'colonReplacementFormat') {
    if (type === 'sonarr') return opts(key, [...colons, 'custom']).map((o, i) => ({ ...o, value: i }));
    return opts(key, colons);
  }
  if (key === 'certificationCountry') return countries.map((value) => ({ value, name: new Intl.DisplayNames([locale()], { type: 'region' }).of(value.toUpperCase()) ?? value }));
  if (key === 'fileDate') return opts(key, type === 'sonarr' ? ['none', 'localAirDate', 'utcAirDate'] : ['none', 'cinemas', 'release']);
  const list = key === 'listSyncLevel' ? syncLevels[type] : choices[key];
  return list && typeof value === typeof list[0] ? opts(key === 'listSyncLevel' ? `${key}.${type}` : key, list) : undefined;
}

const secrets = new Set(['apiKey', 'password', 'passwordConfirmation', 'sslCertPassword', 'proxyPassword', 'oidcClientSecret']);

function labelOf(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const absent = ['firstDayOfWeek', 'calendarWeekColumnHeader'];

export function fieldsOf(config: Config, type: string, risk: (key: string) => boolean = () => false, path = ''): CfgField[] {
  return Object.keys(config)
    .filter((key) => key !== 'id' && key !== 'uiLanguage' && !(type === 'prowlarr' && absent.includes(key)))
    .map((key, order) => {
      const v = config[key];
      const options = optionsFor(key, type, v);
      const kind = secrets.has(key) ? 'secret' : options ? 'select' : typeof v === 'boolean' ? 'checkbox' : typeof v === 'number' ? 'number' : 'text';
      const info = infoFor(path, key, type);
      return { order, rank: rankOf(path, key, type), field: { key, label: info?.label ?? labelOf(key), kind, options, risky: risk(key), help: info?.help, more: info?.more, warn: info?.warn, note: info?.note, unit: info?.unit, link: info?.link, advanced: info?.advanced ?? true, group: info?.group ?? t('fi.group.other') } as CfgField };
    })
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map((x) => x.field);
}

const oidc = (c: Config) => c.authenticationMethod === 'oidc';
const account = (c: Config) => ['basic', 'forms'].includes(String(c.authenticationMethod));
const ssl = (c: Config) => c.enableSsl === true;

const whenOf: Record<string, (c: Config) => boolean> = {
  sslPort: ssl,
  sslCertPath: ssl,
  sslCertPassword: ssl,
  sslKeyPath: ssl,
  oidcAuthority: oidc,
  oidcClientId: oidc,
  oidcClientSecret: oidc,
  oidcUserIdentifier: oidc,
  oidcScopes: oidc,
  username: account,
  password: account,
  passwordConfirmation: account,
  updateScriptPath: (c) => c.updateMechanism === 'script',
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
  return out.sort((a, b) => Number(a.title === t('fi.group.other')) - Number(b.title === t('fi.group.other')));
}

export const hostFieldsOf = (config: Config, type: string): CfgField[] => fieldsOf(config, type, hostRisky, 'host');

export const shownValue = (v: unknown): string => (v === '' || v === null || v === undefined ? '–' : typeof v === 'boolean' ? t(v ? 'arr.yes' : 'arr.no') : String(v));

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
