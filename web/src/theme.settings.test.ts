import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { bodyAfter, markupOf, read, rules } from './testkit.ts';
import { en } from './lang/en.ts';

const css = read('app.css');
const all = rules(css);

test('index.html announces dark and light as colour schemes', () => {
  const meta = read('../index.html').match(/<meta\s+name="color-scheme"\s+content="([^"]*)"/);
  assert.ok(meta, 'no color-scheme meta');
  const words = meta[1].split(/\s+/);
  assert.ok(words.includes('dark') && words.includes('light'), meta[1]);
});

test('the app start applies the stored theme before the first render', () => {
  const main = read('main.ts').replace(/\s+/g, ' ');
  const call = main.search(/showTheme\(\s*themeOf\(localStorage\)\s*\)/);
  assert.ok(call >= 0, 'main.ts does not apply the theme');
  assert.ok(call < main.indexOf('mount('), 'applied after mount');
  assert.match(main, /from '\.\/lib\/theme\.ts'/);
  assert.doesNotMatch(main, /localStorage\.(getItem|setItem)/);
});

test('the app start follows the system colour scheme live', () => {
  const main = read('main.ts').replace(/\s+/g, ' ');
  assert.match(main, /matchMedia\(\s*['"]\(prefers-color-scheme: light\)['"]\s*\)/);
  const listener = main.search(/addEventListener\(\s*['"]change['"]/);
  assert.ok(listener >= 0, 'no change listener');
  assert.ok((main.match(/showTheme\(/g) ?? []).length >= 2, 'the listener does not call showTheme');
  assert.ok(main.indexOf('showTheme(', listener) > listener, 'showTheme is not called from the listener');
});

test('app.css hides the body until a theme is set and offers both colour schemes', () => {
  const unset = all.filter((r) => r.selector.includes(':not([data-theme])'));
  assert.ok(unset.length > 0, 'no :not([data-theme]) rule');
  assert.ok(
    unset.some((r) => /(^|\s)body$/.test(r.selector.trim()) && /visibility\s*:\s*hidden/.test(r.body)),
    'body is not hidden before the theme is set',
  );
  assert.ok(
    unset.some((r) => /^(html|:root):not\(\[data-theme\]\)$/.test(r.selector.trim()) && /color-scheme\s*:\s*dark light/.test(r.body)),
    'html does not declare color-scheme: dark light before the theme is set',
  );
});

const pickerParts = () => {
  const picker = read('components/ThemePicker.svelte');
  return { picker, pickerMarkup: markupOf(picker), pickerScript: picker.slice(picker.indexOf('<script'), picker.indexOf('</script>')) };
};

test('ThemePicker is a fieldset with a Theme legend and three pressed-state buttons from THEMES', () => {
  const { pickerMarkup } = pickerParts();
  assert.match(pickerMarkup, /<fieldset[\s\S]*<legend[^>]*>\s*\{t\('theme\.legend'\)\}\s*<\/legend>/);
  assert.match(pickerMarkup, /\{#each THEMES\b/);
  assert.match(pickerMarkup, /<button[^>]*aria-pressed=/);
  assert.ok(pickerMarkup.includes('{t(`theme.${'), 'theme names are not translated');
  for (const th of ['dark', 'light', 'system']) assert.ok(`theme.${th}` in en, th);
});

test('ThemePicker uses the theme helpers from lib/theme.ts and starts from the stored theme', () => {
  const { pickerScript } = pickerParts();
  const imp = pickerScript.replace(/\s+/g, ' ').match(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/lib\/theme\.ts'/);
  assert.ok(imp, 'no import from ../lib/theme.ts');
  for (const n of ['THEMES', 'themeOf', 'saveTheme', 'showTheme']) assert.ok(imp[1].includes(n), n);
  assert.match(pickerScript, /themeOf\(\s*localStorage\s*\)/);
});

test('choosing a theme saves and applies it in one handler, without a reload', () => {
  const { picker, pickerScript } = pickerParts();
  let found = false;
  for (let i = pickerScript.indexOf('{'); i >= 0; i = pickerScript.indexOf('{', i + 1)) {
    const body = bodyAfter(pickerScript, i);
    if (body.includes('saveTheme(') && body.includes('showTheme(') && body.length < 800) found = true;
  }
  assert.ok(found, 'saveTheme and showTheme are not called together');
  assert.doesNotMatch(picker, /location\.reload|reload\(\)/);
});

test('Settings shows the ThemePicker in the Appearance section next to the glass effect', () => {
  const settings = read('pages/Settings.svelte');
  const markup = markupOf(settings);
  const sec = markup.match(/<section[^>]*>(?:(?!<\/section>)[\s\S])*<h2>\{t\('settings\.appearance'\)\}<\/h2>[\s\S]*?<\/section>/);
  assert.ok(sec, 'no <section> with the Appearance heading');
  assert.equal((sec[0].match(/<section/g) ?? []).length, 1);
  assert.ok(sec[0].includes('<ThemePicker'), 'no <ThemePicker in Appearance');
  assert.ok(sec[0].includes("t('settings.glass')"));
  assert.ok(sec[0].includes("t('settings.browserOnly')"));
  assert.match(settings, /import\s+ThemePicker\s+from\s+'\.\.\/components\/ThemePicker\.svelte'/);
});

test('the onboarding offers the ThemePicker', () => {
  const setup = read('pages/Setup.svelte');
  assert.ok(markupOf(setup).includes('<ThemePicker'), 'no <ThemePicker in Setup');
  assert.match(setup, /import\s+ThemePicker\s+from\s+'\.\.\/components\/ThemePicker\.svelte'/);
});

const srcDir = new URL('.', import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = `${dir}${name}`;
    if (statSync(p).isDirectory()) return sourceFiles(`${p}/`);
    if (/\.test\.ts$/.test(name) || p.endsWith('/lib/spine.ts')) return [];
    return /\.(svelte|ts)$/.test(name) ? [p] : [];
  });
}

function colourLiterals(text: string): string[] {
  const cleaned = text
    .replace(/href="#[^"]*"/g, '')
    .replace(/url\(\s*['"]?#[^)]*\)/g, '')
    .replace(/(['"`])#[/]/g, '$1/')
    .replace(/&#\w+;/g, '');
  const out: string[] = [];
  for (const m of cleaned.matchAll(/(?<![\w&-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g)) out.push(m[0]);
  for (const m of cleaned.matchAll(/(?<![\w-])(?:rgba?|hsla?)\(([^)]*)\)/g)) if (!m[1].includes('var(')) out.push(m[0]);
  for (const m of cleaned.matchAll(/(?<![\w-])(?:color|background(?:-color)?|border(?:-[a-z]+)?|fill|stroke|outline(?:-color)?|box-shadow|text-shadow|caret-color|accent-color)\s*[:=]\s*[^;}\n]*?(?<![\w-])(?:white|black)(?![\w-])/g)) out.push(m[0]);
  return out;
}

test('colour literals live in app.css only', () => {
  const bad: string[] = [];
  for (const f of sourceFiles(srcDir)) {
    const hits = colourLiterals(read(f.slice(srcDir.length)));
    if (hits.length) bad.push(`${f.slice(srcDir.length)}: ${[...new Set(hits)].join(' | ')}`);
  }
  assert.deepEqual(bad, []);
});

test('the colour scan itself finds literals and ignores look-alikes', () => {
  assert.ok(colourLiterals('a { color: #fff; }').length > 0);
  assert.ok(colourLiterals('a { color: #ffffff80; }').length > 0);
  assert.ok(colourLiterals('a { background: rgba(0, 0, 0, 0.5); }').length > 0);
  assert.ok(colourLiterals('a { background: hsl(10 20% 30%); }').length > 0);
  assert.ok(colourLiterals('a { color: white; }').length > 0);
  assert.equal(colourLiterals('a { white-space: nowrap; }').length, 0);
  assert.equal(colourLiterals('<a href="#top">x</a> go("#/queue") &#123;').length, 0);
  assert.equal(colourLiterals('a { background: rgba(var(--x), 0.5); color: var(--txt); }').length, 0);
});
