<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.ts';

  let { page, pages, total, disabled = false, onpage }: { page: number; pages: number; total: number; disabled?: boolean; onpage: (to: number) => void } = $props();
  let steps = $derived([
    { icon: 'first', label: t('pager.first'), to: 1 },
    { icon: 'previous', label: t('pager.previous'), to: page - 1 },
    { icon: 'forward', label: t('pager.next'), to: page + 1 },
    { icon: 'last', label: t('pager.last'), to: pages },
  ] as const);
</script>

{#snippet step(n: number)}
  {@const s = steps[n]}
  <button class="btn ghost" title={s.label} aria-label={s.label} disabled={disabled || s.to < 1 || s.to > pages || s.to === page} onclick={() => onpage(s.to)}><Icon name={s.icon} /></button>
{/snippet}

<div class="pager">
  <span class="mid">{@render step(0)}{@render step(1)}<span class="at">{page} / {pages}{#if pages > 1}<select aria-label={t('pager.page')} {disabled} value={page} onchange={(e) => onpage(Number(e.currentTarget.value))}>{#each { length: pages }, n (n)}<option value={n + 1}>{n + 1} / {pages}</option>{/each}</select>{/if}</span>{@render step(2)}{@render step(3)}</span>
  <span class="total">{t('pager.total', { totalRecords: total })}</span>
</div>

<style>
  .pager {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    margin-top: var(--s2);
  }

  .mid {
    display: flex;
    grid-column: 2;
    align-items: center;
  }

  .mid > span {
    padding: 0 6px;
  }

  .at {
    position: relative;
  }

  .at:focus-within {
    outline: 2px solid var(--acc);
  }

  .at select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .btn {
    min-width: 30px;
    padding: 0 8px;
  }

  .total {
    color: var(--dim);
    text-align: right;
  }

  @media (max-width: 480px) {
    .pager {
      grid-template-columns: 1fr;
      justify-items: center;
    }

    .mid {
      grid-column: 1;
    }
  }
</style>
