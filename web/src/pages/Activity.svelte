<script lang="ts">
  import Backdrop from '../components/Backdrop.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Progress from '../components/Progress.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { posterUrl, queueInterval, type Queue } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { poll } from '../lib/poll.ts';

  let { instances }: { instances: Instance[] | null } = $props();
  let queue = $state<Queue | null>(null);
  let error = $state('');
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));

  const slots = [0, 1, 2, 3, 4];

  async function load() {
    try {
      queue = await request<Queue>('GET', '/api/activity/queue');
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => poll(load, queueInterval));
</script>

<div class="page">
  <Backdrop>
    <p class="eyebrow">Just downloaded</p>
    <h2>Nothing yet</h2>
  </Backdrop>

  <section>
    <h2 class="title">New in the library</h2>
    <div class="posters">
      {#each slots as i (i)}
        <div class="rise" style:--i={i}><Poster lift /></div>
      {/each}
    </div>
  </section>

  <section>
    <h2 class="title">Queue</h2>
    {#if error}
      <Notice>The queue could not be loaded: {error}</Notice>
    {/if}
    {#each queue?.errors ?? [] as e (e.instance)}
      <Notice>{e.error}</Notice>
    {/each}
    {#if queue === null && !error}
      <Skeleton rows={2} label="Loading the queue…" />
    {:else if queue?.items.length === 0}
      <p class="dim">Nothing in the queue</p>
    {/if}
    <div class="queue">
      {#each queue?.items ?? [] as item, i (item.key)}
        <div class="row rise" style:--i={i}>
          <Poster src={posterUrl(item)} title={item.title} width="28px" />
          <div class="meta">
            <span class="name">
              <span class="badge">{names.get(item.instance) ?? item.instance}</span>
              {#if item.sab && item.sab.instance !== item.instance}<span class="badge">{names.get(item.sab.instance) ?? item.sab.instance}</span>{/if}
              {item.title}
              {#if item.episodes}<span class="dim">{item.episodes.join(', ')}</span>{/if}
            </span>
            <Progress value={item.progress} label="Download progress of {item.title}" />
          </div>
        </div>
      {/each}
    </div>
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
    max-width: 1100px;
  }

  .eyebrow {
    margin: 0;
    color: var(--acc-hover);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .title {
    margin-bottom: var(--s3);
    font-size: var(--fs-l);
  }

  .posters {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: var(--s3);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel);
  }

  .queue {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
  }

  @media (max-width: 768px) {
    .posters {
      grid-template-columns: repeat(3, 1fr);
    }

    .posters > :nth-child(n + 4) {
      display: none;
    }
  }
</style>
