<script lang="ts">
  import Dialog from './Dialog.svelte';
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';

  let { open = $bindable(false), title, options, value, onchange, children }: { open?: boolean; title: string; options: { key: string; label: string }[]; value: string[]; onchange: (next: string[]) => void; children?: Snippet } = $props();
</script>

<Dialog bind:open {title}>
  <p class="dim">{t('picker.hint')}</p>
  <ul class="pick">
    {#each options as o (o.key)}
      <li><label class="check"><input type="checkbox" checked={value.includes(o.key)} onchange={() => onchange(value.includes(o.key) ? value.filter((k) => k !== o.key) : [...value, o.key])} />{o.label}</label></li>
    {/each}
  </ul>
  {@render children?.()}
  <div class="actions"><button class="btn primary" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .pick {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
