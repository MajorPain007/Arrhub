<script lang="ts">
  import Dialog from './Dialog.svelte';
  import { frame as t } from '../lib/i18n.ts';
  import { typing } from '../lib/search.ts';

  let { open = $bindable(false), movie }: { open?: boolean; movie: boolean } = $props();
  const mod = /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl';
  let keys = $derived([
    ['?', t('keys.open')],
    ['Esc', t('keys.close')],
    ['Enter', t('keys.confirm')],
    ['s', t('keys.search')],
    [`${mod} + s`, t('keys.save')],
    ...(movie
      ? [
          ['→', t('keys.next')],
          ['←', t('keys.previous')],
        ]
      : []),
  ]);

  function key(e: KeyboardEvent) {
    if (e.key === '?' && !typing(e.target as HTMLElement) && !document.querySelector('dialog[open]')) open = true;
  }
</script>

<svelte:window onkeydown={key} />

<Dialog bind:open title={t('keys.title')}>
  <dl>
    {#each keys as [k, text] (k)}<div><dt><kbd>{k}</kbd></dt><dd>{text}</dd></div>{/each}
  </dl>
  <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  dl {
    margin: 0 0 var(--s4);
    padding: 0 20px;
  }

  div {
    display: flex;
    justify-content: space-between;
    gap: 20px;
    padding: 5px 0;
  }

  dd {
    margin: 0;
    font-size: 16px;
    text-align: right;
  }

  kbd {
    padding: 2px 4px;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--line3);
    color: var(--bg);
    font: inherit;
  }

  .actions {
    justify-content: flex-end;
  }
</style>
