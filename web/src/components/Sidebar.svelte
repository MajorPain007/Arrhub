<script lang="ts">
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route, instances, error, open }: { route: Route; instances: Instance[] | null; error: string; open: boolean } = $props();
  let current = $derived(hrefFor(route));
  let groups = $derived(groupByType(instances ?? []));
</script>

{#snippet link(target: Route, label: string)}
  {@const href = hrefFor(target)}
  <a {href} class:active={href === current} aria-current={href === current ? 'page' : undefined}>{label}</a>
{/snippet}

<nav id="sidebar" class:open aria-label="Main">
  <div class="brand">arr<span>hub</span></div>
  <div class="section">
    {@render link({ page: 'activity' }, 'Activity')}
    {@render link({ page: 'calendar' }, 'Calendar')}
  </div>
  {#each groups as g (g.type)}
    <div class="section">
      <h3>{g.label}</h3>
      {#each g.instances as i (i.id)}
        {@render link({ page: 'instance', id: i.id }, i.name || i.id)}
      {/each}
    </div>
  {/each}
  {#if error}
    <p class="hint err">Instances could not be loaded: {error}</p>
  {:else if instances?.length === 0}
    <p class="hint">No instances yet. Add them under <a href={hrefFor({ page: 'settings' })}>Settings</a>.</p>
  {/if}
  <div class="section bottom">
    {@render link({ page: 'settings' }, 'Settings')}
    {@render link({ page: 'diagnostics' }, 'Diagnostics')}
    {@render link({ page: 'api' }, 'API')}
  </div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    width: var(--side-width);
    height: 100%;
    padding: 12px 10px;
    overflow-y: auto;
    border-right: 1px solid var(--line2);
    background: var(--side);
  }

  .brand {
    padding: 2px 10px 12px;
    font-size: 20px;
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-bottom: 14px;
  }

  .bottom {
    margin-top: auto;
    margin-bottom: 0;
    padding-top: 10px;
    border-top: 1px solid var(--line2);
  }

  h3 {
    padding: 0 10px 4px;
    color: var(--dim);
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  a {
    padding: 6px 10px;
    border-left: 3px solid transparent;
    border-radius: 0 var(--radius) var(--radius) 0;
    color: var(--txt);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a:hover {
    background: var(--panel2);
    color: var(--txt);
  }

  a.active {
    border-left-color: var(--acc);
    background: var(--hover);
    color: var(--acc);
  }

  .hint {
    margin: 0 10px 14px;
    color: var(--dim);
    font-size: 13px;
  }

  .hint a {
    display: inline;
    padding: 0;
    border: 0;
    color: var(--acc);
  }

  .err {
    color: var(--err);
  }

  @media (max-width: 768px) {
    nav {
      position: fixed;
      top: 0;
      bottom: 0;
      left: 0;
      z-index: 20;
      visibility: hidden;
      transform: translateX(-100%);
      transition:
        transform 0.2s ease,
        visibility 0.2s;
    }

    nav.open {
      visibility: visible;
      transform: none;
      box-shadow: 0 0 40px var(--shade-strong);
    }
  }
</style>
