import { hostLocked } from './host.ts';

export type Config = Record<string, unknown>;
export type Option = { value: string | number; name: string };
export type CfgField = { key: string; label: string; kind: 'text' | 'number' | 'checkbox' | 'select' | 'secret'; options?: Option[]; locked: boolean };

const names = (...values: string[]): Option[] => values.map((v) => ({ value: v, name: v.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) }));

const choices: Record<string, Option[]> = {
  downloadPropersAndRepacks: names('preferAndUpgrade', 'doNotUpgrade', 'doNotPrefer'),
  rescanAfterRefresh: names('always', 'afterManual', 'never'),
  episodeTitleRequired: names('always', 'bulkSeasonReleases', 'never'),
  logLevel: names('info', 'debug', 'trace'),
  certificateValidation: names('enabled', 'disabledForLocalAddresses', 'disabled'),
  proxyType: names('http', 'socks4', 'socks5'),
  theme: names('auto', 'light', 'dark'),
  movieRuntimeFormat: names('hoursMinutes', 'minutes'),
  timeFormat: [
    { value: 'h(:mm)a', name: '12 hour' },
    { value: 'HH:mm', name: '24 hour' },
  ],
  firstDayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((name, value) => ({ value, name })),
  multiEpisodeStyle: ['Extend', 'Duplicate', 'Repeat', 'Scene', 'Range', 'Prefixed range'].map((name, value) => ({ value, name })),
};

const colonSteps = ['delete', 'dash', 'spaceDash', 'spaceDashSpace', 'smart'];

function optionsFor(key: string, type: string, value: unknown): Option[] | undefined {
  if (key === 'colonReplacementFormat') {
    if (type === 'sonarr') return [...names(...colonSteps).map((o, i) => ({ ...o, value: i })), { value: 5, name: 'Custom' }];
    return names(...colonSteps);
  }
  if (key === 'fileDate') return type === 'sonarr' ? names('none', 'localAirDate', 'utcAirDate') : names('none', 'cinemas', 'release');
  const list = choices[key];
  return list && typeof value === typeof list[0].value ? list : undefined;
}

const secrets = new Set(['apiKey', 'password', 'passwordConfirmation', 'sslCertPassword', 'proxyPassword', 'oidcClientSecret']);

export function labelOf(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function fieldsOf(config: Config, type: string, lock: (key: string) => boolean = () => false): CfgField[] {
  return Object.keys(config)
    .filter((key) => key !== 'id')
    .map((key) => {
      const v = config[key];
      const options = optionsFor(key, type, v);
      const kind = secrets.has(key) ? 'secret' : options ? 'select' : typeof v === 'boolean' ? 'checkbox' : typeof v === 'number' ? 'number' : 'text';
      return { key, label: labelOf(key), kind, options, locked: lock(key) };
    });
}

export const hostFieldsOf = (config: Config, type: string): CfgField[] => fieldsOf(config, type, hostLocked);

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
