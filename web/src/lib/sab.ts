import { sabCall, type Call } from './activity.ts';
import { ApiError, errorMessage, request } from './api.ts';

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

type SabKind = 'switch' | 'number' | 'text' | 'secret' | 'select' | 'list' | 'script' | 'cats';

export type SabField = { section: string; key: string; label: string; kind: SabKind; options?: { value: string; name: string }[]; restart?: boolean; help?: string };

export type SabGroup = { label: string; fields: SabField[]; test?: string; defaults?: boolean; backup?: boolean };

type SabArea = { key: string; label: string; groups: SabGroup[]; locked?: string[]; note?: string };

export type SabConfig = Record<string, Record<string, unknown> | undefined>;

export type Change = { section: string; key: string; value: string };

export const sabLockedKeys = [
  'host', 'port', 'https_port', 'enable_https', 'https_cert', 'https_key', 'https_chain', 'api_key', 'nzb_key',
  'username', 'password', 'url_base', 'host_whitelist', 'local_ranges', 'inet_exposure', 'disable_api_key',
];

export const isLocked = (section: string, key: string): boolean => section.toLowerCase() === 'misc' && sabLockedKeys.includes(key.toLowerCase());

const f = (section: string, key: string, label: string, kind: SabKind, extra: Partial<SabField> = {}): SabField => ({ section, key, label, kind, ...extra });
const opts = (...pairs: [string, string][]) => pairs.map(([value, name]) => ({ value, name }));
const dupes = opts(['0', 'Off'], ['4', 'Tag job'], ['2', 'Pause'], ['3', 'Fail job (move to History)'], ['1', 'Discard']);
const pauseFail = opts(['0', 'Off'], ['1', 'Pause'], ['2', 'Fail job (move to History)']);
const noScript = opts(['None', 'None']);

