import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sabAreas, fieldsOf, notifyTestCall, defaultsCall, backupCall, sabLockedKeys, sabRiskyKeys, isLocked, isRisky, valueOf, draftOf, savedSecret, changesOf, setConfigCall, restartNeeded,
  configCall, unwrapConfig, retypeHint, sabProtected, type SabField, nzbPriorities, processing, serverVerify, sortTypes, dayNames, daysText, scheduleProblem, newSchedule, sortPatternKey, choiceName,
} from './sab.ts';
import { filterTypes } from './sabrss.ts';
import { ApiError } from './api.ts';
import { useLang } from './i18n.ts';
import { germanApps } from '../lang/apps.sample.ts';

const base = '/api/i/sab/api?output=json&';
const all = sabAreas().flatMap((a) => fieldsOf(a.groups));
const area = (key: string) => sabAreas().find((a) => a.key === key)!;
const field = (key: string, section: string, k: string) => fieldsOf(area(key).groups).find((f) => f.section === section && f.key === k);

const sw: SabField = { section: 'misc', key: 'a', label: 'A', kind: 'switch' };
const num: SabField = { section: 'misc', key: 'n', label: 'N', kind: 'number', restart: true };
const txt: SabField = { section: 'misc', key: 't', label: 'T', kind: 'text' };
const sel: SabField = { section: 'misc', key: 's', label: 'S', kind: 'select', options: [{ value: '0', name: 'No' }] };
const lst: SabField = { section: 'misc', key: 'l', label: 'L', kind: 'list' };
const sec: SabField = { section: 'prowl', key: 'prowl_apikey', label: 'P', kind: 'secret' };
const locked: SabField = { section: 'misc', key: 'api_key', label: 'K', kind: 'text' };
const fields = [sw, num, txt, sel, lst, sec, locked];

test('areas in order', () => {
  assert.deepEqual(sabAreas().map((a) => a.key), ['general', 'folders', 'switches', 'notifications', 'special']);
});

test('locked keys', () => {
  assert.deepEqual([...sabLockedKeys].sort(), ['api_key', 'disable_api_key', 'inet_exposure', 'local_ranges', 'nzb_key']);
  assert.deepEqual([...sabRiskyKeys].sort(), ['enable_https', 'host', 'host_whitelist', 'https_cert', 'https_chain', 'https_key', 'https_port', 'password', 'port', 'url_base', 'username']);
  assert.ok(sabRiskyKeys.every((k) => !isLocked('misc', k)));
});

test('only the risky fields are sent as confirmed', () => {
  for (const k of sabRiskyKeys) assert.equal(setConfigCall('sab', { section: 'misc', key: k, value: '1' }).risky, true, k);
  assert.equal('risky' in setConfigCall('sab', { section: 'misc', key: 'bandwidth_max', value: '1' }), false);
  assert.equal('risky' in setConfigCall('sab', { section: 'servers', key: 'host', value: '1' }), false);
  assert.equal(isRisky('MISC', 'Port'), true);
});

test('isLocked only for misc and listed keys, case-insensitive', () => {
  assert.equal(isLocked('misc', 'api_key'), true);
  assert.equal(isLocked('MISC', 'API_KEY'), true);
  assert.equal(isLocked('misc', 'Nzb_Key'), true);
  assert.equal(isLocked('misc', 'bandwidth_max'), false);
  assert.equal(isLocked('prowl', 'api_key'), false);
  assert.equal(isLocked('servers', 'host'), false);
  for (const k of sabLockedKeys) assert.equal(isLocked('misc', k), true);
});

test('no catalogue field is locked', () => {
  for (const f of all) assert.equal(isLocked(f.section, f.key), false, `${f.section}.${f.key}`);
});

test('keys are unique per area', () => {
  for (const a of sabAreas()) {
    const ids = fieldsOf(a.groups).map((f) => `${f.section}.${f.key}`);
    assert.equal(new Set(ids).size, ids.length, a.key);
  }
});

test('every field has a label and selects have options', () => {
  for (const f of all) {
    assert.ok(f.label.trim().length > 0, `${f.section}.${f.key}`);
    if (f.kind === 'select') assert.ok(f.options && f.options.length > 0, `${f.section}.${f.key}`);
  }
});

