import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrast } from './lib/contrast.ts';
import { read, rules } from './testkit.ts';
import { de } from './lang/de.ts';
import { en } from './lang/en.ts';

const css = read('arr.css');
const all = rules(css);
const vars = (selector: string) => {
  const found = all.filter((r) => r.selector === selector);
  assert.equal(found.length, 1, `one block ${selector}`);
  return Object.fromEntries([...found[0].body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const dark = vars('html[data-look="arr"][data-theme][data-theme]');
const light = { ...dark, ...vars('html[data-look="arr"][data-theme="light"][data-theme]') };

test('the look is applied before the first render', () => {
  const main = read('main.ts');
  const at = main.indexOf('applyLook(');
  assert.ok(at >= 0 && at < main.indexOf('mount('));
  assert.match(main, /import '\.\/app\.css';\s*import '\.\/arr\.css';/);
});

test('every rule of arr.css is limited to the arr look', () => {
  for (const r of all) for (const s of r.selector.split(/,(?![^()]*\))/)) assert.ok(s.trim().startsWith('html[data-look="arr"]'), s.trim());
});

test('text is readable on every surface of the arr look', () => {
  for (const [mode, v] of [['dark', dark], ['light', light]] as const) {
    for (const fg of ['--txt', '--dim', '--acc', '--ok', '--err', '--warn'])
      for (const bg of ['--bg', '--panel', '--panel2', '--hover']) {
        const c = contrast(v[fg], v[bg]);
        assert.ok(c >= 4.5, `${mode} ${fg} on ${bg}: ${c.toFixed(2)}`);
      }
    assert.ok(contrast(v['--on-acc'], v['--acc']) >= 4.5, `${mode} --on-acc on --acc`);
    for (const app of ['sonarr', 'radarr', 'prowlarr', 'sabnzbd']) assert.ok(contrast(v[`--app-${app}`], v['--panel']) >= 4.5, `${mode} ${app}`);
  }
});

test('Settings and onboarding offer the look by name', () => {
  assert.match(read('components/ThemePicker.svelte'), /\{#each LOOKS as/);
  for (const lang of [de, en]) for (const key of ['look.legend', 'look.arrhub', 'look.arr'] as const) assert.ok(lang[key]);
});
