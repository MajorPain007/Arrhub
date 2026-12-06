import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sorterDraftOf, sorterCall, scheduleOf, scheduleLine, scheduleProblem, newSchedule, daysText, schedulesCall } from './sab.ts';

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
