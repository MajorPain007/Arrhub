<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';
  import Guard from './Guard.svelte';
  import Icon from './Icon.svelte';
  import { isOutside } from '../lib/dialog.ts';

  let {
    open = $bindable(false),
    title,
    busy = false,
    guard = false,
    wide = false,
    onrequestclose,
    onclosebutton,
    children,
    footer,
    lead,
  }: { open?: boolean; title: string; busy?: boolean; guard?: boolean; wide?: boolean; onrequestclose?: () => void; onclosebutton?: () => void; children: Snippet; footer?: Snippet; lead?: Snippet } = $props();
  let dialog: HTMLDialogElement;
  let pressedOutside = false;
  let typed = false;
  let asking = $state(false);

  function request() {
    if (busy) return;
    if (onrequestclose) onrequestclose();
    else if (guard && typed && !asking) asking = true;
    else open = false;
  }

  function press(e: PointerEvent) {
    pressedOutside = e.target === dialog && isOutside(dialog.getBoundingClientRect(), e.clientX, e.clientY);
  }

  function click(e: MouseEvent) {
    if (pressedOutside && e.target === dialog && isOutside(dialog.getBoundingClientRect(), e.clientX, e.clientY)) request();
    pressedOutside = false;
  }

  function closed() {
    if (!open) return;
    dialog.showModal();
    request();
  }

  function input(e: Event) {
    if ((e.target as HTMLInputElement).type !== 'checkbox') typed = true;
  }

  $effect(() => {
    if (open) return;
    typed = false;
    asking = false;
  });

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  closedby={busy ? 'none' : 'closerequest'}
  oncancel={(e) => (e.preventDefault(), request())}
  onclose={closed}
  onpointerdown={press}
  onclick={click}
  oninput={input}
  aria-labelledby="dialog-title"
  class="scrim"
  class:wide
>
  {#if open}
    <header>
      {@render lead?.()}<h2 id="dialog-title">{title}</h2>
      <button class="btn ghost close" aria-label={t('common.close')} disabled={busy} onclick={onclosebutton ?? request}><Icon name="close" size={20} /></button>
    </header>
    <div class="body"><Guard>{@render children()}</Guard></div>
    {#if asking}
      <footer class="ask" role="alert">
        <strong>{t('arr.discardTitle')}</strong>
        <div class="actions">
          <button type="button" class="btn" onclick={() => (asking = false)}>{t('dialog.keep')}</button>
          <button type="button" class="btn danger" onclick={() => (open = false)}>{t('arr.discard')}</button>
        </div>
      </footer>
    {:else if footer}<footer>{@render footer()}</footer>{/if}
  {/if}
</dialog>

<style>
  dialog {
    width: min(440px, calc(100vw - 2 * var(--s4)));
    max-height: calc(100dvh - 2 * var(--s4));
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--glass-side);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge), var(--float-shadow);
    color: var(--txt);
  }

  @media (min-width: 769px) {
    dialog.wide {
      width: min(1440px, calc(100vw - 2 * var(--s4)));
    }
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog::after {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: 3px;
    background: linear-gradient(90deg, transparent, var(--acc) 22%, var(--acc) 78%, transparent);
    content: "";
    pointer-events: none;
  }

  dialog::backdrop {
    background: var(--shade-strong);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s4) var(--s4) 0 var(--s5);
  }

  h2 {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: var(--fs-l);
  }

  .close {
    min-width: 44px;
    min-height: 44px;
    margin: calc(-1 * var(--s2)) 0;
    padding: 0;
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    padding: var(--s3) var(--s5) var(--s5);
    overflow-y: auto;
  }

  footer {
    flex: none;
    padding: var(--s3) var(--s5) var(--s4);
    border-top: 1px solid var(--line2);
  }

  .body :global(.list) {
    backdrop-filter: none;
  }

  .body :global(.actions) {
    position: sticky;
    bottom: calc(-1 * var(--s5));
    margin-right: calc(-1 * var(--s5));
    margin-bottom: calc(-1 * var(--s5));
    margin-left: calc(-1 * var(--s5));
    padding: var(--s3) var(--s5) var(--s5);
    border-top: 1px solid var(--line2);
    background: var(--glass-bar);
    backdrop-filter: var(--lg-filter);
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

    header {
      padding: var(--s4) var(--s3) 0 var(--s4);
    }

    .body {
      padding: var(--s3) var(--s4) calc(var(--s4) + var(--safe-bottom));
    }

    .body:has(+ footer) {
      padding-bottom: var(--s3);
    }

    footer {
      padding: var(--s3) var(--s4) calc(var(--s3) + var(--safe-bottom));
    }

    .body :global(.actions) {
      bottom: calc(-1 * (var(--s4) + var(--safe-bottom)));
      margin-right: calc(-1 * var(--s4));
      margin-bottom: calc(-1 * (var(--s4) + var(--safe-bottom)));
      margin-left: calc(-1 * var(--s4));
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
