<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { apiBase, whenText } from '../lib/system.ts';

  type Update = { version: string; releaseDate: string; installed: boolean; latest: boolean; changes?: { new?: string[]; fixed?: string[] } };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let items = $state<Update[] | null>(null);
  let error = $state('');

  async function load() {
    try {
      items = await request<Update[]>('GET', `${base}/update`);
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();
</script>

<div class="bar"><h2>Updates</h2></div>
<p class="dim">Updates are not installed from here. The container is updated with its image.</p>

{#if error}
  <Notice>The updates could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading the updates…" />
{:else if items.length === 0}
  <p class="dim">No versions listed.</p>
{:else}
  {#each items as u (u.version)}
    <section>
      <h3>
        {u.version}
        {#if u.installed}<span class="badge ok">Installed</span>{/if}
        {#if u.latest}<span class="badge">Latest</span>{/if}
      </h3>
      <p class="dim">{whenText(u.releaseDate)}</p>
      {#each [['New', u.changes?.new], ['Fixed', u.changes?.fixed]] as [title, lines] (title)}
        {#if (lines as string[] | undefined)?.length}
          <h4>{title}</h4>
          <ul>{#each lines as string[] as l, i (i)}<li>{l}</li>{/each}</ul>
        {/if}
      {/each}
    </section>
  {/each}
{/if}

<style>
  section {
    margin-bottom: var(--s4);
    overflow-wrap: anywhere;
  }

  h4 {
    margin: var(--s2) 0 var(--s1);
  }
</style>
