import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { poll } from './poll.ts';

class FakeDoc {
  visibilityState = 'visible';
  listeners = new Set<() => void>();
  addEventListener(_type: 'visibilitychange', fn: () => void) {
    this.listeners.add(fn);
  }
  removeEventListener(_type: 'visibilitychange', fn: () => void) {
    this.listeners.delete(fn);
  }
  set(state: 'visible' | 'hidden') {
    this.visibilityState = state;
    for (const fn of [...this.listeners]) fn();
  }
}

afterEach(() => {
  mock.timers.reset();
});

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

async function tick(ms: number) {
  mock.timers.tick(ms);
  await flush();
}

function setup() {
  mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new FakeDoc();
  let calls = 0;
  const load = async () => {
    calls++;
  };
  return { doc, load, count: () => calls };
}

test('loads immediately when the page is visible and then every 4000 ms', async () => {
  const { doc, load, count } = setup();
  const stop = poll(load, 4000, doc);
  await flush();
  assert.equal(count(), 1);
  await tick(3999);
  assert.equal(count(), 1);
  await tick(1);
  assert.equal(count(), 2);
  await tick(4000);
  assert.equal(count(), 3);
  stop();
});

test('does not load while the page is hidden at the start', async () => {
  const { doc, load, count } = setup();
  doc.visibilityState = 'hidden';
  const stop = poll(load, 4000, doc);
  await flush();
  await tick(60000);
  assert.equal(count(), 0);
  stop();
});

test('loads immediately when a hidden page becomes visible', async () => {
  const { doc, load, count } = setup();
  doc.visibilityState = 'hidden';
  const stop = poll(load, 4000, doc);
  await tick(20000);
  doc.set('visible');
  await flush();
  assert.equal(count(), 1);
  await tick(4000);
  assert.equal(count(), 2);
  stop();
});

test('stops loading when the page gets hidden and drops the pending timer', async () => {
  const { doc, load, count } = setup();
  const stop = poll(load, 4000, doc);
  await flush();
  assert.equal(count(), 1);
  await tick(2000);
  doc.set('hidden');
  await tick(60000);
  assert.equal(count(), 1);
  stop();
});

test('keeps the rhythm after the page is visible again', async () => {
  const { doc, load, count } = setup();
  const stop = poll(load, 4000, doc);
  await flush();
  doc.set('hidden');
  await tick(30000);
  doc.set('visible');
  await flush();
  assert.equal(count(), 2);
  await tick(4000);
  assert.equal(count(), 3);
  await tick(4000);
  assert.equal(count(), 4);
  stop();
});

test('never runs two loads at once and waits ms after a slow load ends', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new FakeDoc();
  let calls = 0;
  let running = 0;
  let maxRunning = 0;
  let finish: () => void = () => {};
  const load = () => {
    calls++;
    running++;
    maxRunning = Math.max(maxRunning, running);
    return new Promise<void>((resolve) => {
      finish = () => {
        running--;
        resolve();
      };
    });
  };
  const stop = poll(load, 4000, doc);
  await flush();
  assert.equal(calls, 1);
  await tick(20000);
  assert.equal(calls, 1);
  finish();
  await flush();
  await tick(3999);
  assert.equal(calls, 1);
  await tick(1);
  assert.equal(calls, 2);
  assert.equal(maxRunning, 1);
  finish();
  stop();
});

test('a failing load does not stop the rhythm', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new FakeDoc();
  let calls = 0;
  const load = async () => {
    calls++;
    throw new Error('offline');
  };
  const stop = poll(load, 4000, doc);
  await flush();
  assert.equal(calls, 1);
  await tick(4000);
  assert.equal(calls, 2);
  await tick(4000);
  assert.equal(calls, 3);
  stop();
});

test('stop removes the timer and the listener', async () => {
  const { doc, load, count } = setup();
  const stop = poll(load, 4000, doc);
  await flush();
  assert.equal(doc.listeners.size, 1);
  stop();
  assert.equal(doc.listeners.size, 0);
  await tick(60000);
  assert.equal(count(), 1);
  doc.set('hidden');
  doc.set('visible');
  await flush();
  assert.equal(count(), 1);
});

test('a load that is still running when stop is called plans nothing afterwards', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new FakeDoc();
  let calls = 0;
  let finish: () => void = () => {};
  const load = () => {
    calls++;
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  const stop = poll(load, 4000, doc);
  await flush();
  stop();
  finish();
  await flush();
  await tick(60000);
  assert.equal(calls, 1);
});
