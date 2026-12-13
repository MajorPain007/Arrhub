import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read } from './testkit.ts';

const picker = read('components/LangPicker.svelte');
const state = read('lib/locale.ts').replace(/\s+/g, ' ');

test('LangPicker offers every language as a pressed-state button in its own spelling', () => {
  const markup = markupOf(picker);
  assert.match(markup, /<fieldset[\s\S]*<legend[^>]*>\s*\{t\('lang\.legend'\)\}\s*<\/legend>/);
  assert.match(markup, /\{#each LANGS\b/);
  assert.match(markup, /<button[^>]*aria-pressed=\{lang\(\) === l\}[^>]*lang=\{l\}[^>]*onclick=\{\(\) => setLang\(l\)\}/);
  assert.doesNotMatch(picker, /location\.reload|reload\(\)/);
});

test('the language state starts from the stored choice or the browser and saves every change', () => {
  assert.match(state, /show\(langOf\(localStorage, navigator\.languages\)\)/);
  const set = state.slice(state.indexOf('function setLang'));
  for (const part of ['saveLang(localStorage, next)', 'show(next)']) assert.ok(set.includes(part), part);
  const show = state.slice(state.indexOf('function show'));
  for (const part of ['useLang(next)', 'document.documentElement.lang = next']) assert.ok(show.includes(part), part);
});

test('the app start sets the page language before the first render', () => {
  const main = read('main.ts').replace(/\s+/g, ' ');
  const call = main.indexOf('startLang()');
  assert.ok(call >= 0, 'main.ts does not set the page language');
  assert.ok(call < main.indexOf('mount('), 'set after mount');
});

test('Settings shows the language choice next to the theme', () => {
  const markup = markupOf(read('pages/Settings.svelte'));
  assert.match(markup, /<h2>\{t\('settings\.appearance'\)\}<\/h2>\s*<LangPicker \/>\s*<ThemePicker \/>/);
});

test('the onboarding starts with the language choice and continues with the next step', () => {
  const setup = read('pages/Setup.svelte');
  assert.match(setup, /let step = \$derived\(chosen \?\? steps\[0\]\)/);
  const card = markupOf(setup).match(/\{:else if step === 'lang'\}([\s\S]*?)\{:else/);
  assert.ok(card, 'no language step');
  assert.ok(card[1].includes('<LangPicker />'));
  assert.ok(card[1].includes('chosen = steps[1]'));
  assert.ok(!card[1].includes('<ThemePicker'), 'the theme comes after the language');
});

test('the app loads the formats once at start and the calendar takes the week start and clock from them', () => {
  assert.match(read('Shell.svelte'), /\n  loadFormats\(\);\n/);
  const calendar = read('pages/Calendar.svelte');
  assert.doesNotMatch(calendar, /config\/ui/);
  assert.match(calendar, /visibleDays\(view, anchor, firstWeekday\(\)\)/);
  assert.match(calendar, /timeRange\(item\)/);
});

test('Settings offers the four formats with like Sonarr first and saves them for all devices', () => {
  const settings = read('pages/Settings.svelte');
  const sec = markupOf(settings).match(/<h2>\{t\('formats\.title'\)\}<\/h2>[\s\S]*?<\/section>/);
  assert.ok(sec, 'no formats section');
  for (const list of ['DATE_FORMATS', 'TIME_FORMATS', 'DECIMALS', 'WEEK_STARTS']) assert.ok(sec[0].includes(`{#each ${list} as f (f)}`), list);
  assert.equal((sec[0].match(/<option value="">/g) ?? []).length, 4);
  assert.match(settings, /request\('PUT', '\/api\/settings\/formats'/);
  assert.match(settings, /setFormats\(next\)/);
});