test('general area', () => {
  assert.ok(field('general', 'misc', 'check_new_rel'));
  assert.ok(field('general', 'misc', 'bandwidth_max'));
});

test('folders area', () => {
  assert.ok(field('folders', 'misc', 'download_dir'));
  assert.ok(field('folders', 'misc', 'complete_dir'));
});

test('switches area kinds', () => {
  assert.equal(field('switches', 'misc', 'no_dupes')?.kind, 'select');
  assert.equal(field('switches', 'misc', 'direct_unpack')?.kind, 'switch');
  assert.equal(field('switches', 'misc', 'max_art_tries')?.kind, 'number');
  assert.equal(field('switches', 'misc', 'cleanup_list')?.kind, 'list');
  assert.equal(field('switches', 'misc', 'quota_size')?.kind, 'text');
});

test('notification secrets', () => {
  const secrets: [string, string][] = [
    ['prowl', 'prowl_apikey'], ['pushover', 'pushover_token'], ['pushover', 'pushover_userkey'],
    ['pushbullet', 'pushbullet_apikey'], ['apprise', 'apprise_urls'], ['misc', 'email_pwd'],
  ];
  for (const [s, k] of secrets) assert.equal(field('notifications', s, k)?.kind, 'secret', `${s}.${k}`);
});

test('notification switches', () => {
  for (const [s, k] of [['prowl', 'prowl_enable'], ['apprise', 'apprise_enable'], ['misc', 'email_full']]) {
    assert.equal(field('notifications', s, k)?.kind, 'switch', `${s}.${k}`);
  }
});

test('valueOf reads section and key', () => {
  const config = { misc: { a: 1 }, prowl: { prowl_apikey: 'x' } };
  assert.equal(valueOf(config, sw), 1);
  assert.equal(valueOf(config, sec), 'x');
  assert.equal(valueOf(config, txt), undefined);
  assert.equal(valueOf({}, sec), undefined);
});

test('draft keys and switch values', () => {
  for (const [v, want] of [[1, true], ['1', true], [true, true], [0, false], ['0', false], [false, false], [undefined, false], ['', false]] as const) {
    assert.equal(draftOf([sw], { misc: { a: v } })['misc.a'], want, String(v));
  }
});

test('draft stringifies number, text and select', () => {
  const d = draftOf([num, txt, sel], { misc: { n: 5, t: 'hi', s: 0 } });
  assert.deepEqual(d, { 'misc.n': '5', 'misc.t': 'hi', 'misc.s': '0' });
  assert.deepEqual(draftOf([num, txt, sel], {}), { 'misc.n': '', 'misc.t': '', 'misc.s': '' });
});

test('draft joins list arrays and keeps strings', () => {
  assert.equal(draftOf([lst], { misc: { l: ['a', 'b', 'c'] } })['misc.l'], 'a, b, c');
  assert.equal(draftOf([lst], { misc: { l: 'a, b' } })['misc.l'], 'a, b');
  assert.equal(draftOf([lst], { misc: { l: [] } })['misc.l'], '');
});

test('draft never shows secrets', () => {
  assert.equal(draftOf([sec], { prowl: { prowl_apikey: 'real' } })['prowl.prowl_apikey'], '');
  assert.equal(draftOf([sec], { prowl: { prowl_apikey: '**********' } })['prowl.prowl_apikey'], '');
});

test('savedSecret', () => {
  assert.equal(savedSecret({ prowl: { prowl_apikey: 'x' } }, sec), true);
  assert.equal(savedSecret({ prowl: { prowl_apikey: '(hidden)' } }, sec), true);
  assert.equal(savedSecret({ prowl: { prowl_apikey: '**********' } }, sec), true);
  assert.equal(savedSecret({ prowl: { prowl_apikey: '' } }, sec), false);
  assert.equal(savedSecret({}, sec), false);
});

test('no changes when the draft equals the saved state', () => {
  const config = { misc: { a: 1, n: 5, t: 'x', s: 0, l: ['a'] }, prowl: { prowl_apikey: 'k' } };
  assert.deepEqual(changesOf(fields, config, draftOf(fields, config)), []);
});

