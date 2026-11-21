<script lang="ts">
  import type { Snippet } from 'svelte';

  let { open = $bindable(false), title, busy = false, children }: { open?: boolean; title: string; busy?: boolean; children: Snippet } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} closedby={busy ? 'none' : 'closerequest'} oncancel={(e) => busy && e.preventDefault()} onclose={() => (busy ? dialog.showModal() : (open = false))} aria-labelledby="dialog-title">
  {#if open}
    <h2 id="dialog-title">{title}</h2>
    <div class="body">{@render children()}</div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(440px, calc(100vw - 2 * var(--s4)));
    max-height: calc(100dvh - 2 * var(--s4));
    padding: 0;
    overflow: auto;
    border: 1px solid var(--line);
    border-top: 3px solid var(--acc);
    border-radius: var(--radius-lg);
    background: var(--panel);
    color: var(--txt);
  }

  dialog::backdrop {
    background: var(--shade-strong);
  }

  h2 {
    padding: var(--s4) var(--s5) 0;
    font-size: var(--fs-l);
  }

  .body {
    padding: var(--s3) var(--s5) var(--s5);
  }

  @media (max-width: 768px) {
    dialog {
      width: 100%;
      max-width: 100%;
      max-height: 90dvh;
      margin: auto 0 0;
      border-right: 0;
      border-bottom: 0;
      border-left: 0;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      animation: sheet var(--dur-fast) var(--ease);
    }

    h2 {
      padding: var(--s4) var(--s4) 0;
    }

    .body {
      padding: var(--s3) var(--s4) calc(var(--s4) + var(--safe-bottom));
    }
  }

  @keyframes sheet {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
</style>
