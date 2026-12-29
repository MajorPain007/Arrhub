<script lang="ts">
  import Dialog from './Dialog.svelte';
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';

  let { open = $bindable(false), title, options, value, onchange, children }: { open?: boolean; title: string; options: { key: string; label: string }[]; value: string[]; onchange: (next: string[]) => void; children?: Snippet } = $props();
</script>

<Dialog bind:open {title}>
  {@render children?.()}
  <div class="field">
    <span>{t('picker.columns')}</span>
    <ul class="pick">
      <li class="dim">{t('picker.hint')}</li>
      {#each options as o (o.key)}
        <li class="box"><label><input type="checkbox" checked={value.includes(o.key)} onchange={() => onchange(value.includes(o.key) ? value.filter((k) => k !== o.key) : [...value, o.key])} />{o.label}</label></li>
      {/each}
    </ul>
  </div>
  <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .pick {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .box label {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 38px;
    padding: 0 10px;
    border: 1px solid var(--line3);
    border-radius: 4px;
    background: var(--btn);
  }
</style>
