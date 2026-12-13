import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { keepScroll } from './scroll.ts';

afterEach(() => {
  mock.timers.reset();
});

class FakeWindow {
  entries: { state: unknown }[] = [{ state: null }];
  at = 0;
  height = 5000;
  y = 0;
  listeners = new Map<string, Set<() => void>>();
  watchers = new Set<() => void>();
  history = {
    scrollRestoration: 'auto' as ScrollRestoration,
    replaceState: (data: unknown) => {
      this.entries[this.at].state = data;
    },
    get state() {
      return win.entries[win.at].state;
    },
  };
  get scrollY() {
    return this.y;
  }
  scrollTo(_x: number, y: number) {
    this.y = Math.max(0, Math.min(y, this.height));
  }
  addEventListener(type: string, fn: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: () => void) {
    this.listeners.get(type)?.delete(fn);
  }
  fire(type: string) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn();
  }
  watch = (fn: () => void) => {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  };
  grow(height: number) {
    this.height = height;
    for (const fn of [...this.watchers]) fn();
  }
  push() {
    this.entries = this.entries.slice(0, this.at + 1);
    this.entries.push({ state: null });
    this.at += 1;
  }
  back() {
    this.at -= 1;
  }
  forward() {
    this.at += 1;
  }
}

let win: FakeWindow;

function setup() {
  win = new FakeWindow();
  const arrive = keepScroll(win, win.watch);
  arrive();
  return arrive;
}

test('takes over scroll restoration from the browser', () => {
  setup();
  assert.equal(win.history.scrollRestoration, 'manual');
});

test('a link to another page starts at the top', () => {
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  assert.equal(win.y, 0);
});

test('back restores the position once the content is tall enough', () => {
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  win.y = 300;
  win.back();
  win.height = 0;
  arrive();
  win.grow(500);
  assert.equal(win.y, 500);
  win.grow(4000);
  assert.equal(win.y, 1200);
  assert.equal(win.watchers.size, 0);
});

test('forward restores the position of the later page', () => {
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  win.y = 300;
  win.back();
  arrive();
  win.grow(5000);
  win.forward();
  arrive();
  win.grow(5000);
  assert.equal(win.y, 300);
});

test('the user scrolling cancels the restore', () => {
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  win.back();
  win.height = 0;
  arrive();
  win.fire('wheel');
  win.grow(5000);
  assert.equal(win.y, 0);
  assert.equal(win.watchers.size, 0);
});

test('a restore gives up after a while', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  win.back();
  win.height = 0;
  arrive();
  mock.timers.tick(20_000);
  win.grow(5000);
  assert.equal(win.y, 0);
});

test('a new navigation ends a pending restore', () => {
  const arrive = setup();
  win.y = 1200;
  win.push();
  arrive();
  win.back();
  win.height = 0;
  arrive();
  win.push();
  arrive();
  win.grow(5000);
  assert.equal(win.y, 0);
  assert.equal(win.watchers.size, 0);
});

test('keeps other data in the history state', () => {
  const arrive = setup();
  win.push();
  win.entries[win.at].state = { other: 1 };
  arrive();
  assert.equal((win.history.state as { other: number }).other, 1);
});
