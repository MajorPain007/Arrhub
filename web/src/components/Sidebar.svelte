<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Icon from './Icon.svelte';
  import { appIcons } from '../lib/apps.ts';
  import { health, watchHealth } from '../lib/health.svelte.ts';
  import { breathes, stateOf, tipOf } from '../lib/health.ts';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { sidebarOf } from '../lib/menu.ts';
  import type { Route } from '../lib/router.ts';

  let { route, instances }: { route: Route; instances: Instance[] | null } = $props();
  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let side = $derived(sidebarOf(route, list.map((i) => ({ id: i.id, type: i.type, name: i.name || i.id }))));
  let types = $derived(new Map(list.map((i) => [i.id, i.type])));

  const storeKey = 'arrhub.side.shut';
  let shut = $state(read());

  function read(): boolean {
    try {
      return localStorage.getItem(storeKey) === '1';
    } catch {
      return false;
    }
  }

  function toggle() {
    shut = !shut;
    try {
      localStorage.setItem(storeKey, shut ? '1' : '0');
    } catch {
      return;
    }
  }

  $effect(() => watchHealth($state.snapshot(instances ?? [])));
</script>

{#snippet entry(e: { label: string; icon: ComponentProps<typeof Icon>['name']; href: string; active: boolean })}
  <a class="row" href={e.href} title={e.label} aria-current={e.active ? 'page' : undefined}>
    <span class="icon"><Icon name={e.icon} size={18} /></span>
    <span class="label">{e.label}</span>
  </a>
{/snippet}

<nav class="side" class:shut aria-label="Main">
  <div class="scroll">
    <p class="head">arrhub</p>
    {#each side.arrhub as e (e.href)}{@render entry(e)}{/each}
    <p class="head">Apps</p>
    {#each side.apps as a (a.id)}
      <div class="app" style="--app: var(--app-{a.type})">
        <a class="row" href={a.href} title={tipOf(a.name, health[a.id])} aria-current={a.active && !a.items.some((i) => i.active) ? 'page' : undefined} class:open={a.open}>
          <span class="icon tinted"><Icon name={appIcons[a.type as keyof typeof appIcons] ?? 'server'} size={18} /><b class="dot {stateOf(health[a.id])}" class:breathe={breathes(stateOf(health[a.id]))}></b></span>
          <span class="label">{a.name}</span>
        </a>
        {#if a.open && !shut}
          <div class="outline" aria-label="{a.name} menu">
            {#each a.items as m (m.label)}
              <a class="sub" href={m.href} aria-current={m.active && !m.children.length ? 'page' : undefined} class:on={m.active}>{m.label}</a>
              {#each m.children as c (c.label)}
                <a class="sub deep" href={c.href} aria-current={c.active ? 'page' : undefined}>{c.label}</a>
              {/each}
            {/each}
            {#if a.items.length === 0}<p class="hint">{types.get(a.id)} has no pages yet.</p>{/if}
          </div>
        {/if}
      </div>
    {/each}
  </div>
  <div class="foot">
    {#each side.bottom as e (e.href)}{@render entry(e)}{/each}
    <button class="row toggle" aria-expanded={!shut} aria-label={shut ? 'Expand sidebar' : 'Collapse sidebar'} title={shut ? 'Expand' : 'Collapse'} onclick={toggle}>
      <span class="icon"><Icon name="panel" size={18} /></span>
      <span class="label">{shut ? 'Expand' : 'Collapse'}</span>
    </button>
  </div>
</nav>

<style>
  .side {
    display: flex;
    flex: none;
    flex-direction: column;
    width: var(--side-open);
    height: 100%;
    padding: var(--s2);
    border-right: 1px solid var(--line2);
    background: var(--glass-side);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
    transition: width var(--dur-fast) var(--ease);
  }

  .side.shut {
    width: var(--side-shut);
  }

  .scroll {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .foot {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: var(--s2);
    border-top: 1px solid var(--line2);
  }

  .head {
    margin: var(--s3) var(--s3) var(--s1);
    color: var(--dim);
    font-size: var(--fs-s);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .shut .head {
    height: 1px;
    margin: var(--s2) var(--s3);
    overflow: hidden;
    background: var(--line2);
    font-size: 0;
  }

  .row {
    --app: var(--acc);
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: 32px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--txt);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease);
  }

  .row:hover {
    background: color-mix(in srgb, var(--txt) 8%, transparent);
    color: var(--txt);
  }

  .row[aria-current='page'] {
    background: color-mix(in srgb, var(--app) 30%, transparent);
    color: var(--txt);
  }

  .icon {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    color: var(--acc);
  }

  .icon.tinted {
    color: var(--app);
  }

  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shut .label {
    display: none;
  }

  .shut .row {
    justify-content: center;
    padding: 0;
  }

  .dot {
    position: absolute;
    top: -1px;
    right: -1px;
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

  .outline {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 2px 0 var(--s2) 22px;
    padding-left: var(--s2);
    border-left: 1px solid var(--line);
  }

  .sub {
    display: block;
    padding: 4px var(--s3);
    overflow: hidden;
    border-radius: var(--radius);
    color: var(--dim);
    font-size: var(--fs-m);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub.deep {
    margin-left: var(--s3);
  }

  .sub:hover {
    background: color-mix(in srgb, var(--txt) 8%, transparent);
    color: var(--txt);
  }

  .sub.on {
    color: var(--txt);
    font-weight: 600;
  }

  .sub[aria-current='page'] {
    background: color-mix(in srgb, var(--app) 30%, transparent);
    color: var(--txt);
  }

  .hint {
    margin: var(--s1) var(--s3);
    color: var(--dim);
    font-size: var(--fs-m);
  }

  @media (max-width: 768px) {
    .side {
      display: none;
    }
  }
</style>
