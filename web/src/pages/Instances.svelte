<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { t } from '../lib/i18n.ts';
  import { hrefFor } from '../lib/router.ts';

  let { instances, error }: { instances: Instance[] | null; error: string } = $props();
  let groups = $derived(groupByType(instances ?? []));
</script>

{#if error}
  <Notice>{t('settings.instancesFailed', { error })}</Notice>
{:else if !instances}
  <Skeleton rows={4} />
{:else if instances.length === 0}
  <p class="dim">{t('overview.noInstances')} <a href={hrefFor({ page: 'settings' })}>{t('title.settings')}</a>.</p>
{:else}
  <p><a class="logs" href={hrefFor({ page: 'logs' })}><Icon name="logs" /><span>{t('instances.logs')}</span></a></p>
  {#each groups as g (g.type)}
    <section>
      <h2>{g.label}</h2>
      <ul>
        {#each g.instances as i (i.id)}
          <li><a href={hrefFor({ page: 'app', id: i.id })}><Icon name="server" /><span>{i.name || i.id}</span></a></li>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

<style>
  section {
    max-width: 600px;
    margin-bottom: var(--s4);
  }

  h2 {
    margin: 0 0 var(--s2);
    color: var(--dim);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .logs {
    max-width: 600px;
  }

  a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    color: var(--txt);
  }

  a:hover {
    background: var(--panel2);
  }
</style>
