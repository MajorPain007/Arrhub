import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  serverDraftOf, serverCall, serverTestCall, testResult, deleteCall, categoryDraftOf, categoryCall, categoryLocked,
} from './sab.ts';

const base = '/api/i/sab/api?output=json&';

test('new server defaults', () => {
  assert.deepEqual(serverDraftOf(), {
    displayname: '', host: '', port: '563', username: '', password: '', connections: '8', ssl: true, ssl_verify: '3',
    timeout: '60', retention: '0', priority: '0', enable: true, required: false, optional: false,
    pipelining_requests: '1', quota: '', ssl_ciphers: '', notes: '', expire_date: '',
  });
});

test('server draft keys in order', () => {
  assert.deepEqual(Object.keys(serverDraftOf()), [
    'displayname', 'host', 'port', 'username', 'password', 'connections', 'ssl', 'ssl_verify', 'timeout', 'retention',
    'priority', 'enable', 'required', 'optional', 'pipelining_requests', 'quota', 'ssl_ciphers', 'notes', 'expire_date',
  ]);
});

test('server draft from an existing server stringifies and drops the password', () => {
  const d = serverDraftOf({
    displayname: 'News', host: 'news.test', port: 119, username: 'u', password: 'secret', connections: 20, ssl: 0,
    ssl_verify: 2, timeout: 30, retention: 3000, priority: 1, enable: 1, required: 0, optional: 1,
    pipelining_requests: 5, quota: '100G', ssl_ciphers: 'HIGH', notes: 'n', expire_date: '',
  });
  assert.deepEqual(d, {
    displayname: 'News', host: 'news.test', port: '119', username: 'u', password: '', connections: '20', ssl: false,
    ssl_verify: '2', timeout: '30', retention: '3000', priority: '1', enable: true, required: false, optional: true,
    pipelining_requests: '5', quota: '100G', ssl_ciphers: 'HIGH', notes: 'n', expire_date: '',
  });
});

test('server call without a password', () => {
  const d = { ...serverDraftOf(), displayname: 'News', host: 'h.test', username: 'u' };
  assert.deepEqual(serverCall('sab', d, 'News'), {
    method: 'GET',
    path: `${base}mode=set_config&section=servers&name=News&displayname=News&host=h.test&port=563&username=u&connections=8&ssl=1&ssl_verify=3&timeout=60&retention=0&priority=0&enable=1&required=0&optional=0&pipelining_requests=1&quota=&ssl_ciphers=&notes=&expire_date=`,
  });
});

test('server call appends a filled password at the end', () => {
  const d = { ...serverDraftOf(), displayname: 'N', password: 'p&w' };
  const path = serverCall('sab', d, 'N').path;
  assert.ok(path.endsWith('&notes=&expire_date=&password=p%26w'));
});

test('server call for a new server uses the display name', () => {
  const d = { ...serverDraftOf(), displayname: 'My Server' };
  assert.ok(serverCall('sab', d, '').path.startsWith(`${base}mode=set_config&section=servers&name=My%20Server&displayname=My%20Server&`));
});

test('server call encodes values and switches booleans', () => {
  const d = { ...serverDraftOf(), displayname: 'N', ssl: false, enable: false, required: true, notes: 'a b' };
  const path = serverCall('sab', d, 'N').path;
  assert.match(path, /&ssl=0&/);
  assert.match(path, /&enable=0&required=1&/);
  assert.match(path, /&notes=a%20b&expire_date=$/);
});

test('server test call for an existing server with empty password sends the mask', () => {
  const d = { ...serverDraftOf(), displayname: 'N', host: 'h.test', username: 'u' };
  assert.deepEqual(serverTestCall('sab', d, 'N'), {
    method: 'GET',
    path: `${base}mode=config&name=test_server&server=N&host=h.test&port=563&username=u&password=${encodeURIComponent('**********')}&connections=8&ssl=1&ssl_verify=3&timeout=60&ssl_ciphers=&pipelining_requests=1`,
  });
});

test('server test call with a typed password', () => {
  const d = { ...serverDraftOf(), password: 'pw' };
  assert.match(serverTestCall('sab', d, 'N').path, /&password=pw&/);
});

test('server test call for a new server keeps the password empty', () => {
  const d = { ...serverDraftOf(), host: 'h.test' };
  const path = serverTestCall('sab', d, '').path;
  assert.match(path, /&server=&host=h\.test&/);
  assert.match(path, /&password=&connections=/);
});

test('test result', () => {
  assert.deepEqual(testResult({ result: true, message: 'Connection Successful!' }), { ok: true, message: 'Connection Successful!' });
  assert.deepEqual(testResult({ result: false, message: 'Authentication failed' }), { ok: false, message: 'Authentication failed' });
});

test('test result with anything else is a failure with a default message', () => {
  for (const a of [null, undefined, 'x', 5, {}, { message: 'hi' }]) {
    const r = testResult(a);
    assert.equal(r.ok, false);
    assert.ok(r.message.length > 0);
  }
});

test('delete call', () => {
  assert.deepEqual(deleteCall('sab', 'servers', 'News'), { method: 'GET', path: `${base}mode=del_config&section=servers&keyword=News` });
  assert.equal(deleteCall('sab', 'categories', 'tv shows').path, `${base}mode=del_config&section=categories&keyword=tv%20shows`);
  assert.equal(deleteCall('sab', 'sorters', 'x').path, `${base}mode=del_config&section=sorters&keyword=x`);
});

test('new category defaults', () => {
  assert.deepEqual(categoryDraftOf(), { name: '', pp: '', script: 'Default', dir: '', priority: '-100', newzbin: '' });
});

test('category draft from an existing category', () => {
  assert.deepEqual(categoryDraftOf({ name: 'tv', pp: 3, script: 'a.py', dir: 'tv', priority: -100, newzbin: ['x', 'y'], order: 2 }), {
    name: 'tv', pp: '3', script: 'a.py', dir: 'tv', priority: '-100', newzbin: 'x, y',
  });
  assert.equal(categoryDraftOf({ name: 'a', newzbin: 'q' }).newzbin, 'q');
});

test('category call in order without order', () => {
  const d = { name: 'tv', pp: '3', script: 'Default', dir: 'tv/shows', priority: '-100', newzbin: 'a, b' };
  assert.deepEqual(categoryCall('sab', d, 'tv'), {
    method: 'GET',
    path: `${base}mode=set_config&section=categories&name=tv&pp=3&script=Default&dir=tv%2Fshows&newzbin=${encodeURIComponent('a, b')}&priority=-100`,
  });
});

test('category call for a new category uses the draft name', () => {
  const d = { ...categoryDraftOf(), name: 'movies' };
  assert.ok(categoryCall('sab', d, '').path.startsWith(`${base}mode=set_config&section=categories&name=movies&pp=`));
  assert.ok(!categoryCall('sab', d, '').path.includes('order'));
});

test('category call for the default category', () => {
  const d = { ...categoryDraftOf(), name: '*' };
  assert.ok(categoryCall('sab', d, '*').path.includes(`name=${encodeURIComponent('*')}&`) || categoryCall('sab', d, '*').path.includes('name=*&'));
});

test('only the star category is locked', () => {
  assert.equal(categoryLocked('*'), true);
  assert.equal(categoryLocked('tv'), false);
  assert.equal(categoryLocked(''), false);
});
