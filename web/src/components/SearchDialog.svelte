<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { size } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { filterReleases, formatsTip, grabCall, sortReleases, type ReleaseRow, type ReleaseSort } from '../lib/releases.ts';
  import { closeSearch, minimizeSearch, searches } from '../lib/searches.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';

  const sortKeys: { key: ReleaseSort; label: string }[] = [
    { key: 'title', label: 'Title' },
    { key: 'indexer', label: 'Indexer' },
    { key: 'quality', label: 'Quality' },
    { key: 'language', label: 'Language' },
    { key: 'size', label: 'Size' },
    { key: 'age', label: 'Age' },
    { key: 'peers', label: 'Peers' },
    { key: 'score', label: 'Score' },
  ];

  let entry = $derived(searches.list.find((s) => s.id === searches.shown));
  let sort = $state<ReleaseSort>('score');
  let direction = $state<'asc' | 'desc'>('desc');
  let text = $state('');
  let hideRejected = $state(false);
  let grabbing = $state<ReleaseRow | null>(null);
  let confirming = $state(false);
  let busy = $state(false);
  let failure = $state('');
  let tip = $state<{ guid: string; text: string; x: number; y: number } | null>(null);
  let shownRows = $derived(entry ? sortReleases(filterReleases(entry.rows, text, hideRejected), sort, direction) : []);

  $effect(() => {
    void searches.shown;
    text = '';
    failure = '';
  });

  function showTip(row: ReleaseRow, el: HTMLElement) {
    const box = el.getBoundingClientRect();
    tip = { guid: row.guid, text: formatsTip(row), x: Math.min(box.right, innerWidth - 16), y: box.bottom + 6 };
  }

  const toggleTip = (row: ReleaseRow, el: HTMLElement) => (tip?.guid === row.guid ? (tip = null) : showTip(row, el));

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
    toast(`${row.title} was sent to the download client`, true);
  }

  async function grabNow(row: ReleaseRow) {
    failure = '';
    busy = true;
    try {
      await grab(row);
    } catch (e) {
      failure = `The release could not be downloaded: ${messageOf(e)}`;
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

<Dialog open={!!entry} title={entry ? `Interactive search · ${entry.title}` : ''} wide onrequestclose={minimizeSearch} onclosebutton={() => entry && closeSearch(entry.id)}>
  {#if entry}
    <div class="bar">
      {#if entry.state === 'done' && entry.rows.length}
        <input class="input find" type="search" placeholder="Filter the releases" aria-label="Filter the releases" bind:value={text} />
        <select class="input" aria-label="Sort by" bind:value={sort}>
          {#each sortKeys as k (k.key)}<option value={k.key}>Sort: {k.label}</option>{/each}
        </select>
        <button class="btn small" aria-label={direction === 'asc' ? 'Ascending' : 'Descending'} onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}>
          <Icon name="chevron" size={16} />{direction === 'asc' ? 'Asc' : 'Desc'}
        </button>
        <label class="check"><input type="checkbox" bind:checked={hideRejected} />Hide rejected</label>
      {/if}
      <button class="btn small background" onclick={minimizeSearch}>{entry.state === 'running' ? 'Run in background' : 'Minimize'}</button>
    </div>
    {#if failure}<Notice>{failure}</Notice>{/if}
    {#if entry.state === 'running'}
      <Skeleton rows={3} label="Asking the indexers…" />
      <p class="dim">This can take several minutes. Run it in the background and keep working, the result shows up at the bottom right. Close (×) cancels the search.</p>
    {:else if entry.state === 'error'}
      <Notice>The search failed: {entry.error}</Notice>
    {:else if entry.rows.length === 0}
      <p class="dim">No releases found</p>
    {:else}
      <p class="dim count" role="status">{shownRows.length} of {entry.rows.length} releases</p>
      <table class="list">
        <thead>
          <tr>
            {#each sortKeys as k (k.key)}
              <th aria-sort={sort === k.key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button class="btn ghost small" onclick={() => sortBy(k.key)}>{k.label}</button>
              </th>
            {/each}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each shownRows as r (r.guid)}
            <tr>
              <td data-label="Title">
                <div class="titlebox">
                  {r.title}
                  {#each r.rejections as why (why)}<span class="why">{why}</span>{/each}
                </div>
              </td>
              <td data-label="Indexer">{r.indexer}</td>
              <td data-label="Quality"><span class="badge">{r.quality}</span></td>
              <td data-label="Language">{r.language}</td>
              <td data-label="Size">{size(r.size)}</td>
              <td data-label="Age">{r.age}</td>
              <td data-label="Peers">{r.seeders === null ? '–' : `${r.seeders} / ${r.leechers ?? 0}`}</td>
              <td data-label="Score">
                <button
                  class="score"
                  aria-label="Score {r.score}, show custom formats"
                  aria-expanded={tip?.guid === r.guid}
                  onmouseenter={(e) => showTip(r, e.currentTarget)}
                  onmouseleave={() => (tip = null)}
                  onclick={(e) => toggleTip(r, e.currentTarget)}
                  onblur={() => (tip = null)}
                >{r.score}</button>
              </td>
              <td class="end"><button class="btn small" class:danger={r.rejected} disabled={busy} aria-label="Download {r.title}" onclick={() => askGrab(r)}>{r.rejected ? 'Download…' : 'Download'}</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if tip}
      <div class="tip" role="tooltip" style:left="{tip.x}px" style:top="{tip.y}px">{tip.text}</div>
    {/if}
  {/if}
</Dialog>

<ConfirmDialog bind:open={confirming} title="Download a rejected release?" label="Download anyway" danger onconfirm={() => grab(grabbing!)}>
  <p class="long"><strong>{grabbing?.title ?? ''}</strong></p>
  <p>This release was rejected:</p>
  <ul class="reasons">
    {#each grabbing?.rejections ?? [] as why (why)}<li>{why}</li>{/each}
  </ul>
</ConfirmDialog>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .find {
    flex: 1 1 200px;
    min-width: 0;
    width: auto;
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

  .score {
    padding: 0 var(--s1);
    border: 0;
    border-bottom: 1px dotted var(--dim);
    background: none;
    color: inherit;
    font: inherit;
    cursor: help;
  }

  .tip {
    position: fixed;
    z-index: 10;
    max-width: min(320px, calc(100vw - 32px));
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line3);
    border-radius: var(--radius);
    background: var(--panel2);
    color: var(--txt);
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
    white-space: pre-line;
    transform: translateX(-100%);
    pointer-events: none;
  }

  .why {
    display: block;
    color: var(--err);
    font-size: var(--fs-s);
  }
</style>
