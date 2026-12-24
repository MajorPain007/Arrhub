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
  import { base } from '../lib/detail.ts';
  import { bulkFilesCall, deleteFileCall, fileRows, filesUrl, languageChoices, presetOf, qualityChoices, sortByScore, withRevision, type FileEdit, type FileEpisode, type FileRecord, type FileRow } from '../lib/files.ts';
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
    onassign,
  }: { open?: boolean; type: ArrType; instance: string; id: number; season?: number; title: string; episodes?: FileEpisode[]; preselect?: number; scores?: Map<number, number>; onchanged: () => void; onassign: () => void } = $props();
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
      error = t('files.choicesFailed', { error: messageOf(e) });
      return;
    }
    const preset = presetOf(picked.map((f) => f.record));
    if (kind === 'language') pickedLanguages = preset.languages;
    if (kind === 'quality') {
      pickedQuality = (qualities.find((q) => q.key === preset.quality) ?? qualities[0])?.key ?? '';
      ({ proper, real } = preset);
    }
    if (kind === 'group') group = '';
    editing = kind;
    editOpen = true;
  }

  async function save() {
    if (editing === 'language' && !pickedLanguages.length) throw new Error(t('files.chooseLanguage'));
    const change: FileEdit =
      editing === 'language'
        ? { languages: languages.filter((l) => pickedLanguages.includes(l.id)) }
        : editing === 'quality'
          ? { quality: withRevision(qualities.find((q) => q.key === pickedQuality)!.value, proper, real) }
          : { releaseGroup: group.trim() };
    const call = bulkFilesCall(type, instance, picked.map((f) => f.record), change);
    await request(call.method, call.path, call.body);
    toast(t('files.updated', { count: picked.length }));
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
    if (failed) throw new Error(t('files.deleteFailed', { failed, count: doomed.length }));
    toast(t('files.deleted', { count: doomed.length }));
  }
</script>

<Dialog bind:open title={t(type === 'sonarr' ? 'files.manageEpisodes' : 'files.manageFiles', { title })} wide>
  {#if error}
    <Notice>{error}</Notice>
  {/if}
  {#if !files && !error}
    <Skeleton rows={3} />
  {:else if files}
    {#if files.length === 0}
      <p class="dim">{t('files.none')}</p>
      {#if season === undefined}<div class="actions"><button class="btn" onclick={onassign}>{t('files.unassigned')}</button></div>{/if}
    {:else}
      <div class="selectall">
        <label class="check"><input type="checkbox" checked={all} onchange={toggleAll} />{t('files.selectAll')}</label>
        <button class="btn small" onclick={() => (byScore = byScore === 'desc' ? 'asc' : byScore === 'asc' ? null : 'desc')}>{t('files.sortByScore')}{byScore === 'desc' ? ' ↓' : byScore === 'asc' ? ' ↑' : ''}</button>
      </div>
      <table class="list">
        <thead>
          <tr>
            <th class="pick" aria-label={t('files.selection')}></th>
            {#if type === 'sonarr'}<th>{t('files.episode')}</th>{/if}
            <th>{t('lib.col.path')}</th>
            <th>{t('files.language')}</th>
            <th>{t('act.col.quality')}</th>
            <th>{t('act.col.group')}</th>
            <th aria-sort={byScore === 'asc' ? 'ascending' : byScore === 'desc' ? 'descending' : 'none'}>{t('lib.epcol.score')}</th>
            <th>{t('act.col.size')}</th>
          </tr>
        </thead>
        <tbody>
          {#each shown as f (f.id)}
            <tr class:picked={chosen.includes(f.id)}>
              <td class="pick"><input type="checkbox" checked={chosen.includes(f.id)} onchange={() => toggle(f.id)} aria-label={t('files.select', { name: f.name })} /></td>
              {#if type === 'sonarr'}<td data-label={t('files.episode')}>{f.episode}</td>{/if}
              <td data-label={t('lib.col.path')} class="path">{f.name}</td>
              <td data-label={t('files.language')}>{f.languages}</td>
              <td data-label={t('act.col.quality')}><span class="badge">{f.quality}</span></td>
              <td data-label={t('act.col.group')}>{f.releaseGroup}</td>
              <td data-label={t('lib.epcol.score')}><ScoreCell score={f.score} formats={f.formats} /></td>
              <td data-label={t('act.col.size')}>{sizeText(f.size)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="actions">
        <span class="dim count" role="status">{t('files.selected', { n: chosen.length, count: files.length })}</span>
        {#if season === undefined}<button class="btn" onclick={onassign}>{t('files.unassigned')}</button>{/if}
        <button class="btn" disabled={!chosen.length} onclick={() => edit('language')}>{t('files.language')}</button>
        <button class="btn" disabled={!chosen.length} onclick={() => edit('quality')}>{t('act.col.quality')}</button>
        <button class="btn" disabled={!chosen.length} onclick={() => edit('group')}>{t('act.col.group')}</button>
        <button class="btn danger" disabled={!chosen.length} onclick={ask}><Icon name="trash" size={16} /> {t('common.delete')}</button>
      </div>
    {/if}
  {/if}
</Dialog>

<ConfirmDialog
  bind:open={editOpen}
  title={editing === 'language' ? t('files.setLanguage') : editing === 'quality' ? t('files.setQuality') : t('files.setGroup')}
  label={t('files.save')}
  onconfirm={save}
>
  <p class="dim">{t('files.appliesTo', { count: picked.length })}</p>
  {#if editing === 'language'}
    <fieldset class="langs">
      <legend class="dim">{t('act.col.languages')}</legend>
      {#each languages as l (l.id)}
        <label class="check"><input type="checkbox" checked={pickedLanguages.includes(l.id)} onchange={() => (pickedLanguages = pickedLanguages.includes(l.id) ? pickedLanguages.filter((x) => x !== l.id) : [...pickedLanguages, l.id])} />{l.name}</label>
      {/each}
    </fieldset>
  {:else if editing === 'quality'}
    <label class="field"><span>{t('act.col.quality')}</span>
      <select class="input" bind:value={pickedQuality}>
        {#each qualities as q (q.key)}<option value={q.key}>{q.label}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={proper} />{t('files.proper')}</label>
    <label class="check"><input type="checkbox" bind:checked={real} />{t('files.real')}</label>
  {:else if editing === 'group'}
    <label class="field"><span>{t('act.col.group')}</span><input class="input" type="text" bind:value={group} placeholder={t('files.groupHint')} /></label>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title={t('files.deleteAsk', { count: picked.length })} label={t('files.deleteCount', { count: picked.length })} danger onconfirm={remove}>
  <ul class="doomed">
    {#each picked.slice(0, 5) as f (f.id)}<li>{f.name} <span class="dim">({sizeText(f.size)})</span></li>{/each}
    {#if picked.length > 5}<li class="dim">{t('files.andMore', { count: picked.length - 5 })}</li>{/if}
  </ul>
  <p>{t('files.deleteHint', { title, instance })}</p>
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
