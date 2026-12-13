import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { bodyAfter, markupOf, read } from './testkit.ts';
import { en } from './lang/en.ts';
import { GLASS_LEVELS } from './lib/glass.ts';

const settings = read('pages/Settings.svelte');
const markup = markupOf(settings);
const script = settings.slice(settings.indexOf('<script'), settings.indexOf('</script>'));
const scriptOnly = script.replace(/\s+/g, ' ');

const dirFiles = (dir: string) => readdirSync(new URL(dir, import.meta.url)).filter((f) => /\.svelte$/.test(f)).map((f) => `${dir}${f}`);
const uiFiles = [...dirFiles('components/'), ...dirFiles('pages/'), 'App.svelte', 'Shell.svelte'];

test('Settings has an Appearance section with a glass effect group', () => {
  const sec = markup.match(/<section[^>]*>(?:(?!<\/section>)[\s\S])*<h2>\{t\('settings\.appearance'\)\}<\/h2>[\s\S]*?<\/section>/);
  assert.ok(sec, 'no <section> with the Appearance heading');
  assert.equal((sec[0].match(/<section/g) ?? []).length, 1, 'Appearance shares a section with something else');
  assert.match(sec[0], /role="radiogroup"|<fieldset[\s\S]*<legend[^>]*>\s*\{t\('settings\.glass'\)\}/);
});

test('the five level names are translated texts', () => {
  assert.ok(markup.includes('{t(`settings.glass.${g}`)}'), 'level names are not translated');
  for (const g of GLASS_LEVELS) assert.ok(`settings.glass.${g}` in en, g);
});

test('Settings uses the glass helpers from lib/glass.ts', () => {
  const imp = scriptOnly.match(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/lib\/glass\.ts'/);
  assert.ok(imp, 'no import from ../lib/glass.ts');
  for (const n of ['GLASS_LEVELS', 'glassOf', 'saveGlass', 'applyGlass']) assert.ok(imp[1].includes(n), n);
});

test('changing the level saves and applies it in one handler, without a reload', () => {
  let found = false;
  for (let i = script.indexOf('{'); i >= 0; i = script.indexOf('{', i + 1)) {
    const body = bodyAfter(script, i);
    if (body.includes('saveGlass(') && body.includes('applyGlass(') && body.length < 800) found = true;
  }
  assert.ok(found, 'saveGlass and applyGlass are not called together');
  assert.doesNotMatch(settings, /location\.reload|reload\(\)/);
});

test('the choice is made from GLASS_LEVELS and starts from the stored level', () => {
  assert.match(markup, /GLASS_LEVELS/);
  assert.match(script, /glassOf\(/);
});

test('the app start applies the stored level before the first render', () => {
  const main = read('main.ts').replace(/\s+/g, ' ');
  const call = main.indexOf('applyGlass(document.documentElement, glassOf(localStorage), supportsRefraction(navigator))');
  assert.ok(call >= 0, 'main.ts does not apply the glass level');
  assert.ok(call < main.indexOf('mount('), 'applied after mount');
  assert.match(main, /from '\.\/lib\/glass\.ts'/);
  assert.doesNotMatch(main, /localStorage\.(getItem|setItem)/);
});

test('the page contains the refraction filter', () => {
  const files = ['../index.html', 'main.ts', ...uiFiles];
  const hit = files.filter((f) => /<svg[^>]*aria-hidden="true"[^>]*>(?:(?!<\/svg>)[\s\S])*<filter[^>]*id="arrhub-refract"(?:(?!<\/svg>)[\s\S])*feDisplacementMap/.test(read(f)));
  assert.equal(hit.length, 1, `found in: ${hit.join(', ') || 'nowhere'}`);
});

test('the filter is used only through the CSS variable, never by a component', () => {
  const bad = uiFiles.concat('main.ts').filter((f) => /url\(#arrhub-refract\)|style="[^"]*(?:backdrop-)?filter/.test(read(f)));
  assert.deepEqual(bad, []);
});
