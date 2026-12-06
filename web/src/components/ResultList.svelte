<script lang="ts">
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

<ul class="results">
  {#each results as r (r.key)}
    {@const known = status(r)}
    <li class="result">
      <Poster src={r.poster} title={r.title} width="64px" caption />
      <div class="text">
        <strong>{r.title}</strong> <span class="dim">{r.year || ''}</span>
        <p class="dim facts">{resultFacts(type, r).join(' · ')}</p>
        {#if r.overview}<p class="dim overview">{r.overview}</p>{/if}
      </div>
      {#if known?.href}
        <a class="btn small" href={known.href}>{known.label}</a>
      {:else if known}
        <span class="badge">{known.label}</span>
      {:else}
        <button class="btn small primary" onclick={() => onadd(r)}><Icon name="plus" size={16} />Add</button>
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

  .result {
    display: flex;
    align-items: center;
    gap: var(--s3);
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