test('changes in field order with switch as 1 and 0', () => {
  const config = { misc: { a: 1, n: 5, t: 'x', s: 0, l: 'a' } };
  const draft = { ...draftOf(fields, config), 'misc.a': false, 'misc.n': '7', 'misc.t': 'y' };
  assert.deepEqual(changesOf(fields, config, draft), [
    { section: 'misc', key: 'a', value: '0' },
    { section: 'misc', key: 'n', value: '7' },
    { section: 'misc', key: 't', value: 'y' },
  ]);
  const on = { ...draftOf([sw], { misc: { a: 0 } }), 'misc.a': true };
  assert.deepEqual(changesOf([sw], { misc: { a: 0 } }, on), [{ section: 'misc', key: 'a', value: '1' }]);
});

test('secret is only sent when filled', () => {
  const config = { prowl: { prowl_apikey: 'old' } };
  assert.deepEqual(changesOf([sec], config, { 'prowl.prowl_apikey': '' }), []);
  assert.deepEqual(changesOf([sec], config, { 'prowl.prowl_apikey': 'new' }), [{ section: 'prowl', key: 'prowl_apikey', value: 'new' }]);
});

test('locked fields are never changed', () => {
  const config = { misc: { api_key: 'a' } };
  assert.deepEqual(changesOf([locked], config, { 'misc.api_key': 'b' }), []);
});

test('list and text are trimmed', () => {
  const config = { misc: { l: 'a', t: 'x' } };
  const draft = { 'misc.l': '  a, b  ', 'misc.t': ' z ' };
  assert.deepEqual(changesOf([txt, lst], config, draft), [
    { section: 'misc', key: 't', value: 'z' },
    { section: 'misc', key: 'l', value: 'a, b' },
  ]);
});

test('set config call', () => {
  assert.deepEqual(setConfigCall('sab', { section: 'misc', key: 'bandwidth_max', value: '50%' }), {
    method: 'GET',
    path: `${base}mode=set_config&section=misc&keyword=bandwidth_max&value=50%25`,
  });
});

test('restart needed only for restart fields', () => {
  assert.equal(restartNeeded(fields, [{ section: 'misc', key: 'n', value: '1' }]), true);
  assert.equal(restartNeeded(fields, [{ section: 'misc', key: 't', value: '1' }]), false);
  assert.equal(restartNeeded(fields, [{ section: 'misc', key: 't', value: '1' }, { section: 'misc', key: 'n', value: '1' }]), true);
  assert.equal(restartNeeded(fields, []), false);
  assert.equal(restartNeeded(fields, [{ section: 'misc', key: 'unknown', value: '1' }]), false);
});

test('config call and unwrap', () => {
  assert.deepEqual(configCall('sab'), { method: 'GET', path: `${base}mode=get_config` });
  assert.deepEqual(unwrapConfig({ config: { misc: { a: 1 } } }), { misc: { a: 1 } });
  for (const a of [null, undefined, 'x', 5, {}, { config: null }, { config: 'x' }]) assert.deepEqual(unwrapConfig(a), {});
});

const group = (a: string, label: string) => area(a).groups.find((g) => g.label === label)!;

test('every notification service of the original has categories, its events and a test', () => {
  for (const [label, s, mode] of [['Apprise', 'apprise', 'test_apprise'], ['Notification script', 'nscript', 'test_nscript'], ['Prowl', 'prowl', 'test_prowl'], ['Pushover', 'pushover', 'test_pushover'], ['Pushbullet', 'pushbullet', 'test_pushbullet']]) {
    const g = group('notifications', label);
    assert.equal(g.test, mode);
    assert.equal(g.fields.find((x) => x.key === `${s}_cats`)?.kind, 'cats', label);
    const events = g.fields.filter((x) => x.key.startsWith(s === 'apprise' ? 'apprise_target_' : `${s}_prio_`) && !x.key.endsWith('_enable'));
    assert.equal(events.length, 13, label);
  }
  assert.equal(field('notifications', 'misc', 'email_endjob')?.kind, 'select');
  assert.equal(field('notifications', 'misc', 'email_cats')?.kind, 'cats');
  assert.equal(field('notifications', 'pushover', 'pushover_emergency_retry')?.kind, 'number');
  assert.equal(field('notifications', 'ntfosd', 'ntfosd_enable'), undefined);
});

