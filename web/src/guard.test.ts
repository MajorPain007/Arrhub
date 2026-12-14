import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { read } from './testkit.ts';

async function render(dir: string, name: string, host: string, parts: Record<string, string>): Promise<string> {
  const files: Record<string, string> = { ...parts, 'Guard.svelte': read('components/Guard.svelte').replace(/import Icon[^\n]*\n/, '').replaceAll(/<Icon[^>]*\/>/g, '').replaceAll("'../lib/", `'${new URL('lib/', import.meta.url).pathname}`), [`${name}.svelte`]: host };
  for (const [name, source] of Object.entries(files)) {
    const code = compile(source, { filename: name, generate: 'server' }).js.code;
    writeFileSync(join(dir, `${name}.js`), code);
  }
  const { render: run } = await import('svelte/server');
  const mod = await import(join(dir, `${name}.svelte.js`));
  return (await run(mod.default, { props: {}, transformError: (e: unknown) => e })).body;
}

test('a page that throws while rendering shows the message with a Reload button instead of taking the whole page down', async () => {
  const root = new URL('../node_modules/.cache/', import.meta.url).pathname;
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, 'guard-'));
  try {
    const host = `<script>import Guard from './Guard.svelte.js'; import Boom from './Boom.svelte.js';</script><nav>menu</nav><Guard><Boom /></Guard>`;
    const boom = `<script>const x = null; const y = x.field;</script><p>never shown {y}</p>`;
    const html = await render(dir, 'Broken', host, { 'Boom.svelte': boom, 'Fine.svelte': '<p>fine</p>' });
    assert.match(html, /<nav>menu<\/nav>/);
    assert.match(html, /This part could not be shown/);
    assert.match(html, /field/);
    assert.match(html, />Reload</);
    assert.doesNotMatch(html, /never shown/);
    const ok = await render(dir, 'Working', `<script>import Guard from './Guard.svelte.js'; import Fine from './Fine.svelte.js';</script><Guard><Fine /></Guard>`, { 'Boom.svelte': boom, 'Fine.svelte': '<p>fine</p>' });
    assert.match(ok, /<p>fine<\/p>/);
    assert.doesNotMatch(ok, /could not be shown/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page area in Shell and the content of every Dialog sit inside the guard, the header and menus do not', () => {
  const shell = read('Shell.svelte');
  assert.match(shell, /import Guard from '\.\/components\/Guard\.svelte'/);
  assert.match(shell, /<Guard>[\s\S]*<Detail [\s\S]*<Dashboard[\s\S]*<\/Guard>/);
  assert.doesNotMatch(shell.slice(shell.indexOf('<Guard>'), shell.lastIndexOf('</Guard>')), /<Header|<Sidebar|<BottomNav/);
  assert.match(read('components/Dialog.svelte'), /<Guard>\{@render children\(\)\}<\/Guard>/);
});

test('the guard writes the error to the console and offers a page reload', () => {
  const src = read('components/Guard.svelte');
  assert.match(src, /<svelte:boundary onerror=\{report\}>/);
  assert.match(src, /console\.error\(/);
  assert.match(src, /location\.reload\(\)/);
});

test('independent parts sit in their own guard, so one failure only replaces that part', () => {
  const dash = read('pages/Dashboard.svelte');
  assert.match(dash, /\{#each shown as id \(id\)\}\s*<Guard>\{@render section\(id\)\}<\/Guard>\s*\{\/each\}/);
  assert.doesNotMatch(dash, /let (?:tiles|needs|coming|roots|stats) = \$derived/, 'a $derived in the script reports its error to the page guard, not to the section guard');
  assert.match(dash, /\{#snippet section\(id: string\)\}\s*\{@const tiles = tilesOf\(/);
  assert.match(dash, /\{#each tiles as \{ i, state, ready \}, n \(i\.id\)\}\s*<Guard>\s*<a class="tile/);
  assert.match(read('components/Sidebar.svelte'), /\{#each side\.apps as a \(a\.id\)\}\s*<Guard small>\s*<div class="app"/);
  assert.match(read('components/Header.svelte'), /<Guard small><SearchBox [^\n]*<\/Guard>\n\s*<Guard small><ActivityBadge [^\n]*<\/Guard>/);
  assert.match(read('Shell.svelte'), /<Guard small><Sidebar [^\n]*<\/Guard>\n\s*<Guard small><BottomNav [^\n]*<\/Guard>/);
  const act = read('pages/Activity.svelte');
  assert.equal(act.match(/<Guard>/g)?.length, 4);
  assert.match(act, /<Guard>\s*<ActivityHistory /);
  assert.match(act, /<Guard>\s*<div class="downloaders">/);
  assert.match(act, /<Guard>\s*<div class="queue">/);
  const detail = read('pages/Detail.svelte');
  assert.match(detail, /\{#each groups as g \(g\.number\)\}\s*<Guard>\s*<section class="season scrim">/);
  assert.equal(detail.match(/<Guard>/g)?.length, 3);
});

test('the guard has a small form for badges and rows: an alert sign with the message as tip, no card and no button', () => {
  const src = read('components/Guard.svelte');
  assert.match(src, /let \{ children, small = false \}: \{ children: Snippet; small\?: boolean \} = \$props\(\);/);
  assert.match(src, /\{#if small\}\s*<span class="crash small" role="alert" aria-label=\{t\('guard\.title'\)\} title=\{messageOf\(error\)\}><Icon name="alert" size=\{16\} \/><\/span>\s*\{:else\}/);
});
