import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read } from './testkit.ts';

const picker = read('components/LangPicker.svelte');
const state = read('lib/locale.ts').replace(/\s+/g, ' ');

test('LangPicker offers its languages in their own spelling', () => {
  const markup = markupOf(picker);
  assert.match(markup, /<select [^>]*value=\{lang\(\)\}[^>]*onchange=/);
  assert.match(markup, /\{#each appLanguages as l \(l\)\}<option value=\{l\} lang=[^>]*>\{endonym\(l\)\}<\/option>/);
});

test('the language state starts from the stored choice or the browser and saves every change', () => {
  assert.match(state, /show\(langOf\(localStorage, navigator\.languages\)\)/);
  const pick = state.slice(state.indexOf('function pickLang'));
  for (const part of ['saveLang(localStorage, next)', 'show(next)']) assert.ok(pick.includes(part), part);
  const show = state.slice(state.indexOf('function show'));
  for (const part of ['useLang(next', 'document.documentElement.lang = next']) assert.ok(show.includes(part), part);
});

test('the app start sets the page language before the first render', () => {
  const main = read('main.ts').replace(/\s+/g, ' ');
  const call = main.indexOf('startLang()');
  assert.ok(call >= 0, 'main.ts does not set the page language');
  assert.ok(call < main.indexOf('mount('), 'set after mount');
});

test('the saved language of arrhub is applied before the login and set in every app', () => {
  const app = read('App.svelte').replace(/\s+/g, ' ');
  assert.ok(app.indexOf('useSavedLang(next.language)') < app.indexOf('status = next'), 'applied before the page shows');
  assert.ok(app.indexOf('await prepareLang(next.language)') < app.indexOf('status = next'), 'texts are there before the page shows');
  assert.match(read('Shell.svelte'), /followLang\(instances, status\.language\)/);
  assert.match(state, /request\('PUT', '\/api\/language', \{ language: next \}\)/);
});

test('Settings shows the language choice next to the theme', () => {
  const markup = markupOf(read('pages/Settings.svelte'));
  assert.match(markup, /<h2>\{t\('settings\.appearance'\)\}<\/h2>\s*<LangPicker [^>]*\/>[\s\S]*?<ThemePicker \/>/);
});

test('the onboarding starts with the language choice and continues with the next step', () => {
  const setup = read('pages/Setup.svelte');
  assert.match(setup, /let step = \$derived\(chosen \?\? steps\[0\]\)/);
  const card = markupOf(setup).match(/\{:else if step === 'lang'\}([\s\S]*?)\{:else/);
  assert.ok(card, 'no language step');
  assert.ok(card[1].includes('<LangPicker '));
  assert.ok(card[1].includes('chosen = steps[1]'));
  assert.ok(!card[1].includes('<ThemePicker'), 'the theme comes after the language');
});

test('formats come from the open app and the calendar takes the week start from them', () => {
  assert.match(read('Shell.svelte'), /followFormats\(/);
  assert.match(read('pages/Calendar.svelte'), /visibleDays\(view, anchor, firstWeekday\(\)\)/);
  assert.doesNotMatch(read('pages/Settings.svelte'), /formats/i);
});

