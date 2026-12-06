<script lang="ts">
  import Notice from './Notice.svelte';
  import SabRestart from './SabRestart.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf } from '../lib/api.ts';
  import { changesOf, configCall, draftOf, restartNeeded, sabAreas, sabRun, savedSecret, setConfigCall, unwrapConfig, type Change, type Draft, type SabConfig } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, area, dirty = $bindable(false) }: { instance: string; area: string; dirty?: boolean } = $props();
  let def = $derived(sabAreas.find((a) => a.key === area)!);
  let config = $state<SabConfig | null>(null);
  let draft = $state<Draft>({});
  let start = '';
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let restart = $state(false);
  const fixed = ['host', 'port', 'https_port', 'enable_https', 'url_base', 'inet_exposure', 'username'];

  async function load(keepDraft = false) {
    try {
      config = unwrapConfig(await sabRun(configCall(instance)));
      if (!keepDraft) {
        draft = draftOf(def.fields, config);
        start = JSON.stringify(draft);
      }
      error = '';
    } catch (e) {
      if (!keepDraft) error = messageOf(e);
    }
  }

  load();

  $effect(() => {
    dirty = config !== null && JSON.stringify(draft) !== start;
  });

  async function save() {
    if (!config) return;
    busy = true;
    message = '';
    let failed = false;
    const done: Change[] = [];
    try {
      for (const c of changesOf(def.fields, config, $state.snapshot(draft))) {
        await sabRun(setConfigCall(instance, c));
        done.push(c);
      }
      toast(`${def.label} saved`);
    } catch (e) {
      failed = true;
      message = `${done.length ? 'Saved up to the failing setting, the rest is still in the form. ' : ''}${messageOf(e)}`;
    }
    if (restartNeeded(def.fields, done)) restart = true;
    busy = false;
    await load(failed);
  }
</script>

<div class="bar"><h2>{def.label}</h2></div>

{#if error}
  <Notice>{def.label} could not be loaded: {error}</Notice>
{:else if !config}
  <Skeleton rows={4} label="Loading {def.label}…" />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    {#each def.fields as f (`${f.section}.${f.key}`)}
      {@const id = `${f.section}.${f.key}`}
      <div class="field">
        {#if f.kind === 'switch'}
          <label class="check"><input type="checkbox" checked={draft[id] === true} onchange={(e) => (draft[id] = e.currentTarget.checked)} /> {f.label}</label>
        {:else}
          <label for="sab-{id}">{f.label}</label>
          {#if f.kind === 'select'}
            <select id="sab-{id}" class="input" bind:value={draft[id]}>
              {#if !f.options?.some((o) => o.value === draft[id])}<option value={draft[id]}>{draft[id]}</option>{/if}
              {#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
            </select>
          {:else if f.kind === 'secret'}
            <input id="sab-{id}" class="input" type="password" autocomplete="new-password" placeholder={savedSecret(config, f) ? 'Saved, type to replace' : ''} bind:value={draft[id] as string} />
          {:else}
            <input id="sab-{id}" class="input" type={f.kind === 'number' ? 'number' : 'text'} autocomplete="off" autocapitalize="none" spellcheck="false" bind:value={draft[id] as string} />
          {/if}
        {/if}
        {#if f.help}<small class="dim">{f.help}</small>{/if}
        {#if f.restart}<small class="dim">Needs a restart of SABnzbd.</small>{/if}
      </div>
    {/each}

    {#if area === 'general'}
      <h3>Locked in arrhub</h3>
      <p class="dim">Changing these could lock arrhub out of SABnzbd. Change them in SABnzbd itself.</p>
      <dl class="locked">
        {#each fixed as k (k)}
          <dt>{k}</dt>
          <dd>{String(config.misc?.[k] ?? '') || '–'}</dd>
        {/each}
      </dl>
    {/if}

    {#if message}<Notice>{message}</Notice>{/if}
    {#if restart}
      <Notice kind="info">SABnzbd needs a restart for some of these settings. <SabRestart {instance} primary /></Notice>
    {/if}
    <div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</button></div>
  </form>
{/if}

<style>
  form {
    max-width: 560px;
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .locked {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s3);
  }

  dt {
    color: var(--dim);
  }

  dd {
    overflow-wrap: anywhere;
  }
</style>
