<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Segment from './Segment.svelte';
  import { dock } from '../lib/dock.svelte.ts';
  import type { SideLink } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
  import { fitCount, roomFor, type Tool } from '../lib/toolbar.ts';

  let { label, segments = [], actions = [], phone = false, lead, children }: { label: string; segments?: SideLink[]; actions?: Tool[]; phone?: boolean; lead?: Snippet; children?: Snippet } = $props();

  function place(node: HTMLElement, into: HTMLElement | null) {
    into?.append(node);
    return { update: (next: HTMLElement | null) => next?.append(node), destroy: () => node.remove() };
  }

  let tabs = $derived(parseHash(location.hash).page === 'app' ? [] : segments);
  let bar: HTMLElement | undefined = $state();
  let seg: HTMLElement | undefined = $state();
  let head: HTMLElement | undefined = $state();
  let trail: HTMLElement | undefined = $state();
  let fit = $state(Number.MAX_SAFE_INTEGER);
  const groupOf = (a: Tool) => a.part ?? a.group ?? 0;
  let ends = $derived(actions.filter((a) => a.end));
  let main = $derived(actions.filter((a) => !a.end).sort((a, b) => groupOf(a) - groupOf(b)));
  let shown = $derived(main.slice(0, fit));
  let rest = $derived(main.slice(fit));

  let frame = 0;
  const widths: Record<string, number> = {};

  function measure() {
    if (!bar || !trail) return;
    const cs = getComputedStyle(bar);
    const tap = parseFloat(cs.getPropertyValue('--tap')) || 34;
    const gap = parseFloat(cs.columnGap) || 0;
    const sep = parseFloat(cs.getPropertyValue('--sep')) || 0;
    const room = roomFor(bar.clientWidth, parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), (seg?.offsetWidth ?? 0) + (head?.offsetWidth ?? 0), trail.offsetWidth, gap);
    for (const b of bar.querySelectorAll<HTMLElement>('.lead > .tool')) widths[b.title] = b.offsetWidth;
    fit = fitCount(
      main.map((a, i) => (widths[a.label] ?? tap) + (i > 0 && groupOf(a) !== groupOf(main[i - 1]) ? sep : 0)),
      room,
      gap,
      tap,
    );
  }

  $effect(() => {
    void actions.map((a) => a.label).join();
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
  <button class="btn tool ghost" class:on={a.pressed} class:sep class:danger={a.danger} title={a.label} aria-label={a.label} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} />{#if a.mark !== undefined}<span class="mark" class:on={a.mark}><Icon name={a.mark ? 'check' : 'close'} size={10} /></span>{/if}<span class="caption">{a.label}</span></button>
{/snippet}

<div class="toolbar" class:quiet={!phone && actions.length === 0 && !children} role="toolbar" aria-label={label} bind:this={bar} use:place={dock.slot}>
  <div class="lead">
    {#if lead}<span class="pages" bind:this={head}>{@render lead()}</span>{/if}
    <span class="segments" class:phone bind:this={seg}><Segment segments={tabs} label={t('nav.sections', { name: label })} /></span>
    {#each shown as a, i}
      {@render tool(a, i > 0 && groupOf(a) !== groupOf(shown[i - 1]))}
    {/each}
    {#if rest.length}
      <Menu label={t('common.more')} icon="more" align="left" iconly>
        {#each rest as a}
          <button class="btn" class:primary={a.pressed} class:danger={a.danger} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} />{a.label}</button>
        {/each}
      </Menu>
    {/if}
  </div>
  <div class="trail" class:split={ends.length > 0 && !!children} bind:this={trail}>{#each ends as a}{@render tool(a, false)}{/each}{@render children?.()}</div>
</div>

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
    margin-left: var(--sep);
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
