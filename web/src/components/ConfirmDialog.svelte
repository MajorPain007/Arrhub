<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf } from '../lib/api.ts';

  let {
    open = $bindable(false),
    title,
    label,
    cancel = t('common.cancel'),
    danger = false,
    plain = false,
    wide = false,
    onconfirm,
    ondelete,
    children,
    left,
  }: { open?: boolean; title: string; label: string; cancel?: string; danger?: boolean; plain?: boolean; wide?: boolean; onconfirm: () => Promise<void>; ondelete?: () => void; children: Snippet; left?: Snippet } = $props();
  let busy = $state(false);
  let error = $state('');

  const first = (button: HTMLButtonElement) => void (button.autofocus = true);

  $effect(() => {
    if (open) error = '';
  });

  async function confirm() {
    busy = true;
    try {
      await onconfirm();
      open = false;
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open {title} {busy} {wide} guard>
  {@render children()}
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    {#if ondelete}<button class="btn danger left" disabled={busy} onclick={ondelete}>{t('common.delete')}</button>{/if}
    {#if left}<div class="left">{@render left()}</div>{/if}
    {#if cancel}<button class="btn" disabled={busy} onclick={() => (open = false)}>{cancel}</button>{/if}
    <button class="btn {danger ? 'danger' : plain ? '' : 'primary'}" use:first disabled={busy} onclick={confirm}>{label}</button>
  </div>
</Dialog>
