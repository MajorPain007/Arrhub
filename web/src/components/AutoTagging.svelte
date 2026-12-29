<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { autoTagBase, blankAutoTag, conditionSummary, fillChoices, newCondition, type AutoTag, type Choices, type Spec } from '../lib/autotag.ts';
  import type { Instance } from '../lib/instances.ts';
  import { draftOf, fieldsFrom, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(autoTagBase(instance.id));
  let api = $derived(`/api/i/${instance.id}/api/v3`);

  let items = $state<AutoTag[] | null>(null);
  let tags = $state<{ id: number; label: string }[]>([]);
  let error = $state('');
  let open = $state(false);
  let editing = $state<AutoTag>(blankAutoTag());
  let drafts = $state<Draft[]>([]);
  let schemas = $state<Spec[]>([]);
  let choices = $state<Choices>({ profiles: [], roots: [], tags: [] });
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let start = '';
  let discardOpen = $state(false);
  let removing = $state<AutoTag | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      const [list, known] = await Promise.all([request<AutoTag[]>('GET', base), request<{ id: number; label: string }[]>('GET', `${api}/tag`)]);
      items = list;
      tags = known;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function edit(tag: AutoTag) {
    editing = $state.snapshot(tag) as AutoTag;
    failures = [];
    message = '';
    try {
      if (!schemas.length) schemas = await request<Spec[]>('GET', `${base}/schema`);
      const [profiles, roots] = await Promise.all([request<Choices['profiles']>('GET', `${api}/qualityprofile`), request<Choices['roots']>('GET', `${api}/rootfolder`)]);
      choices = { profiles, roots, tags };
    } catch (e) {
      message = t('autotag.choicesFailed', { error: messageOf(e) });
    }
    drafts = editing.specifications.map((s) => draftOf(fillChoices(s.fields, choices)));
    start = JSON.stringify(current());
    open = true;
  }

  function current(): AutoTag {
    const tag = $state.snapshot(editing) as AutoTag;
    const d = $state.snapshot(drafts) as Draft[];
    return { ...tag, specifications: tag.specifications.map((s, i) => ({ ...s, fields: fieldsFrom(fillChoices(s.fields, choices), d[i] ?? {}).map((f, j) => ({ ...s.fields[j], value: f.value })) })) };
  }

  function addCondition(implementation: string) {
    const schema = schemas.find((s) => s.implementation === implementation);
    if (!schema) return;
    const spec = newCondition($state.snapshot(schema) as Spec);
    editing.specifications.push(spec);
    drafts.push(draftOf(fillChoices(spec.fields, choices)));
  }

  function removeCondition(i: number) {
    editing.specifications.splice(i, 1);
    drafts.splice(i, 1);
  }

  function toggleTag(id: number, on: boolean) {
    editing.tags = on ? [...editing.tags, id] : editing.tags.filter((x) => x !== id);
  }

  async function save() {
    busy = true;
    try {
      const tag = current();
      if (tag.id) await request('PUT', `${base}/${tag.id}`, tag);
      else await request('POST', base, tag);
      open = false;
      toast(t('arr.saved', { name: tag.name }));
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify(current()) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    open = false;
    toast(t('arr.deleted', { name: removing.name }));
    await load();
  }

  const tagName = (id: number) => tags.find((x) => x.id === id)?.label ?? String(id);
</script>

<section class="cards">
<div class="bar">
  <h3>{t('autotag.title')}</h3>
  <button class="btn primary" aria-label={t('arr.addTo', { name: t('autotag.title') })} onclick={() => edit(blankAutoTag())}>{t('arr.add')}</button>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('autotag.title'), error })}</Notice>
{:else if !items}
  <Skeleton rows={2} label={t('arr.loading', { name: t('autotag.title') })} />
{:else if items.length === 0}
  <p class="dim">{t('arr.empty')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('common.name')}</th><th>{t('arr.tags')}</th><th>{t('arr.conditions')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as tag (tag.id)}
        <tr>
          <td data-label={t('common.name')}>{tag.name}</td>
          <td data-label={t('arr.tags')}>{#each tag.tags as id (id)}<span class="badge">{tagName(id)}</span> {/each}</td>
          <td data-label={t('arr.conditions')}>{tag.specifications.map(conditionSummary).join(', ')}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(tag)}>{t('common.edit')}</button>
            <button class="btn small danger" onclick={() => ((removing = tag), (removeOpen = true))}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

</section>

<Dialog bind:open title={editing.id ? t('arr.editName', { name: editing.name }) : t('autotag.add')} {busy} onrequestclose={cancel}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={editing.name} /></label>
    <label class="check"><input type="checkbox" bind:checked={editing.removeTagsAutomatically} /> {t('autotag.removeAuto')}</label>
    <div class="field">
      <span>{t('arr.tags')}</span>
      <div class="tags" role="group" aria-label={t('arr.tags')}>
        {#each tags as tag (tag.id)}
          <label class="check"><input type="checkbox" checked={editing.tags.includes(tag.id)} onchange={(e) => toggleTag(tag.id, e.currentTarget.checked)} /> {tag.label}</label>
        {:else}
          <small class="dim">{t('arr.noTags')}</small>
        {/each}
      </div>
    </div>
    <h3>{t('arr.conditions')}</h3>
    {#each editing.specifications as s, i (i)}
      <fieldset>
        <legend>{s.implementationName}</legend>
        <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={s.name} /></label>
        <label class="check"><input type="checkbox" bind:checked={s.negate} /> {t('autotag.negate', { name: s.implementationName })}</label>
        <label class="check"><input type="checkbox" bind:checked={s.required} /> {t('autotag.required', { name: s.implementationName })}</label>
        <SchemaForm fields={fillChoices(s.fields, choices)} draft={drafts[i]} failures={[]} original={instance.url} loadOptions={async () => []} />
        <button type="button" class="btn small danger" onclick={() => removeCondition(i)}>{t('arr.removeCondition')}</button>
      </fieldset>
    {:else}
      <p class="dim">{t('autotag.none')}</p>
    {/each}
    <label class="field">
      <span>{t('arr.addCondition')}</span>
      <select class="input" value="" onchange={(e) => (addCondition(e.currentTarget.value), (e.currentTarget.value = ''))}>
        <option value="">{t('autotag.choose')}</option>
        {#each schemas as s (s)}<option value={s.implementation}>{s.implementationName}</option>{/each}
      </select>
    </label>
    {#each failures as f, i (i)}<Notice kind={f.isWarning ? 'info' : 'error'}>{f.errorMessage}</Notice>{/each}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      {#if look.arr && editing.id}<button type="button" class="btn danger left" disabled={busy} onclick={() => ((removing = editing), (removeOpen = true))}>{t('common.delete')}</button>{/if}
      <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
  <p>{t('arr.discardText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('autotag.removeText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .bar {
    margin-top: var(--s5);
  }

  .bar h3 {
    flex: 1;
    margin: 0;
  }

  fieldset {
    margin: 0 0 var(--s3);
    padding: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  legend {
    padding: 0 var(--s2);
    font-weight: 600;
  }

  .tags {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
