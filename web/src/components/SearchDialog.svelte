<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import ScoreCell from './ScoreCell.svelte';
  import Skeleton from './Skeleton.svelte';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { filterActive, filterReleases, grabCall, noFilter, releaseChoices, rowStep, sortReleases, type ReleaseFilter, type ReleaseRow, type ReleaseSort } from '../lib/releases.ts';
  import { protocolText } from '../lib/prowlarr.ts';
  import { closeSearch, minimizeSearch, searches } from '../lib/searches.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';

  const sortKeys: ReleaseSort[] = ['title', 'indexer', 'quality', 'language', 'size', 'age', 'peers', 'score'];
  const label = (key: ReleaseSort) => t(`release.col.${key}`);

  let entry = $derived(searches.list.find((s) => s.id === searches.shown));
  let sort = $state<ReleaseSort>('score');
  let direction = $state<'asc' | 'desc'>('desc');
  let filter = $state<ReleaseFilter>({ ...noFilter });
  let filtersOpen = $state(false);
  let find: HTMLInputElement | undefined = $state();
  let grabbing = $state<ReleaseRow | null>(null);
  let confirming = $state(false);
  let busy = $state(false);
  let failure = $state('');
  let limit = $state(rowStep);
  let shownRows = $derived(entry ? sortReleases(filterReleases(entry.rows, filter), sort, direction) : []);
  let choices = $derived(releaseChoices(entry?.rows ?? []));
  let active = $derived(filterActive(filter));
  let selects = $derived([
    { key: 'quality', label: t('release.col.quality'), values: choices.quality.map((v) => [v, v]) },
    { key: 'indexer', label: t('release.col.indexer'), values: choices.indexer.map((v) => [v, v]) },
    { key: 'protocol', label: t('prowlarr.protocol'), values: choices.protocol.map((v) => [v, protocolText(v)]) },
    { key: 'language', label: t('release.col.language'), values: choices.language.map((v) => [v, v]) },
  ] as const);

  $effect(() => {
    void searches.shown;
    filter = { ...noFilter };
    filtersOpen = false;
    failure = '';
    limit = rowStep;
  });

  $effect(() => {
    void [JSON.stringify(filter), sort, direction];
    limit = rowStep;
  });

  function jumpToFind(e: KeyboardEvent) {
    if (!find || !(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'f') return;
    e.preventDefault();
    find.focus();
    find.select();
  }

  function clearFind(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !filter.text) return;
    e.preventDefault();
    filter.text = '';
  }

  function sortBy(key: ReleaseSort) {
    if (sort === key) direction = direction === 'asc' ? 'desc' : 'asc';
    else {
      sort = key;
      direction = 'asc';
    }
  }

  async function grab(row: ReleaseRow) {
    const call = grabCall(entry!.instance, row, entry!.target);
    await request(call.method, call.path, call.body);
    toast(t('release.sent', { title: row.title }), true);
  }

  async function grabNow(row: ReleaseRow) {
    failure = '';
    busy = true;
    try {
      await grab(row);
    } catch (e) {
      failure = t('release.grabFailed', { error: messageOf(e) });
    } finally {
      busy = false;
    }
  }

  function askGrab(row: ReleaseRow) {
    if (!row.rejected) return void grabNow(row);
    grabbing = row;
    confirming = true;
  }
</script>

<svelte:window onkeydown={jumpToFind} />

