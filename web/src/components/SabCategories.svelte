<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { categoryCall, categoryDraftOf, categoryLocked, nzbPriorities, deleteCall, listOf, processing, choiceName, sabDefault, sabRun, scriptsCall, sectionCall, type CategoryDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Category = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let items = $state<Category[] | null>(null);
  let scripts = $state<string[]>([]);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<CategoryDraft>(categoryDraftOf());
  let message = $state('');
  let busy = $state(false);
  let removing = $state<Category | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      items = listOf(await sabRun(sectionCall(instance, 'categories')), 'categories');
      scripts = (await request<{ scripts?: string[] }>('GET', scriptsCall(instance).path)).scripts ?? [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  const label = (list: { value: string; name: string }[], v: unknown) => list.find((o) => o.value === String(v))?.name ?? String(v);

  function edit(c?: Category) {
    name = c ? String(c.name) : '';
    draft = categoryDraftOf(c);
    message = '';
    open = true;
  }

  async function save() {
    busy = true;
    message = '';
    try {
      await sabRun(categoryCall(instance, $state.snapshot(draft), name));
      open = false;
      toast(t('arr.saved', { name: draft.name }));
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'categories', String(removing!.name)));
    toast(t('arr.deleted', { name: String(removing!.name) }));
    await load();
  }
</script>

<section class="rows">
<div class="bar">
  <h2>{t('section.categories')}</h2>
  <button class="btn primary" onclick={() => edit()}>{t('sab.cat.add')}</button>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.categories'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.categories') })} />
{:else}
  <table class="list">
    <thead><tr><th>{t('act.col.category')}</th><th>{t('sab.col.pp')}</th><th>{t('sab.col.script')}</th><th>{t('sab.col.folder')}</th><th>{t('prov.priority')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as c (c.name)}
        <tr>
          <td data-label={t('act.col.category')}>{c.name === '*' ? t('sab.defaultCat') : c.name}</td>
          <td data-label={t('sab.col.pp')}>{label(processing(), c.pp)}</td>
          <td data-label={t('sab.col.script')}>{choiceName(c.script)}</td>
          <td data-label={t('sab.col.folder')}>{c.dir || '–'}</td>
          <td data-label={t('prov.priority')}>{label(nzbPriorities(), c.priority)}</td>
          <td class="end">
            <button class="btn small" aria-label={t('sab.editOf', { name: String(c.name) })} onclick={() => edit(c)}>{t('common.edit')}</button>
            {#if !categoryLocked(String(c.name))}<button class="btn small danger" aria-label={t('sab.deleteOf', { name: String(c.name) })} onclick={() => ((removing = c), (removeOpen = true))}>{t('common.delete')}</button>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}
</section>

<Dialog bind:open title={name ? t('arr.editName', { title: name }) : t('sab.cat.add')} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="cat-name">{t('common.name')}</label><input id="cat-name" class="input" bind:value={draft.name} disabled={!!name} autocomplete="off" autocapitalize="none" spellcheck="false" /></div>
    <div class="field">
      <label for="cat-pp">{t('sab.col.pp')}</label>
      <select id="cat-pp" class="input" bind:value={draft.pp}>{#each processing() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </div>
    <div class="field">
      <label for="cat-script">{t('sab.col.script')}</label>
      <select id="cat-script" class="input" bind:value={draft.script}>
        {#each [sabDefault, ...scripts.filter((s) => s !== sabDefault)] as s (s)}<option value={s}>{choiceName(s)}</option>{/each}
      </select>
    </div>
    <div class="field"><label for="cat-dir">{t('sab.cat.dir')}</label><input id="cat-dir" class="input" bind:value={draft.dir} autocapitalize="none" spellcheck="false" /><small class="dim">{t('sab.cat.dirHint')}</small></div>
    <div class="field">
      <label for="cat-priority">{t('prov.priority')}</label>
      <select id="cat-priority" class="input" bind:value={draft.priority}>{#each nzbPriorities() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </div>
    <div class="field"><label for="cat-newzbin">{t('sab.cat.newzbin')}</label><input id="cat-newzbin" class="input" bind:value={draft.newzbin} autocapitalize="none" spellcheck="false" /></div>
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !draft.name.trim()}>{t('arr.save')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: String(removing?.name ?? '') })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('sab.cat.deleteText')}</p>
</ConfirmDialog>
