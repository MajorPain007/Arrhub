import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFeed, deleteFeed, downloadItem, feedEditFields, feedsOf, moveOf, filterCall, deleteFilterCall, feedCall, feedDefaults, newFilter, nextScanOf, resultsOf } from './sabrss.ts';
import { SabLoginNeeded } from './sab.ts';

const params = (path: string) => [...new URLSearchParams(path.split('?')[1])];

test('feeds are read from get_config with their filters in order', () => {
  const feeds = feedsOf({ config: { rss: [{ name: 'F', uri: ['(hidden)'], cat: 'tv', pp: '', script: 'Default', enable: 1, priority: -100, filter0: ['', '', '', 'A', '*', '-100', '1'], filter10: ['', '', '', 'R', 'ten', '-100', '0'], filter2: ['tv', '3', 'None', 'M', 'two', '1', '1'] }] } });
  assert.equal(feeds.length, 1);
  const f = feeds[0];
  assert.deepEqual([f.name, f.uris, f.enable, f.cat, f.pp, f.script, f.priority], ['F', ['(hidden)'], true, 'tv', '', 'Default', '-100']);
  assert.deepEqual(f.filters.map((x) => x.text), ['*', 'two', 'ten']);
  assert.deepEqual(f.filters[1], { enabled: true, type: 'M', text: 'two', cat: 'tv', pp: '3', script: 'None', priority: '1' });
  assert.equal(f.filters[2].enabled, false);
  assert.equal(f.filters[0].cat, 'Default');
  assert.equal(f.filters[0].script, 'Default');
});

test('a new filter is added at the end, an existing one updated and moved', () => {
  const feed = feedsOf({ config: { rss: [{ name: 'F', uri: [], filter0: ['', '', '', 'A', '*', '-100', '1'] }] } })[0];
  const add = params(filterCall('sab', feed, 1, { ...newFilter(), text: 'Show' }).path);
  assert.deepEqual(Object.fromEntries(add), { output: 'json', mode: 'set_config', section: 'rss', keyword: 'F', filter_action: 'add', index: '1', filter_type: 'A', filter_text: 'Show', cat: 'Default', pp: '', script: 'Default', priority: '-100', enabled: '1' });
  const move = Object.fromEntries(params(filterCall('sab', feed, 0, { ...feed.filters[0], enabled: false }, 3).path));
  assert.equal(move.filter_action, 'update');
  assert.equal(move.index, '0');
  assert.equal(move.new_index, '3');
  assert.equal(move.enabled, '0');
  assert.deepEqual(Object.fromEntries(params(deleteFilterCall('sab', 'F', 2).path)), { output: 'json', mode: 'set_config', section: 'rss', keyword: 'F', filter_action: 'delete', index: '2' });
});

test('a filter moves only to another whole position, an empty order keeps it in place', () => {
  assert.equal(moveOf(2, 0), 2);
  assert.equal(moveOf('2', 0), 2);
  assert.equal(moveOf(0, 0), undefined);
  assert.equal(moveOf(null, 0), undefined);
  assert.equal(moveOf(undefined, 3), undefined);
  assert.equal(moveOf('', 3), undefined);
  assert.equal(moveOf(1.5, 0), undefined);
  assert.equal(moveOf(-1, 0), undefined);
});

test('the feed values are sent again after a filter, SABnzbd copies the filter values to the feed', () => {
  const feed = feedsOf({ config: { rss: [{ name: 'F', uri: [], cat: 'tv', pp: '2', script: 'x.py', priority: 1 }] } })[0];
  assert.deepEqual(Object.fromEntries(params(feedCall('sab', 'F', feedDefaults(feed)).path)), { output: 'json', mode: 'set_config', section: 'rss', keyword: 'F', cat: 'tv', pp: '2', script: 'x.py', priority: '1' });
});

const page = `
<h2 class="nomargin activeRSS">RSS &raquo; F</h2>
<span class="glyphicon glyphicon-exclamation-sign"></span>
  Feed answered &quot;401&quot;
</div>
<div class="tab-pane fade in active padTable" id="rss-tab-matched">
<table><tr class="infoTableSeperator">
<td><form action="download" method="get"><input type="hidden" value="F" name="feed" /><input type="hidden" name="apikey" value="(hidden)" />
<input type="hidden" name="url" value="https://idx.example/get?id=1&amp;apikey=(hidden)" />
<input type="hidden" name="nzbname" value="Show &amp; Tell.S01E01" />
<button type="submit">Download</button></form></td>
<td>0 *</td><td data-sort-value="1048576">1.0 M</td><td>Show &amp; Tell.S01E01</td><td>tv</td><td data-sort-value="1">20h</td>
<td data-sort-value="idx.example" title="idx.example"><div class="favicon"></div></td>
</tr></table></div>
<div class="tab-pane padTable" id="rss-tab-not-matched">None</div>
<div class="tab-pane padTable" id="rss-tab-done"><form action="clean_rss_jobs"><table>
<tr class="infoTableSeperator"><td data-sort-value="5">2026-12-06 10:00</td><td>1 </td><td>2.0 M</td><td>Old.Movie</td><td>movies</td><td>3d</td><td title="idx.example"><a href="x"></a></td></tr>
</table></form></div>`;

