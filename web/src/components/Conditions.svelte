<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import PickCards from './PickCards.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import type { Spec } from '../lib/customformat.ts';
  import { t } from '../lib/i18n.ts';
  import { draftOf, fieldsFrom, type Draft, type Field } from '../lib/schema.ts';

  let { specs = $bindable(), schemas, kind, original, shown = (fields) => fields }: { specs: Spec[]; schemas: Spec[]; kind: 'cf' | 'autotag'; original: string; shown?: (fields: Field[]) => Field[] } = $props();

  let picking = $state(false);
  let open = $state(false);
  let at = $state(-1);
  let spec = $state<Spec | null>(null);
  let draft = $state<Draft>({});
  let name = $derived(spec?.implementationName ?? spec?.implementation ?? '');

  function edit(s: Spec, index: number) {
    at = index;
    spec = $state.snapshot(s) as Spec;
    draft = draftOf(shown(spec.fields));
    picking = false;
    open = true;
  }

  function keep() {
    const s = $state.snapshot(spec) as Spec;
    const values = fieldsFrom(shown(s.fields), $state.snapshot(draft) as Draft);
    const done = { ...s, fields: s.fields.map((f, i) => ({ ...f, value: values[i].value })) };
    specs = at < 0 ? [...specs, done] : specs.map((x, i) => (i === at ? done : x));
    open = false;
  }

  function drop() {
    specs = specs.filter((_, i) => i !== at);
    open = false;
  }

  function enter(e: KeyboardEvent) {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    keep();
  }
</script>

<h3>{t('arr.conditions')}</h3>
{#if kind === 'cf'}<Notice kind="info">{t('cf.conditionsHint')}</Notice>{/if}
<div class="conds">
  {#each specs as s, i (i)}
    <div class="one">
      <button type="button" class="over" aria-label={t('arr.editName', { title: s.name })} onclick={() => edit(s, i)}></button>
      <span class="name">{s.name}</span>
      <button type="button" class="btn ghost row copy" title={t('arr.cloneCondition')} aria-label="{t('arr.cloneCondition')} {s.name}" onclick={() => edit({ ...s, name: t('arr.copyOf', { name: s.name }) }, -1)}><Icon name="clone" /></button>
      <span>
        <span class="badge">{s.implementationName ?? s.implementation}</span>{#if s.negate}<span class="badge err">{t('autotag.negated')}</span>{/if}{#if s.required}<span class="badge ok">{t('autotag.isRequired')}</span>{/if}
      </span>
    </div>
  {/each}
  <button type="button" class="one plus" aria-label={t('arr.addCondition')} onclick={() => (picking = true)}><span><Icon name="plus" size={45} /></span></button>
</div>

<Dialog bind:open={picking} title={t('arr.addCondition')}>
  {#if kind === 'cf'}<Notice kind="info">{t('cf.supported')}</Notice>{:else}<Notice kind="info">{t('autotag.supported')}</Notice>{/if}
  <PickCards items={schemas} onpick={(s) => edit({ ...s, name: kind === 'cf' ? '' : (s.implementationName ?? s.implementation) }, -1)} />
  <div class="actions"><button type="button" class="btn" onclick={() => (picking = false)}>{t('common.close')}</button></div>
</Dialog>

<Dialog bind:open title={at < 0 ? t('arr.addConditionOf', { implementationName: name }) : t('arr.editConditionOf', { implementationName: name })}>
  {#if spec}
    <div role="presentation" onkeydown={enter}>
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={spec.name} /></label>
      <SchemaForm fields={shown(spec.fields)} {draft} {original} base="" loadOptions={async () => []} />
      <div class="field"><label class="check"><input type="checkbox" bind:checked={spec.negate} /> {t('cf.negate')}</label><small class="dim">{t(`${kind}.negateHelp`, { implementationName: name })}</small></div>
      <div class="field"><label class="check"><input type="checkbox" bind:checked={spec.required} /> {t('cf.required')}</label><small class="dim">{t(`${kind}.requiredHelp`, { implementationName: name })}</small></div>
    </div>
    <div class="actions">
      {#if at >= 0}<button type="button" class="btn danger left" onclick={drop}>{t('common.delete')}</button>{/if}
      <button type="button" class="btn" onclick={() => (open = false)}>{t('common.cancel')}</button>
      <button type="button" class="btn primary" disabled={!spec.name.trim()} onclick={keep}>{t('arr.save')}</button>
    </div>
  {/if}
</Dialog>

<style>
  .conds {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    padding: 10px;
  }

  .one {
    position: relative;
    width: 300px;
    max-width: 100%;
    min-height: 95px;
    padding: 10px;
    border: 0;
    border-radius: 3px;
    background: var(--card);
    box-shadow: 0 0 10px 1px var(--card-shadow);
    color: inherit;
  }

  .over {
    position: absolute;
    inset: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  .name {
    display: block;
    margin: 0 30px 20px 0;
    overflow: hidden;
    font-size: 24px;
    font-weight: 300;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .copy {
    position: absolute;
    top: 14px;
    right: 14px;
  }

  .plus {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--plus);
    cursor: pointer;
  }

  .plus span {
    padding: 4px 20px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
  }
</style>
