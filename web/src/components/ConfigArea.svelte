<script lang="ts">
  import AdvancedToggle from './AdvancedToggle.svelte';
  import NamingTokens from './NamingTokens.svelte';
  import Notice from './Notice.svelte';
  import PowerButton from './PowerButton.svelte';
  import ResetKey from './ResetKey.svelte';
  import RiskyDialog from './RiskyDialog.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { advanced } from '../lib/advanced.svelte.ts';
  import { draftOfConfig, fieldsOf, groupsOf, hostFieldsOf, shownFields, shownValue, toConfig, type Config } from '../lib/config.ts';
  import { movesApp, riskyChanges } from '../lib/host.ts';
  import type { Instance } from '../lib/instances.ts';
  import { examplesPath } from '../lib/naming.ts';
  import { has, t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import { offer } from '../lib/pagetools.svelte.ts';
  import { failuresFor, otherFailures, type Failure } from '../lib/schema.ts';
  import { apiBase } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, path, label, embedded = false }: { instance: Instance; path: string; label: string; embedded?: boolean } = $props();
  let base = $derived(apiBase(instance.id, instance.type));
  let isHost = $derived(path === 'host');

  let config = $state<Config | null>(null);
  let dirty = $state(false);
  let draft = $state<Config>({});
  let start = '';
  let error = $state('');
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let examples = $state<Record<string, unknown>>({});
  let exampleError = $state('');
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let fields = $derived(config ? (isHost ? hostFieldsOf(config, instance.type) : fieldsOf(config, instance.type, undefined, path)) : []);
  $effect(() => {
    dirty = config !== null && JSON.stringify(draft) !== start;
  });
  let editable = $derived(fields.filter((f) => !isHost || f.key !== 'apiKey'));
  let groups = $derived(groupsOf(shownFields(editable.map((f) => (failuresFor(failures, f.key).length ? { ...f, advanced: false } : f)), draft, advanced.on)));
  let titled = $derived(groups.length > 1 || groups[0]?.title !== t('fi.group.options'));
  let inputs = $state<Record<string, HTMLInputElement | null>>({});
  let tokenKey = $state('');
  let tokensOpen = $state(false);
  const isFormat = (key: string) => path === 'naming' && /(Episode|Movie|Folder)Format$/.test(key);
  let risky = $state<string[]>([]);
  let askOpen = $state(false);
  let restart = $state(false);
  let moved = $state(false);
  let general = $derived(otherFailures(failures, editable.map((f) => f.key)));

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
    const mine = ++latest;
    try {
      const fresh = await request<Record<string, unknown>>('GET', examplesPath(base, toConfig(config, $state.snapshot(draft))));
      if (mine !== latest) return;
      examples = fresh;
      exampleError = '';
    } catch (e) {
      if (mine === latest) exampleError = messageOf(e);
    }
  }

  function changed() {
    if (path !== 'naming') return;
    clearTimeout(timer);
    timer = setTimeout(preview, 500);
  }

  $effect(() => () => clearTimeout(timer));

  async function submit() {
    if (!config) return;
    risky = isHost ? riskyChanges(config, toConfig(config, $state.snapshot(draft))) : [];
    if (risky.length) askOpen = true;
    else await save();
  }

  async function save() {
    if (!config) return;
    busy = true;
    const sent = JSON.stringify(draft);
    try {
      config = await request<Config>('PUT', `${base}/config/${path}/${config.id}`, toConfig(config, $state.snapshot(draft)), undefined, risky.length > 0);
      if (risky.length) restart = true;
      if (movesApp(risky)) moved = true;
      const saved = draftOfConfig(config);
      if (JSON.stringify(draft) === sent) draft = saved;
      start = JSON.stringify(saved);
      failures = [];
      message = '';
      toast(t('arr.saved', { name: label }));
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  offer(() => ({ dirty, busy, save: submit }));

  const hasText = (v: unknown) => typeof v === 'string' && v !== '';
</script>

{#if !(embedded && config && groups.length === 0)}
{#if !look.arr || (groups.length === 1 && !titled)}<div class="bar">
  {#if embedded}<h3>{label}</h3>{:else}<h2>{label}</h2>{/if}
  {#if !embedded && !look.arr}<AdvancedToggle />{/if}
</div>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: label, error })}</Notice>
{:else if !config}
  <Skeleton rows={4} label={t('arr.loading', { name: label })} />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), submit())} novalidate>
    {#each groups as g (g.title)}
      {#if titled}<h3>{g.title}</h3>{/if}
      {#each g.fields as f (f.key)}
        {@const errs = failuresFor(failures, f.key)}
        <div class="field" class:invalid={errs.length > 0}>
          {#if f.kind === 'checkbox'}
            <label class="check"><input type="checkbox" checked={draft[f.key] === true} onchange={(e) => ((draft[f.key] = e.currentTarget.checked), changed())} /> {f.label}</label>
          {:else}
            <label for="cfg-{f.key}">{f.label}</label>
            {#if f.kind === 'select'}
              <select id="cfg-{f.key}" class="input" bind:value={draft[f.key]} onchange={changed}>
                {#if !f.options?.some((o) => o.value === draft[f.key])}<option value={draft[f.key]}>{shownValue(draft[f.key])}</option>{/if}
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
                {#if isFormat(f.key)}<button type="button" class="btn small" aria-label={t('naming.tokensFor', { name: f.label })} onclick={() => ((tokenKey = f.key), (tokensOpen = true))}>?</button>{/if}
              </div>
            {/if}
          {/if}
          {#if f.risky}<small class="warn">{t('risky.field')}</small>{/if}
          {#if f.help}<small class="dim">{f.help}</small>{/if}
          {#if f.warn}<small class="warn">{f.warn}</small>{/if}
          {#each errs as x, i (i)}<small class="error">{x.errorMessage}</small>{/each}
        </div>
      {/each}
    {/each}

    {#if path === 'naming'}
      <h3>{t('naming.examples')}</h3>
      {#if Object.entries(draft).some(([k, v]) => k.startsWith('rename') && v === false)}<p class="dim">{t('naming.renameOff')}</p>{/if}
      {#if exampleError}<Notice>{t('naming.examplesFailed', { error: exampleError })}</Notice>{/if}
      <dl class="examples" aria-live="polite">
        {#each Object.entries(examples).filter(([, v]) => hasText(v)) as [k, v] (k)}
          {@const name = `naming.${k}`}
          <dt>{has(name) ? t(name) : k}</dt>
          <dd>{v}</dd>
        {/each}
      </dl>
    {/if}

    {#if isHost && 'apiKey' in config}<ResetKey {instance} />{/if}

    {#each general as f, i (i)}<Notice>{f.errorMessage}</Notice>{/each}
    {#if message}<Notice>{message}</Notice>{/if}
    {#if restart}<Notice kind="info">{t('risky.restart', { app: instance.name })} <PowerButton {instance} primary /></Notice>{/if}
    {#if moved}<Notice kind="info">{t('risky.moved', { app: instance.name })}</Notice>{/if}
    {#if !look.arr}<div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? t('arr.saving') : t('arr.save')}</button></div>{/if}
  </form>
  <RiskyDialog bind:open={askOpen} app={instance.name} names={fields.filter((f) => risky.includes(f.key)).map((f) => f.label)} moves={movesApp(risky)} onconfirm={save} />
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
