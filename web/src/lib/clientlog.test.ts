import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aborted, crashed, crashReport, limits, reportGate, reportOf, reportText, reportable, staleAfter, type Beat, type Entry } from './clientlog.ts';

const minute = 60_000;

test('the gate drops the same report within a minute and lets it through in the next', () => {
  const gate = reportGate();
  const r = reportOf('error', new Error('boom'), '#/');
  assert.equal(gate(r, 1000), true);
  assert.equal(gate(r, 2000), false);
  assert.equal(gate({ ...r }, 59_000), false);
  assert.equal(gate(r, minute + 1000), true);
});

test('the gate caps different reports per minute', () => {
  const gate = reportGate();
  let passed = 0;
  for (let i = 0; i < 50; i++) if (gate(reportOf('error', new Error(`loop ${i}`), '#/'), 1000 + i)) passed++;
  assert.equal(passed, 10);
  assert.equal(gate(reportOf('error', new Error('later'), '#/'), minute + 2000), true);
});

test('a report carries message, stack and page, cut to the limits', () => {
  const e = new Error('m'.repeat(5000));
  e.stack = 's'.repeat(20_000);
  const r = reportOf('guard', e, '#/' + 'p'.repeat(1000));
  assert.equal(r.kind, 'guard');
  assert.equal(r.message.length, limits.message);
  assert.equal(r.stack.length, limits.stack);
  assert.equal(r.page.length, limits.page);
});

test('a report of something that is not an Error still has a message', () => {
  assert.equal(reportOf('rejection', 'plain text', '#/').message, 'plain text');
  assert.equal(reportOf('rejection', undefined, '#/').message, 'undefined');
  assert.equal(reportOf('rejection', { reason: 1 }, '#/').message, '{"reason":1}');
  assert.equal(reportOf('error', new Error(''), '#/').message, 'Error');
});

test('network failures and server errors are reported, answers the page shows are not', () => {
  assert.equal(reportable(0, '/api/overview'), true);
  assert.equal(reportable(500, '/api/overview'), true);
  assert.equal(reportable(503, '/api/activity/queue'), true);
  assert.equal(reportable(500, '/api/i/sonarr/api/v3/series'), true);
  for (const s of [400, 401, 403, 404, 409, 422, 429]) assert.equal(reportable(s, '/api/instances'), false, String(s));
  assert.equal(reportable(502, '/api/i/sonarr/api/v3/series'), false);
  assert.equal(reportable(504, '/api/i/sonarr/api/v3/series'), false);
  assert.equal(reportable(0, '/api/diagnostics/clientlog'), false);
  assert.equal(reportable(500, '/api/diagnostics/clientlog'), false);
});

const beat = (over: Partial<Beat>): Beat => ({ page: '#/calendar', time: 1_000_000, visible: true, clean: false, ...over });

test('a clean close or reload gives no report', () => {
  const { crashes, keep } = crashed({ tab: beat({ clean: true }) }, 'tab', 1_005_000);
  assert.deepEqual(crashes, []);
  assert.deepEqual(keep, {});
});

test('a tab that was hidden at its last sign of life gives no report', () => {
  const { crashes, keep } = crashed({ tab: beat({ visible: false }) }, 'tab', 1_005_000);
  assert.deepEqual(crashes, []);
  assert.deepEqual(keep, {});
});

test('a visible tab that did not end cleanly is reported once', () => {
  const b = beat({ memory: { used: 900, limit: 4096 } });
  const { crashes, keep } = crashed({ tab: b }, 'tab', 1_005_000);
  assert.deepEqual(crashes, [b]);
  assert.deepEqual(keep, {});
});

test('another tab still alive is kept, a silent one is reported after a while', () => {
  const alive = beat({ time: 1_000_000 });
  const gone = beat({ page: '#/logs', time: 1_000_000 - staleAfter - 1 });
  const hiddenGone = beat({ visible: false, time: 0 });
  const closed = beat({ clean: true, time: 999_000 });
  const { crashes, keep } = crashed({ alive, gone, hiddenGone, closed }, 'mine', 1_000_000);
  assert.deepEqual(crashes, [gone]);
  assert.deepEqual(keep, { alive });
});

test('broken stored data is ignored', () => {
  const { crashes, keep } = crashed({ bad: 'x' as unknown as Beat, worse: null as unknown as Beat, odd: { page: 1 } as unknown as Beat }, 'tab', 1_000_000);
  assert.deepEqual(crashes, []);
  assert.deepEqual(keep, {});
});

test('a crash report names page, time and memory', () => {
  const r = crashReport(beat({ time: Date.UTC(2026, 11, 14, 10, 0, 0), memory: { used: 900, limit: 4096 } }));
  assert.equal(r.kind, 'crash');
  assert.equal(r.page, '#/calendar');
  assert.match(r.message, /crash/);
  assert.match(r.stack, /2026-12-14T10:00:00/);
  assert.match(r.stack, /900 MB/);
  assert.match(r.stack, /4096 MB/);
  assert.doesNotMatch(crashReport(beat({})).stack, /MB/);
});

test('the copied report lists every entry with its facts', () => {
  const entries: Entry[] = [
    { kind: 'guard', page: '#/logs', message: 'render failed', stack: 'at a\nat b', version: '2026.12.14.01', browser: 'Chrome 131 / macOS', count: 3, first: '2026-12-14T09:00:00Z', last: '2026-12-14T10:00:00Z' },
    { kind: 'crash', page: '#/', message: 'tab probably crashed', stack: '', version: '2026.12.14.01', browser: 'Safari 18 / iOS', count: 1, first: '2026-12-14T08:00:00Z', last: '2026-12-14T08:00:00Z' },
  ];
  const text = reportText(entries);
  for (const want of ['render failed', '#/logs', '2026.12.14.01', 'Chrome 131 / macOS', '3', '2026-12-14T10:00:00Z', 'at a', 'at b', 'tab probably crashed', 'Safari 18 / iOS']) {
    assert.ok(text.includes(want), want);
  }
  assert.ok(text.indexOf('render failed') < text.indexOf('tab probably crashed'));
  assert.ok(!text.includes('<'), 'plain text');
});

test('the copied report hides addresses', () => {
  const entry: Entry = { kind: 'request', page: '#/', message: 'GET /api/overview: dial tcp 192.0.2.10:8989: refused', stack: 'at f (http://192.0.2.3:8080/assets/index.js:1:2)\nat g (https://arrhub.example.com/assets/index.js:3:4)\nat h ([2001:db8::1]:8080)', version: 'dev', browser: 'Firefox 133 / Linux', count: 1, first: '2026-12-14T08:00:00Z', last: '2026-12-14T08:00:00Z' };
  const text = reportText([entry]);
  for (const hidden of ['192.0.2.10', '192.0.2.3', 'arrhub.example.com', '2001:db8::1']) assert.ok(!text.includes(hidden), hidden);
  assert.ok(text.includes('/assets/index.js:1:2'));
  assert.ok(text.includes('2026-12-14T08:00:00Z'));
});

test('a request cut off by leaving the page is no error', () => {
  assert.equal(aborted(0, 10_000, 12_000), true);
  assert.equal(aborted(0, 10_000, 15_000), false);
  assert.equal(aborted(0, 0, 1_800_000_000_000), false);
  assert.equal(aborted(500, 10_000, 12_000), false);
});
