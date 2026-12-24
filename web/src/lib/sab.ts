import { sabCall, type Call } from './activity.ts';
import { ApiError, errorMessage, messageOf, request } from './api.ts';
import { t, type Key } from './i18n.ts';

export const nzbMaxBytes = 10 * 1024 * 1024;

export type NzbOptions = { name: string; category: string; priority: string };

export function nzbFileProblem(file: { name: string; size: number }): string {
  return file.size > nzbMaxBytes ? t('sab.nzb.tooLarge', { name: file.name }) : '';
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
  return a && typeof a === 'object' && typeof a.error === 'string' && a.error ? a.error : t('sab.nzb.refused');
}

type SabKind = 'switch' | 'number' | 'text' | 'secret' | 'select' | 'list' | 'script' | 'cats';

export type SabField = { section: string; key: string; label: string; kind: SabKind; options?: { value: string; name: string }[]; restart?: boolean; help?: string };

export type SabGroup = { label: string; fields: SabField[]; test?: string; defaults?: boolean; backup?: boolean };

type SabArea = { key: string; label: string; groups: SabGroup[]; locked?: string[]; note?: string };

export type SabConfig = Record<string, Record<string, unknown> | undefined>;

export type Change = { section: string; key: string; value: string };

export const sabLockedKeys = ['api_key', 'nzb_key', 'local_ranges', 'inet_exposure', 'disable_api_key'];
export const sabRiskyKeys = ['host', 'port', 'https_port', 'enable_https', 'https_cert', 'https_key', 'https_chain', 'username', 'password', 'url_base', 'host_whitelist'];

const inMisc = (keys: string[]) => (section: string, key: string): boolean => section.toLowerCase() === 'misc' && keys.includes(key.toLowerCase());
export const isLocked = inMisc(sabLockedKeys);
export const isRisky = inMisc(sabRiskyKeys);

export const sabDefault = 'Default';
export const sabNone = 'None';

export const choiceName = (v: unknown): string => (v === sabDefault ? t('sab.default') : v === sabNone ? t('sab.none') : String(v ?? ''));

const f = (section: string, key: string, kind: SabKind, extra: Partial<SabField> = {}): SabField => ({ section, key, kind, label: extra.label ?? t(`sab.f.${key}` as Key), ...extra });
const named = (prefix: string, ...values: string[]) => values.map((value) => ({ value, name: t(`${prefix}.${value.replace(/\W+/g, '_')}` as Key) }));
const dupes = () => named('sab.dupes', '0', '4', '2', '3', '1');
const pauseFail = () => named('sab.pauseFail', '0', '1', '2');
const noScript = () => [{ value: sabNone, name: t('sab.none') }];

const endonym = (code: string) => {
  const name = new Intl.DisplayNames([code.replace('_', '-')], { type: 'language' }).of(code.replace('_', '-')) ?? code;
  return name[0].toLocaleUpperCase(code.replace('_', '-')) + name.slice(1);
};
const languages = () => ['cs', 'da', 'de', 'en', 'es', 'fi', 'fr', 'he', 'it', 'nb', 'nl', 'pl', 'pt_BR', 'ro', 'ru', 'sr', 'sv', 'tr', 'zh_CN'].map((value) => ({ value, name: endonym(value) }));

const general = (): SabGroup[] => [
  { label: t('sab.g.connection'), fields: [
    f('misc', 'host', 'text', { restart: true }),
    f('misc', 'port', 'number', { restart: true }),
    f('misc', 'enable_https', 'switch', { restart: true }),
    f('misc', 'https_port', 'text', { restart: true }),
    f('misc', 'https_cert', 'text', { restart: true }),
    f('misc', 'https_key', 'text', { restart: true }),
    f('misc', 'https_chain', 'text', { restart: true }),
    f('misc', 'username', 'text', { restart: true }),
    f('misc', 'password', 'secret', { restart: true }),
  ] },
  { label: t('sab.g.webServer'), fields: [
    f('misc', 'web_color', 'select', { options: named('sab.color', 'Auto', 'Light', 'Night') }),
    f('misc', 'language', 'select', { options: languages() }),
  ] },
  { label: t('section.switches'), fields: [
    f('misc', 'auto_browser', 'switch'),
    f('misc', 'check_new_rel', 'select', { options: named('sab.newRel', '0', '1', '2') }),
    f('misc', 'enable_https_verification', 'switch'),
    f('misc', 'socks5_proxy_url', 'secret', { restart: true }),
  ] },
  { label: t('sab.g.tuning'), fields: [
    f('misc', 'bandwidth_max', 'text', { help: t('sab.h.bandwidth_max') }),
    f('misc', 'bandwidth_perc', 'number'),
    f('misc', 'cache_limit', 'text', { help: t('sab.h.cache_limit') }),
  ] },
  { label: t('sab.g.backup'), fields: [], backup: true },
];

