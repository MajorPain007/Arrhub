import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sabRun, clearWarningsCall, listOf, serverDraftOf, serverCall, sorterDraftOf, sorterCall, scheduleOf, scheduleLine, scheduleProblem, newSchedule, daysText, schedulesCall, scheduleActions, previewCall } from './sab.ts';
import { powerCall } from './system.ts';

const base = '/api/i/sab/api?output=json&';

test('new sorter and sorter from SABnzbd', () => {
  assert.deepEqual(sorterDraftOf(), { name: '', is_active: true, sort_string: '', sort_cats: [], sort_type: ['0'], min_size: '50M', multipart_label: '' });
  assert.deepEqual(sorterDraftOf({ name: 'tv', is_active: 0, sort_string: '%sn', sort_cats: ['tv'], sort_type: [1, 2], min_size: '50M', multipart_label: 'CD%1' }), {
    name: 'tv', is_active: false, sort_string: '%sn', sort_cats: ['tv'], sort_type: ['1', '2'], min_size: '50M', multipart_label: 'CD%1',
  });
});

test('sorter call joins the lists', () => {
  const d = { ...sorterDraftOf(), name: 'tv', sort_string: '%sn', sort_cats: ['tv', 'anime'], sort_type: ['1', '2'] };
  assert.equal(sorterCall('sab', d, 'tv').path, `${base}mode=set_config&section=sorters&name=tv&is_active=1&sort_string=%25sn&sort_cats=tv%2Canime&sort_type=1%2C2&min_size=50M&multipart_label=`);
  assert.ok(sorterCall('sab', d, '').path.includes('&name=tv&'));
});

test('schedule line round trip', () => {
  const d = scheduleOf('1 5 2 1234567 speedlimit 50%');
  assert.deepEqual(d, { enabled: true, hour: '2', minute: '5', days: '1234567', action: 'speedlimit', arguments: '50%' });
  assert.equal(scheduleLine(d), '1 5 2 1234567 speedlimit 50%');
  assert.equal(scheduleLine(scheduleOf('0 00 06 12345 resume ')), '0 0 6 12345 resume');
});

test('schedule problems', () => {
  assert.equal(scheduleProblem(newSchedule()), '');
  assert.match(scheduleProblem({ ...newSchedule(), hour: '24' }), /time/);
  assert.match(scheduleProblem({ ...newSchedule(), minute: 'x' }), /time/);
  assert.match(scheduleProblem({ ...newSchedule(), days: '' }), /day/);
  assert.match(scheduleProblem({ ...newSchedule(), action: 'pause_cat' }), /category/);
  assert.match(scheduleProblem({ ...newSchedule(), action: 'nope' }), /action/);
  assert.equal(scheduleProblem({ ...newSchedule(), action: 'enable_server', arguments: 'News' }), '');
});

test('a comma in the argument is refused', () => {
  assert.match(scheduleProblem({ ...newSchedule(), action: 'pause_cat', arguments: 'a,b' }), /comma/);
});

test('days text and schedules call', () => {
  assert.equal(daysText('1234567'), 'Daily');
  assert.equal(daysText('67'), 'Weekends');
  assert.equal(daysText('135'), 'Mon, Wed, Fri');
  assert.equal(schedulesCall('sab', ['1 0 6 1234567 resume', '0 0 7 67 pause']).path, `${base}mode=set_config&section=misc&keyword=schedlines&value=${encodeURIComponent('1 0 6 1234567 resume,0 0 7 67 pause,')}`);
  assert.ok(schedulesCall('sab', []).path.endsWith('&value='));
});

test('a schedule time typed into a number field is checked as a number', () => {
  const d = { ...newSchedule(), hour: 5 as unknown as string, minute: 30 as unknown as string };
  assert.equal(scheduleProblem(d), '');
  assert.equal(scheduleLine(d), '1 30 5 1234567 resume');
  assert.equal(scheduleProblem({ ...d, hour: 23 as unknown as string, minute: 59 as unknown as string }), '');
  assert.notEqual(scheduleProblem({ ...d, hour: 24 as unknown as string }), '');
});

test('a server number field that was emptied is sent empty, not as null', () => {
  const d = { ...serverDraftOf(), displayname: 'N', host: 'h', timeout: null as unknown as string };
  assert.ok(serverCall('sab', d, 'N').path.includes('&timeout=&'));
});

test('restart, clearing the warnings and the lists use the right calls', () => {
  assert.equal(powerCall('sab', 'sabnzbd', 'restart').path, `${base}mode=restart`);
  assert.equal(powerCall('sab', 'sabnzbd', 'shutdown').path, `${base}mode=shutdown`);
  assert.equal(clearWarningsCall('sab').path, `${base}mode=warnings&name=clear`);
  assert.deepEqual(listOf({ config: { servers: [{ name: 'a' }] } }, 'servers'), [{ name: 'a' }]);
  assert.deepEqual(listOf({ config: { servers: {} } }, 'servers'), []);
  assert.deepEqual(listOf({}, 'servers'), []);
});

test('sabRun throws the message of SABnzbd when it refuses', async () => {
  const real = globalThis.fetch;
  const answer = (body: unknown) => async () => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  try {
    globalThis.fetch = answer({ status: false, error: 'Nope' });
    await assert.rejects(sabRun(powerCall('sab', 'sabnzbd', 'restart')), /Nope/);
    globalThis.fetch = answer({ status: false });
    await assert.rejects(sabRun(powerCall('sab', 'sabnzbd', 'restart')), /refused/);
    globalThis.fetch = answer({ status: true });
    assert.deepEqual(await sabRun(powerCall('sab', 'sabnzbd', 'restart')), { status: true });
  } finally {
    globalThis.fetch = real;
  }
});

test('scheduling offers every action of the original', () => {
  assert.deepEqual(scheduleActions().map((a) => a.value), [
    'resume', 'pause', 'pause_all', 'shutdown', 'restart', 'speedlimit', 'pause_post', 'resume_post', 'scan_folder', 'rss_scan', 'create_backup', 'remove_failed', 'remove_completed',
    'pause_all_low', 'pause_all_normal', 'pause_all_high', 'resume_all_low', 'resume_all_normal', 'resume_all_high', 'enable_quota', 'disable_quota', 'pause_cat', 'resume_cat', 'enable_server', 'disable_server',
  ]);
});

test('the sorter preview asks SABnzbd to evaluate the pattern for a sample name', () => {
  const d = { ...sorterDraftOf(), sort_string: '%sn/%fn', multipart_label: 'CD%1' };
  assert.equal(previewCall('sab', d, 'Show.S01E02').path, '/api/i/sab/api?output=json&mode=eval_sort&sort_string=%25sn%2F%25fn&job_name=Show.S01E02&multipart_label=CD%251');
});
