<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Icon from './Icon.svelte';
  import { health } from '../lib/health.svelte.ts';
  import { breathes, stateOf } from '../lib/health.ts';
  import { groupByType, typeLabels, type Instance } from '../lib/instances.ts';
  import { appMenu, isActive, place, routeOf } from '../lib/menu.ts';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route, instances, error }: { route: Route; instances: Instance[] | null; error: string } = $props();
  let app = $derived.by(() => {
    const r = route;
    return r.page === 'app' ? instances?.find((i) => i.id === r.id) : undefined;
  });
  let menu = $derived(app ? appMenu(app.type) : []);
  let at = $derived(app ? place(app.type, route) : { sub: '' });
  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let section = $derived(route.page === 'app' ? '' : route.page);
</script>

{#snippet link(href: string, label: string, active: boolean, icon?: ComponentProps<typeof Icon>['name'])}
  <a {href} class:active aria-current={active ? 'page' : undefined}>{#if icon}<Icon name={icon} />{/if}<span>{label}</span></a>
{/snippet}

{#if app}
  <nav class="menu" aria-label="{app.name || app.id} menu" style="--app: var(--app-{app.type})">
    <a class="back" href={hrefFor({ page: 'overview' })}><span aria-hidden="true">←</span> Overview</a>
    <div class="title"><span>{app.name || app.id}</span>{#if app.name !== typeLabels[app.type]}<small>{typeLabels[app.type] ?? app.type}</small>{/if}</div>
    {#each menu as m (m.label)}
      {@const open = isActive(m, at, true)}
      <div class="group">
        {@render link(hrefFor(routeOf(app.id, m)), m.label, !m.children && open)}
        {#if m.children && open}
          <div class="sub">
            {#each m.children as c (c.label)}
              {@render link(hrefFor(routeOf(app.id, c)), c.label, isActive(c, at))}
            {/each}
          </div>
        {/if}
      </div>
    {/each}
    {#if menu.length === 0}
      <p class="hint">arrhub has no pages for {typeLabels[app.type] ?? app.type} yet.</p>
    {/if}
  </nav>
{:else}
  <nav class="menu" aria-label="Main">
    <div class="brand">arr<span>hub</span></div>
    <div class="group">
      {@render link(hrefFor({ page: 'overview' }), 'Dashboard', section === 'overview', 'home')}
      {@render link(hrefFor({ page: 'activity' }), 'Activity', section === 'activity', 'activity')}
      {@render link(hrefFor({ page: 'calendar' }), 'Calendar', section === 'calendar', 'calendar')}
      {@render link(hrefFor({ page: 'logs' }), 'Logs', section === 'logs', 'logs')}
    </div>
    <h3>Apps</h3>
    <div class="group">
      {#each list as i (i.id)}
        <a href={hrefFor({ page: 'app', id: i.id })}><b class="dot {stateOf(health[i.id])}" class:breathe={breathes(stateOf(health[i.id]))}></b><span>{i.name || i.id}</span></a>
      {/each}
    </div>
    {#if error}
      <p class="hint err">Instances could not be loaded: {error}</p>
    {:else if instances?.length === 0}
      <p class="hint">No instances yet. Add them under <a href={hrefFor({ page: 'settings' })}>Settings</a>.</p>
    {/if}
    <div class="group bottom">
      {@render link(hrefFor({ page: 'settings' }), 'Settings', section === 'settings', 'settings')}
      {@render link(hrefFor({ page: 'diagnostics' }), 'Diagnostics', section === 'diagnostics', 'diagnostics')}
      {@render link(hrefFor({ page: 'api' }), 'API', section === 'api', 'api')}
    </div>
  </nav>
{/if}

<style>
  .menu {
    --app: var(--acc);
    display: flex;
    flex: none;
    flex-direction: column;
    width: var(--side-width);
    height: 100%;
    padding: var(--s3) var(--s2);
    overflow-y: auto;
    border-right: 1px solid var(--line2);
    background: var(--side);
  }

  .brand {
    padding: var(--s1) var(--s3) var(--s3);
    font-size: var(--fs-xxl);
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  .back {
    padding: var(--s1) var(--s3);
    color: var(--dim);
    font-size: var(--fs-m);
  }

  .back:hover {
    color: var(--txt);
  }

  .title {
    display: flex;
    flex-direction: column;
    padding: var(--s2) var(--s3) var(--s3);
    border-left: 3px solid var(--app);
    margin: var(--s1) 0 var(--s3);
  }

  .title span {
    overflow: hidden;
    font-size: var(--fs-xl);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title small {
    color: var(--dim);
    font-size: var(--fs-s);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-bottom: var(--s2);
  }

  .sub {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 1px 0 var(--s2) var(--s4);
  }

  .sub a {
    min-height: var(--tap-small);
    font-size: var(--fs-m);
  }

  .bottom {
    margin-top: auto;
    margin-bottom: 0;
    padding-top: var(--s3);
    border-top: 1px solid var(--line2);
  }

  h3 {
    margin: var(--s3) 0 0;
    padding: 0 var(--s3) var(--s1);
    color: var(--dim);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .group a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-left: 3px solid transparent;
    border-radius: 0 var(--radius) var(--radius) 0;
    color: var(--txt);
    overflow: hidden;
    transition:
      background var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease);
  }

  .group a span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group a:hover {
    background: var(--panel2);
  }

  .group a.active {
    border-left-color: var(--app);
    background: var(--hover);
    color: var(--app);
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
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

  .hint {
    margin: var(--s2) var(--s3) var(--s4);
    color: var(--dim);
    font-size: var(--fs-m);
  }

  .err {
    color: var(--err);
  }

  @media (max-width: 768px) {
    .menu {
      display: none;
    }
  }
</style>