const folders = (): SabGroup[] => [
  { label: t('sab.g.userFolders'), fields: [
    f('misc', 'download_dir', 'text'),
    f('misc', 'download_free', 'text'),
    f('misc', 'complete_dir', 'text'),
    f('misc', 'complete_free', 'text'),
    f('misc', 'fulldisk_autoresume', 'switch'),
    f('misc', 'permissions', 'text'),
    f('misc', 'dirscan_dir', 'text'),
    f('misc', 'dirscan_speed', 'number'),
    f('misc', 'script_dir', 'text'),
    f('misc', 'password_file', 'text'),
  ] },
  { label: t('sab.g.systemFolders'), fields: [
    f('misc', 'admin_dir', 'text'),
    f('misc', 'backup_dir', 'text'),
    f('misc', 'log_dir', 'text'),
    f('misc', 'nzb_backup_dir', 'text'),
  ] },
];

const switches = (): SabGroup[] => [
  { label: t('sab.g.server'), defaults: true, fields: [
    f('misc', 'max_art_tries', 'number'),
    f('misc', 'auto_disconnect', 'switch'),
  ] },
  { label: t('menu.queue'), defaults: true, fields: [
    f('misc', 'pre_script', 'script', { options: noScript() }),
    f('misc', 'end_queue_script', 'script', { options: noScript() }),
    f('misc', 'propagation_delay', 'number'),
    f('misc', 'top_only', 'switch'),
    f('misc', 'pre_check', 'switch'),
    f('misc', 'fail_hopeless_jobs', 'switch'),
    f('misc', 'no_dupes', 'select', { options: dupes() }),
    f('misc', 'no_smart_dupes', 'select', { options: dupes() }),
    f('misc', 'dupes_propercheck', 'switch'),
    f('misc', 'pause_on_pwrar', 'select', { options: pauseFail() }),
    f('misc', 'unwanted_extensions_mode', 'select', { options: named('sab.extMode', '0', '1') }),
    f('misc', 'unwanted_extensions', 'list'),
    f('misc', 'action_on_unwanted_extensions', 'select', { options: pauseFail() }),
    f('misc', 'auto_sort', 'select', {
      options: named('sab.autoSort', '', 'remaining asc', 'remaining_bytes asc', 'avg_age desc', 'avg_age asc', 'name asc', 'name desc', 'size asc', 'size desc'),
    }),
    f('misc', 'direct_unpack', 'switch'),
  ] },
  { label: t('sab.g.postProcessing'), defaults: true, fields: [
    f('misc', 'pause_on_post_processing', 'switch'),
    f('misc', 'enable_all_par', 'switch'),
    f('misc', 'nice', 'text', { restart: true }),
    f('misc', 'ionice', 'text', { restart: true }),
    f('misc', 'win_process_prio', 'select', { options: named('sab.winPrio', '4', '3', '2', '1') }),
    f('misc', 'sfv_check', 'switch'),
    f('misc', 'safe_postproc', 'switch'),
    f('misc', 'enable_recursive', 'switch'),
    f('misc', 'flat_unpack', 'switch'),
    f('misc', 'script_can_fail', 'switch'),
    f('misc', 'ignore_samples', 'switch'),
    f('misc', 'deobfuscate_final_filenames', 'switch'),
    f('misc', 'cleanup_list', 'list'),
    f('misc', 'history_retention_option', 'select', {
      options: named('sab.retention', 'all', 'number-archive', 'number-delete', 'days-archive', 'days-delete', 'all-archive', 'all-delete'),
    }),
    f('misc', 'history_retention_number', 'number'),
  ] },
  { label: t('section.naming'), defaults: true, fields: [
    f('misc', 'folder_rename', 'switch'),
    f('misc', 'replace_spaces', 'switch'),
    f('misc', 'replace_underscores', 'switch'),
    f('misc', 'replace_dots', 'switch'),
    f('misc', 'sanitize_safe', 'switch'),
  ] },
  { label: t('sab.g.quota'), defaults: true, fields: [
    f('misc', 'quota_size', 'text', { help: t('sab.h.quota_size') }),
    f('misc', 'quota_period', 'select', { options: named('sab.period', 'd', 'w', 'm', 'x') }),
    f('misc', 'quota_day', 'text'),
    f('misc', 'quota_resume', 'switch'),
  ] },
];

