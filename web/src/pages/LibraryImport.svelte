<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { onDestroy, untrack } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { lookupResults, monitorLabel, monitorOptions, movieMonitors, availabilities, seriesTypes } from '../lib/add.ts';
  import { stateText } from '../lib/facts.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { applyDefaults, canImport, doubled, importCall, folderTerm, importRow, importUrls, unmappedOf, type ImportDefaults, type ImportRow, type RootFolderRecord } from '../lib/libimport.ts';
  import type { Named } from '../lib/library.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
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
  let confirming = $state(false);
  let defaults = $state<ImportDefaults>({ monitor: untrack(() => (instance.type === 'sonarr' ? 'all' : 'movieOnly')), profile: 0, seriesType: 'standard', seasonFolder: true, availability: 'announced' });
  let stop: AbortController | undefined;
  let again: AbortController | undefined;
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
      if (!r.some((x) => x.path === root)) root = r[0]?.path ?? '';
      error = '';
      void match();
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

  const setAll = () => (rows = applyDefaults(rows, defaults));
  function toggleAll() {
    const value = !all;
    rows.filter(canImport).forEach((r) => (r.selected = value));
  }

  async function run() {
    const call = importCall(type, instance.id, rows, root);
    await request(call.method, call.path, call.body);
    toast(t(`libimport.done.${type}`, { count: chosen.length }), true);
    await load();
  }

  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar label={t('menu.library')} {segments} />

<div class="page">
  {#if error}<Notice>{error}</Notice>{/if}
  {#if !roots && !error}
    <Skeleton rows={3} />
  {:else if roots}
    {#if roots.length === 0}
      <Notice kind="info">{t('add.noRootFolderHint')}</Notice>
    {:else}
      <label class="field">
        <span>{t('add.rootFolder')}</span>
        <select class="input" bind:value={root} onchange={() => match()}>
          {#each roots as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
        </select>
      </label>
      {#if rows.length === 0}
        <p class="dim">{t(`libimport.noFolders.${type}`, { root })}</p>
      {:else}
        <div class="bulk" role="group" aria-label={t('libimport.setAll')}>
          <span class="dim">{t('libimport.forAll')}</span>
          <select class="input" aria-label={t('add.monitor')} bind:value={defaults.monitor} onchange={setAll}>
            {#each monitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}
          </select>
          <select class="input" aria-label={t('lib.col.profile')} bind:value={defaults.profile} onchange={setAll}>
            {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
          </select>
          {#if type === 'sonarr'}
            <select class="input" aria-label={t('lib.col.type')} bind:value={defaults.seriesType} onchange={setAll}>
              {#each seriesTypes as s (s)}<option value={s}>{stateText(s)}</option>{/each}
            </select>
            <label class="check"><input type="checkbox" bind:checked={defaults.seasonFolder} onchange={setAll} />{t('add.seasonFolders')}</label>
          {:else}
            <select class="input" aria-label={t('lib.col.minAvailability')} bind:value={defaults.availability} onchange={setAll}>
              {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
            </select>
          {/if}
        </div>
        {#if waiting.length}<p class="dim" role="status">{t('libimport.lookingUp', { n: waiting.length, count: rows.length })}</p>{/if}
        <table class="list">
          <thead>
            <tr>
              <th class="pick"><input type="checkbox" checked={all} onchange={toggleAll} aria-label={t('files.selectAll')} /></th>
              <th>{t('libimport.folder')}</th>
              <th>{t('libimport.match')}</th>
              <th>{t('add.monitor')}</th>
              <th>{t('lib.col.profile')}</th>
              {#if type === 'sonarr'}<th>{t('lib.col.type')}</th><th>{t('add.seasonFolders')}</th>{:else}<th>{t('libimport.availability')}</th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each rows as r (r.path)}
              <tr class:picked={r.selected}>
                <td class="pick"><input type="checkbox" bind:checked={r.selected} disabled={!canImport(r)} aria-label={t('act.importItem', { name: r.name })} /></td>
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
        <div class="actions">
          <span class="dim count" role="status">{t('files.selected', { n: chosen.length, count: rows.length })}</span>
          <button class="btn primary" disabled={!chosen.length || waiting.length > 0} onclick={() => (confirming = true)}><Icon name="plus" size={16} />{t('libimport.import')} {chosen.length || ''}</button>
        </div>
      {/if}
    {/if}
  {/if}
</div>

<ConfirmDialog bind:open={confirming} title={t(`libimport.ask.${type}`, { count: chosen.length })} label={t('libimport.import')} onconfirm={run}>
  <ul class="doomed">
    {#each chosen.slice(0, 8) as r (r.path)}<li>{r.name} <span class="dim">{t('libimport.as', { title: `${r.choice?.title ?? ''} ${r.choice?.year || ''}` })}</span></li>{/each}
    {#if chosen.length > 8}<li class="dim">{t('files.andMore', { count: chosen.length - 8 })}</li>{/if}
  </ul>
  <p>{t('libimport.hint')}</p>
</ConfirmDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  .bulk,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .bulk .input {
    width: auto;
  }

  .count {
    margin-right: auto;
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

  .doomed {
    margin: 0 0 var(--s3);
    padding-left: var(--s4);
    overflow-wrap: anywhere;
  }
</style>
