import { sabCall, type Call } from './activity.ts';
import { request } from './api.ts';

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

export type SabKind = 'switch' | 'number' | 'text' | 'secret' | 'select' | 'list';

export type SabField = { section: string; key: string; label: string; kind: SabKind; options?: { value: string; name: string }[]; restart?: boolean; help?: string };

export type SabArea = { key: string; label: string; fields: SabField[] };

export type SabConfig = Record<string, Record<string, unknown> | undefined>;

export type Change = { section: string; key: string; value: string };

export const sabLockedKeys = [
  'host', 'port', 'https_port', 'enable_https', 'https_cert', 'https_key', 'https_chain', 'api_key', 'nzb_key',
  'username', 'password', 'url_base', 'host_whitelist', 'local_ranges', 'inet_exposure',
];

export const isLocked = (section: string, key: string): boolean => section.toLowerCase() === 'misc' && sabLockedKeys.includes(key.toLowerCase());

const f = (section: string, key: string, label: string, kind: SabKind, extra: Partial<SabField> = {}): SabField => ({ section, key, label, kind, ...extra });
const opts = (...pairs: [string, string][]) => pairs.map(([value, name]) => ({ value, name }));
const offOn = opts(['0', 'Off'], ['1', 'On']);
const dupes = opts(['0', 'Off'], ['4', 'Tag job'], ['2', 'Pause'], ['3', 'Fail job (move to History)'], ['1', 'Discard']);
const pauseFail = opts(['0', 'Off'], ['1', 'Pause'], ['2', 'Fail job (move to History)']);

const general: SabField[] = [
  f('misc', 'language', 'Language', 'text', { help: 'Language code, for example en or de.' }),
  f('misc', 'web_dir', 'Web interface', 'text'),
  f('misc', 'check_new_rel', 'Check for updates', 'select', { options: opts(['0', 'Off'], ['1', 'On'], ['2', 'Also test releases']) }),
  f('misc', 'auto_browser', 'Launch browser on start', 'switch'),
  f('misc', 'enable_https_verification', 'Verify certificates', 'switch'),
  f('misc', 'socks5_proxy_url', 'SOCKS5 proxy URL', 'secret', { restart: true }),
  f('misc', 'bandwidth_max', 'Maximum line speed', 'text', { help: 'For example 100M. Empty means no limit set.' }),
  f('misc', 'bandwidth_perc', 'Speed limit in percent of the line speed', 'number'),
  f('misc', 'cache_limit', 'Article cache limit', 'text', { help: 'For example 500M.' }),
];

const folders: SabField[] = [
  f('misc', 'download_dir', 'Temporary download folder', 'text'),
  f('misc', 'download_free', 'Pause when free space is below', 'text'),
  f('misc', 'complete_dir', 'Completed download folder', 'text'),
  f('misc', 'complete_free', 'Pause when free space is below', 'text'),
  f('misc', 'fulldisk_autoresume', 'Resume when space is free again', 'switch'),
  f('misc', 'permissions', 'Permissions for completed downloads', 'text'),
  f('misc', 'dirscan_dir', 'Watched folder', 'text'),
  f('misc', 'dirscan_speed', 'Watched folder scan interval in seconds', 'number'),
  f('misc', 'script_dir', 'Scripts folder', 'text'),
  f('misc', 'email_dir', 'Email templates folder', 'text'),
  f('misc', 'password_file', 'Password file', 'text'),
  f('misc', 'admin_dir', 'Administrative folder', 'text'),
  f('misc', 'backup_dir', 'Automatic backup folder', 'text'),
  f('misc', 'log_dir', 'Log folder', 'text'),
  f('misc', 'nzb_backup_dir', 'NZB backup folder', 'text'),
];