const notifyEvents = ['startup', 'pause_resume', 'download', 'pp', 'complete', 'failed', 'warning', 'error', 'disk_full', 'queue_done', 'new_login', 'quota', 'other'];
const eventLabel = (e: string) => t(`sab.event.${e}` as Key);

const eventSwitches = (s: string) => notifyEvents.map((e) => f(s, `${s}_prio_${e}`, 'switch', { label: eventLabel(e) }));
const eventLevels = (s: string) => notifyEvents.map((e) => f(s, `${s}_prio_${e}`, 'select', { label: eventLabel(e), options: named('sab.level', '-3', '-2', '-1', '0', '1', '2') }));
const cats = (s: string, key = `${s}_cats`) => f(s, key, 'cats', { label: t('section.categories') });

const notifications = (): SabGroup[] => [
  { label: t('sab.g.email'), test: 'test_email', fields: [
    f('misc', 'email_endjob', 'select', { options: named('sab.mailEnd', '0', '1', '2') }),
    f('misc', 'email_full', 'switch'),
    f('misc', 'email_rss', 'switch'),
    cats('misc', 'email_cats'),
    f('misc', 'email_server', 'text'),
    f('misc', 'email_to', 'list'),
    f('misc', 'email_from', 'text'),
    f('misc', 'email_account', 'text'),
    f('misc', 'email_pwd', 'secret'),
  ] },
  { label: 'Apprise', test: 'test_apprise', fields: [
    f('apprise', 'apprise_enable', 'switch'),
    cats('apprise'),
    f('apprise', 'apprise_urls', 'secret'),
    ...notifyEvents.flatMap((e) => [
      f('apprise', `apprise_target_${e}_enable`, 'switch', { label: eventLabel(e) }),
      f('apprise', `apprise_target_${e}`, 'secret', { label: t('sab.ownUrls', { event: eventLabel(e) }), help: t('sab.h.ownUrls') }),
    ]),
  ] },
  { label: t('sab.g.nscript'), test: 'test_nscript', fields: [
    f('nscript', 'nscript_enable', 'switch'),
    cats('nscript'),
    f('nscript', 'nscript_script', 'script', { options: [{ value: '', name: t('sab.none') }] }),
    f('nscript', 'nscript_parameters', 'text'),
    ...eventSwitches('nscript'),
  ] },
  { label: 'Prowl', test: 'test_prowl', fields: [
    f('prowl', 'prowl_enable', 'switch'),
    cats('prowl'),
    f('prowl', 'prowl_apikey', 'secret'),
    ...eventLevels('prowl'),
  ] },
  { label: 'Pushover', test: 'test_pushover', fields: [
    f('pushover', 'pushover_enable', 'switch'),
    cats('pushover'),
    f('pushover', 'pushover_token', 'secret'),
    f('pushover', 'pushover_userkey', 'secret'),
    f('pushover', 'pushover_device', 'text'),
    f('pushover', 'pushover_emergency_retry', 'number'),
    f('pushover', 'pushover_emergency_expire', 'number'),
    ...eventLevels('pushover'),
  ] },
  { label: 'Pushbullet', test: 'test_pushbullet', fields: [
    f('pushbullet', 'pushbullet_enable', 'switch'),
    cats('pushbullet'),
    f('pushbullet', 'pushbullet_apikey', 'secret'),
    f('pushbullet', 'pushbullet_device', 'text'),
    ...eventSwitches('pushbullet'),
  ] },
];

const specialSwitches: [string, string][] = [
  ['start_paused', 'off'],
  ['preserve_paused_state', 'off'],
  ['no_penalties', 'off'],
  ['ipv6_servers', 'on'],
  ['ipv6_staging', 'off'],
  ['fast_fail', 'on'],
  ['overwrite_files', 'off'],
  ['enable_par_cleanup', 'on'],
  ['process_unpacked_par2', 'on'],
  ['queue_complete_pers', 'off'],
  ['api_warnings', 'on'],
  ['helpful_warnings', 'on'],
  ['ampm', 'off'],
  ['enable_unrar', 'on'],
  ['enable_7zip', 'on'],
  ['enable_filejoin', 'on'],
  ['enable_tsjoin', 'on'],
  ['enable_tar', 'on'],
  ['ignore_unrar_dates', 'off'],
  ['tray_icon', 'on'],
  ['allow_incomplete_nzb', 'off'],
  ['rss_filenames', 'off'],
  ['ipv6_hosting', 'off'],
  ['keep_awake', 'on'],
  ['new_nzb_on_failure', 'off'],
  ['disable_archive', 'off'],
  ['wait_for_dfolder', 'off'],
  ['enable_broadcast', 'on'],
  ['warn_dupl_jobs', 'off'],
  ['backup_for_duplicates', 'off'],
  ['api_logging', 'on'],
  ['x_frame_options', 'on'],
  ['allow_old_ssl_tls', 'off'],
  ['enable_season_sorting', 'on'],
  ['verify_xff_header', 'on'],
  ['direct_write', 'on'],
  ['direct_decode', 'on'],
  ['par2_quick_verify', 'on'],
];

