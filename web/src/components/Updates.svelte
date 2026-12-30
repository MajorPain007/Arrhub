<script lang="ts">
  import AppLink from './AppLink.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { apiBase, whenText } from '../lib/system.ts';
  import { shortDateText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';

  type Update = { version: string; releaseDate: string; installed: boolean; installedOn?: string; latest: boolean; changes?: { new?: string[]; fixed?: string[] } };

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

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.updates'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.updates') })} />
{:else if items.length === 0}
  <p class="dim">{t('updates.none')}</p>
{:else}
  <p class="latest">{#if items[0].installed}<span class="good"><Icon name="done" size={30} /></span>{t('updates.onLatest', { appName: instance.name })}{:else}{t('updates.docker')}{/if}</p>
  {#each items as u, n (n)}
    <section>
      <h3>
        {u.version}
        <small>— <span title={whenText(u.releaseDate)}>{shortDateText(u.releaseDate)}</span></small>
        {#if u.installed}<span class="badge ok">{t('updates.installed')}</span>{:else if u.installedOn}<span class="badge">{t('updates.previously')}</span>{/if}
      </h3>
      {#if !u.changes}<p>{t('updates.maintenance')}</p>{/if}
      {#each [[t('updates.new'), u.changes?.new], [t('updates.fixed'), u.changes?.fixed]] as [title, lines] (title)}
        {#if (lines as string[] | undefined)?.length}
          <h4>{title}</h4>
          <ul>{#each lines as string[] as l, i (i)}<li>{#each l.split(/(#\d{4,5}\b)/) as part, n (n)}{#if n % 2}<AppLink href="https://github.com/{instance.type}/{instance.type}/issues/{part.slice(1)}" text={part} />{:else}{part}{/if}{/each}</li>{/each}</ul>
        {/if}
      {/each}
    </section>
  {/each}
{/if}

<style>
  .latest {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 18px;
  }

  .good {
    color: var(--ok);
  }

  h3 small {
    margin: 0 8px 0 5px;
    font-size: 16px;
  }

  h4 {
    margin: 10px 0 5px;
    font-size: 16px;
    font-weight: 400;
  }

  ul {
    margin: 0;
    padding-left: 20px;
  }

  section {
    margin-bottom: var(--s4);
    overflow-wrap: anywhere;
  }
</style>
