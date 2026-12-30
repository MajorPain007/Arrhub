import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the title of a search result in the library links to it, any other opens the Add dialog', () => {
  const list = read('components/ResultList.svelte');
  assert.match(list, /\{#if known\?\.href\}<a class="hit" href=\{known\.href\}>\{r\.title\}<\/a>\{:else\}<button type="button" class="hit" onclick=\{\(\) => onadd\(r\)\}>\{r\.title\}<\/button>\{\/if\}/);
  assert.match(read('pages/Add.svelte'), /label: t\('add\.inLibrary'\), href: detailHref\(/);
  assert.match(read('pages/Discover.svelte'), /<a href=\{detailHref\(instance\.id, id\)\}/);
});

test('Collections link the title of a movie in the library', () => {
  const page = read('pages/Collections.svelte');
  assert.match(page, /\{@const id = m\.isExisting \? ids\.get\(m\.tmdbId\) : undefined\}/);
  assert.match(page, /<a href=\{detailHref\(instance\.id, id\)\} title=\{label\} aria-label=\{label\}><Poster /);
});

test('the title of a row leads to the title in Queue, History and Wanted', () => {
  for (const f of ['QueueTable', 'HistoryTable']) assert.match(read(`components/${f}.svelte`), /\{#if route\}<a class="link" href=\{hrefFor\(route\)\}>\{item\.title\}<\/a>/, f);
  assert.match(read('components/WantedTable.svelte'), /<a class="link" href=\{hrefFor\(itemRoute\(place\)!\)\}>\{row\.title\}<\/a>/);
});

test('an episode title opens the episode in place in Queue, History and Wanted, and still has an address', () => {
  for (const f of ['QueueTable', 'HistoryTable', 'WantedTable']) assert.match(read(`components/${f}.svelte`), /\{#if (?:f\.key === 'episodeTitle' && )?episode\}|\{:else if f\.key === 'episodeTitle' && episode\}/, f);
  for (const f of ['QueueTable', 'HistoryTable', 'WantedTable']) assert.match(read(`components/${f}.svelte`), /<a class="link" href=\{hrefFor\(episode\)\} onclick=\{\(e\) => openEpisode\(e, episode\)\}>/, f);
  assert.equal(read('pages/Calendar.svelte').match(/href=\{hrefFor\(calendarRoute\(item\)\)\} onclick=\{\(e\) => open\(e, item\)\}/g)?.length, 2);
});

test('the whole head cell of a column sorts', () => {
  const head = read('components/SortHead.svelte');
  assert.match(head, /  th \{\n    position: relative;/);
  assert.match(head, /\.sorter::after \{\n    position: absolute;\n    inset: 0;/);
  assert.doesNotMatch(read('pages/Library.svelte'), /class="sorter"/);
});

test('the detail address is built in one place', () => {
  for (const f of ['pages/Add.svelte', 'pages/Discover.svelte', 'pages/Collections.svelte', 'pages/Library.svelte', 'pages/Dashboard.svelte', 'pages/Activity.svelte', 'components/SearchBox.svelte', 'components/AddDialog.svelte']) {
    assert.doesNotMatch(read(f), /area: 'library', item:/, f);
  }
});

test('Discover and Collections show the own cover of a movie that is in the library', () => {
  assert.match(read('pages/Discover.svelte'), /return id \? posterUrl\(\{ instance: instance\.id, movieId: id \}\) : hostedPoster\(s\.raw\.images\);/);
  assert.match(read('pages/Collections.svelte'), /id \? posterUrl\(\{ instance: instance\.id, movieId: id \}\) : hostedPoster\(m\.raw\.images\)/);
});

test('History works out the route of a row once', () => {
  const s = read('components/HistoryTable.svelte');
  assert.match(s, /\{@const route = itemRoute\(item\)\}/);
  assert.equal(s.match(/itemRoute\(item\)/g)?.length, 1);
});

test('the poster link of a row is styled once in app.css', () => {
  for (const f of ['pages/Activity.svelte', 'pages/ActivityHistory.svelte', 'pages/Wanted.svelte']) assert.doesNotMatch(read(f), /^\s*\.thumb \{/m, f);
  assert.match(read('app.css'), /^a\.thumb \{\n  display: block;\n  flex: none;\n\}/m);
});