const specialValues: [string, string][] = [
  ['downloader_sleep_time', '10'],
  ['size_limit', '0'],
  ['nomedia_marker', ''],
  ['max_url_retries', '10'],
  ['req_completion_rate', '100.2'],
  ['wait_ext_drive', '5'],
  ['max_foldername_length', '246'],
  ['receive_threads', '2'],
  ['switchinterval', '0.005'],
  ['direct_unpack_threads', '3'],
  ['par2_threads', '0'],
  ['par2_file_threads', '0'],
  ['selftest_host', 'self-test.sabnzbd.org'],
  ['ssdp_broadcast_interval', '15'],
  ['unrar_parameters', ''],
  ['outgoing_nntp_ip', ''],
  ['rss_odd_titles', 'nzbindex.nl/, nzbindex.com/, nzbclub.com/'],
  ['quick_check_ext_ignore', 'nfo, sfv, srr'],
  ['xff_trusted_hosts', ''],
  ['ext_rename_ignore', ''],
];

const special = (): SabGroup[] => [
  { label: t('sab.g.connection'), fields: [
    f('misc', 'url_base', 'text', { label: 'url_base', restart: true }),
    f('misc', 'host_whitelist', 'list', { label: 'host_whitelist', restart: true }),
  ] },
  { label: t('section.switches'), fields: specialSwitches.map(([k, d]) => f('misc', k, 'switch', { label: k, help: t('sab.defaultIs', { value: t(d === 'on' ? 'sab.on' : 'sab.off') }) })) },
  { label: t('sab.g.values'), fields: specialValues.map(([k, d]) => f('misc', k, ['rss_odd_titles', 'quick_check_ext_ignore', 'xff_trusted_hosts', 'ext_rename_ignore'].includes(k) ? 'list' : 'text', { label: k, help: t('sab.defaultIs', { value: d || t('sab.empty') }) })) },
];

export const sabAreas = (): SabArea[] => [
  { key: 'general', label: t('section.general'), groups: general(), locked: ['inet_exposure', 'api_key', 'nzb_key'] },
  { key: 'folders', label: t('section.folders'), groups: folders() },
  { key: 'switches', label: t('section.switches'), groups: switches() },
  { key: 'notifications', label: t('section.notifications'), groups: notifications() },
  {
    key: 'special',
    label: t('section.special'),
    groups: special(),
    locked: ['local_ranges'],
    note: t('sab.specialNote'),
  },
];

export const fieldsOf = (groups: SabGroup[]): SabField[] => groups.flatMap((g) => g.fields);

const id = (x: { section: string; key: string }) => `${x.section}.${x.key}`;

export const valueOf = (config: SabConfig, field: SabField): unknown => config[field.section]?.[field.key];

export type Draft = Record<string, string | boolean>;

function shown(field: SabField, value: unknown): string | boolean {
  if (field.kind === 'switch') return value === 1 || value === '1' || value === true;
  if (field.kind === 'secret') return '';
  if (Array.isArray(value)) return value.join(field.kind === 'cats' ? ',' : ', ');
  return value === undefined || value === null ? '' : String(value);
}

export function draftOf(fields: SabField[], config: SabConfig): Draft {
  return Object.fromEntries(fields.map((x) => [id(x), shown(x, valueOf(config, x))]));
}

export const savedSecret = (config: SabConfig, field: SabField): boolean => {
  const v = valueOf(config, field);
  return typeof v === 'string' && v !== '';
};

export function changesOf(fields: SabField[], config: SabConfig, draft: Draft): Change[] {
  const base = draftOf(fields, config);
  const out: Change[] = [];
  for (const x of fields) {
    if (isLocked(x.section, x.key)) continue;
    const now = draft[id(x)];
    const was = base[id(x)];
    if (x.kind === 'switch') {
      if (now !== was) out.push({ section: x.section, key: x.key, value: now ? '1' : '0' });
      continue;
    }
    const text = String(now ?? '').trim();
    if (x.kind === 'secret' ? text !== '' : text !== String(was).trim()) out.push({ section: x.section, key: x.key, value: text });
  }
  const target = out.findIndex((c) => c.section === 'misc' && mailTargets.includes(c.key));
  if (target >= 0 && out.some((c) => c.key === 'email_pwd')) out.splice(target, 0, { section: 'misc', key: 'email_pwd', value: '' });
  return out;
}

