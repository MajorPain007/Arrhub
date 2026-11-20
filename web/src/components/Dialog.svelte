<script lang="ts">
  import type { Snippet } from 'svelte';

  let { open = $bindable(false), title, children }: { open?: boolean; title: string; children: Snippet } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="dialog-title">
  {#if open}
    <h2 id="dialog-title">{title}</h2>
    <div class="body">{@render children()}</div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(440px, calc(100vw - 32px));
    padding: 0;
    border: 1px solid var(--line);
    border-top: 3px solid var(--acc);
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--txt);
  }

  dialog::backdrop {
    background: rgba(0, 0, 0, 0.6);
  }

  h2 {
    padding: 14px 18px 0;
    font-size: 16px;
  }

  .body {
    padding: 12px 18px 16px;
  }
</style>
