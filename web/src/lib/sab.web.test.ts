import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearServerCounters, SabLoginNeeded, sabWeb, saveSpecial } from './sab.ts';
import { addFeed, readFeed } from './sabrss.ts';

type Answer = { type?: string; status?: number; body?: string };

function fake(answers: Record<string, Answer>) {
  const seen: { url: string; redirect?: string; header?: string; method?: string; body?: string }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, redirect: init.redirect, header: (init.headers as Record<string, string>)['X-Arrhub'], ...(init.method ? { method: init.method, body: String(init.body) } : {}) });
    const a = Object.entries(answers).find(([k]) => url.includes(k))?.[1] ?? {};
    const status = a.status ?? 200;
    return { type: a.type ?? 'basic', ok: status < 400, status, statusText: '', headers: new Headers({ 'Content-Type': 'text/html' }), text: async () => a.body ?? '' } as unknown as Response;
  }) as typeof fetch;
  return seen;
}

test('a SABnzbd web page is read through the proxy without following redirects', async () => {
  const seen = fake({ 'config/rss': { body: '<html>' } });
  assert.equal(await sabWeb('sab', 'config/rss', [['feed', 'A B']]), '<html>');
  assert.deepEqual(seen, [{ url: '/api/i/sab/config/rss?feed=A+B', redirect: 'manual', header: '1' }]);
});

test('a redirect of a web page means SABnzbd asks for its own login', async () => {
  fake({ 'config/rss': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(sabWeb('sab', 'config/rss'), SabLoginNeeded);
});

const token = 'a1'.repeat(32);
const page = `<script>var csrfToken = '${token}';</script>`;

test('reset counters reads the session token of SABnzbd and posts the action with it', async () => {
  const seen = fake({ 'config?': { body: page }, clear_server: { type: 'opaqueredirect', status: 0 } });
  await clearServerCounters('sab', 'News');
  assert.deepEqual(seen.map((s) => [s.url, s.method, s.body]), [
    ['/api/i/sab/config?', undefined, undefined],
    ['/api/i/sab/config/server/clear_server', 'POST', `server=News&csrf_token=${token}`],
  ]);
  assert.equal(seen[1].redirect, 'manual');
  assert.equal(seen[1].header, '1');
});

test('reset counters reports the login of SABnzbd and does not send the action', async () => {
  const seen = fake({ 'config?': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(clearServerCounters('sab', 'News'), SabLoginNeeded);
  assert.equal(seen.length, 1);
});

test('a SABnzbd without session token is too old and gets no action', async () => {
  const seen = fake({ 'config?': { body: '<html>' } });
  await assert.rejects(clearServerCounters('sab', 'News'), /5\.2/);
  assert.equal(seen.length, 1);
});

test('a new feed is sent with the field name of SABnzbd 5.2', async () => {
  const seen = fake({ 'config?': { body: page }, add_rss_feed: { type: 'opaqueredirect', status: 0 } });
  await addFeed('sab', 'News', 'https://example.com/rss', true);
  assert.equal(seen[1].body, `feed_new_name=News&uri=https%3A%2F%2Fexample.com%2Frss&enable=1&csrf_token=${token}`);
});

test('reading a feed shows the errors SABnzbd answers', async () => {
  fake({ 'config?': { body: page }, test_rss_feed: { body: 'Server example.com answered 404' } });
  await assert.rejects(readFeed('sab', 'News'), /answered 404/);
  fake({ 'config?': { body: page }, test_rss_feed: { body: '' } });
  await readFeed('sab', 'News');
});

const special = `<script>var csrfToken = '${token}';</script>
<form action="./save" method="post">
<input type="checkbox" name="api_warnings" id="api_warnings" value="1" checked="checked" />
<input type="checkbox" name="verify_xff_header" id="verify_xff_header" value="1" checked="checked" />
<input type="checkbox" name="direct_decode" id="direct_decode" value="1"  />
<input type="text" name="url_base" id="url_base" value="/sabnzbd" />
<input type="text" name="xff_trusted_hosts" id="xff_trusted_hosts" value="" />
</form>`;

test('protected Special settings are saved on the page of SABnzbd with every switch in its current state', async () => {
  const seen = fake({ 'config/special?': { body: special }, 'config/special/save': { body: '{"status": true}' } });
  await saveSpecial('sab', [{ section: 'misc', key: 'verify_xff_header', value: '0' }, { section: 'misc', key: 'xff_trusted_hosts', value: '192.0.2.1, 192.0.2.2' }]);
  assert.deepEqual(seen.map((s) => [s.url, s.method]), [['/api/i/sab/config/special?', undefined], ['/api/i/sab/config/special/save', 'POST']]);
  assert.deepEqual([...new URLSearchParams(seen[1].body)], [
    ['api_warnings', '1'], ['verify_xff_header', '0'], ['direct_decode', '0'], ['xff_trusted_hosts', '192.0.2.1, 192.0.2.2'], ['csrf_token', token],
  ]);
});

test('an error of the Special page of SABnzbd is reported', async () => {
  fake({ 'config/special?': { body: special }, 'config/special/save': { body: '{"status": false, "error": "Invalid value"}' } });
  await assert.rejects(saveSpecial('sab', [{ section: 'misc', key: 'xff_trusted_hosts', value: 'x' }]), /Invalid value/);
});

test('without switches on the Special page nothing is saved, because SABnzbd would turn every missing switch off', async () => {
  const seen = fake({ 'config/special?': { body: `<script>var csrfToken = '${token}';</script><input type="checkbox" value="1" name="api_warnings">` } });
  await assert.rejects(saveSpecial('sab', [{ section: 'misc', key: 'xff_trusted_hosts', value: 'x' }]));
  assert.equal(seen.length, 1);
});

test('a redirect after saving the Special page means the login of SABnzbd', async () => {
  fake({ 'config/special?': { body: special }, 'config/special/save': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(saveSpecial('sab', [{ section: 'misc', key: 'xff_trusted_hosts', value: 'x' }]), SabLoginNeeded);
});
