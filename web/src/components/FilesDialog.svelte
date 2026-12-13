<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import ScoreCell from './ScoreCell.svelte';
  import Skeleton from './Skeleton.svelte';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { base } from '../lib/detail.ts';
  import { bulkFilesCall, deleteFileCall, fileRows, filesUrl, languageChoices, qualityChoices, sortByScore, withRevision, type FileEdit, type FileEpisode, type FileRecord, type FileRow } from '../lib/files.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let {
    open = $bindable(false),
    type,
    instance,
    id,
    season,
    title,
    episodes = [],
    preselect,
    scores = new Map(),
    onchanged,
  }: { open?: boolean; type: ArrType; instance: string; id: number; season?: number; title: string; episodes?: FileEpisode[]; preselect?: number; scores?: Map<number, number>; onchanged: () => void } = $props();
  let files = $state<FileRow[] | null>(null);
  let chosen = $state<number[]>([]);
  let error = $state('');
  let deleting = $state(false);
  let editOpen = $state(false);
  let editing = $state<'language' | 'quality' | 'group' | null>(null);
  let languages = $state<{ id: number; name: string }[]>([]);
  let qualities = $state<ReturnType<typeof qualityChoices>>([]);
  let pickedLanguages = $state<number[]>([]);
  let pickedQuality = $state('');
  let proper = $state(false);
  let real = $state(false);
  let group = $state('');

  let byScore = $state<'asc' | 'desc' | null>(null);
  let shown = $derived(files && byScore ? sortByScore(files, byScore) : (files ?? []));
  let picked = $derived((files ?? []).filter((f) => chosen.includes(f.id)));
  let all = $derived(!!files?.length && chosen.length === files.length);

  async function load() {
    try {
      files = fileRows(await request<FileRecord[]>('GET', filesUrl(type, instance, id)), season, episodes, scores);
      chosen = chosen.filter((c) => files!.some((f) => f.id === c));
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    if (!open) return;
    files = null;
    byScore = null;
    chosen = preselect === undefined ? [] : [preselect];
    error = '';
    void load();
  });

  const toggle = (fileId: number) => (chosen = chosen.includes(fileId) ? chosen.filter((c) => c !== fileId) : [...chosen, fileId]);
  const toggleAll = () => (chosen = all ? [] : files!.map((f) => f.id));

  async function edit(kind: 'language' | 'quality' | 'group') {
    error = '';
    try {
      if (kind === 'language' && !languages.length) languages = languageChoices(await request<{ id: number; name: string }[]>('GET', `${base(instance)}/language`));
      if (kind === 'quality' && !qualities.length) qualities = qualityChoices(await request<Parameters<typeof qualityChoices>[0]>('GET', `${base(instance)}/qualitydefinition`));
    } catch (e) {
      error = `The choices could not be loaded: ${messageOf(e)}`;
      return;
    }
    if (kind === 'language') pickedLanguages = [];
    if (kind === 'quality') {
      pickedQuality = qualities[0]?.key ?? '';
      proper = false;
      real = false;
    }
    if (kind === 'group') group = '';
    editing = kind;
    editOpen = true;
  }

  async function save() {
    if (editing === 'language' && !pickedLanguages.length) throw new Error('Choose at least one language');
    const change: FileEdit =
      editing === 'language'
        ? { languages: languages.filter((l) => pickedLanguages.includes(l.id)) }
        : editing === 'quality'
          ? { quality: withRevision(qualities.find((q) => q.key === pickedQuality)!.value, proper, real) }
          : { releaseGroup: group.trim() };
    const call = bulkFilesCall(type, instance, picked.map((f) => f.record), change);
    await request(call.method, call.path, call.body);
    toast(`${picked.length} file${picked.length === 1 ? '' : 's'} updated`);
    await load();
    onchanged();
  }

  function ask() {
    deleting = true;
  }

  async function remove() {
    const doomed = picked;
    let failed = 0;
    for (const f of doomed) {
      const call = deleteFileCall(type, instance, f.id);
      try {
        await request(call.method, call.path);
      } catch {
        failed++;
      }
    }
    await load();
    onchanged();
    if (failed) throw new Error(`${failed} of ${doomed.length} files could not be deleted`);
    toast(`${doomed.length} file${doomed.length === 1 ? '' : 's'} deleted`);
  }
</script>

