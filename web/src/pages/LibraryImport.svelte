<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { t } from '../lib/i18n.ts';
  import { onDestroy, untrack } from 'svelte';
  import BulkBar from '../components/BulkBar.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Explain from '../components/Explain.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import PathInput from '../components/PathInput.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { lookupResults, monitorLabel, monitorOptions, movieMonitors, availabilities, seriesTypes } from '../lib/add.ts';
  import { stateText } from '../lib/facts.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase } from '../lib/system.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { applyDefaults, canImport, doubled, importCall, folderTerm, importRow, importUrls, unmappedOf, type ImportDefaults, type ImportRow, type RootFolderRecord } from '../lib/libimport.ts';
  import type { Named } from '../lib/library.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { instance }: { instance: Instance } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(importUrls(type, instance.id));
  const monitors = $derived(type === 'sonarr' ? monitorOptions : movieMonitors);
  let roots = $state<RootFolderRecord[] | null>(null);
  let profiles = $state<Named[]>([]);
  let root = $state('');
  let rows = $state<ImportRow[]>([]);
  let waiting = $state<string[]>([]);
  let error = $state('');
  let busy = $state(false);
  let added = $state('');
  let dropping = $state<RootFolderRecord | null>(null);
  let askDrop = $state(false);
  let defaults = $state<ImportDefaults>({ monitor: untrack(() => (instance.type === 'sonarr' ? 'all' : 'movieOnly')), profile: 0, seriesType: 'standard', seasonFolder: true, availability: 'announced' });
  let stop: AbortController | undefined;
  let again: AbortController | undefined;
  const range = picker<string>();

  function mark(path: string, shift: boolean) {
    const able = rows.filter((r) => canImport(r));
    const next = range(able.filter((r) => r.selected).map((r) => r.path), able.map((r) => r.path), path, shift);
    for (const r of able) r.selected = next.includes(r.path);
  }

  let chosen = $derived(rows.filter((r) => r.selected && canImport(r)));
  let twice = $derived(doubled(rows));
  let all = $derived(rows.some(canImport) && rows.filter(canImport).every((r) => r.selected));

  onDestroy(() => {
    stop?.abort();
    again?.abort();
  });

  async function load() {
    try {
      const [r, p] = await Promise.all([request<RootFolderRecord[]>('GET', urls.rootFolders), request<Named[]>('GET', urls.profiles)]);
      roots = r;
      profiles = p;
      defaults.profile ||= p[0]?.id ?? 0;
      if (!r.some((x) => x.path === root)) root = '';
      error = '';
      if (root) void match();
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void load();
  });

  async function find(term: string, signal: AbortSignal) {
    const raw = await request<Record<string, unknown>[]>('GET', urls.lookup + encodeURIComponent(term), undefined, signal);
    return lookupResults(type, raw, instance.id).slice(0, 8);
  }

  async function match() {
    stop?.abort();
    again?.abort();
    const mine = (stop = new AbortController());
    const folders = unmappedOf(roots ?? [], root);
    rows = folders.map((f) => importRow(f, [], defaults));
    waiting = folders.map((f) => f.path);
    for (const f of folders) {
      if (mine.signal.aborted) return;
      try {
        const term = folderTerm(f.name);
        const found = term ? await find(term, mine.signal) : [];
        const row = rows.find((r) => r.path === f.path)!;
        Object.assign(row, importRow(f, found, row));
      } catch (e) {
        if (mine.signal.aborted) return;
        error = t('libimport.lookupFailed', { name: f.name, error: messageOf(e) });
      }
      waiting = waiting.filter((w) => w !== f.path);
    }
  }

  async function search(path: string) {
    const row = rows.find((r) => r.path === path)!;
    const term = row.term.trim();
    if (!term) return;
    again?.abort();
    const mine = (again = new AbortController());
    try {
      const found = await find(term, mine.signal);
      const now = rows.find((r) => r.path === path)!;
      now.matches = found;
      now.choice = found[0] ?? null;
      now.selected = canImport(now);
      error = '';
    } catch (e) {
      if (!mine.signal.aborted) error = t('libimport.lookupFailed', { name: row.name, error: messageOf(e) });
    }
  }

  function pick(row: ImportRow, index: number) {
    row.choice = row.matches[index] ?? null;
    row.selected = canImport(row);
  }

  function choose(path: string) {
    root = path;
    void match();
  }

  async function addRoot() {
    try {
      const made = await request<RootFolderRecord>('POST', urls.rootFolders, { path: added });
      await load();
      choose(made.path);
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function dropRoot() {
    await request('DELETE', `${urls.rootFolders}/${dropping!.id}`);
    await load();
  }

  const setAll = () => (rows = applyDefaults(rows, defaults));
  function toggleAll() {
    const value = !all;
    rows.filter(canImport).forEach((r) => (r.selected = value));
  }

  async function run() {
    busy = true;
    try {
      const call = importCall(type, instance.id, rows, root);
      await request(call.method, call.path, call.body);
      toast(t(`libimport.done.${type}`, { count: chosen.length }), true);
      await load();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="page">
  {#if error}<Notice>{error}</Notice>{/if}
  {#if !roots && !error}
    <Skeleton rows={3} />
  {:else if roots}
    {#if !root}
      <h2>{t(`libimport.header.${type}`, { appName: instance.name })}</h2>
      <div class="tips">
        <strong>{t('libimport.tips')}</strong>
        <ul>
          <li>{t(`libimport.quality.${type}`, { 0: 'movie.2008.bluray.mkv' })}</li>
          <li>{t(`libimport.root.${type}`, { appName: instance.name, goodFolderExample: '/tv shows', badFolderExample: '/tv shows/the simpsons', 0: '/movies', 1: '/movies/the matrix' })}</li>
          <li>{t('libimport.notDownloads')}</li>
        </ul>
      </div>
      {#if roots.length}
        <h3>{t('libimport.roots')}</h3>
        <table class="list">
          <thead><tr><th>{t('rec.path')}</th><th class="num">{t('libimport.free')}</th><th class="num">{t('libimport.unmapped')}</th><th class="drop"></th></tr></thead>
          <tbody>
            {#each roots as f (f.id)}
              <tr>
                <td data-label={t('rec.path')}><button type="button" class="open" onclick={() => choose(f.path)}>{f.path}</button></td>
                <td data-label={t('libimport.free')}>{f.freeSpace === undefined ? '-' : sizeText(f.freeSpace)}</td>
                <td data-label={t('libimport.unmapped')}>{f.unmappedFolders?.length ?? 0}</td>
                <td class="drop"><button type="button" class="open plain" title={t('libimport.removeRoot')} aria-label="{t('libimport.removeRoot')}: {f.path}" onclick={() => ((dropping = f), (askDrop = true))}><Icon name="close" size={12} /></button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <div><PathInput base={apiBase(instance.id, type)} bind:value={added} button={t('libimport.choose')} onchange={addRoot} /></div>
    {:else}
      {#if rows.length === 0}
        <p class="dim">{t(`libimport.noFolders.${type}`, { root })}</p>
        <div><button class="btn" onclick={() => (root = '')}>{t('common.back')}</button></div>
      {:else}
        {#if waiting.length}<p class="dim" role="status">{t('libimport.lookingUp', { n: waiting.length, count: rows.length })}</p>{/if}
        <table class="list">
          <thead>
            <tr>
              <th class="pick"><input type="checkbox" checked={all} onchange={toggleAll} aria-label={t('files.selectAll')} /></th>
              <th>{t('libimport.folder')}</th>
              <th>{t('libimport.match')}</th>
              <th>{t('add.monitor')}{#if type === 'sonarr'} <Explain topic="monitor" />{/if}</th>
              <th>{t('lib.col.profile')}</th>
              {#if type === 'sonarr'}<th>{t('lib.col.type')} <Explain topic="seriesType" /></th><th>{t('add.seasonFolders')}</th>{:else}<th>{t('libimport.availability')} <Explain topic="availability" /></th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each rows as r (r.path)}
              <tr class:picked={r.selected}>
                <td class="pick"><input type="checkbox" checked={r.selected} onclick={(e) => mark(r.path, e.shiftKey)} disabled={!canImport(r)} aria-label={t('act.importItem', { name: r.name })} /></td>
                <td data-label={t('libimport.folder')} class="path">{r.name}</td>
                <td data-label={t('libimport.match')}>
                  <div class="match">
                    <Poster src={r.choice?.poster ?? ''} title={r.choice?.title ?? ''} width="36px" />
                    <div class="choose">
                      <select class="input" aria-label={t('libimport.matchFor', { name: r.name })} disabled={waiting.includes(r.path)} onchange={(e) => pick(r, Number(e.currentTarget.value))}>
                        {#each r.matches as m, n (m.key)}<option value={n} selected={r.choice === m}>{m.title} {m.year || ''}{m.id ? ' ' + t('libimport.alreadyAdded') : ''}</option>{/each}
                        {#if r.matches.length === 0}<option value={-1}>{waiting.includes(r.path) ? t('libimport.looking') : t('libimport.noMatch')}</option>{/if}
                      </select>
                      {#if twice.has(r.path)}<span class="twice">{t('libimport.sameMatch')}</span>{/if}
                      <input class="input" type="search" placeholder={t('libimport.searchAgain')} aria-label={t('libimport.searchAgainFor', { name: r.name })} bind:value={r.term} onkeydown={(e) => e.key === 'Enter' && search(r.path)} />
                    </div>
                  </div>
                </td>
                <td data-label={t('add.monitor')}>
                  <select class="input" aria-label={t('libimport.monitorFor', { name: r.name })} bind:value={r.monitor}>{#each monitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}</select>
                </td>
                <td data-label={t('lib.col.profile')}>
                  <select class="input" aria-label={t('libimport.profileFor', { name: r.name })} bind:value={r.profile}>{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select>
                </td>
                {#if type === 'sonarr'}
                  <td data-label={t('lib.col.type')}>
                    <select class="input" aria-label={t('libimport.typeFor', { name: r.name })} bind:value={r.seriesType}>{#each seriesTypes as s (s)}<option value={s}>{stateText(s)}</option>{/each}</select>
                  </td>
                  <td data-label={t('add.seasonFolders')}><input type="checkbox" bind:checked={r.seasonFolder} aria-label={t('libimport.foldersFor', { name: r.name })} /></td>
                {:else}
                  <td data-label={t('libimport.availability')}>
                    <select class="input" aria-label={t('libimport.availabilityFor', { name: r.name })} bind:value={r.availability}>{#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}</select>
                  </td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
        {#if twice.size}<Notice>{t('libimport.twice', { count: twice.size })}</Notice>{/if}
        <BulkBar label={t('libimport.setAll')}>
          <label>{t('add.monitor')}<select class="input" bind:value={defaults.monitor} onchange={setAll}>{#each monitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}</select></label>
          <label>{t('lib.col.profile')}<select class="input" bind:value={defaults.profile} onchange={setAll}>{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
          {#if type === 'sonarr'}
            <label>{t('lib.col.type')}<select class="input" bind:value={defaults.seriesType} onchange={setAll}>{#each seriesTypes as s (s)}<option value={s}>{stateText(s)}</option>{/each}</select></label>
            <label>{t('add.seasonFolders')}<input type="checkbox" bind:checked={defaults.seasonFolder} onchange={setAll} /></label>
          {:else}
            <label>{t('lib.col.minAvailability')}<select class="input" bind:value={defaults.availability} onchange={setAll}>{#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}</select></label>
          {/if}
          <div class="end">
            {t('files.selected', { n: chosen.length, count: rows.length })}
            <span><button class="btn" onclick={() => (root = '')}>{t('common.back')}</button><button class="btn primary" disabled={!chosen.length || waiting.length > 0 || busy} onclick={run}>{t('libimport.import')} {chosen.length || ''}</button></span>
          </div>
        </BulkBar>
      {/if}
    {/if}
  {/if}
</div>

<ConfirmDialog bind:open={askDrop} title={t('libimport.removeRoot')} label={t('common.delete')} danger onconfirm={dropRoot}>
  <p>{t('libimport.removeRootAsk', { path: dropping?.path ?? '' })}</p>
</ConfirmDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  h2 {
    margin: 0;
    font-size: 24px;
    font-weight: 300;
    line-height: 34px;
    text-align: center;
  }

  h3 {
    margin: 20px 0 0;
    padding-bottom: 3px;
    border-bottom: 1px solid var(--line3);
    font-size: 21px;
    font-weight: 400;
  }

  .tips strong {
    font-size: 20px;
    font-weight: 400;
  }

  .tips ul {
    margin: 0;
    padding-left: 20px;
  }

  .open {
    padding: 0;
    border: 0;
    background: none;
    color: var(--acc);
    font: inherit;
    cursor: pointer;
  }

  td > .open:not(.plain) {
    display: block;
    width: 100%;
    text-align: left;
  }

  .open.plain {
    padding: 4px 5px;
    color: inherit;
  }

  .num {
    width: 150px;
  }

  .drop {
    width: 45px;
  }

  .pick {
    width: 2.5rem;
  }

  .path {
    overflow-wrap: anywhere;
  }

  .match {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .choose {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    min-width: 12rem;
  }

  .twice {
    color: var(--warn);
    font-size: var(--fs-s);
  }

  tr.picked {
    background: color-mix(in srgb, var(--acc) 12%, transparent);
  }

</style>