const switches: SabField[] = [
  f('misc', 'max_art_tries', 'Maximum retries', 'number'),
  f('misc', 'auto_disconnect', 'Disconnect when queue is empty', 'switch'),
  f('misc', 'pre_script', 'Pre-queue script', 'text', { help: 'Name of a script in the scripts folder, or None.' }),
  f('misc', 'end_queue_script', 'Queue-complete script', 'text', { help: 'Name of a script in the scripts folder, or None.' }),
  f('misc', 'propagation_delay', 'Post-queue delay in minutes', 'number'),
  f('misc', 'top_only', 'Only get articles for top of queue', 'switch'),
  f('misc', 'pre_check', 'Check before download', 'switch'),
  f('misc', 'fail_hopeless_jobs', 'Abort jobs that cannot be completed', 'switch'),
  f('misc', 'no_dupes', 'Detect duplicate downloads', 'select', { options: dupes }),
  f('misc', 'no_smart_dupes', 'Detect duplicate episodes', 'select', { options: dupes }),
  f('misc', 'dupes_propercheck', 'Allow proper releases', 'switch'),
  f('misc', 'pause_on_pwrar', 'Action when encrypted RAR is downloaded', 'select', { options: pauseFail }),
  f('misc', 'unwanted_extensions', 'Unwanted extensions', 'list'),
  f('misc', 'unwanted_extensions_mode', 'Unwanted extensions mode', 'select', { options: opts(['0', 'Blacklist'], ['1', 'Whitelist']) }),
  f('misc', 'action_on_unwanted_extensions', 'Action when unwanted extension detected', 'select', { options: pauseFail }),
  f('misc', 'auto_sort', 'Sort by', 'select', {
    options: opts(['', 'Default'], ['remaining asc', 'Age'], ['remaining_bytes asc', 'Remaining size'], ['avg_age desc', 'Age (oldest first)'], ['avg_age asc', 'Age (newest first)'], ['name asc', 'Name A-Z'], ['name desc', 'Name Z-A'], ['size asc', 'Size smallest first'], ['size desc', 'Size largest first']),
  }),
  f('misc', 'direct_unpack', 'Enable direct unpack', 'switch'),
  f('misc', 'pause_on_post_processing', 'Pause downloading during post-processing', 'switch'),
  f('misc', 'enable_all_par', 'Download all par2 files', 'switch'),
  f('misc', 'nice', 'Extra par2 parameters (nice)', 'text', { restart: true }),
  f('misc', 'ionice', 'IO priority (ionice)', 'text', { restart: true }),
  f('misc', 'win_process_prio', 'Process priority (Windows)', 'select', { options: opts(['4', 'High'], ['3', 'Normal'], ['2', 'Low'], ['1', 'Idle']) }),
  f('misc', 'par_option', 'Extra par2 parameters', 'text'),
  f('misc', 'sfv_check', 'Enable SFV-based checks', 'switch'),
  f('misc', 'safe_postproc', 'Post-process only verified jobs', 'switch'),
  f('misc', 'enable_recursive', 'Enable recursive unpacking', 'switch'),
  f('misc', 'flat_unpack', 'Ignore folders inside archives', 'switch'),
  f('misc', 'script_can_fail', 'Script can flag job as failed', 'switch'),
  f('misc', 'ignore_samples', 'Ignore sample files', 'switch'),
  f('misc', 'deobfuscate_final_filenames', 'Deobfuscate final filenames', 'switch'),
  f('misc', 'cleanup_list', 'Cleanup list', 'list'),
  f('misc', 'history_retention_option', 'History retention', 'select', {
    options: opts(['all', 'Keep all jobs'], ['number-archive', 'Keep last N jobs, archive the rest'], ['number-delete', 'Keep last N jobs, delete the rest'], ['days-archive', 'Keep jobs of N days, archive the rest'], ['days-delete', 'Keep jobs of N days, delete the rest'], ['all-archive', 'Archive all completed jobs'], ['all-delete', 'Delete all completed jobs']),
  }),
  f('misc', 'history_retention_number', 'History retention number (N)', 'number'),
  f('misc', 'folder_rename', 'Enable folder rename', 'switch'),
  f('misc', 'replace_spaces', 'Replace spaces in folder names', 'switch'),
  f('misc', 'replace_underscores', 'Replace underscores in folder names', 'switch'),
  f('misc', 'replace_dots', 'Replace dots in folder names', 'switch'),
  f('misc', 'sanitize_safe', 'Make Windows compatible', 'switch'),
  f('misc', 'quota_size', 'Size of the quota', 'text', { help: 'For example 500G. Empty means no quota.' }),
  f('misc', 'quota_period', 'Quota period', 'select', { options: opts(['d', 'Day'], ['w', 'Week'], ['m', 'Month'], ['x', 'Manual']) }),
  f('misc', 'quota_day', 'Reset day and time', 'text'),
  f('misc', 'quota_resume', 'Resume at quota reset', 'switch'),
];