<Dialog bind:open title={type === 'sonarr' ? `Manage episodes · ${title}` : `Manage files · ${title}`} wide>
  {#if error}
    <Notice>{error}</Notice>
  {/if}
  {#if !files && !error}
    <Skeleton rows={3} label="Loading…" />
  {:else if files}
    {#if files.length === 0}
      <p class="dim">No files</p>
    {:else}
      <div class="selectall">
        <label class="check"><input type="checkbox" checked={all} onchange={toggleAll} />Select all</label>
        <button class="btn small" onclick={() => (byScore = byScore === 'desc' ? 'asc' : byScore === 'asc' ? null : 'desc')}>Sort by score{byScore === 'desc' ? ' ↓' : byScore === 'asc' ? ' ↑' : ''}</button>
      </div>
      <table class="list">
        <thead>
          <tr>
            <th class="pick"></th>
            {#if type === 'sonarr'}<th>Episode</th>{/if}
            <th>Path</th>
            <th>Language</th>
            <th>Quality</th>
            <th>Release group</th>
            <th aria-sort={byScore === 'asc' ? 'ascending' : byScore === 'desc' ? 'descending' : 'none'}>Score</th>
            <th>Size</th>
          </tr>
        </thead>
        <tbody>
          {#each shown as f (f.id)}
            <tr class:picked={chosen.includes(f.id)}>
              <td class="pick"><input type="checkbox" checked={chosen.includes(f.id)} onchange={() => toggle(f.id)} aria-label="Select {f.name}" /></td>
              {#if type === 'sonarr'}<td data-label="Episode">{f.episode}</td>{/if}
              <td data-label="Path" class="path">{f.name}</td>
              <td data-label="Language">{f.languages}</td>
              <td data-label="Quality"><span class="badge">{f.quality}</span></td>
              <td data-label="Release group">{f.releaseGroup}</td>
              <td data-label="Score"><ScoreCell score={f.score} formats={f.formats} /></td>
              <td data-label="Size">{sizeText(f.size)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="actions">
        <span class="dim count" role="status">{chosen.length} of {files.length} selected</span>
        <button class="btn" disabled={!chosen.length} onclick={() => edit('language')}>Language</button>
        <button class="btn" disabled={!chosen.length} onclick={() => edit('quality')}>Quality</button>
        <button class="btn" disabled={!chosen.length} onclick={() => edit('group')}>Release group</button>
        <button class="btn danger" disabled={!chosen.length} onclick={ask}><Icon name="trash" size={16} /> Delete</button>
      </div>
    {/if}
  {/if}
</Dialog>

<ConfirmDialog
  bind:open={editOpen}
  title={editing === 'language' ? 'Set language' : editing === 'quality' ? 'Set quality' : 'Set release group'}
  label="Save"
  onconfirm={save}
>
  <p class="dim">Applies to {picked.length} selected file{picked.length === 1 ? '' : 's'}.</p>
  {#if editing === 'language'}
    <fieldset class="langs">
      <legend class="dim">Languages</legend>
      {#each languages as l (l.id)}
        <label class="check"><input type="checkbox" checked={pickedLanguages.includes(l.id)} onchange={() => (pickedLanguages = pickedLanguages.includes(l.id) ? pickedLanguages.filter((x) => x !== l.id) : [...pickedLanguages, l.id])} />{l.name}</label>
      {/each}
    </fieldset>
  {:else if editing === 'quality'}
    <label class="field"><span>Quality</span>
      <select class="input" bind:value={pickedQuality}>
        {#each qualities as q (q.key)}<option value={q.key}>{q.label}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={proper} />Proper</label>
    <label class="check"><input type="checkbox" bind:checked={real} />Real</label>
  {:else if editing === 'group'}
    <label class="field"><span>Release group</span><input class="input" type="text" bind:value={group} placeholder="Empty clears the release group" /></label>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title="Delete {picked.length} file{picked.length === 1 ? '' : 's'}?" label="Delete {picked.length} file{picked.length === 1 ? '' : 's'}" danger onconfirm={remove}>
  <ul class="doomed">
    {#each picked.slice(0, 5) as f (f.id)}<li>{f.name} <span class="dim">({sizeText(f.size)})</span></li>{/each}
    {#if picked.length > 5}<li class="dim">and {picked.length - 5} more</li>{/if}
  </ul>
  <p>The files will be deleted from the disk and cannot be restored. {title} stays in {instance}.</p>
</ConfirmDialog>

<style>
  .path,
  .doomed {
    overflow-wrap: anywhere;
  }

  .pick {
    width: 2.5rem;
  }

  .selectall {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--s2);
  }

  tr.picked {
    background: color-mix(in srgb, var(--acc) 12%, transparent);
  }

  .actions {
    flex-wrap: wrap;
    align-items: center;
  }

  .count {
    margin-right: auto;
  }

  .langs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .doomed {
    margin: 0 0 var(--s3);
    padding-left: var(--s4);
  }
</style>
