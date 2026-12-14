<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import Poster from './Poster.svelte';
  import { resultFacts, type Result } from '../lib/add.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let {
    results,
    type,
    status,
    onadd,
  }: { results: Result[]; type: ArrType; status: (r: Result) => { label: string; href?: string } | null; onadd: (r: Result) => void } = $props();
</script>

{#snippet text(r: Result)}
  <div class="text">
    <strong>{r.title}</strong> <span class="dim">{r.year || ''}</span>
    <p class="dim facts">{resultFacts(type, r).join(' · ')}</p>
    {#if r.overview}<p class="dim overview">{r.overview}</p>{/if}
  </div>
{/snippet}

<ul class="results">
  {#each results as r (r.key)}
    {@const known = status(r)}
    <li class="result">
      {#if known?.href}
        <a class="hit" href={known.href} aria-label="{r.title}{r.year ? ` ${r.year}` : ''}, {known.label}">
          <Poster src={r.poster} title={r.title} width="64px" caption />
          {@render text(r)}
          <span class="badge ok">{known.label}</span>
        </a>
      {:else}
        <Poster src={r.poster} title={r.title} width="64px" caption />
        {@render text(r)}
        {#if known}
          <span class="badge ok">{known.label}</span>
        {:else}
          <button class="btn small primary" onclick={() => onadd(r)}><Icon name="plus" size={16} />{t('add.add')}</button>
        {/if}
      {/if}
    </li>
  {/each}
</ul>

<style>
  .results {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .result,
  .hit {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .hit {
    flex: 1;
    min-width: 0;
    margin: calc(-1 * var(--s1));
    padding: var(--s1);
    border-radius: var(--radius);
    color: var(--txt);
    text-decoration: none;
  }

  .hit:hover strong {
    text-decoration: underline;
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .overview {
    display: -webkit-box;
    margin: var(--s1) 0 0;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .facts {
    margin: var(--s1) 0 0;
  }
</style>