const mailTargets = ['email_server', 'email_account'];

export const retypeHint = (e: unknown): string => (e instanceof ApiError && e.status === 400 && /password|control characters/.test(e.message) ? messageOf(e) : '');

const testValue = (config: SabConfig, x: SabField, v: string | boolean): string => {
  if (x.kind === 'switch') return v ? '1' : '0';
  const text = String(v ?? '').trim();
  if (x.kind !== 'secret' || text || !savedSecret(config, x)) return text;
  return x.key === 'email_pwd' ? '**********' : '(hidden)';
};

export const notifyTestCall = (instance: string, group: SabGroup, config: SabConfig, draft: Draft): Call =>
  sabCall(instance, [['mode', group.test!], ...group.fields.map((x): [string, string] => [x.key, testValue(config, x, draft[id(x)])])]);

export const defaultsCall = (instance: string, group: SabGroup): Call => sabCall(instance, [['mode', 'set_config_default'], ...group.fields.map((x): [string, string] => ['keyword', x.key])]);

export const backupCall = (instance: string): Call => sabCall(instance, [['mode', 'config'], ['name', 'create_backup']]);

export const setConfigCall = (instance: string, c: Change): Call => ({ ...sabCall(instance, [['mode', 'set_config'], ['section', c.section], ['keyword', c.key], ['value', c.value]]), ...(isRisky(c.section, c.key) && { risky: true }) });

export const restartNeeded = (fields: SabField[], changes: Change[]): boolean => changes.some((c) => fields.some((x) => x.restart && x.section === c.section && x.key === c.key));

export const configCall = (instance: string): Call => sabCall(instance, [['mode', 'get_config']]);

export function unwrapConfig(answer: unknown): SabConfig {
  const c = (answer as { config?: unknown } | null | undefined)?.config;
  return c && typeof c === 'object' ? (c as SabConfig) : {};
}

export type ServerDraft = Record<string, string | boolean>;

const serverKeys = ['displayname', 'host', 'port', 'username', 'password', 'connections', 'ssl', 'ssl_verify', 'timeout', 'retention', 'priority', 'enable', 'required', 'optional', 'pipelining_requests', 'quota', 'ssl_ciphers', 'notes', 'expire_date'];
const serverSwitches = ['ssl', 'enable', 'required', 'optional'];
const serverNew: ServerDraft = { port: '563', connections: '8', ssl: true, ssl_verify: '3', timeout: '60', retention: '0', priority: '0', enable: true, pipelining_requests: '1' };

export function serverDraftOf(server?: Record<string, unknown>): ServerDraft {
  return Object.fromEntries(serverKeys.map((k) => {
    if (k === 'password') return [k, ''];
    if (serverSwitches.includes(k)) return [k, server ? server[k] === 1 || server[k] === '1' || server[k] === true : serverNew[k] === true];
    return [k, server ? String(server[k] ?? '') : ((serverNew[k] as string | undefined) ?? '')];
  }));
}

const flag = (v: string | boolean | null): string => (v === true ? '1' : v === false ? '0' : String(v ?? ''));

export function serverCall(instance: string, draft: ServerDraft, name: string): Call {
  const keys = serverKeys.filter((k) => k !== 'password');
  const params: [string, string][] = [['mode', 'set_config'], ['section', 'servers'], ['name', name || String(draft.displayname)], ...keys.map((k): [string, string] => [k, flag(draft[k])])];
  if (draft.password) params.push(['password', String(draft.password)]);
  return sabCall(instance, params);
}

export function serverTestCall(instance: string, draft: ServerDraft, name: string): Call {
  const password = draft.password ? String(draft.password) : name ? '**********' : '';
  const keys = ['host', 'port', 'username'];
  const rest = ['connections', 'ssl', 'ssl_verify', 'timeout', 'ssl_ciphers', 'pipelining_requests'];
  return sabCall(instance, [['mode', 'config'], ['name', 'test_server'], ['server', name], ...keys.map((k): [string, string] => [k, flag(draft[k])]), ['password', password], ...rest.map((k): [string, string] => [k, flag(draft[k])])]);
}

export function testResult(answer: unknown): { ok: boolean; message: string } {
  const a = answer as { result?: unknown; message?: unknown } | null | undefined;
  const message = a && typeof a === 'object' && typeof a.message === 'string' && a.message ? a.message : '';
  if (a && typeof a === 'object' && a.result === true) return { ok: true, message: message || t('sab.test.ok') };
  return { ok: false, message: message || t('sab.test.noAnswer') };
}

