import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { read } from './testkit.ts';

async function render(dir: string, name: string, host: string, parts: Record<string, string>): Promise<string> {
  const files: Record<string, string> = { ...parts, 'Guard.svelte': read('components/Guard.svelte').replace(/import Icon[^\n]*\n/, '').replace(/<Icon[^>]*\/>/, '').replaceAll("'../lib/", `'${new URL('lib/', import.meta.url).pathname}`), [`${name}.svelte`]: host };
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
    assert.match(html, /Something went wrong on this page/);
    assert.match(html, /field/);
    assert.match(html, />Reload</);
    assert.doesNotMatch(html, /never shown/);
    const ok = await render(dir, 'Working', `<script>import Guard from './Guard.svelte.js'; import Fine from './Fine.svelte.js';</script><Guard><Fine /></Guard>`, { 'Boom.svelte': boom, 'Fine.svelte': '<p>fine</p>' });
    assert.match(ok, /<p>fine<\/p>/);
    assert.doesNotMatch(ok, /Something went wrong/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page area in Shell and the content of every Dialog sit inside the guard, the header and menus do not', () => {
  const shell = read('Shell.svelte');
  assert.match(shell, /import Guard from '\.\/components\/Guard\.svelte'/);
  assert.match(shell, /<Guard>[\s\S]*<Detail [\s\S]*<Dashboard[\s\S]*<\/Guard>/);
  assert.doesNotMatch(shell.slice(shell.indexOf('<Guard>'), shell.indexOf('</Guard>')), /<Header|<Sidebar|<BottomNav/);
  assert.match(read('components/Dialog.svelte'), /<Guard>\{@render children\(\)\}<\/Guard>/);
});

test('the guard writes the error to the console and offers a page reload', () => {
  const src = read('components/Guard.svelte');
  assert.match(src, /<svelte:boundary onerror=\{report\}>/);
  assert.match(src, /console\.error\(/);
  assert.match(src, /location\.reload\(\)/);
});
