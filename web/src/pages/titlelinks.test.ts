import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('a search result that is in the library is one link with poster, title and the In library mark', () => {
  const list = read('components/ResultList.svelte');
  assert.match(list, /<a class="hit" href=\{known\.href\} aria-label="[^"]*">\s*<Poster[^>]*\/>\s*\{@render text\(r\)\}\s*<span class="badge ok">\{known\.label\}<\/span>\s*<\/a>/);
  assert.match(list, /\{#snippet text\(r: R\)\}[\s\S]*?<strong>\{r\.title\}<\/strong>[\s\S]*?\{\/snippet\}/);
  for (const f of ['pages/Add.svelte', 'pages/Discover.svelte']) assert.match(read(f), /label: t\('add\.inLibrary'\), href: detailHref\(/, f);
});

test('Collections link the title of a movie in the library', () => {
  const page = read('pages/Collections.svelte');
  assert.match(page, /\{@const id = m\.isExisting \? ids\.get\(m\.tmdbId\) : undefined\}/);
  assert.match(page, /<a href=\{detailHref\(instance\.id, id\)\} title=\{label\} aria-label=\{label\}><Poster /);
});

test('the title of a row leads to the title in Queue, History and Wanted', () => {
  for (const f of ['QueueTable', 'HistoryTable']) assert.match(read(`components/${f}.svelte`), /\{#if route\}<a class="link" href=\{hrefFor\(route\)\}>\{item\.title\}<\/a>/, f);
  assert.match(read('components/WantedTable.svelte'), /<a class="link" href=\{hrefFor\(rowRoute\(type, instance, row\)\)\}>\{row\.title\}<\/a>/);
});

test('the detail address is built in one place', () => {
  for (const f of ['pages/Add.svelte', 'pages/Discover.svelte', 'pages/Collections.svelte', 'pages/Library.svelte', 'pages/Dashboard.svelte', 'pages/Activity.svelte', 'components/SearchBox.svelte', 'components/AddDialog.svelte']) {
    assert.doesNotMatch(read(f), /area: 'library', item:/, f);
  }
});

test('Discover shows the own cover of a movie that is in the library', () => {
  assert.match(read('pages/Discover.svelte'), /lookupResults\('radarr', shown, instance\.id\)\.map\(\(r\) => \{\s*const id = ids\.get\(Number\(r\.key\)\);\s*return id \? \{ \.\.\.r, poster: posterUrl\(\{ instance: instance\.id, movieId: id \}\) \} : r;\s*\}\)/);
});

test('History works out the route of a row once', () => {
  const s = read('components/HistoryTable.svelte');
  assert.match(s, /\{@const route = historyRoute\(item\)\}/);
  assert.equal(s.match(/historyRoute\(item\)/g)?.length, 1);
});

test('the poster link of a row is styled once in app.css', () => {
  for (const f of ['pages/Activity.svelte', 'pages/ActivityHistory.svelte', 'pages/Wanted.svelte']) assert.doesNotMatch(read(f), /^\s*\.thumb \{/m, f);
  assert.match(read('app.css'), /^a\.thumb \{\n  display: block;\n  flex: none;\n\}/m);
});

test('a result card in the library is named by title, year and label only, and both In library badges look alike', () => {
  const s = read('components/ResultList.svelte');
  assert.match(s, /<a class="hit" href=\{known\.href\} aria-label="\{r\.title\}\{r\.year \? ` \$\{r\.year\}` : ''\}, \{known\.label\}">/);
  assert.equal(s.match(/<span class="badge ok">\{known\.label\}<\/span>/g)?.length, 2);
  assert.doesNotMatch(s, /<span class="badge">/);
});
