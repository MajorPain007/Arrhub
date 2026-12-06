<script lang="ts">
  import AdvancedToggle from './AdvancedToggle.svelte';
  import NamingTokens from './NamingTokens.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { advanced } from '../lib/advanced.svelte.ts';
  import { draftOfConfig, fieldsOf, groupsOf, hostFieldsOf, shownFields, toConfig, type Config } from '../lib/config.ts';
  import { hostPayload } from '../lib/host.ts';
  import type { Instance } from '../lib/instances.ts';
  import { examplesPath } from '../lib/naming.ts';
  import { failuresFor, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, path, label, embedded = false, dirty = $bindable(false) }: { instance: Instance; path: string; label: string; embedded?: boolean; dirty?: boolean } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3`);
  let isHost = $derived(path === 'host');

  let config = $state<Config | null>(null);
  let draft = $state<Config>({});
  let start = '';
  let error = $state('');
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let examples = $state<Record<string, unknown>>({});
  let exampleError = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;

  let fields = $derived(config ? (isHost ? hostFieldsOf(config, instance.type) : fieldsOf(config, instance.type, undefined, path)) : []);
  $effect(() => {
    dirty = config !== null && JSON.stringify(draft) !== start;
  });
  let editable = $derived(fields.filter((f) => !f.locked));
  let groups = $derived(groupsOf(shownFields(editable.map((f) => (failuresFor(failures, f.key).length ? { ...f, advanced: false } : f)), draft, advanced.on)));
  let inputs = $state<Record<string, HTMLInputElement | null>>({});
  let tokenKey = $state('');
  let tokensOpen = $state(false);
  const isFormat = (key: string) => path === 'naming' && /(Episode|Movie|Folder)Format$/.test(key);
  let locked = $derived(fields.filter((f) => f.locked));
  let general = $derived(failures.filter((f) => !editable.some((x) => x.key.toLowerCase() === (f.propertyName ?? '').toLowerCase())));

  async function load() {
    try {
      config = await request<Config>('GET', `${base}/config/${path}`);
      draft = draftOfConfig(config);
      start = JSON.stringify(draft);
      error = '';
      if (path === 'naming') await preview();
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function preview() {
    if (!config) return;
    try {
      examples = await request<Record<string, unknown>>('GET', examplesPath(base, toConfig(config, $state.snapshot(draft))));
      exampleError = '';
    } catch (e) {
      exampleError = messageOf(e);
    }
  }

  function changed() {
    if (path !== 'naming') return;
    clearTimeout(timer);
    timer = setTimeout(preview, 500);
  }

  $effect(() => () => clearTimeout(timer));

  async function save() {
    if (!config) return;
    busy = true;
    try {
      const edited = toConfig(config, $state.snapshot(draft));
      config = await request<Config>('PUT', `${base}/config/${path}/${config.id}`, isHost ? hostPayload(config, edited) : edited);
      draft = draftOfConfig(config);
      start = JSON.stringify(draft);
      failures = [];
      message = '';
      toast(`${label} saved`);
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  const shown = (v: unknown) => (v === '' || v === null || v === undefined ? '–' : String(v));
  const hasText = (v: unknown) => typeof v === 'string' && v !== '';
</script>

{#if !(embedded && config && groups.length === 0)}
<div class="bar">
  {#if embedded}<h3>{label}</h3>{:else}<h2>{label}</h2>{/if}
  {#if !embedded}<AdvancedToggle />{/if}
</div>

{#if error}
  <Notice>{label} could not be loaded: {error}</Notice>
{:else if !config}
  <Skeleton rows={4} label="Loading {label}…" />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    {#each groups as g (g.title)}
      {#if groups.length > 1 || g.title !== 'Options'}<h3>{g.title}</h3>{/if}
      {#each g.fields as f (f.key)}
        {@const errs = failuresFor(failures, f.key)}
        <div class="field" class:invalid={errs.length > 0}>
          {#if f.kind === 'checkbox'}
            <label class="check"><input type="checkbox" checked={draft[f.key] === true} onchange={(e) => ((draft[f.key] = e.currentTarget.checked), changed())} /> {f.label}</label>
          {:else}
            <label for="cfg-{f.key}">{f.label}</label>
            {#if f.kind === 'select'}
              <select id="cfg-{f.key}" class="input" bind:value={draft[f.key]} onchange={changed}>
                {#if !f.options?.some((o) => o.value === draft[f.key])}<option value={draft[f.key]}>{shown(draft[f.key])}</option>{/if}
                {#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
              </select>
            {:else}
              <div class="with">
                <input
                  id="cfg-{f.key}"
                  class="input"
                  type={f.kind === 'number' ? 'number' : f.kind === 'secret' ? 'password' : 'text'}
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  bind:this={inputs[f.key]}
                  bind:value={draft[f.key] as string}
                  oninput={changed}
                />
                {#if f.unit}<span class="unit">{f.unit}</span>{/if}
                {#if isFormat(f.key)}<button type="button" class="btn small" aria-label="Tokens for {f.label}" onclick={() => ((tokenKey = f.key), (tokensOpen = true))}>?</button>{/if}
              </div>
            {/if}
          {/if}
          {#if f.help}<small class="dim">{f.help}</small>{/if}
          {#if f.warn}<small class="warn">{f.warn}</small>{/if}
          {#each errs as x, i (i)}<small class="error">{x.errorMessage}</small>{/each}
        </div>
      {/each}
    {/each}

    {#if path === 'naming'}
      <h3>Examples</h3>
      {#if Object.entries(draft).some(([k, v]) => k.startsWith('rename') && v === false)}<p class="dim">Renaming is off, so the examples show the original file name.</p>{/if}
      {#if exampleError}<Notice>The examples could not be loaded: {exampleError}</Notice>{/if}
      <dl class="examples" aria-live="polite">
        {#each Object.entries(examples).filter(([, v]) => hasText(v)) as [k, v] (k)}
          <dt>{k.replace(/Example$/, '').replace(/([A-Z])/g, ' $1').toLowerCase()}</dt>
          <dd>{v}</dd>
        {/each}
      </dl>
    {/if}

    {#if locked.length}
      <h3>Locked in arrhub</h3>
      <p class="dim">Changing these could lock arrhub out of the app. Change them in the app itself.</p>
      <dl class="examples">
        {#each locked as f (f.key)}
          <dt>{f.label}</dt>
          <dd>{f.kind === 'secret' ? (hasText(config[f.key]) ? '••••••••' : '–') : shown(config[f.key])}</dd>
        {/each}
      </dl>
    {/if}

    {#each general as f, i (i)}<Notice>{f.errorMessage}</Notice>{/each}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</button></div>
  </form>
  <NamingTokens bind:open={tokensOpen} type={instance.type} input={inputs[tokenKey] ?? null} />
{/if}
{/if}

<style>
  form {
    max-width: 560px;
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .bar h3 {
    flex: 1;
    margin: 0;
  }

  .examples {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s3);
  }

  dt {
    color: var(--dim);
    text-transform: capitalize;
  }

  dd {
    overflow-wrap: anywhere;
  }

  .invalid .input {
    border-color: var(--err);
  }

  .error {
    color: var(--err);
  }

  .warn {
    color: var(--warn);
  }

  small {
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
  }

  .with {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .unit {
    color: var(--dim);
  }

  @media (max-width: 480px) {
    .examples {
      grid-template-columns: 1fr;
    }
  }
</style>
