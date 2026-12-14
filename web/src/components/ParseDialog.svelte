<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { parseRows, parseUrl } from '../lib/parse.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance }: { open?: boolean; type: ArrType; instance: string } = $props();
  let title = $state('');
  let rows = $state<{ label: string; value: string }[] | null>(null);
  let error = $state('');
  let busy = $state(false);

  $effect(() => {
    if (open) {
      rows = null;
      error = '';
    }
  });

  async function parse(e: SubmitEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    busy = true;
    error = '';
    try {
      rows = parseRows(type, await request<never>('GET', parseUrl(instance, title.trim())));
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title={t('parse.title')} {busy}>
  <form onsubmit={parse}>
    <label class="field">
      <span>{t('parse.input')}</span>
      <input class="input" bind:value={title} />
    </label>
    <div class="actions"><button class="btn primary" disabled={busy || !title.trim()}>{t('parse.run')}</button></div>
  </form>
  {#if error}<Notice>{error}</Notice>{/if}
  {#if rows && rows.length === 0}
    <p class="dim">{t('parse.nothing')}</p>
  {:else if rows}
    <dl class="parsed">
      {#each rows as r (r.label)}<dt class="dim">{r.label}</dt><dd>{r.value}</dd>{/each}
    </dl>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .parsed {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s3);
    margin: 0 0 var(--s3);
  }

  .parsed dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
