<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import { closeSearch, openSearch, searches } from '../lib/searches.svelte.ts';
  import { pillText } from '../lib/searches.ts';

  let pills = $derived(searches.list.filter((s) => s.id !== searches.shown));

  $effect(() => {
    document.documentElement.style.setProperty('--pill-lift', pills.length ? `${pills.length * 44}px` : '0px');
    return () => document.documentElement.style.removeProperty('--pill-lift');
  });
</script>

{#if pills.length}
  <div class="pills" role="group" aria-label={t('search.pills')}>
    {#each pills as s (s.id)}
      <div class="pill" class:err={s.state === 'error'}>
        <button class="open" onclick={() => openSearch(s.id)} aria-label={t('search.openOne', { title: pillText(s) })}>
          {#if s.state === 'running'}<span class="spinner" aria-hidden="true"></span>{:else if s.state === 'done'}<Icon name="check" size={16} />{:else}<Icon name="alert" size={16} />{/if}
          <span class="text">{pillText(s)}</span>
        </button>
        <button class="x" onclick={() => closeSearch(s.id)} aria-label={t(s.state === 'running' ? 'search.cancelOne' : 'search.closeOne', { title: s.title })}><Icon name="close" size={14} /></button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .pills {
    position: fixed;
    right: calc(var(--s4) + var(--safe-right));
    bottom: calc(var(--s4) + var(--safe-bottom));
    z-index: 40;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--s2);
  }

  @media (max-width: 768px) {
    .pills {
      bottom: calc(var(--bottom-nav) + var(--s3) + var(--safe-bottom));
    }
  }

  .pill {
    display: flex;
    align-items: center;
    max-width: min(320px, calc(100vw - 2 * var(--s4)));
    height: 36px;
    border: 1px solid var(--line2);
    border-radius: 999px;
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge), var(--float-shadow);
  }

  .pill.err {
    border-color: var(--err);
  }

  .open,
  .x {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    min-height: 36px;
    border: 0;
    background: none;
    color: var(--txt);
    cursor: pointer;
  }

  .open {
    min-width: 0;
    padding: 0 var(--s2) 0 var(--s3);
  }

  .x {
    padding: 0 var(--s3) 0 var(--s1);
    color: var(--dim);
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .spinner {
    flex: none;
    width: 14px;
    height: 14px;
    border: 2px solid var(--line);
    border-top-color: var(--acc);
    border-radius: 50%;
    animation: turn var(--dur-spin) linear infinite;
  }

  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
</style>
