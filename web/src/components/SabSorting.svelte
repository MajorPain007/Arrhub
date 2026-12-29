<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sabCategories } from '../lib/activity.ts';
  import { deleteCall, listOf, previewCall, sabRun, sectionCall, sorterCall, sorterDraftOf, sortPatternKey, sortTypes, type SorterDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Sorter = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let items = $state<Sorter[] | null>(null);
  let categories = $state<string[]>([]);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<SorterDraft>(sorterDraftOf());
  let message = $state('');
  let sample = $state('Show.Name.S01E05.Episode.Name.1080p.WEB.H264-GRP');
  let preview = $state('');
  let busy = $state(false);
  let removing = $state<Sorter | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      items = listOf(await sabRun(sectionCall(instance, 'sorters')), 'sorters');
      categories = (await request<{ categories?: string[] }>('GET', sabCategories(instance).path)).categories ?? [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(s?: Sorter) {
    preview = '';
    name = s ? String(s.name) : '';
    draft = sorterDraftOf(s);
    message = '';
    open = true;
  }

  function toggle(list: string[], value: string, on: boolean): string[] {
    return on ? [...list, value] : list.filter((v) => v !== value);
  }

  async function save(d: SorterDraft = $state.snapshot(draft), keep = name) {
    busy = true;
    message = '';
    try {
      await sabRun(sorterCall(instance, d, keep));
      open = false;
      toast(t('arr.saved', { name: d.name }));
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'sorters', String(removing!.name)));
    toast(t('arr.deleted', { name: String(removing!.name) }));
    await load();
  }

  const typeNames = (s: Sorter) => ((s.sort_type as number[] | undefined) ?? []).map((n) => sortTypes().find((o) => o.value === String(n))?.name ?? n).join(', ');

  async function showPreview() {
    try {
      const a = await request<{ result?: unknown; status?: unknown }>('GET', previewCall(instance, $state.snapshot(draft), sample).path);
      preview = typeof a.result === 'string' ? a.result : t('sab.sort.evalFailed');
    } catch (e) {
      preview = messageOf(e);
    }
  }
</script>

<section class="rows">
<div class="bar">
  <h2>{t('section.sorting')}</h2>
  <button class="btn primary" onclick={() => edit()}>{t('sab.sort.add')}</button>
</div>

{#if message && !open}<Notice>{message}</Notice>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.sorting'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.sorting') })} />
{:else if items.length === 0}
  <p class="dim">{t('sab.sort.none')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('sab.sort.sorter')}</th><th>{t('sab.sort.pattern')}</th><th>{t('section.categories')}</th><th>{t('sab.sort.types')}</th><th>{t('sab.sort.active')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as s (s.name)}
        <tr>
          <td data-label={t('sab.sort.sorter')}>{s.name}</td>
          <td data-label={t('sab.sort.pattern')} class="wrap">{s.sort_string}</td>
          <td data-label={t('section.categories')}>{((s.sort_cats as string[] | undefined) ?? []).join(', ')}</td>
          <td data-label={t('sab.sort.types')}>{typeNames(s)}</td>
          <td data-label={t('sab.sort.active')}><button class="btn small" disabled={busy} aria-label={t(s.is_active ? 'sab.sort.disable' : 'sab.sort.enable', { name: String(s.name) })} onclick={() => save({ ...sorterDraftOf(s), is_active: !s.is_active }, String(s.name))}>{t(s.is_active ? 'sab.newRel.1' : 'sab.newRel.0')}</button></td>
          <td class="end">
            <button class="btn small" aria-label={t('sab.editOf', { name: String(s.name) })} onclick={() => edit(s)}>{t('common.edit')}</button>
            <button class="btn small danger" aria-label={t('sab.deleteOf', { name: String(s.name) })} onclick={() => ((removing = s), (removeOpen = true))}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}
</section>

<Dialog bind:open title={name ? t('arr.editName', { name }) : t('sab.sort.add')} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="sort-name">{t('common.name')}</label><input id="sort-name" class="input" bind:value={draft.name} disabled={!!name} autocomplete="off" /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.is_active} /> {t('sab.sort.active')}</label></div>
    <div class="field"><label for="sort-string">{t('sab.sort.string')}</label><input id="sort-string" class="input" bind:value={draft.sort_string} autocapitalize="none" spellcheck="false" /><small class="dim">{t('sab.sort.stringHint')}</small></div>
    <div class="field">
      <span>{t('sab.sort.types')}</span>
      <div class="choices" role="group" aria-label={t('sab.sort.types')}>
        {#each sortTypes() as o (o.value)}<label class="check"><input type="checkbox" checked={draft.sort_type.includes(o.value)} onchange={(e) => (draft.sort_type = toggle(draft.sort_type, o.value, e.currentTarget.checked))} /> {o.name}</label>{/each}
      </div>
    </div>
    <div class="field">
      <span>{t('section.categories')}</span>
      <div class="choices" role="group" aria-label={t('section.categories')}>
        {#each categories as c (c)}<label class="check"><input type="checkbox" checked={draft.sort_cats.includes(c.toLowerCase())} onchange={(e) => (draft.sort_cats = toggle(draft.sort_cats, c.toLowerCase(), e.currentTarget.checked))} /> {c === '*' ? t('sab.defaultCat') : c}</label>{/each}
      </div>
    </div>
    <div class="field"><label for="sort-min">{t('sab.sort.min')}</label><input id="sort-min" class="input" bind:value={draft.min_size} /></div>
    <div class="field"><label for="sort-multi">{t('sab.sort.multi')}</label><input id="sort-multi" class="input" bind:value={draft.multipart_label} /></div>
    <div class="field">
      <label for="sort-sample">{t('sab.sort.sample')}</label>
      <input id="sort-sample" class="input" bind:value={sample} autocapitalize="none" spellcheck="false" />
      <button type="button" class="btn small" disabled={!draft.sort_string.trim()} onclick={showPreview}>{t('sab.sort.preview')}</button>
      {#if preview}<small class="dim preview">{preview}</small>{/if}
    </div>
    <details class="key">
      <summary>{t('sab.key.label')}</summary>
      {#each sortPatternKey() as g (g.label)}
        <table class="list">
          <thead><tr><th>{g.label}</th><th>{t('sab.sort.pattern')}</th><th>{t('sab.sort.result')}</th></tr></thead>
          <tbody>
            {#each g.rows as r (r.patterns[0])}<tr><td data-label={t('sab.sort.meaning')}>{r.meaning}</td><td data-label={t('sab.sort.pattern')}><code>{r.patterns.join('  ')}</code></td><td data-label={t('sab.sort.result')}>{r.result}</td></tr>{/each}
          </tbody>
        </table>
      {/each}
      <small class="dim">{t('sab.sort.moreBefore')} <a class="link" href="https://sabnzbd.org/wiki/configuration/5.1/sorting" target="_blank" rel="noreferrer noopener">{t('sab.wiki')}</a>.</small>
    </details>
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !draft.name.trim() || !draft.sort_string.trim()}>{t('arr.save')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: String(removing?.name ?? '') })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('sab.sort.deleteText')}</p>
</ConfirmDialog>

<style>
  .preview {
    overflow-wrap: anywhere;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
  }

  .wrap {
    overflow-wrap: anywhere;
  }

  .key {
    margin-bottom: var(--s3);
  }

  .key code {
    white-space: pre-wrap;
  }
</style>
