import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { read } from './testkit.ts';

const code = (p: string) => read(p);
const exists = (p: string) => existsSync(new URL(p, import.meta.url));

test('SchemaForm filters by isVisible and offers the advanced switch', () => {
  const s = code('components/SchemaForm.svelte');
  assert.match(s, /\bisVisible\b/);
  assert.match(s, /AdvancedToggle|Show Advanced|Hide Advanced/);
});

test('ConfigArea shows fields through shownFields and groupsOf', () => {
  const s = code('components/ConfigArea.svelte');
  assert.match(s, /\bshownFields\b/);
  assert.match(s, /\bgroupsOf\b/);
});

test('ProviderArea has the test all and manage buttons for the tool areas', () => {
  const s = code('components/ProviderArea.svelte');
  assert.match(s, /t\('prov\.testAll'\)/);
  assert.match(s, /t\('prov\.manage'\)/);
  assert.match(s, /\btoolAreas\b/);
});

test('the auto tagging component exists and uses its base path', () => {
  assert.ok(exists('components/AutoTagging.svelte'));
  assert.match(code('components/AutoTagging.svelte'), /\bautoTagBase\b/);
});

test('the naming token help exists and uses the token helpers', () => {
  assert.ok(exists('components/NamingTokens.svelte'));
  const s = code('components/NamingTokens.svelte');
  assert.match(s, /\btokensFor\b/);
  assert.match(s, /\binsertToken\b/);
});

test('unsaved changes of the options and the page wiring stay connected', () => {
  assert.match(code('components/ProviderArea.svelte'), /<ConfigArea [^>]*embedded bind:dirty/);
  assert.match(code('pages/ArrSettings.svelte'), /<ProviderArea [^>]*bind:dirty/);
  assert.match(code('pages/ArrSettings.svelte'), /section\.key === 'tag' && instance\.type !== 'prowlarr'\}<AutoTagging/);
  assert.match(code('components/ConfigArea.svelte'), /<AdvancedToggle/);
  assert.match(code('components/ProviderArea.svelte'), /<AdvancedToggle/);
});

test('a field with a validation error stays visible and the bulk delete sends the picked ids', () => {
  assert.match(code('components/ConfigArea.svelte'), /failuresFor\(failures, f\.key\)\.length \? \{ \.\.\.f, advanced: false \}/);
  assert.match(code('components/ProviderArea.svelte'), /bulkDeleteCall\(base, \$state\.snapshot\(picked\)\)/);
});

test('the two Add buttons of the Tags page have different accessible names', () => {
  assert.match(code('components/RecordArea.svelte'), /<button class="btn primary" aria-label=\{t\('arr\.addTo', \{ name: label \}\)\}.*>\{t\('arr\.add'\)\}<\/button>/);
  assert.match(code('components/AutoTagging.svelte'), /<button class="btn primary" aria-label=\{t\('arr\.addTo', \{ name: t\('autotag\.title'\) \}\)\}.*>\{t\('arr\.add'\)\}<\/button>/);
});

test('both settings pages guard every link of the page with a capturing click handler on the window', () => {
  assert.match(code('components/SectionNav.svelte'), /<svelte:window onclickcapture=\{leave\} \/>/);
  for (const p of ['ArrSettings', 'SabSettings']) assert.match(code(`pages/${p}.svelte`), /<SectionNav [^\n]*bind:dirty \/>/);
});

test('going back with unsaved changes stays on the page and asks before the page is switched', () => {
  const src = code('components/SectionNav.svelte');
  assert.match(code('Shell.svelte'), /function navigated\(\) \{\s*if \(navigationHeld\(\)\) return;/);
  assert.match(src, /\$effect\(\(\) => holdNavigation\(stay\)\);/);
  assert.match(src, /if \(!dirty \|\| location\.hash === here\.hash\) return false;\s*history\.pushState\(here\.state, '', here\.hash\);\s*ask\(''\);\s*return true;/);
  assert.match(src, /dirty = false;\s*if \(leaving\) location\.hash = leaving;\s*else history\.back\(\);/);
});

test('the naming examples take only the newest answer', () => {
  assert.match(code('components/ConfigArea.svelte'), /if \(mine !== latest\) return;\s*examples = fresh;/);
});

test('switching a quality off moves the cutoff at once', () => {
  assert.match(code('components/QualityProfiles.svelte'), /withValidCutoff\(\{ \.\.\.p, items: setAllowed\(/);
});