export const deleteCall = (instance: string, section: 'servers' | 'categories' | 'sorters', name: string): Call => sabCall(instance, [['mode', 'del_config'], ['section', section], ['keyword', name]]);

export type CategoryDraft = Record<string, string>;

export function categoryDraftOf(cat?: Record<string, unknown>): CategoryDraft {
  const text = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));
  return { name: text(cat?.name), pp: text(cat?.pp), script: cat ? text(cat.script) : sabDefault, dir: text(cat?.dir), priority: cat ? text(cat.priority) : '-100', newzbin: text(cat?.newzbin) };
}

export function categoryCall(instance: string, draft: CategoryDraft, name: string): Call {
  return sabCall(instance, [['mode', 'set_config'], ['section', 'categories'], ['name', name || draft.name], ...(['pp', 'script', 'dir', 'newzbin', 'priority'] as const).map((k): [string, string] => [k, draft[k]])]);
}

export const categoryLocked = (name: string): boolean => name === '*';

export type SorterDraft = { name: string; is_active: boolean; sort_string: string; sort_cats: string[]; sort_type: string[]; min_size: string; multipart_label: string };

export const sortTypes = () => named('sab.sortType', '0', '1', '2', '3', '4');

export function sorterDraftOf(sorter?: Record<string, unknown>): SorterDraft {
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
  if (!sorter) return { name: '', is_active: true, sort_string: '', sort_cats: [], sort_type: ['0'], min_size: '50M', multipart_label: '' };
  return {
    name: String(sorter.name ?? ''),
    is_active: sorter.is_active === 1 || sorter.is_active === true || sorter.is_active === '1',
    sort_string: String(sorter.sort_string ?? ''),
    sort_cats: list(sorter.sort_cats),
    sort_type: list(sorter.sort_type),
    min_size: String(sorter.min_size ?? ''),
    multipart_label: String(sorter.multipart_label ?? ''),
  };
}

export function sorterCall(instance: string, d: SorterDraft, name: string): Call {
  return sabCall(instance, [
    ['mode', 'set_config'], ['section', 'sorters'], ['name', name || d.name], ['is_active', d.is_active ? '1' : '0'], ['sort_string', d.sort_string],
    ['sort_cats', d.sort_cats.join(',')], ['sort_type', d.sort_type.join(',')], ['min_size', d.min_size], ['multipart_label', d.multipart_label],
  ]);
}

type ScheduleAction = { value: string; label: string; argument: 'none' | 'speed' | 'category' | 'server' };

const actionArgs: [string, ScheduleAction['argument']][] = [
  ['resume', 'none'],
  ['pause', 'none'],
  ['pause_all', 'none'],
  ['shutdown', 'none'],
  ['restart', 'none'],
  ['speedlimit', 'speed'],
  ['pause_post', 'none'],
  ['resume_post', 'none'],
  ['scan_folder', 'none'],
  ['rss_scan', 'none'],
  ['create_backup', 'none'],
  ['remove_failed', 'none'],
  ['remove_completed', 'none'],
  ['pause_all_low', 'none'],
  ['pause_all_normal', 'none'],
  ['pause_all_high', 'none'],
  ['resume_all_low', 'none'],
  ['resume_all_normal', 'none'],
  ['resume_all_high', 'none'],
  ['enable_quota', 'none'],
  ['disable_quota', 'none'],
  ['pause_cat', 'category'],
  ['resume_cat', 'category'],
  ['enable_server', 'server'],
  ['disable_server', 'server'],
];

export const scheduleActions = (): ScheduleAction[] => actionArgs.map(([value, argument]) => ({ value, argument, label: t(`sab.action.${value}` as Key) }));

export type ScheduleDraft = { enabled: boolean; hour: string; minute: string; days: string; action: string; arguments: string };

export const dayNames = (): string[] => [1, 2, 3, 4, 5, 6, 7].map((d) => t(`sab.day.${d}` as Key));

export const newSchedule = (): ScheduleDraft => ({ enabled: true, hour: '00', minute: '00', days: '1234567', action: 'resume', arguments: '' });

export function scheduleOf(line: string): ScheduleDraft {
  const [enabled = '', minute = '', hour = '', days = '', action = '', ...rest] = line.trim().split(/\s+/);
  return { enabled: enabled === '1', hour, minute, days, action, arguments: rest.join(' ') };
}

export const scheduleLine = (d: ScheduleDraft): string => `${d.enabled ? 1 : 0} ${Number(d.minute)} ${Number(d.hour)} ${d.days} ${d.action} ${d.arguments.trim()}`.trim();