test('general offers the color scheme as SABnzbd stores it and a backup group, the language is set for all apps in arrhub, the locked list covers every locked key shown there', () => {
  assert.equal(field('general', 'misc', 'language'), undefined);
  const values = (key: string) => field('general', 'misc', key)?.options?.map((o) => o.value);
  assert.deepEqual(values('web_color'), ['Auto', 'Light', 'Night']);
  assert.ok(area('general').groups.some((g) => g.backup));
  for (const k of area('general').locked!) assert.ok(isLocked('misc', k), k);
});

test('special has every switch and value of SABnzbd 5.2 with its default and the locked values are listed', () => {
  const groups = area('special').groups;
  assert.deepEqual(groups.map((g) => [g.label, g.fields.length]), [['Connection and login', 2], ['Switches', 38], ['Values', 20]]);
  assert.ok(groups[1].fields.every((x) => x.kind === 'switch' && x.label === x.key && x.section === 'misc'));
  assert.equal(field('special', 'misc', 'direct_decode')?.help, 'Default: on');
  assert.equal(field('special', 'misc', 'par2_quick_verify')?.help, 'Default: on');
  assert.equal(field('special', 'misc', 'par2_threads')?.help, 'Default: 0');
  assert.equal(field('special', 'misc', 'par2_file_threads')?.help, 'Default: 0');
  assert.equal(field('special', 'misc', 'rss_odd_titles')?.kind, 'list');
  assert.equal(field('special', 'misc', 'nomedia_marker')?.help, 'Default: empty');
  assert.deepEqual(area('special').locked, ['local_ranges']);
  for (const k of area('special').locked!) assert.ok(isLocked('misc', k), k);
  assert.ok(isLocked('misc', 'disable_api_key'));
  assert.ok(area('special').note);
});

test('switches has the five groups of the original, each with restore defaults, and scripts as choices', () => {
  assert.deepEqual(area('switches').groups.map((g) => [g.label, g.defaults]), [['Server', true], ['Queue', true], ['Post processing', true], ['Naming', true], ['Quota', true]]);
  assert.equal(field('switches', 'misc', 'pre_script')?.kind, 'script');
  assert.equal(field('switches', 'misc', 'end_queue_script')?.kind, 'script');
});

test('a notification test sends the form, saved secrets as placeholders and the mail password as the mask SABnzbd knows', () => {
  const g = { label: 'X', test: 'test_prowl', fields: [sw, sec, { section: 'misc', key: 'email_pwd', label: 'E', kind: 'secret' as const }, txt] };
  const config = { misc: { a: 0, email_pwd: '**********', t: 'x' }, prowl: { prowl_apikey: '(hidden)' } };
  const draft = { 'misc.a': true, 'prowl.prowl_apikey': '', 'misc.email_pwd': '', 'misc.t': ' y ' };
  assert.equal(notifyTestCall('sab', g, config, draft).path, `${base}mode=test_prowl&a=1&prowl_apikey=(hidden)&email_pwd=**********&t=y`);
  assert.ok(notifyTestCall('sab', g, config, { ...draft, 'prowl.prowl_apikey': 'typed' }).path.includes('prowl_apikey=typed'));
  assert.ok(notifyTestCall('sab', g, { misc: {}, prowl: { prowl_apikey: '' } }, draft).path.includes('prowl_apikey=&'));
});

test('restore defaults resets every key of the group at once, the backup is created on the server', () => {
  assert.equal(defaultsCall('sab', { label: 'X', fields: [sw, num] }).path, `${base}mode=set_config_default&keyword=a&keyword=n`);
  assert.equal(backupCall('sab').path, `${base}mode=config&name=create_backup`);
});

test('a new mail server or account with a typed password clears the saved password first', () => {
  const mail = sabAreas().find((a) => a.key === 'notifications')!.groups.find((g) => g.label === 'Email')!.fields;
  const config = { misc: { email_server: 'smtp.old', email_account: 'me', email_pwd: '**********' } };
  const draft = { ...draftOf(mail, config), 'misc.email_server': 'smtp.new', 'misc.email_pwd': 'typed' };
  assert.deepEqual(changesOf(mail, config, draft).filter((c) => c.key.startsWith('email_') && c.key !== 'email_cats'), [
    { section: 'misc', key: 'email_pwd', value: '' },
    { section: 'misc', key: 'email_server', value: 'smtp.new' },
    { section: 'misc', key: 'email_pwd', value: 'typed' },
  ]);
  const untyped = { ...draftOf(mail, config), 'misc.email_account': 'you' };
  assert.deepEqual(changesOf(mail, config, untyped), [{ section: 'misc', key: 'email_account', value: 'you' }]);
  const onlyPassword = { ...draftOf(mail, config), 'misc.email_pwd': 'typed' };
  assert.deepEqual(changesOf(mail, config, onlyPassword), [{ section: 'misc', key: 'email_pwd', value: 'typed' }]);
});

