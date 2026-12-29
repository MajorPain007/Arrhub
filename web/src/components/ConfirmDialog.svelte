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
    onconfirm,
    ondelete,
    children,
  }: { open?: boolean; title: string; label: string; cancel?: string; danger?: boolean; plain?: boolean; onconfirm: () => Promise<void>; ondelete?: () => void; children: Snippet } = $props();
  let busy = $state(false);
  let error = $state('');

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

<Dialog bind:open {title} {busy} guard>
  {@render children()}
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    {#if ondelete}<button class="btn danger left" disabled={busy} onclick={ondelete}>{t('common.delete')}</button>{/if}
    <button class="btn" disabled={busy} onclick={() => (open = false)}>{cancel}</button>
    <button class="btn {danger ? 'danger' : plain ? '' : 'primary'}" disabled={busy} onclick={confirm}>{label}</button>
  </div>
</Dialog>