const languages = opts(
  ['cs', 'Čeština'], ['da', 'Dansk'], ['de', 'Deutsch'], ['en', 'English'], ['es', 'Español'], ['fi', 'Suomi'], ['fr', 'Français'], ['he', 'עברית'], ['it', 'Italiano'],
  ['nb', 'Norsk bokmål'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['pt_BR', 'Português Brasileiro'], ['ro', 'Română'], ['ru', 'Русский'], ['sr', 'Српски'], ['sv', 'Svenska'], ['tr', 'Türkçe'], ['zh_CN', '简体中文'],
);

const general: SabGroup[] = [
  { label: 'Web server', fields: [
    f('misc', 'web_dir', 'Web interface', 'select', { options: opts(['Glitter', 'Glitter']) }),
    f('misc', 'web_color', 'Color scheme', 'select', { options: opts(['Auto', 'Auto'], ['Light', 'Light'], ['Night', 'Night']) }),
    f('misc', 'language', 'Language', 'select', { options: languages }),
  ] },
  { label: 'Switches', fields: [
    f('misc', 'auto_browser', 'Launch browser on start', 'switch'),
    f('misc', 'check_new_rel', 'Check for new release', 'select', { options: opts(['0', 'Off'], ['1', 'On'], ['2', 'Also test releases']) }),
    f('misc', 'enable_https_verification', 'HTTPS certificate verification', 'switch'),
    f('misc', 'socks5_proxy_url', 'SOCKS5 proxy', 'secret', { restart: true }),
  ] },
  { label: 'Tuning', fields: [
    f('misc', 'bandwidth_max', 'Maximum line speed', 'text', { help: 'For example 100M. Empty means no limit set.' }),
    f('misc', 'bandwidth_perc', 'Percentage of line speed', 'number'),
    f('misc', 'cache_limit', 'Article cache limit', 'text', { help: 'For example 500M.' }),
  ] },
  { label: 'Backup', fields: [], backup: true },
];

const folders: SabGroup[] = [
  { label: 'User folders', fields: [
    f('misc', 'download_dir', 'Temporary download folder', 'text'),
    f('misc', 'download_free', 'Minimum free space for the temporary download folder', 'text'),
    f('misc', 'complete_dir', 'Completed download folder', 'text'),
    f('misc', 'complete_free', 'Minimum free space for the completed download folder', 'text'),
    f('misc', 'fulldisk_autoresume', 'Auto resume', 'switch'),
    f('misc', 'permissions', 'Permissions for completed downloads', 'text'),
    f('misc', 'dirscan_dir', 'Watched folder', 'text'),
    f('misc', 'dirscan_speed', 'Watched folder scan speed in seconds', 'number'),
    f('misc', 'script_dir', 'Scripts folder', 'text'),
    f('misc', 'email_dir', 'Email templates folder', 'text'),
    f('misc', 'password_file', 'Password file', 'text'),
  ] },
  { label: 'System folders', fields: [
    f('misc', 'admin_dir', 'Administrative folder', 'text'),
    f('misc', 'backup_dir', 'Backup folder', 'text'),
    f('misc', 'log_dir', 'Log folder', 'text'),
    f('misc', 'nzb_backup_dir', '.nzb backup folder', 'text'),
  ] },
];

const switches: SabGroup[] = [
  { label: 'Server', defaults: true, fields: [
    f('misc', 'max_art_tries', 'Maximum retries', 'number'),
    f('misc', 'auto_disconnect', 'Disconnect on empty queue', 'switch'),
  ] },
  { label: 'Queue', defaults: true, fields: [
    f('misc', 'pre_script', 'Pre-queue script', 'script', { options: noScript }),
    f('misc', 'end_queue_script', 'On queue finish script', 'script', { options: noScript }),
    f('misc', 'propagation_delay', 'Propagation delay in minutes', 'number'),
    f('misc', 'top_only', 'Only get articles for top of queue', 'switch'),
    f('misc', 'pre_check', 'Check before download', 'switch'),
    f('misc', 'fail_hopeless_jobs', 'Abort jobs that cannot be completed', 'switch'),
    f('misc', 'no_dupes', 'Identical download detection', 'select', { options: dupes }),
    f('misc', 'no_smart_dupes', 'Smart duplicate detection', 'select', { options: dupes }),
    f('misc', 'dupes_propercheck', 'Allow proper releases', 'switch'),
    f('misc', 'pause_on_pwrar', 'Action when encrypted RAR is downloaded', 'select', { options: pauseFail }),
    f('misc', 'unwanted_extensions_mode', 'Unwanted extensions mode', 'select', { options: opts(['0', 'Blacklist'], ['1', 'Whitelist']) }),
    f('misc', 'unwanted_extensions', 'Unwanted extensions', 'list'),
    f('misc', 'action_on_unwanted_extensions', 'Action when unwanted extension detected', 'select', { options: pauseFail }),
    f('misc', 'auto_sort', 'Automatically sort queue', 'select', {
      options: opts(['', 'None'], ['remaining asc', 'Age'], ['remaining_bytes asc', 'Remaining size'], ['avg_age desc', 'Age (oldest first)'], ['avg_age asc', 'Age (newest first)'], ['name asc', 'Name A-Z'], ['name desc', 'Name Z-A'], ['size asc', 'Size smallest first'], ['size desc', 'Size largest first']),
    }),
    f('misc', 'direct_unpack', 'Direct unpack', 'switch'),
  ] },
  { label: 'Post processing', defaults: true, fields: [
    f('misc', 'pause_on_post_processing', 'Pause downloading during post-processing', 'switch'),
    f('misc', 'enable_all_par', 'Download all par2 files', 'switch'),
    f('misc', 'nice', 'Nice parameters', 'text', { restart: true }),
    f('misc', 'ionice', 'IONice parameters', 'text', { restart: true }),
    f('misc', 'win_process_prio', 'Process priority (Windows)', 'select', { options: opts(['4', 'High'], ['3', 'Normal'], ['2', 'Low'], ['1', 'Idle']) }),
    f('misc', 'par_option', 'Extra PAR2 parameters', 'text'),
    f('misc', 'sfv_check', 'Enable SFV-based checks', 'switch'),
    f('misc', 'safe_postproc', 'Post-process only verified jobs', 'switch'),
    f('misc', 'enable_recursive', 'Enable recursive unpacking', 'switch'),
    f('misc', 'flat_unpack', 'Ignore any folders inside archives', 'switch'),
    f('misc', 'script_can_fail', 'Post-processing script can flag job as failed', 'switch'),
    f('misc', 'ignore_samples', 'Ignore samples', 'switch'),
    f('misc', 'deobfuscate_final_filenames', 'Deobfuscate final filenames', 'switch'),
    f('misc', 'cleanup_list', 'Cleanup list', 'list'),
    f('misc', 'history_retention_option', 'History retention', 'select', {
      options: opts(['all', 'Keep all jobs'], ['number-archive', 'Keep last N jobs, archive the rest'], ['number-delete', 'Keep last N jobs, delete the rest'], ['days-archive', 'Keep jobs of N days, archive the rest'], ['days-delete', 'Keep jobs of N days, delete the rest'], ['all-archive', 'Archive all completed jobs'], ['all-delete', 'Delete all completed jobs']),
    }),
    f('misc', 'history_retention_number', 'History retention number (N)', 'number'),
  ] },
  { label: 'Naming', defaults: true, fields: [
    f('misc', 'folder_rename', 'Enable folder rename', 'switch'),
    f('misc', 'replace_spaces', 'Replace spaces in folder name', 'switch'),
    f('misc', 'replace_underscores', 'Replace underscores in folder name', 'switch'),
    f('misc', 'replace_dots', 'Replace dots in folder name', 'switch'),
    f('misc', 'sanitize_safe', 'Make Windows compatible', 'switch'),
  ] },
  { label: 'Quota', defaults: true, fields: [
    f('misc', 'quota_size', 'Size', 'text', { help: 'For example 500G. Empty means no quota.' }),
    f('misc', 'quota_period', 'Quota period', 'select', { options: opts(['d', 'Day'], ['w', 'Week'], ['m', 'Month'], ['x', 'Manual']) }),
    f('misc', 'quota_day', 'Reset day', 'text'),
    f('misc', 'quota_resume', 'Auto resume', 'switch'),
  ] },
];

export const notifyEvents: [string, string][] = [
  ['startup', 'Startup / Shutdown'], ['pause_resume', 'Pause / Resume'], ['download', 'Added NZB'], ['pp', 'Post-processing started'], ['complete', 'Job finished'],
  ['failed', 'Job failed'], ['warning', 'Warning'], ['error', 'Error'], ['disk_full', 'Disk full'], ['queue_done', 'Queue finished'], ['new_login', 'User logged in'],
  ['quota', 'Quota'], ['other', 'Other messages'],
];

const levels = opts(['-3', 'Off'], ['-2', 'Very low'], ['-1', 'Moderate'], ['0', 'Normal'], ['1', 'High'], ['2', 'Emergency']);
const eventSwitches = (s: string) => notifyEvents.map(([e, label]) => f(s, `${s}_prio_${e}`, label, 'switch'));
const eventLevels = (s: string) => notifyEvents.map(([e, label]) => f(s, `${s}_prio_${e}`, label, 'select', { options: levels }));
const cats = (s: string, key = `${s}_cats`) => f(s, key, 'Categories', 'cats');

const notifications: SabGroup[] = [
  { label: 'Email', test: 'test_email', fields: [
    f('misc', 'email_endjob', 'Email notification on job completion', 'select', { options: opts(['0', 'Never'], ['1', 'Always'], ['2', 'Error-only']) }),
    f('misc', 'email_full', 'Disk full notifications', 'switch'),
    f('misc', 'email_rss', 'Send RSS notifications', 'switch'),
    cats('misc', 'email_cats'),
    f('misc', 'email_server', 'SMTP server', 'text'),
    f('misc', 'email_to', 'Email recipient', 'list'),
    f('misc', 'email_from', 'Email sender', 'text'),
    f('misc', 'email_account', 'Account username (optional)', 'text'),
    f('misc', 'email_pwd', 'Account password (optional)', 'secret'),
  ] },
  { label: 'Apprise', test: 'test_apprise', fields: [
    f('apprise', 'apprise_enable', 'Enable Apprise notifications', 'switch'),
    cats('apprise'),
    f('apprise', 'apprise_urls', 'Default Apprise URLs', 'secret'),
    ...notifyEvents.flatMap(([e, label]) => [
      f('apprise', `apprise_target_${e}_enable`, label, 'switch'),
      f('apprise', `apprise_target_${e}`, `${label}: own URLs`, 'secret', { help: 'Empty uses the default URLs.' }),
    ]),
  ] },
  { label: 'Notification script', test: 'test_nscript', fields: [
    f('nscript', 'nscript_enable', 'Enable notification script', 'switch'),
    cats('nscript'),
    f('nscript', 'nscript_script', 'Script', 'script', { options: opts(['', 'None']) }),
    f('nscript', 'nscript_parameters', 'Parameters', 'text'),
    ...eventSwitches('nscript'),
  ] },
  { label: 'Prowl', test: 'test_prowl', fields: [
    f('prowl', 'prowl_enable', 'Enable Prowl notifications', 'switch'),
    cats('prowl'),
    f('prowl', 'prowl_apikey', 'API key for Prowl', 'secret'),
    ...eventLevels('prowl'),
  ] },
  { label: 'Pushover', test: 'test_pushover', fields: [
    f('pushover', 'pushover_enable', 'Enable Pushover notifications', 'switch'),
    cats('pushover'),
    f('pushover', 'pushover_token', 'Application token', 'secret'),
    f('pushover', 'pushover_userkey', 'User key', 'secret'),
    f('pushover', 'pushover_device', 'Devices', 'text'),
    f('pushover', 'pushover_emergency_retry', 'Emergency retry in seconds', 'number'),
    f('pushover', 'pushover_emergency_expire', 'Emergency expire in seconds', 'number'),
    ...eventLevels('pushover'),
  ] },
  { label: 'Pushbullet', test: 'test_pushbullet', fields: [
    f('pushbullet', 'pushbullet_enable', 'Enable Pushbullet notifications', 'switch'),
    cats('pushbullet'),
    f('pushbullet', 'pushbullet_apikey', 'Personal API key', 'secret'),
    f('pushbullet', 'pushbullet_device', 'Device', 'text'),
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
  ['html_login', 'on'],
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
  ['assembler_max_queue_size', '12'],
  ['switchinterval', '0.005'],
  ['direct_unpack_threads', '3'],
  ['selftest_host', 'self-test.sabnzbd.org'],
  ['ssdp_broadcast_interval', '15'],
  ['unrar_parameters', ''],
  ['outgoing_nntp_ip', ''],
  ['rss_odd_titles', 'nzbindex.nl/, nzbindex.com/, nzbclub.com/'],
  ['quick_check_ext_ignore', 'nfo, sfv, srr'],
  ['ext_rename_ignore', ''],
];

const special: SabGroup[] = [
  { label: 'Switches', fields: specialSwitches.map(([k, d]) => f('misc', k, k, 'switch', { help: `Default: ${d}` })) },
  { label: 'Values', fields: specialValues.map(([k, d]) => f('misc', k, k, ['rss_odd_titles', 'quick_check_ext_ignore', 'ext_rename_ignore'].includes(k) ? 'list' : 'text', { help: `Default: ${d || 'empty'}` })) },
];

export const sabAreas: SabArea[] = [
  { key: 'general', label: 'General', groups: general, locked: ['host', 'port', 'enable_https', 'https_port', 'https_cert', 'https_key', 'https_chain', 'username', 'password', 'inet_exposure', 'api_key', 'nzb_key'] },
  { key: 'folders', label: 'Folders', groups: folders },
  { key: 'switches', label: 'Switches', groups: switches },
  { key: 'notifications', label: 'Notifications', groups: notifications },
  {
    key: 'special',
    label: 'Special',
    groups: special,
    locked: ['url_base', 'host_whitelist', 'local_ranges'],
    note: 'Rarely used options. Check the SABnzbd wiki before you change them, some have serious side effects.',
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

export const retypeHint = (e: unknown): string => (e instanceof ApiError && e.status === 400 && /password|control characters/.test(e.message) ? e.message : '');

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

export const setConfigCall = (instance: string, c: Change): Call => sabCall(instance, [['mode', 'set_config'], ['section', c.section], ['keyword', c.key], ['value', c.value]]);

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
  if (a && typeof a === 'object' && a.result === true) return { ok: true, message: message || 'Connection successful' };
  return { ok: false, message: message || 'SABnzbd did not answer the test' };
}

export const deleteCall = (instance: string, section: 'servers' | 'categories' | 'sorters', name: string): Call => sabCall(instance, [['mode', 'del_config'], ['section', section], ['keyword', name]]);

export type CategoryDraft = Record<string, string>;

export function categoryDraftOf(cat?: Record<string, unknown>): CategoryDraft {
  const text = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));
  return { name: text(cat?.name), pp: text(cat?.pp), script: cat ? text(cat.script) : 'Default', dir: text(cat?.dir), priority: cat ? text(cat.priority) : '-100', newzbin: text(cat?.newzbin) };
}

export function categoryCall(instance: string, draft: CategoryDraft, name: string): Call {
  return sabCall(instance, [['mode', 'set_config'], ['section', 'categories'], ['name', name || draft.name], ...(['pp', 'script', 'dir', 'newzbin', 'priority'] as const).map((k): [string, string] => [k, draft[k]])]);
}

export const categoryLocked = (name: string): boolean => name === '*';

export type SorterDraft = { name: string; is_active: boolean; sort_string: string; sort_cats: string[]; sort_type: string[]; min_size: string; multipart_label: string };

export const sortTypes = opts(['0', 'All'], ['1', 'TV'], ['2', 'Date'], ['3', 'Movie'], ['4', 'Unknown']);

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

export const scheduleActions: ScheduleAction[] = [
  { value: 'resume', label: 'Resume', argument: 'none' },
  { value: 'pause', label: 'Pause', argument: 'none' },
  { value: 'pause_all', label: 'Pause all, also post-processing', argument: 'none' },
  { value: 'shutdown', label: 'Shutdown SABnzbd', argument: 'none' },
  { value: 'restart', label: 'Restart SABnzbd', argument: 'none' },
  { value: 'speedlimit', label: 'Set speed limit', argument: 'speed' },
  { value: 'pause_post', label: 'Pause post-processing', argument: 'none' },
  { value: 'resume_post', label: 'Resume post-processing', argument: 'none' },
  { value: 'scan_folder', label: 'Scan watched folder', argument: 'none' },
  { value: 'rss_scan', label: 'Read RSS feeds', argument: 'none' },
  { value: 'create_backup', label: 'Create backup', argument: 'none' },
  { value: 'remove_failed', label: 'Remove failed jobs', argument: 'none' },
  { value: 'remove_completed', label: 'Remove completed jobs', argument: 'none' },
  { value: 'pause_all_low', label: 'Pause low priority jobs', argument: 'none' },
  { value: 'pause_all_normal', label: 'Pause normal priority jobs', argument: 'none' },
  { value: 'pause_all_high', label: 'Pause high priority jobs', argument: 'none' },
  { value: 'resume_all_low', label: 'Resume low priority jobs', argument: 'none' },
  { value: 'resume_all_normal', label: 'Resume normal priority jobs', argument: 'none' },
  { value: 'resume_all_high', label: 'Resume high priority jobs', argument: 'none' },
  { value: 'enable_quota', label: 'Enable quota', argument: 'none' },
  { value: 'disable_quota', label: 'Disable quota', argument: 'none' },
  { value: 'pause_cat', label: 'Pause category', argument: 'category' },
  { value: 'resume_cat', label: 'Resume category', argument: 'category' },
  { value: 'enable_server', label: 'Enable server', argument: 'server' },
  { value: 'disable_server', label: 'Disable server', argument: 'server' },
];

export type ScheduleDraft = { enabled: boolean; hour: string; minute: string; days: string; action: string; arguments: string };

export const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const newSchedule = (): ScheduleDraft => ({ enabled: true, hour: '00', minute: '00', days: '1234567', action: 'resume', arguments: '' });

export function scheduleOf(line: string): ScheduleDraft {
  const [enabled = '', minute = '', hour = '', days = '', action = '', ...rest] = line.trim().split(/\s+/);
  return { enabled: enabled === '1', hour, minute, days, action, arguments: rest.join(' ') };
}

export const scheduleLine = (d: ScheduleDraft): string => `${d.enabled ? 1 : 0} ${Number(d.minute)} ${Number(d.hour)} ${d.days} ${d.action} ${d.arguments.trim()}`.trim();

export function scheduleProblem(d: ScheduleDraft): string {
  const inRange = (v: string | number, max: number) => /^\d{1,2}$/.test(String(v).trim()) && Number(v) <= max;
  if (!inRange(d.hour, 23) || !inRange(d.minute, 59)) return 'Enter a time between 00:00 and 23:59.';
  if (!d.days) return 'Choose at least one day.';
  const action = scheduleActions.find((a) => a.value === d.action);
  if (!action) return 'Choose an action.';
  if (d.arguments.includes(',')) return 'The argument cannot contain a comma.';
  if (action.argument !== 'none' && action.argument !== 'speed' && !d.arguments.trim()) return `${action.label} needs a ${action.argument}.`;
  return '';
}

export const daysText = (days: string): string => (days === '1234567' ? 'Daily' : days === '12345' ? 'Weekdays' : days === '67' ? 'Weekends' : [...days].map((d) => dayNames[Number(d) - 1] ?? '?').join(', '));

export const schedulesCall = (instance: string, lines: string[]): Call => sabCall(instance, [['mode', 'set_config'], ['section', 'misc'], ['keyword', 'schedlines'], ['value', lines.length ? `${lines.join(',')},` : '']]);

export async function sabRun<T = unknown>(c: Call): Promise<T> {
  const answer = await request<T>(c.method, c.path, c.body);
  const a = answer as { status?: unknown; error?: unknown } | null;
  if (a && typeof a === 'object' && a.status === false) throw new Error(typeof a.error === 'string' && a.error ? a.error : 'SABnzbd refused the request');
  return answer;
}

export const nzbPriorities = opts(['-100', 'Default'], ['-2', 'Paused'], ['-1', 'Low'], ['0', 'Normal'], ['1', 'High'], ['2', 'Force']);

export const processing = opts(['', 'Default'], ['0', 'Download'], ['1', '+Repair'], ['2', '+Unpack'], ['3', '+Delete']);

export const restartCall = (instance: string): Call => sabCall(instance, [['mode', 'restart']]);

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

export const sabLoginNeeded = 'SABnzbd asks for its own login on this page. arrhub reaches SABnzbd only through its API key, so use SABnzbd itself for this or remove the login of SABnzbd.';

export async function sabWeb(instance: string, path: string, params: [string, string][] = []): Promise<string> {
  const res = await fetch(`/api/i/${encodeURIComponent(instance)}/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Arrhub': '1' }, credentials: 'same-origin', redirect: 'manual' });
  if (res.type === 'opaqueredirect') throw new Error(sabLoginNeeded);
  const body = await res.text();
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status, res.statusText, res.headers.get('Content-Type'), body));
  return body;
}

export async function sabWebAction(instance: string, path: string, params: [string, string][]): Promise<void> {
  await sabWeb(instance, 'config/');
  try {
    await sabWeb(instance, path, params);
  } catch (e) {
    if (!(e instanceof Error) || e.message !== sabLoginNeeded) throw e;
  }
}

export const clearServerCounters = (instance: string, server: string): Promise<void> => sabWebAction(instance, 'config/server/clrServer', [['server', server]]);

export const serverVerify = opts(['0', 'Disabled'], ['1', 'Minimal'], ['2', 'Medium'], ['3', 'Strict']);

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

export const sortPatternKey: { label: string; rows: PatternRow[] }[] = [
  { label: 'Pattern key', rows: [
    { meaning: 'Title', patterns: ['%sn'], result: 'Movie Name / Show Name (case-adjusted)' },
    { meaning: '', patterns: ['%s.n'], result: 'Movie.Name / Show.Name (case-adjusted)' },
    { meaning: '', patterns: ['%s_n'], result: 'Movie_Name / Show_Name (case-adjusted)' },
    { meaning: 'Title', patterns: ['%title', '%t', '%sN'], result: 'Movie Name / Show Name' },
    { meaning: '', patterns: ['%.title', '%.t', '%s.N'], result: 'Movie.Name / Show.Name' },
    { meaning: '', patterns: ['%_title', '%_t', '%s_N'], result: 'Movie_Name / Show_Name' },
    { meaning: 'Resolution', patterns: ['%r'], result: '1080p' },
    { meaning: 'Year', patterns: ['%y'], result: '2021' },
    { meaning: 'Decade', patterns: ['%decade'], result: '20' },
    { meaning: '', patterns: ['%0decade'], result: '2020' },
    { meaning: 'Month', patterns: ['%m'], result: '1' },
    { meaning: '', patterns: ['%0m'], result: '01' },
    { meaning: 'Day of month', patterns: ['%d'], result: '2' },
    { meaning: '', patterns: ['%0d'], result: '02' },
    { meaning: 'Season Number', patterns: ['%s'], result: '1' },
    { meaning: '', patterns: ['%0s'], result: '01' },
    { meaning: 'Episode Number', patterns: ['%e'], result: '5' },
    { meaning: '', patterns: ['%0e'], result: '05' },
    { meaning: 'Episode Name', patterns: ['%en'], result: 'Episode Name' },
    { meaning: '', patterns: ['%e.n'], result: 'Episode.Name' },
    { meaning: '', patterns: ['%e_n'], result: 'Episode_Name' },
    { meaning: 'Extension', patterns: ['%ext'], result: 'avi' },
    { meaning: 'Original Filename', patterns: ['%fn'], result: 'file' },
    { meaning: 'Original Job Name', patterns: ['%dn'], result: 'Original Job Name' },
    { meaning: 'Lower Case', patterns: ['{TEXT}'], result: 'text' },
  ] },
  { label: 'Multi-part Label', rows: [{ meaning: 'Part Number', patterns: ['%1'], result: '1' }] },
  { label: 'GuessIt', rows: [
    { meaning: 'Any property', patterns: ['%GI<property>'], result: 'GuessIt Property' },
    { meaning: '', patterns: ['%G.I<property>'], result: 'GuessIt.Property' },
    { meaning: '', patterns: ['%G_I<property>'], result: 'GuessIt_Property' },
    { meaning: 'Example', patterns: ['%GI<audio_codec>'], result: 'DTS' },
  ] },
];