test('a refusal of the proxy is shown at the password field', () => {
  assert.equal(retypeHint(new ApiError(400, 'enter the password again')), 'enter the password again');
  assert.equal(retypeHint(new ApiError(400, 'password must not contain control characters')), 'password must not contain control characters');
  assert.equal(retypeHint(new ApiError(400, 'host must not contain control characters')), 'host must not contain control characters');
  assert.equal(retypeHint(new ApiError(502, 'unreachable')), '');
  assert.equal(retypeHint(new ApiError(400, 'section, keyword and name may be given once')), '');
  assert.equal(retypeHint(new Error('SABnzbd refused the request')), '');
});

test('the settings of SABnzbd carry the terms of its German translation', () => {
  useLang('de', germanApps);
  try {
    const de = (key: string) => sabAreas().find((a) => a.key === key)!;
    assert.deepEqual(de('switches').groups.map((g) => g.label), ['Server', 'Warteschlange', 'Nachbearbeitung', 'Benennung', 'Kontingent']);
    assert.deepEqual(de('folders').groups.map((g) => g.label), ['Benutzer-Ordner', 'System-Ordner']);
    const label = (k: string) => sabAreas().flatMap((a) => fieldsOf(a.groups)).find((f) => f.key === k)!.label;
    assert.equal(label('download_dir'), 'Temporärer Download-Ordner');
    assert.equal(label('direct_unpack'), 'Direkt entpacken');
    assert.equal(label('no_dupes'), 'Erkennung identischer Downloads');
    assert.equal(label('start_paused'), 'start_paused');
    assert.deepEqual(nzbPriorities().map((o) => o.name), ['Standard', 'Pausiert', 'Gering', 'Normal', 'Hoch', 'Erzwingen']);
    assert.deepEqual(processing().map((o) => o.name), ['Standard', 'Herunterladen', '+Reparieren', '+Entpacken', '+Löschen']);
    assert.deepEqual(serverVerify().map((o) => o.name), ['Deaktiviert', 'Minimal', 'Mittel', 'Strikt']);
    assert.deepEqual(sortTypes().map((o) => o.name), ['Alle', 'TV', 'Datum', 'Film', 'Unbekannt']);
    assert.deepEqual(filterTypes().map((o) => o.name).slice(0, 3), ['Akzeptieren', 'Benötigt', 'Verwerfen']);
    assert.deepEqual(dayNames(), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
    assert.equal(daysText('67'), 'Am Wochenende');
    assert.equal(scheduleProblem({ ...newSchedule(), action: 'pause_cat' }), 'Kategorie anhalten braucht eine Kategorie.');
    assert.ok(sortPatternKey().every((g) => g.label && g.rows.every((r) => r.result)));
    assert.equal(choiceName('Default'), 'Standard');
    const german = new Set(sabAreas().flatMap((a) => fieldsOf(a.groups)).map((f) => f.label));
    useLang('en');
    const fields = sabAreas().filter((a) => a.key !== 'special').flatMap((a) => fieldsOf(a.groups));
    assert.ok(fields.filter((f) => german.has(f.label)).length < 10, 'nearly every label differs in German');
  } finally {
    useLang('en');
  }
});

test('the proxy trust of SABnzbd is offered under Special like the original and email_dir is not', () => {
  assert.equal(field('special', 'misc', 'xff_trusted_hosts')?.kind, 'list');
  assert.equal(field('special', 'misc', 'verify_xff_header')?.kind, 'switch');
  assert.equal(all.some((f) => f.key === 'email_dir'), false);
  for (const k of sabProtected) assert.equal(isLocked('misc', k), false, k);
});

test('fields that SABnzbd 5.2 no longer has are gone', () => {
  for (const k of ['web_dir', 'par_option', 'html_login', 'assembler_max_queue_size']) assert.equal(all.some((f) => f.key === k), false, k);
});
