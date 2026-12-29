<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { ComponentProps } from 'svelte';
  import Guard from './Guard.svelte';
  import Icon from './Icon.svelte';
  import QueueCount from './QueueCount.svelte';
  import { appIcons } from '../lib/apps.ts';
  import { health, watchHealth } from '../lib/health.svelte.ts';
  import { breathes, healthLabel, healthTitle, stateOf, tipOf } from '../lib/health.ts';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { look } from '../lib/look.svelte.ts';
  import { sidebarOf } from '../lib/menu.ts';
  import type { Route } from '../lib/router.ts';

  let { route, instances }: { route: Route; instances: Instance[] | null } = $props();
  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let side = $derived(sidebarOf(route, list.map((i) => ({ id: i.id, type: i.type, name: i.name || i.id })), look.arr));
  let types = $derived(new Map(list.map((i) => [i.id, i.type])));

  const storeKey = 'arrhub.side.shut';
  let wanted = $state(read());
  let shut = $derived(wanted && !look.arr);
  let root: HTMLElement | undefined = $state();

  function read(): boolean {
    try {
      return localStorage.getItem(storeKey) === '1';
    } catch {
      return false;
    }
  }

  function toggle() {
    wanted = !wanted;
    try {
      localStorage.setItem(storeKey, wanted ? '1' : '0');
    } catch {
      return;
    }
  }

  $effect(() => watchHealth($state.snapshot(instances ?? [])));
</script>

{#snippet entry(e: { label: string; icon: ComponentProps<typeof Icon>['name']; href: string; active: boolean; queue?: string })}
  <a class="row" href={e.href} title={e.label} aria-current={e.active ? 'page' : undefined}>
    <span class="icon"><Icon name={e.icon} size={18} /></span>
    <span class="label">{e.label}</span>
    {#if e.queue !== undefined}<QueueCount id={e.queue} />{/if}
  </a>
{/snippet}

<svelte:window onclick={(e) => look.menu && !root?.contains(e.target as Node) && (look.menu = false)} onkeydown={(e) => e.key === 'Escape' && (look.menu = false)} />

<nav class="side float" class:shut class:drawn={look.menu} bind:this={root} aria-label={t('nav.main')}>
  <div class="scroll">
    <p class="head">arrhub</p>
    {#each side.arrhub as e (e.href)}{@render entry(e)}{/each}
    <p class="head">{t('nav.apps')}</p>
    {#each side.apps as a (a.id)}
      <Guard small>
      <div class="app" style="--app: var(--app-{a.type})">
        <a class="row" href={a.href} title={tipOf(a.name, health[a.id])} aria-current={a.active && !a.items.some((i) => i.active) ? 'page' : undefined} class:open={a.open}>
          <span class="icon tinted"><Icon name={appIcons[a.type as keyof typeof appIcons] ?? 'server'} size={18} /></span>
          <span class="label">{a.name}</span>
          <b class="dot {stateOf(health[a.id])}" class:breathe={breathes(stateOf(health[a.id]))}></b>
        </a>
        {#if a.open && !shut}
          <div class="outline" aria-label={t('nav.appMenu', { name: a.name })}>
            {#each a.items as m (m.label)}
              {@const ill = look.arr && m.area === 'system' ? health[a.id] : undefined}
              <a class="sub" href={m.href} aria-current={m.active && !m.children.some((c) => c.active) ? 'page' : undefined} class:on={m.active}>{#if look.arr}<Icon name={m.icon} size={16} />{/if}{m.label}{#if m.queue !== undefined}<QueueCount id={m.queue} />{/if}{#if ill && healthLabel(ill)}<b class="ill" class:err={ill.errors > 0} title={healthTitle(ill)}>{healthLabel(ill)}</b>{/if}</a>
              {#each m.children as c (c.label)}
                <a class="sub deep" href={c.href} aria-current={c.active ? 'page' : undefined}>{c.label}{#if c.queue !== undefined}<QueueCount id={c.queue} />{/if}</a>
              {/each}
            {/each}
            {#if a.items.length === 0}<p class="hint">{t('nav.noPages', { name: types.get(a.id) ?? '' })}</p>{/if}
          </div>
        {/if}
      </div>
      </Guard>
    {/each}
  </div>
  <div class="foot">
    {#each side.bottom as e (e.href)}{@render entry(e)}{/each}
    <button class="row toggle" aria-expanded={!shut} aria-label={shut ? t('nav.expandSidebar') : t('nav.collapseSidebar')} title={shut ? t('nav.expand') : t('nav.collapse')} onclick={toggle}>
      <span class="icon"><Icon name="panel" size={18} /></span>
      <span class="label">{shut ? t('nav.expand') : t('nav.collapse')}</span>
    </button>
  </div>
</nav>

<style>
  .side {
    position: sticky;
    top: var(--float-gap);
    align-self: flex-start;
    display: flex;
    flex: none;
    flex-direction: column;
    width: var(--side-open);
    height: calc(100dvh - var(--float-gap) * 2);
    margin: var(--float-gap) 0 var(--float-gap) var(--float-gap);
    padding: var(--s2);
    --float-bg: var(--glass-side);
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
  }

  .shut .head {
    height: 1px;
    margin: var(--s2) var(--s3);
    overflow: hidden;
    background: var(--line2);
    font-size: 0;
  }

  .row {
    position: relative;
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
    background: var(--acc);
    color: var(--on-acc);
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
    color: var(--app, var(--acc));
  }

  .row[aria-current='page'] .icon {
    color: var(--on-acc);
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
    flex: none;
    width: 9px;
    height: 9px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--dim);
  }

  .row[aria-current='page'] :global(.qc) {
    background: var(--on-acc);
    color: var(--acc);
  }

  .shut :global(.qc) {
    position: absolute;
    top: 2px;
    right: 6px;
  }

  .shut .dot {
    position: absolute;
    top: 4px;
    right: 10px;
    border: 2px solid var(--bg);
  }

  .outline {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 2px 0 var(--s2);
  }

  .sub {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: 4px var(--s3);
    padding-left: 40px;
    overflow: hidden;
    border-radius: var(--radius);
    color: var(--dim);
    font-size: var(--fs-m);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub :global(.qc) {
    margin-right: var(--s1);
  }

  .sub.deep {
    padding-left: 56px;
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
    background: color-mix(in srgb, var(--acc) 28%, transparent);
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
