<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import { appIcons, shortLabels } from '../lib/apps.ts';
  import { health } from '../lib/health.svelte.ts';
  import { breathes, stateOf, tipOf } from '../lib/health.ts';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route, instances }: { route: Route; instances: Instance[] | null } = $props();
  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let shorts = $derived.by(() => {
    const labels = shortLabels(list);
    return new Map(list.map((i, n) => [i.id, labels[n]]));
  });
  let current = $derived(route.page === 'app' ? route.id : '');
</script>

<nav aria-label={t('nav.apps')}>
  <a href={hrefFor({ page: 'overview' })} aria-current={current ? undefined : 'page'}>
    <span class="icon"><Icon name="home" size={20} /></span>
    <span class="label">{t('title.overview')}</span>
  </a>
  {#each list as i (i.id)}
    <a href={hrefFor({ page: 'app', id: i.id })} aria-current={i.id === current ? 'page' : undefined} aria-label={tipOf(i.name || i.id, health[i.id])} style="--app: var(--app-{i.type})">
      <span class="icon"><Icon name={appIcons[i.type as keyof typeof appIcons] ?? 'server'} size={20} /><b class="dot {stateOf(health[i.id])}" class:breathe={breathes(stateOf(health[i.id]))}></b></span>
      <span class="label">{shorts.get(i.id)}</span>
    </a>
  {/each}
</nav>

<style>
  nav {
    display: none;
  }

  @media (max-width: 768px) {
    nav {
      display: flex;
      flex: none;
      gap: var(--s1);
      padding: var(--safe-top) var(--s2) 0;
      overflow-x: auto;
      border-bottom: 1px solid var(--line2);
      background: var(--glass-rail);
      backdrop-filter: var(--lg-filter);
      box-shadow: var(--lg-edge);
      scrollbar-width: none;
    }

    a {
      --app: var(--acc);
      display: flex;
      flex: none;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      min-width: 56px;
      min-height: 52px;
      padding: var(--s1) var(--s2);
      border-bottom: 3px solid transparent;
      color: var(--dim);
      font-size: var(--fs-s);
    }

    a[aria-current='page'] {
      border-bottom-color: var(--app);
      color: var(--txt);
    }

    .icon {
      position: relative;
      display: grid;
      place-items: center;
      width: 32px;
      height: 28px;
      color: var(--app);
    }

    .dot {
      position: absolute;
      top: 0;
      right: 0;
      width: 9px;
      height: 9px;
      border: 2px solid var(--bg);
      border-radius: 50%;
      background: var(--dim);
    }

    .dot.ok {
      background: var(--ok);
    }

    .dot.warn {
      background: var(--warn);
    }

    .dot.err {
      background: var(--err);
    }
  }
</style>
