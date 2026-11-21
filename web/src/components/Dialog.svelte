<script lang="ts">
  import type { Snippet } from 'svelte';

  let { open = $bindable(false), title, busy = false, children }: { open?: boolean; title: string; busy?: boolean; children: Snippet } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} oncancel={(e) => busy && e.preventDefault()} onclose={() => (busy ? dialog.showModal() : (open = false))} aria-labelledby="dialog-title">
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
    background: var(--shade-strong);
  }

  h2 {
    padding: 14px 18px 0;
    font-size: 16px;
  }

  .body {
    padding: 12px 18px 16px;
  }
</style>