test('the results of a feed are read from the SABnzbd feed page', () => {
  const r = resultsOf(page);
  assert.equal(r.error, 'Feed answered "401"');
  assert.equal(r.unmatched.length, 0);
  assert.deepEqual(r.matched, [{ url: 'https://idx.example/get?id=1&apikey=(hidden)', nzbname: 'Show & Tell.S01E01', added: '', rule: '0 *', size: '1.0 M', title: 'Show & Tell.S01E01', cat: 'tv', age: '20h', source: 'idx.example' }]);
  assert.deepEqual(r.downloaded, [{ url: '', nzbname: '', added: '2026-12-06 10:00', rule: '1', size: '2.0 M', title: 'Old.Movie', cat: 'movies', age: '3d', source: 'idx.example' }]);
});

test('a page without an error has an empty error', () => {
  assert.equal(resultsOf('<div id="rss-tab-matched"></div>').error, '');
});

type Answer = { type?: string; status?: number; body?: string };

const token = 'b2'.repeat(32);
const tokenPage = `<script>var csrfToken = '${token}';</script>`;

function fake(answers: Record<string, Answer>) {
  const seen: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push(init?.method === 'POST' ? `POST ${url} ${String(init.body)}` : url);
    const a = Object.entries(answers).find(([k]) => url.includes(k))?.[1] ?? {};
    const status = a.status ?? 200;
    return { type: a.type ?? 'basic', ok: status < 400, status, statusText: '', headers: new Headers({ 'Content-Type': 'application/json' }), text: async () => a.body ?? '{"status":true}', json: async () => JSON.parse(a.body ?? '{"status":true}') } as unknown as Response;
  }) as typeof fetch;
  return seen;
}

test('a feed is added and deleted through the SABnzbd pages, so it starts and ends without old results', async () => {
  const seen = fake({ 'config?': { body: tokenPage }, add_rss_feed: { type: 'opaqueredirect', status: 0 }, del_rss_feed: { type: 'opaqueredirect', status: 0 } });
  await addFeed('sab', 'New', 'https://idx.example/rss?r=1', true);
  await deleteFeed('sab', 'Old');
  assert.deepEqual(seen, [
    '/api/i/sab/config?',
    `POST /api/i/sab/config/rss/add_rss_feed feed_new_name=New&uri=https%3A%2F%2Fidx.example%2Frss%3Fr%3D1&enable=1&csrf_token=${token}`,
    '/api/i/sab/config?',
    `POST /api/i/sab/config/rss/del_rss_feed feed=Old&csrf_token=${token}`,
  ]);
});

test('with a login of SABnzbd a feed is added and deleted through the API', async () => {
  const seen = fake({ 'config?': { type: 'opaqueredirect', status: 0 } });
  await addFeed('sab', 'New', 'https://idx.example/rss', false);
  await deleteFeed('sab', 'Old');
  assert.deepEqual(seen.filter((u) => u.includes('/api?')).map((u) => Object.fromEntries(params(u))), [
    { output: 'json', mode: 'set_config', section: 'rss', keyword: 'New', uri: 'https://idx.example/rss', enable: '0' },
    { output: 'json', mode: 'del_config', section: 'rss', keyword: 'Old' },
  ]);
});

test('a result is downloaded with its feed, link and name', async () => {
  const seen = fake({ 'config?': { body: tokenPage }, download: { type: 'opaqueredirect', status: 0 } });
  await downloadItem('sab', 'F', { url: 'https://idx.example/get?id=1&apikey=(hidden)', nzbname: 'A B' });
  assert.equal(seen[1], `POST /api/i/sab/config/rss/download feed=F&url=https%3A%2F%2Fidx.example%2Fget%3Fid%3D1%26apikey%3D%28hidden%29&nzbname=A+B&csrf_token=${token}`);
});

test('a download with a login of SABnzbd is reported', async () => {
  fake({ 'config?': { type: 'opaqueredirect', status: 0 } });
  await assert.rejects(downloadItem('sab', 'F', { url: 'u', nzbname: 'n' }), SabLoginNeeded);
});

test('the next scan is read from the interval form of the RSS page in any language and clock format, without it there is none', () => {
  const page = (label: string) => `<label class="config narrow" for="rss_rate">RSS Checking Interval</label>
<input type="number" name="rss_rate" id="rss_rate" value="60" min="15" max="1440" />
<button type="submit" class="btn btn-default"><span class="glyphicon glyphicon-ok"></span> Save</button>
<span class="config narrow">&nbsp;&nbsp;${label}</span>`;
  assert.equal(nextScanOf(page('Next scan at: 15:16')), '15:16');
  assert.equal(nextScanOf(page('Nächster Suchlauf um: 03:16 PM')), '03:16 PM');
  assert.equal(nextScanOf('<html><body>Login</body></html>'), '');
});

test('the edit of a feed sends Fetch duplicates and a new URL only when one is typed', () => {
  assert.deepEqual(feedEditFields('', true), [['fetch_duplicates', '1']]);
  assert.deepEqual(feedEditFields(' https://idx.example/rss ', false), [['uri', 'https://idx.example/rss'], ['fetch_duplicates', '0']]);
});

test('Fetch duplicates of a feed is read from SABnzbd and off when missing', () => {
  const feeds = feedsOf({ config: { rss: [{ name: 'A', uri: 'u', fetch_duplicates: 1 }, { name: 'B', uri: 'u' }] } });
  assert.deepEqual(feeds.map((f) => f.fetchDuplicates), [true, false]);
});
