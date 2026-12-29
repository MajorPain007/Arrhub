import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appLanguages, commonLang, languageId, languageOf, type UiConfig } from './applang.ts';
import { fieldsOf } from './config.ts';
import { own } from './i18n.ts';

const list = [{ id: 1, name: 'English' }, { id: 2, name: 'French' }, { id: 4, name: 'German' }];
const ui = (uiLanguage: number | string) => ({ id: 1, uiLanguage }) as UiConfig;

test('only languages with own texts are offered', () => {
  assert.deepEqual(appLanguages, Object.keys(own));
});

test('the language of an app is read from its number or code', () => {
  assert.equal(languageOf(ui(4), list), 'de');
  assert.equal(languageOf(ui(1), list), 'en');
  assert.equal(languageOf(ui('de'), []), 'de');
  assert.equal(languageId(list, 'de'), 4);
});

test('an app in a language arrhub does not offer has none, so its texts are not mixed in', () => {
  assert.equal(languageOf(ui(2), list), undefined);
  assert.equal(languageOf(ui('fr'), []), undefined);
  assert.equal(languageOf(ui(9), list), undefined);
});

test('without a saved language arrhub takes over the one all apps share', () => {
  assert.equal(commonLang(['de', 'de']), 'de');
  assert.equal(commonLang(['en']), 'en');
  assert.equal(commonLang(['de', 'en']), undefined);
  assert.equal(commonLang(['de', undefined]), undefined);
  assert.equal(commonLang([]), undefined);
});

test('the language of an app cannot be set apart from arrhub', () => {
  assert.deepEqual(fieldsOf({ id: 1, uiLanguage: 1, theme: 'dark' }, 'sonarr', undefined, 'ui').map((f) => f.key), ['theme']);
});
