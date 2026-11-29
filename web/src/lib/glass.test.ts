import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GLASS, GLASS_LEVELS, applyGlass, glassOf, saveGlass, supportsRefraction } from './glass.ts';

const store = (value: string | null) => ({ getItem: (_: string) => value });
const memory = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

test('the five levels are offered in order', () => {
  assert.deepEqual([...GLASS_LEVELS], ['off', 'subtle', 'medium', 'strong', 'liquid']);
});

test('the default is subtle', () => {
  assert.equal(DEFAULT_GLASS, 'subtle');
});

test('every saved level is read back', () => {
  for (const level of GLASS_LEVELS) assert.equal(glassOf(store(level)), level);
});

test('an unknown, empty or missing value falls back to the default', () => {
  for (const v of ['bogus', '', 'LIQUID', 'Off', ' off', 'null', null]) assert.equal(glassOf(store(v)), DEFAULT_GLASS, String(v));
});

test('a throwing storage falls back to the default', () => {
  const broken = { getItem: () => { throw new Error('denied'); } };
  assert.equal(glassOf(broken), DEFAULT_GLASS);
});

test('the level is read from the key arrhub.glass', () => {
  const keys: string[] = [];
  glassOf({ getItem: (k: string) => { keys.push(k); return 'strong'; } });
  assert.deepEqual(keys, ['arrhub.glass']);
});

test('the level is saved under the key arrhub.glass', () => {
  const m = memory();
  saveGlass(m, 'medium');
  assert.deepEqual([...m.data], [['arrhub.glass', 'medium']]);
});

test('saving a throwing storage does not throw', () => {
  assert.doesNotThrow(() => saveGlass({ setItem: () => { throw new Error('quota'); } }, 'off'));
});

test('save then read gives the same level for all five', () => {
  for (const level of GLASS_LEVELS) {
    const m = memory();
    saveGlass(m, level);
    assert.equal(glassOf(m), level);
  }
});

test('the latest save wins', () => {
  const m = memory();
  saveGlass(m, 'strong');
  saveGlass(m, 'off');
  assert.equal(glassOf(m), 'off');
});

const ua = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  chromeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  safariPhone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:127.0) Gecko/20100101 Firefox/127.0',
  criOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1',
  fxiOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  edgiOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 EdgiOS/126.0.0.0 Mobile/15E148 Safari/605.1.15',
};

test('Chromium browsers get refraction', () => {
  for (const name of ['chromeMac', 'chromeWin', 'edge', 'android'] as const) assert.equal(supportsRefraction({ userAgent: ua[name] }), true, name);
});

test('Brave (Chrome user agent, Chromium brand) gets refraction', () => {
  assert.equal(supportsRefraction({ userAgent: ua.chromeMac, userAgentData: { brands: [{ brand: 'Brave' }, { brand: 'Chromium' }] } }), true);
});

test('a Chromium brand alone is enough', () => {
  assert.equal(supportsRefraction({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', userAgentData: { brands: [{ brand: 'Chromium' }] } }), true);
});

test('Safari, Firefox and iOS browsers do not get refraction', () => {
  for (const name of ['safariMac', 'safariPhone', 'firefox', 'criOS', 'fxiOS', 'edgiOS'] as const) assert.equal(supportsRefraction({ userAgent: ua[name] }), false, name);
});

test('iOS Chrome stays off even when brands claim Chromium', () => {
  assert.equal(supportsRefraction({ userAgent: ua.criOS, userAgentData: { brands: [{ brand: 'Chromium' }] } }), false);
});

test('an empty user agent gets no refraction', () => {
  assert.equal(supportsRefraction({ userAgent: '' }), false);
});

const rootOf = () => ({ dataset: {} as Record<string, string | undefined> });

test('applyGlass sets data-glass for every level', () => {
  for (const level of GLASS_LEVELS) {
    const r = rootOf();
    applyGlass(r, level, false);
    assert.equal(r.dataset.glass, level);
  }
});

test('refraction is switched on only for liquid glass in a capable browser', () => {
  const r = rootOf();
  applyGlass(r, 'liquid', true);
  assert.equal(r.dataset.refract, '1');
  for (const level of GLASS_LEVELS.filter((l) => l !== 'liquid')) {
    const o = rootOf();
    applyGlass(o, level, true);
    assert.equal('refract' in o.dataset, false, level);
  }
  const n = rootOf();
  applyGlass(n, 'liquid', false);
  assert.equal('refract' in n.dataset, false);
});

test('leaving liquid glass removes the refraction flag', () => {
  const r = rootOf();
  applyGlass(r, 'liquid', true);
  applyGlass(r, 'medium', true);
  assert.equal('refract' in r.dataset, false);
  assert.equal(r.dataset.glass, 'medium');
  applyGlass(r, 'liquid', true);
  applyGlass(r, 'liquid', false);
  assert.equal('refract' in r.dataset, false);
});