export function scheduleProblem(d: ScheduleDraft): string {
  const inRange = (v: string | number, max: number) => /^\d{1,2}$/.test(String(v).trim()) && Number(v) <= max;
  if (!inRange(d.hour, 23) || !inRange(d.minute, 59)) return t('sab.sched.time');
  if (!d.days) return t('sab.sched.day');
  const action = scheduleActions().find((a) => a.value === d.action);
  if (!action) return t('sab.sched.action');
  if (d.arguments.includes(',')) return t('sab.sched.comma');
  if (action.argument !== 'none' && action.argument !== 'speed' && !d.arguments.trim()) return t(`sab.sched.needs.${action.argument}`, { action: action.label });
  return '';
}

export const daysText = (days: string): string => (days === '1234567' ? t('sab.days.daily') : days === '12345' ? t('sab.days.weekdays') : days === '67' ? t('sab.days.weekends') : [...days].map((d) => dayNames()[Number(d) - 1] ?? '?').join(', '));

export const schedulesCall = (instance: string, lines: string[]): Call => sabCall(instance, [['mode', 'set_config'], ['section', 'misc'], ['keyword', 'schedlines'], ['value', lines.length ? `${lines.join(',')},` : '']]);

export async function sabRun<T = unknown>(c: Call): Promise<T> {
  const answer = await request<T>(c.method, c.path, c.body, undefined, c.risky);
  const a = answer as { status?: unknown; error?: unknown } | null;
  if (a && typeof a === 'object' && a.status === false) throw new Error(typeof a.error === 'string' && a.error ? a.error : t('sab.refused'));
  return answer;
}

export const nzbPriorities = () => named('sab.prio', '-100', '-2', '-1', '0', '1', '2');

export const processing = () => named('sab.pp', '', '0', '1', '2', '3');


export const clearWarningsCall = (instance: string): Call => sabCall(instance, [['mode', 'warnings'], ['name', 'clear']]);

export const sectionCall = (instance: string, section: string): Call => sabCall(instance, [['mode', 'get_config'], ['section', section]]);

export const scriptsCall = (instance: string): Call => sabCall(instance, [['mode', 'get_scripts']]);

export const previewCall = (instance: string, d: SorterDraft, jobName: string): Call =>
  sabCall(instance, [['mode', 'eval_sort'], ['sort_string', d.sort_string], ['job_name', jobName], ['multipart_label', d.multipart_label]]);

export const statsCall = (instance: string): Call => sabCall(instance, [['mode', 'server_stats']]);

export const queueCall = (instance: string): Call => sabCall(instance, [['mode', 'queue'], ['limit', '1']]);

export function listOf(answer: unknown, section: string): Record<string, unknown>[] {
  const list = unwrapConfig(answer)[section] as unknown;
  return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
}

export class SabLoginNeeded extends Error {
  constructor() {
    super(t('sab.loginNeeded'));
  }
}

