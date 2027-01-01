<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.ts';

  let { open = $bindable(false), title, busy = false, children }: { open?: boolean; title: string; busy?: boolean; children: Snippet } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} closedby={busy ? 'none' : 'closerequest'} onclose={() => (open = false)} aria-labelledby="dialog-title">
  {#if open}
    <header>
      <h2 id="dialog-title">{title}</h2>
      <button class="btn" aria-label={t('common.close')} disabled={busy} onclick={() => (open = false)}><Icon name="close" size={18} /></button>
    </header>
    <div class="body">{@render children()}</div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(560px, calc(100vw - 2 * var(--s4)));
    max-height: calc(100dvh - 2 * var(--s4));
    padding: 0;
    border: 0;
    background: var(--panel);
    color: var(--txt);
  }

  dialog::backdrop {
    background: var(--shade);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s3) var(--s3) var(--s3) var(--s5);
    border-bottom: 1px solid var(--line2);
  }

  header .btn {
    min-width: var(--tap);
    padding: 0;
    border: 0;
    background: none;
  }

  h2 {
    font-size: 18px;
    overflow-wrap: anywhere;
  }

  .body {
    padding: var(--s5);
  }
</style>
