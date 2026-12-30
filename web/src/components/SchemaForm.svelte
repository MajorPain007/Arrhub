<script lang="ts">
  import AppLink from './AppLink.svelte';
  import PathInput from './PathInput.svelte';
  import { t } from '../lib/i18n.ts';
  import AdvancedToggle from './AdvancedToggle.svelte';
  import { messageOf } from '../lib/api.ts';
  import { advanced } from '../lib/advanced.svelte.ts';
  import { failuresFor, isShown, isVisible, kindOf, type Draft, type Failure, type Field, type SelectOption } from '../lib/schema.ts';

  let {
    fields,
    draft,
    failures = [],
    original,
    base,
    loadOptions,
    more = false,
  }: { fields: Field[]; draft: Draft; failures?: Failure[]; original: string; base: string; loadOptions: (action: string) => Promise<SelectOption[]>; more?: boolean } = $props();

  let loaded = $state<Record<string, SelectOption[]>>({});
  let loadErrors = $state<Record<string, string>>({});

  $effect(() => {
    for (const f of fields) {
      const action = f.selectOptionsProviderAction;
      if (!action || action in loaded) continue;
      loaded[action] = [];
      loadOptions(action).then(
        (o) => (loaded[action] = o),
        (e) => (loadErrors[action] = messageOf(e)),
      );
    }
  });

  function optionsFor(f: Field): SelectOption[] {
    return f.selectOptionsProviderAction ? (loaded[f.selectOptionsProviderAction] ?? []) : (f.selectOptions ?? []);
  }

  function input(name: string) {
    return (e: Event) => (draft[name] = (e.currentTarget as HTMLInputElement).value);
  }

  function toggle(name: string, value: number | string, on: boolean) {
    const list = draft[name] as unknown[];
    draft[name] = on ? [...list, value] : list.filter((v) => v !== value);
  }

  function pairs(name: string) {
    return draft[name] as { key: string; value: string }[];
  }
</script>

{#if more || fields.some((f) => f.advanced && isShown(f))}<div class="advanced"><AdvancedToggle /></div>{/if}
{#each fields.filter((f) => isVisible(f, advanced.on, failures)) as f (f.name)}
  {@const kind = kindOf(f)}
  {@const errs = failuresFor(failures, f.name)}
  {@const id = `schema-${f.name}`}
  <div class="field" class:invalid={errs.some((x) => !x.isWarning)}>
    {#if kind === 'checkbox'}
      <label class="check"><input {id} type="checkbox" checked={draft[f.name] === true} onchange={(e) => (draft[f.name] = e.currentTarget.checked)} /> {f.label ?? f.name}</label>
    {:else if kind === 'multi'}
      <span>{f.label ?? f.name}</span>
      <div class="choices" role="group" aria-label={f.label ?? f.name}>
        {#each optionsFor(f) as o (o.value)}
          <label class="check"><input type="checkbox" checked={(draft[f.name] as unknown[]).includes(o.value)} onchange={(e) => toggle(f.name, o.value, e.currentTarget.checked)} /> {o.name}</label>
        {:else}
          <small class="dim">{t('schema.noChoices')}</small>
        {/each}
      </div>
    {:else}
      <label for={id}>{f.label ?? f.name}{f.unit ? ` (${f.unit})` : ''}</label>
      {#if kind === 'text' && (f.type === 'path' || f.type === 'filePath')}
        <PathInput {base} {id} files={f.type === 'filePath'} placeholder={f.placeholder} bind:value={() => String(draft[f.name] ?? ''), (v) => (draft[f.name] = v)} />
      {:else if kind === 'text'}
        <input {id} class="input" value={draft[f.name]} oninput={input(f.name)} placeholder={f.placeholder} autocapitalize="none" spellcheck="false" />
      {:else if kind === 'secret'}
        <input {id} class="input" type="password" value={draft[f.name]} oninput={input(f.name)} autocomplete="off" />
      {:else if kind === 'number'}
        <input {id} class="input" type="number" step={f.isFloat ? 'any' : '1'} value={draft[f.name]} oninput={input(f.name)} />
      {:else if kind === 'textarea'}
        <textarea {id} class="input" rows="4" value={draft[f.name] as string} oninput={input(f.name)}></textarea>
      {:else if kind === 'select'}
        <select {id} class="input" value={draft[f.name]} onchange={input(f.name)}>
          {#if draft[f.name] === '' || !optionsFor(f).some((o) => String(o.value) === draft[f.name])}<option value={draft[f.name]}>{draft[f.name] === '' ? '–' : draft[f.name]}</option>{/if}
          {#each optionsFor(f) as o (o.value)}<option value={String(o.value)}>{o.name}</option>{/each}
        </select>
      {:else if kind === 'tag'}
        <input {id} class="input" value={draft[f.name]} oninput={input(f.name)} placeholder={t('schema.commas')} autocapitalize="none" spellcheck="false" />
      {:else if kind === 'keyValue'}
        {#each pairs(f.name) as p, i (i)}
          <div class="pair">
            <input class="input" aria-label={t('schema.keyOf', { name: f.label ?? f.name, n: i + 1 })} placeholder={t('schema.key')} bind:value={p.key} />
            <input class="input" aria-label={t('schema.valueOf', { name: f.label ?? f.name, n: i + 1 })} placeholder={t('schema.value')} bind:value={p.value} />
            <button type="button" class="btn small ghost" onclick={() => (draft[f.name] = pairs(f.name).filter((_, j) => j !== i))}>{t('schema.remove')}</button>
          </div>
        {/each}
        <button type="button" class="btn small" onclick={() => (draft[f.name] = [...pairs(f.name), { key: '', value: '' }])}>{t('schema.addRow')}</button>
      {:else}
        <p class="unsupported">{t('schema.notEditable')} <AppLink href={original} text={t('schema.changeInApp')} />.</p>
      {/if}
    {/if}
    {#if f.selectOptionsProviderAction && loadErrors[f.selectOptionsProviderAction]}<small class="error">{t('schema.choicesFailed', { error: loadErrors[f.selectOptionsProviderAction] })}</small>{/if}
    {#if f.helpText}<small class="dim">{f.helpText}</small>{/if}
    {#if f.helpTextWarning}<small class="warn">{f.helpTextWarning}</small>{/if}
    {#if f.helpLink}<small><AppLink href={f.helpLink} text={t('schema.moreInfo')} /></small>{/if}
    {#each errs as x, i (i)}<small class={x.isWarning ? 'warn' : 'error'}>{x.errorMessage}</small>{/each}
  </div>
{/each}

<style>
  .advanced {
    display: flex;
    justify-content: flex-end;
    margin-bottom: var(--s2);
  }

  .field > label:not(.check) {
    color: var(--dim);
    font-size: var(--fs-m);
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 0 var(--s3);
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: var(--s2);
  }

  .invalid .input {
    border-color: var(--err);
  }

  small {
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
  }

  .error {
    color: var(--err);
  }

  .warn {
    color: var(--warn);
  }

  .unsupported {
    color: var(--dim);
  }

  @media (max-width: 480px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
