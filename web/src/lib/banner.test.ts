import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as banner from './banner.ts';

function fake() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

const broken = {
  getItem(): string | null { throw new Error('denied'); },
  setItem(): void { throw new Error('denied'); },
  removeItem(): void { throw new Error('denied'); },
};

test('the dismissal is stored under a fixed key', () => {
  assert.equal(banner.bannerKey, 'arrhub.banner.login-disabled');
});

test('the banner shows while login is off and nothing was dismissed', () => {
  assert.equal(banner.bannerShown(fake(), 'none'), true);
});

test('dismissing hides the banner and stores a marker', () => {
  const s = fake();
  banner.dismissBanner(s);
  assert.equal(s.m.get('arrhub.banner.login-disabled'), '1');
  assert.equal(banner.bannerShown(s, 'none'), false);
});

test('other login modes never show the banner', () => {
  assert.equal(banner.bannerShown(fake(), 'local'), false);
  assert.equal(banner.bannerShown(fake(), 'proxy'), false);
});

test('switching to another mode forgets the dismissal so it returns later', () => {
  const s = fake();
  banner.dismissBanner(s);
  assert.equal(banner.bannerShown(s, 'local'), false);
  assert.equal(s.m.has('arrhub.banner.login-disabled'), false);
  assert.equal(banner.bannerShown(s, 'none'), true);
});

test('a dismissal survives repeated checks while login stays off', () => {
  const s = fake();
  banner.dismissBanner(s);
  assert.equal(banner.bannerShown(s, 'none'), false);
  assert.equal(banner.bannerShown(s, 'none'), false);
});

test('a throwing store never raises an error', () => {
  assert.doesNotThrow(() => banner.dismissBanner(broken));
  assert.equal(banner.bannerShown(broken, 'none'), true);
  assert.equal(banner.bannerShown(broken, 'local'), false);
});
