import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { texts, translate, type Key, type Text } from './i18n.ts';
import { langOf } from './locale.ts';

const marks = (x: Text) => [...JSON.stringify(x).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('German and English have the same texts with the same placeholders', () => {
  assert.deepEqual(Object.keys(texts.de), Object.keys(texts.en));
  for (const key of Object.keys(texts.en) as Key[]) assert.deepEqual(marks(texts.de[key]), marks(texts.en[key]), key);
});

test('placeholders are filled and the plural fits the number', () => {
  assert.equal(translate('en', 'health.errors', { count: 1 }), '1 error');
  assert.equal(translate('en', 'health.errors', { count: 3 }), '3 errors');
  assert.equal(translate('de', 'health.warnings', { count: 1 }), '1 Warnung');
  assert.equal(translate('en', 'common.copy', {}), 'Copy');
});

test('the saved language wins, then the browser, German only for German', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  assert.equal(langOf(store('en'), ['de-DE']), 'en');
  assert.equal(langOf(store(null), ['de-AT']), 'de');
  assert.equal(langOf(store('fr'), ['fr-FR']), 'en');
  assert.equal(langOf(store(null), []), 'en');
});

test('every error code of the server has a text', () => {
  const go = globSync('../internal/**/*.go', { cwd: process.cwd() }).filter((f) => !f.endsWith('_test.go'));
  const codes = new Set(go.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(?:Code: |Coded\(w, [\w.]+, )"(\w+)"/g)].map((m) => `error.${m[1]}`)));
  assert.ok(codes.size > 20, `only ${codes.size} codes found`);
  for (const code of codes) assert.ok(code in texts.en, code);
});
