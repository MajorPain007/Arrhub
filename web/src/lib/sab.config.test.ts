import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sabAreas, sabLockedKeys, isLocked, valueOf, draftOf, savedSecret, changesOf, setConfigCall, restartNeeded,
  configCall, unwrapConfig, type SabField,
} from './sab.ts';

const base = '/api/i/sab/api?output=json&';
const all = sabAreas.flatMap((a) => a.fields);
const area = (key: string) => sabAreas.find((a) => a.key === key)!;
const field = (key: string, section: string, k: string) => area(key).fields.find((f) => f.section === section && f.key === k);

const sw: SabField = { section: 'misc', key: 'a', label: 'A', kind: 'switch' };
const num: SabField = { section: 'misc', key: 'n', label: 'N', kind: 'number', restart: true };
const txt: SabField = { section: 'misc', key: 't', label: 'T', kind: 'text' };
const sel: SabField = { section: 'misc', key: 's', label: 'S', kind: 'select', options: [{ value: '0', name: 'No' }] };
const lst: SabField = { section: 'misc', key: 'l', label: 'L', kind: 'list' };
const sec: SabField = { section: 'prowl', key: 'prowl_apikey', label: 'P', kind: 'secret' };
const locked: SabField = { section: 'misc', key: 'api_key', label: 'K', kind: 'text' };
const fields = [sw, num, txt, sel, lst, sec, locked];

test('areas in order', () => {
  assert.deepEqual(sabAreas.map((a) => a.key), ['general', 'folders', 'switches', 'notifications']);
});

test('locked keys', () => {
  assert.deepEqual([...sabLockedKeys].sort(), [
    'host', 'port', 'https_port', 'enable_https', 'https_cert', 'https_key', 'https_chain', 'api_key', 'nzb_key',
    'username', 'password', 'url_base', 'host_whitelist', 'local_ranges', 'inet_exposure',
  ].sort());
});

test('isLocked only for misc and listed keys, case-insensitive', () => {
  assert.equal(isLocked('misc', 'api_key'), true);
  assert.equal(isLocked('MISC', 'API_KEY'), true);
  assert.equal(isLocked('misc', 'Host'), true);
  assert.equal(isLocked('misc', 'bandwidth_max'), false);
  assert.equal(isLocked('prowl', 'api_key'), false);
  assert.equal(isLocked('servers', 'host'), false);
  for (const k of sabLockedKeys) assert.equal(isLocked('misc', k), true);
});

test('no catalogue field is locked', () => {
  for (const f of all) assert.equal(isLocked(f.section, f.key), false, `${f.section}.${f.key}`);
});

test('keys are unique per area', () => {
  for (const a of sabAreas) {
    const ids = a.fields.map((f) => `${f.section}.${f.key}`);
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
  for (const [s, k] of [['prowl', 'prowl_enable'], ['ntfosd', 'ntfosd_enable'], ['misc', 'email_endjob']]) {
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
