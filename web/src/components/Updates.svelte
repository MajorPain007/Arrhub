<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { apiBase, whenText } from '../lib/system.ts';
  import { t } from '../lib/i18n.ts';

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

<div class="bar tools"><h2>{t('section.updates')}</h2></div>
<p class="dim">{t('updates.intro')}</p>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.updates'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.updates') })} />
{:else if items.length === 0}
  <p class="dim">{t('updates.none')}</p>
{:else}
  {#each items as u, n (n)}
    <section>
      <h3>
        {u.version}
        {#if u.installed}<span class="badge ok">{t('updates.installed')}</span>{/if}
        {#if u.latest}<span class="badge">{t('updates.latest')}</span>{/if}
      </h3>
      <p class="dim">{whenText(u.releaseDate)}</p>
      {#each [[t('updates.new'), u.changes?.new], [t('updates.fixed'), u.changes?.fixed]] as [title, lines] (title)}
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