<Dialog open={!!entry} title={entry ? t('release.title', { title: entry.title }) : ''} wide onrequestclose={minimizeSearch} onclosebutton={() => entry && closeSearch(entry.id)}>
  {#if entry}
    <div class="bar">
      {#if entry.state === 'done' && entry.rows.length}
        <div class="find">
          <Icon name="search" size={16} />
          <input class="input" type="search" placeholder={t('release.filter')} aria-label={t('release.filter')} bind:this={find} bind:value={filter.text} onkeydown={clearFind} />
        </div>
        <button class="btn small" class:primary={active} aria-expanded={filtersOpen} aria-controls="release-filters" onclick={() => (filtersOpen = !filtersOpen)}><Icon name="filter" size={16} />{t('release.filters')}</button>
        <select class="input" aria-label={t('release.sortBy')} bind:value={sort}>
          {#each sortKeys as k (k)}<option value={k}>{t('release.sortOption', { name: label(k) })}</option>{/each}
        </select>
        <button class="btn small" aria-label={direction === 'asc' ? t('release.ascending') : t('release.descending')} onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}>
          <Icon name="chevron" size={16} />{direction === 'asc' ? t('release.asc') : t('release.desc')}
        </button>
        {#if active}<button class="btn small" onclick={() => (filter = { ...noFilter, text: filter.text })}><Icon name="close" size={16} />{t('release.filterReset')}</button>{/if}
      {/if}
      <button class="btn small background" onclick={minimizeSearch}>{entry.state === 'running' ? t('release.background') : t('release.minimize')}</button>
    </div>
    {#if filtersOpen && entry.state === 'done' && entry.rows.length}
      <div class="filters" id="release-filters" role="group" aria-label={t('release.filters')}>
        {#each selects as s (s.key)}
          <label>
            <span>{s.label}</span>
            <select class="input" bind:value={filter[s.key]}>
              <option value="">{t('release.all')}</option>
              {#each s.values as [value, name] (value)}<option {value}>{name}</option>{/each}
            </select>
          </label>
        {/each}
        <label>
          <span>{t('release.minSize')}</span>
          <input class="input" type="number" min="0" step="0.1" inputmode="decimal" bind:value={filter.minGB} />
        </label>
        <label>
          <span>{t('release.maxSize')}</span>
          <input class="input" type="number" min="0" step="0.1" inputmode="decimal" bind:value={filter.maxGB} />
        </label>
        <label class="check"><input type="checkbox" bind:checked={filter.hideRejected} />{t('release.hideRejected')}</label>
      </div>
    {/if}
    {#if failure}<Notice>{failure}</Notice>{/if}
    {#if entry.state === 'running'}
      <Skeleton rows={3} label={t('release.asking')} />
      <p class="dim">{t('release.longHint')}</p>
    {:else if entry.state === 'error'}
      <Notice>{t('release.failed', { error: entry.error })}</Notice>
    {:else if entry.rows.length === 0}
      <p class="dim">{t('release.none')}</p>
    {:else}
      <p class="dim count" role="status">{t('release.count', { n: shownRows.length, count: entry.rows.length })}</p>
      <table class="list">
        <thead>
          <tr>
            {#each sortKeys as k (k)}
              <th aria-sort={sort === k ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button class="btn ghost small" onclick={() => sortBy(k)}>{label(k)}</button>
              </th>
            {/each}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each shownRows.slice(0, limit) as r (r.key)}
            <tr>
              <td data-label={label('title')}>
                <div class="titlebox">
                  {r.title}
                  {#each r.rejections as why, n (n)}<span class="why">{why}</span>{/each}
                </div>
              </td>
              <td data-label={label('indexer')}>{r.indexer}</td>
              <td data-label={label('quality')}><span class="badge">{r.quality}</span></td>
              <td data-label={label('language')}>{r.language}</td>
              <td data-label={label('size')}>{sizeText(r.size)}</td>
              <td data-label={label('age')}>{r.age}</td>
              <td data-label={label('peers')}>{r.seeders === null ? '–' : `${r.seeders} / ${r.leechers ?? 0}`}</td>
              <td data-label={label('score')}>
                <ScoreCell score={r.score} formats={r.formats} />
              </td>
              <td class="end"><button class="btn small" class:danger={r.rejected} disabled={busy} aria-label={t('release.downloadOf', { title: r.title })} onclick={() => askGrab(r)}>{r.rejected ? t('release.downloadAsk') : t('release.download')}</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if shownRows.length > limit}<button class="btn more" onclick={() => (limit += rowStep)}>{t('release.more', { count: Math.min(rowStep, shownRows.length - limit) })}</button>{/if}
    {/if}
  {/if}
</Dialog>

<ConfirmDialog bind:open={confirming} title={t('release.rejectedAsk')} label={t('release.anyway')} danger onconfirm={() => grab(grabbing!)}>
  <p class="long"><strong>{grabbing?.title ?? ''}</strong></p>
  <p>{t('release.rejectedWhy')}</p>
  <ul class="reasons">
    {#each grabbing?.rejections ?? [] as why, n (n)}<li>{why}</li>{/each}
  </ul>
</ConfirmDialog>

<style>
  .more {
    margin-top: var(--s3);
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .find {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 200px;
    min-width: 0;
  }

  .find :global(svg) {
    position: absolute;
    left: var(--s2);
    color: var(--dim);
    pointer-events: none;
  }

  .find input {
    width: 100%;
    min-width: 0;
    padding-left: calc(var(--s2) + 22px);
  }

  .filters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 140px), 1fr));
    align-items: end;
    gap: var(--s2) var(--s3);
    margin-bottom: var(--s3);
    padding: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
  }

  .filters label:not(.check) {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
    font-size: var(--fs-s);
  }

  .filters .input {
    width: 100%;
    min-width: 0;
  }

  .bar select {
    flex: none;
    width: auto;
  }

  .background {
    margin-left: auto;
  }

  .count {
    margin: 0 0 var(--s2);
    font-size: var(--fs-s);
  }

  .long,
  .titlebox,
  .reasons {
    overflow-wrap: anywhere;
  }

  .reasons {
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .titlebox {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .why {
    display: block;
    color: var(--err);
    font-size: var(--fs-s);
  }
</style>