export async function sabWeb(instance: string, path: string, params: [string, string][] = []): Promise<string> {
  const res = await fetch(`/api/i/${encodeURIComponent(instance)}/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Arrhub': '1' }, credentials: 'same-origin', redirect: 'manual' });
  if (res.type === 'opaqueredirect') throw new SabLoginNeeded();
  const body = await res.text();
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status, res.statusText, res.headers.get('Content-Type'), body));
  return body;
}

async function sabPost(instance: string, path: string, params: [string, string][], page: string): Promise<string> {
  const token = /var csrfToken = .([0-9a-f]{64})/.exec(page)?.[1];
  if (!token) throw new Error(t('sab.tooOld'));
  const res = await fetch(`/api/i/${encodeURIComponent(instance)}/${path}`, {
    method: 'POST',
    headers: { 'X-Arrhub': '1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: String(new URLSearchParams([...params, ['csrf_token', token]])),
    credentials: 'same-origin',
    redirect: 'manual',
  });
  if (res.type === 'opaqueredirect') return '';
  const body = await res.text();
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status, res.statusText, res.headers.get('Content-Type'), body));
  return body;
}

export const sabWebAction = async (instance: string, path: string, params: [string, string][]): Promise<string> => sabPost(instance, path, params, await sabWeb(instance, 'config'));

export const sabProtected = ['api_warnings', 'verify_xff_header', 'xff_trusted_hosts'];

export async function saveSpecial(instance: string, changes: Change[]): Promise<void> {
  const page = await sabWeb(instance, 'config/special');
  const values = new Map([...page.matchAll(/<input type="checkbox" name="(\w+)" id="\w+" value="1"( checked="checked")?/g)].map(([, name, on]): [string, string] => [name, on ? '1' : '0']));
  if (!values.size) throw new Error(t('sab.specialUnknown'));
  for (const c of changes) values.set(c.key, c.value);
  const body = await sabPost(instance, 'config/special/save', [...values], page);
  if (!body) throw new SabLoginNeeded();
  const answer = JSON.parse(body) as { status?: boolean; error?: string };
  if (answer.status !== true) throw new Error(answer.error ?? t('sab.notSaved'));
}

export const clearServerCounters = (instance: string, server: string) => sabWebAction(instance, 'config/server/clear_server', [['server', server]]);

export const serverVerify = () => named('sab.verify', '0', '1', '2', '3');

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

const utcDay = (s: string): Date | null => {
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(d.getTime()) && isoDay(d) === s ? d : null;
};

export function lastDays(now: Date): { start: string; end: string } {
  const end = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  return { start: isoDay(new Date(end.getTime() - 30 * 86400000)), end: isoDay(end) };
}

export function dailySeries(daily: Record<string, number> | undefined, start: string, end: string): { date: string; bytes: number }[] {
  const from = utcDay(start);
  const to = utcDay(end);
  if (!from || !to || from > to) return [];
  const first = Math.max(from.getTime(), to.getTime() - 365 * 86400000);
  const out: { date: string; bytes: number }[] = [];
  for (let t = first; t <= to.getTime(); t += 86400000) {
    const date = isoDay(new Date(t));
    out.push({ date, bytes: Number(daily?.[date] ?? 0) });
  }
  return out;
}

type PatternRow = { meaning: string; patterns: string[]; result: string };

export const sortPatternKey = (): { label: string; rows: PatternRow[] }[] => {
  const names = t('sab.key.names');
  const dotted = names.replace(/(\w) (?=\w)/g, '$1.');
  const under = names.replace(/(\w) (?=\w)/g, '$1_');
  const adjusted = (v: string) => t('sab.key.adjusted', { names: v });
  const episode = t('sab.key.episodeName');
  const original = t('sab.key.originalJob');
  const property = t('sab.key.property');
  return [
    { label: t('sab.key.label'), rows: [
      { meaning: t('sab.key.title'), patterns: ['%sn'], result: adjusted(names) },
      { meaning: '', patterns: ['%s.n'], result: adjusted(dotted) },
      { meaning: '', patterns: ['%s_n'], result: adjusted(under) },
      { meaning: t('sab.key.title'), patterns: ['%title', '%t', '%sN'], result: names },
      { meaning: '', patterns: ['%.title', '%.t', '%s.N'], result: dotted },
      { meaning: '', patterns: ['%_title', '%_t', '%s_N'], result: under },
      { meaning: t('sab.key.resolution'), patterns: ['%r'], result: '1080p' },
      { meaning: t('sab.key.year'), patterns: ['%y'], result: '2021' },
      { meaning: t('sab.key.decade'), patterns: ['%decade'], result: '20' },
      { meaning: '', patterns: ['%0decade'], result: '2020' },
      { meaning: t('sab.key.month'), patterns: ['%m'], result: '1' },
      { meaning: '', patterns: ['%0m'], result: '01' },
      { meaning: t('sab.key.day'), patterns: ['%d'], result: '2' },
      { meaning: '', patterns: ['%0d'], result: '02' },
      { meaning: t('sab.key.season'), patterns: ['%s'], result: '1' },
      { meaning: '', patterns: ['%0s'], result: '01' },
      { meaning: t('sab.key.episode'), patterns: ['%e'], result: '5' },
      { meaning: '', patterns: ['%0e'], result: '05' },
      { meaning: episode, patterns: ['%en'], result: episode },
      { meaning: '', patterns: ['%e.n'], result: episode.replace(/ /g, '.') },
      { meaning: '', patterns: ['%e_n'], result: episode.replace(/ /g, '.') },
      { meaning: t('sab.key.extension'), patterns: ['%ext'], result: 'avi' },
      { meaning: t('sab.key.originalFile'), patterns: ['%fn'], result: t('sab.key.file') },
      { meaning: original, patterns: ['%dn'], result: original },
      { meaning: t('sab.key.lower'), patterns: ['{TEXT}'], result: 'text' },
    ] },
    { label: t('sab.key.multipart'), rows: [{ meaning: t('sab.key.part'), patterns: ['%1'], result: '1' }] },
    { label: 'GuessIt', rows: [
      { meaning: t('sab.key.anyProperty'), patterns: ['%GI<property>'], result: `GuessIt ${property}` },
      { meaning: '', patterns: ['%G.I<property>'], result: `GuessIt.${property}` },
      { meaning: '', patterns: ['%G_I<property>'], result: `GuessIt_${property}` },
      { meaning: t('sab.key.example'), patterns: ['%GI<audio_codec>'], result: 'DTS' },
    ] },
  ];
};
