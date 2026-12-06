import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nzbMaxBytes, nzbFileProblem, addUrlCall, addFileCall, addedProblem, type NzbOptions } from './sab.ts';

const none: NzbOptions = { name: '', category: '', priority: '' };
const base = '/api/i/sab/api?output=json&';

test('size limit is 10 MiB', () => {
  assert.equal(nzbMaxBytes, 10 * 1024 * 1024);
});

test('file within the limit has no problem', () => {
  assert.equal(nzbFileProblem({ name: 'a.nzb', size: 0 }), '');
  assert.equal(nzbFileProblem({ name: 'a.nzb', size: nzbMaxBytes }), '');
});

test('file over the limit names the file and the limit', () => {
  const msg = nzbFileProblem({ name: 'big.nzb', size: nzbMaxBytes + 1 });
  assert.match(msg, /big\.nzb/);
  assert.match(msg, /10 MB/);
});

test('add url with all options in order', () => {
  assert.deepEqual(addUrlCall('sab', 'http://x.test/a.nzb', { name: 'My Show', category: 'tv', priority: '1' }), {
    method: 'GET',
    path: `${base}mode=addurl&name=${encodeURIComponent('http://x.test/a.nzb')}&nzbname=My%20Show&cat=tv&priority=1`,
  });
});

test('add url omits empty options', () => {
  assert.equal(addUrlCall('sab', 'http://x.test/a.nzb', none).path, `${base}mode=addurl&name=${encodeURIComponent('http://x.test/a.nzb')}`);
});

test('add url omits only the empty options', () => {
  assert.equal(addUrlCall('sab', 'u', { name: '', category: 'tv', priority: '' }).path, `${base}mode=addurl&name=u&cat=tv`);
  assert.equal(addUrlCall('sab', 'u', { name: '', category: '', priority: '-1' }).path, `${base}mode=addurl&name=u&priority=-1`);
});

test('add url trims the url and encodes it', () => {
  assert.equal(addUrlCall('sab', '  https://x.test/a?b=c&d=e  ', none).path, `${base}mode=addurl&name=${encodeURIComponent('https://x.test/a?b=c&d=e')}`);
});

test('instance id is encoded', () => {
  assert.equal(addUrlCall('my sab', 'u', none).path, `/api/i/my%20sab/api?output=json&mode=addurl&name=u`);
});

test('add file posts form data with one field name', async () => {
  const blob = new Blob(['<nzb/>'], { type: 'application/x-nzb' });
  const call = addFileCall('sab', blob, 'show.nzb', { name: 'N', category: 'tv', priority: '2' });
  assert.equal(call.method, 'POST');
  assert.equal(call.path, `${base}mode=addfile&nzbname=N&cat=tv&priority=2`);
  assert.ok(call.body instanceof FormData);
  const form = call.body as FormData;
  assert.deepEqual([...form.keys()], ['name']);
  const file = form.get('name') as File;
  assert.equal(file.name, 'show.nzb');
  assert.equal(await file.text(), '<nzb/>');
});

test('add file omits empty options', () => {
  const call = addFileCall('sab', new Blob(['x']), 'a.nzb', none);
  assert.equal(call.path, `${base}mode=addfile`);
});

test('accepted answer has no problem', () => {
  assert.equal(addedProblem({ status: true, nzo_ids: ['x'] }), '');
});

test('rejected answer returns the error text', () => {
  assert.equal(addedProblem({ status: false, error: 'API Key Incorrect' }), 'API Key Incorrect');
});

test('rejected answer without error uses a default text', () => {
  assert.match(addedProblem({ status: false }), /SABnzbd did not accept the NZB/);
  assert.match(addedProblem({}), /SABnzbd did not accept the NZB/);
});

test('answers that are no object use a default text', () => {
  for (const a of [null, undefined, 'ok', 5, true]) {
    assert.match(addedProblem(a), /SABnzbd did not accept the NZB/);
  }
});
