<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Segment from './Segment.svelte';
  import { dock } from '../lib/dock.svelte.ts';
  import type { SideLink } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
  import { look } from '../lib/look.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { barMode, fitCount, roomFor, type Tool } from '../lib/toolbar.ts';

  let { label, segments = [], actions = [], phone = false, menuOnly = false, children }: { label: string; segments?: SideLink[]; actions?: Tool[]; phone?: boolean; menuOnly?: boolean; children?: Snippet } = $props();

  function place(node: HTMLElement, into: HTMLElement | null) {
    into?.append(node);
    return { update: (next: HTMLElement | null) => next?.append(node), destroy: () => node.remove() };
  }

  let docked = $derived(look.arr || !narrow.on);
  let tabs = $derived(look.arr && parseHash(location.hash).page === 'app' ? [] : segments);
  let bar: HTMLElement | undefined = $state();
  let seg: HTMLElement | undefined = $state();
  let trail: HTMLElement | undefined = $state();
  let fit = $state(Number.MAX_SAFE_INTEGER);
  let cut = $derived(menuOnly && narrow.on ? 0 : fit);
  const groupOf = (a: Tool) => (look.arr ? a.part : undefined) ?? a.group ?? 0;
  let ends = $derived(look.arr ? actions.filter((a) => a.end) : []);
  let main = $derived(look.arr ? actions.filter((a) => !a.end).sort((a, b) => groupOf(a) - groupOf(b)) : actions);
  let shown = $derived(main.slice(0, cut));
  let rest = $derived(main.slice(cut));

  let mode = $derived(barMode(dock.barWidth, dock.seg, dock.rest));
  let collapsed = $derived(!narrow.on && !look.arr && mode.segments === 'menu');
  let frame = 0;

  function measure() {
    if (!bar || !trail) return;
    const cs = getComputedStyle(bar);
    const tap = parseFloat(cs.getPropertyValue('--tap')) || 34;
    const gap = parseFloat(cs.columnGap) || 8;
    const natural = seg?.querySelector('nav')?.offsetWidth ?? 0;
    const room = roomFor(bar.clientWidth, parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), seg?.offsetWidth ?? 0, trail.offsetWidth, gap);
    fit = fitCount(
      main.map(() => tap),
      room,
      gap,
      tap,
    );
    if (!narrow.on && !look.arr) {
      dock.seg = natural;
      dock.rest = trail.offsetWidth + (main.length ? tap + gap : 0);
    }
  }

  $effect(() => {
    if (narrow.on || look.arr) return;
    return () => {
      dock.seg = 0;
      dock.rest = 0;
    };
  });

  $effect(() => {
    void actions.length;
    void segments.length;
    measure();
    if (!bar) return;
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    watch.observe(bar);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  });
</script>

{#snippet tool(a: Tool, sep: boolean)}
  <button class="btn tool ghost" class:on={a.pressed} class:sep class:danger={a.danger} title={a.label} aria-label={a.label} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} />{#if look.arr}<span class="caption">{a.label}</span>{/if}</button>
{/snippet}

{#key docked}
<div class="toolbar {docked ? '' : 'float'}" class:docked class:quiet={!phone && actions.length === 0 && !children} role="toolbar" aria-label={label} bind:this={bar} use:place={docked ? dock.slot : null}>
  <div class="lead">
    <span class="segments" class:phone bind:this={seg}><Segment segments={tabs} {collapsed} label={t('nav.sections', { name: label })} /></span>
    {#each shown as a, i (a.label)}
      {@render tool(a, i > 0 && groupOf(a) !== groupOf(shown[i - 1]))}
    {/each}
    {#if rest.length}
      <Menu label={t('common.more')} icon="more" align="left" iconly>
        {#each rest as a (a.label)}
          <button class="btn" class:primary={a.pressed} class:danger={a.danger} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} />{a.label}</button>
        {/each}
      </Menu>
    {/if}
  </div>
  <div class="trail" bind:this={trail}>{#each ends as a (a.label)}{@render tool(a, false)}{/each}{@render children?.()}</div>
</div>
{/key}

<style>
  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin: calc(var(--s4) * -1) calc((var(--s4) + var(--safe-right)) * -1) var(--s3) calc((var(--s4) + var(--safe-left)) * -1);
    padding: var(--s2) var(--s3);
  }

  .toolbar.docked {
    flex: 1 1 0;
    min-width: 0;
    margin: 0;
    padding: 0;
  }

  .lead,
  .trail {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--s2);
  }

  .tool {
    width: var(--tap);
    min-width: var(--tap);
    padding: 0;
  }

  .tool.sep {
    margin-left: var(--s3);
  }

  .tool.on {
    background: color-mix(in srgb, var(--acc) 30%, transparent);
    color: var(--txt);
  }

  @media (max-width: 768px) {
    .toolbar {
      position: sticky;
      top: var(--top);
      z-index: 6;
      height: calc(var(--tap) + var(--s2));
      margin-top: var(--float-gap);
    }

    .toolbar.quiet {
      display: none;
    }

    .segments:not(.phone) {
      display: none;
    }
  }
</style>