const notifications: SabField[] = [
  f('ntfosd', 'ntfosd_enable', 'Desktop notifications', 'switch'),
  f('prowl', 'prowl_enable', 'Prowl', 'switch'),
  f('prowl', 'prowl_apikey', 'Prowl API key', 'secret'),
  f('pushover', 'pushover_enable', 'Pushover', 'switch'),
  f('pushover', 'pushover_token', 'Pushover application token', 'secret'),
  f('pushover', 'pushover_userkey', 'Pushover user key', 'secret'),
  f('pushover', 'pushover_device', 'Pushover device', 'text'),
  f('pushbullet', 'pushbullet_enable', 'Pushbullet', 'switch'),
  f('pushbullet', 'pushbullet_apikey', 'Pushbullet API key', 'secret'),
  f('pushbullet', 'pushbullet_device', 'Pushbullet device', 'text'),
  f('apprise', 'apprise_enable', 'Apprise', 'switch'),
  f('apprise', 'apprise_urls', 'Apprise URLs', 'secret'),
  f('nscript', 'nscript_enable', 'Notification script', 'switch'),
  f('nscript', 'nscript_script', 'Script', 'text'),
  f('nscript', 'nscript_parameters', 'Script parameters', 'text'),
  f('misc', 'email_endjob', 'Email when a job ends', 'switch'),
  f('misc', 'email_full', 'Email when the disk is full', 'switch'),
  f('misc', 'email_rss', 'Email RSS results', 'switch'),
  f('misc', 'email_server', 'Email server', 'text'),
  f('misc', 'email_to', 'Email to', 'list'),
  f('misc', 'email_from', 'Email from', 'text'),
  f('misc', 'email_account', 'Email account', 'text'),
  f('misc', 'email_pwd', 'Email password', 'secret'),
];

export const sabAreas: SabArea[] = [
  { key: 'general', label: 'General', fields: general },
  { key: 'folders', label: 'Folders', fields: folders },
  { key: 'switches', label: 'Switches', fields: switches },
  { key: 'notifications', label: 'Notifications', fields: notifications },
];

const id = (x: { section: string; key: string }) => `${x.section}.${x.key}`;

export const valueOf = (config: SabConfig, field: SabField): unknown => config[field.section]?.[field.key];

export type Draft = Record<string, string | boolean>;

function shown(field: SabField, value: unknown): string | boolean {
  if (field.kind === 'switch') return value === 1 || value === '1' || value === true;
  if (field.kind === 'secret') return '';
  if (Array.isArray(value)) return value.join(', ');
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
  return out;
}

export const setConfigCall = (instance: string, c: Change): Call => sabCall(instance, [['mode', 'set_config'], ['section', c.section], ['keyword', c.key], ['value', c.value]]);

export const restartNeeded = (fields: SabField[], changes: Change[]): boolean => changes.some((c) => fields.some((x) => x.restart && x.section === c.section && x.key === c.key));

export const configCall = (instance: string): Call => sabCall(instance, [['mode', 'get_config']]);

export function unwrapConfig(answer: unknown): SabConfig {
  const c = (answer as { config?: unknown } | null | undefined)?.config;
  return c && typeof c === 'object' ? (c as SabConfig) : {};
}

export type ServerDraft = Record<string, string | boolean>;

const serverKeys = ['displayname', 'host', 'port', 'username', 'password', 'connections', 'ssl', 'ssl_verify', 'timeout', 'retention', 'priority', 'enable', 'required', 'optional', 'pipelining_requests', 'quota', 'ssl_ciphers', 'notes'];
const serverSwitches = ['ssl', 'enable', 'required', 'optional'];
const serverNew: ServerDraft = { port: '563', connections: '8', ssl: true, ssl_verify: '3', timeout: '60', retention: '0', priority: '0', enable: true, pipelining_requests: '1' };

export function serverDraftOf(server?: Record<string, unknown>): ServerDraft {
  return Object.fromEntries(serverKeys.map((k) => {
    if (k === 'password') return [k, ''];
    if (serverSwitches.includes(k)) return [k, server ? server[k] === 1 || server[k] === '1' || server[k] === true : serverNew[k] === true];
    return [k, server ? String(server[k] ?? '') : ((serverNew[k] as string | undefined) ?? '')];
  }));
}

const flag = (v: string | boolean): string => (v === true ? '1' : v === false ? '0' : String(v));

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

export type ScheduleAction = { value: string; label: string; argument: 'none' | 'speed' | 'category' | 'server' };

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
  { value: 'remove_failed', label: 'Remove failed jobs', argument: 'none' },
  { value: 'remove_completed', label: 'Remove completed jobs', argument: 'none' },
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
  const inRange = (v: string, max: number) => /^\d{1,2}$/.test(v.trim()) && Number(v) <= max;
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

export const statsCall = (instance: string): Call => sabCall(instance, [['mode', 'server_stats']]);

export const versionCall = (instance: string): Call => sabCall(instance, [['mode', 'version']]);

export const queueCall = (instance: string): Call => sabCall(instance, [['mode', 'queue'], ['limit', '1']]);

export function listOf(answer: unknown, section: string): Record<string, unknown>[] {
  const list = unwrapConfig(answer)[section] as unknown;
  return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
}

export const serverVerify = opts(['0', 'Disabled'], ['1', 'Minimal'], ['2', 'Medium'], ['3', 'Strict']);

export const categoryPriorities = opts(['-100', 'Default'], ['-2', 'Paused'], ['-1', 'Low'], ['0', 'Normal'], ['1', 'High'], ['2', 'Force']);
