<script lang="ts">
  import { untrack } from 'svelte';
  import { drop, mark, settle, want, type Layer } from '../lib/layers.ts';

  let { src = '', tint = '' }: { src?: string | null; tint?: string } = $props();
  let layers = $state<Layer[]>([]);

  let wanted = $state('');

  $effect(() => {
    if (src === null) return;
    wanted = src;
    layers = settle(want(untrack(() => layers), src), src);
  });

  function shown(s: string) {
    layers = settle(mark(layers, s), wanted);
  }

  function failed(s: string) {
    layers = settle(drop(layers, s), wanted);
  }
</script>

<div class="ambient" style:--tone={tint ? `var(--app-${tint})` : undefined} aria-hidden="true">
  <div class="fan">
    {#each layers as l (l.src)}
      <img src={l.src} alt="" class:on={l.on} onload={() => shown(l.src)} onerror={() => failed(l.src)} />
    {/each}
  </div>
  <div class="shade"></div>
</div>

<style>
  .ambient {
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    background: color-mix(in srgb, var(--tone, var(--bg)) 7%, var(--bg));
    pointer-events: none;
  }

  .fan {
    position: absolute;
    inset: -20px;
    filter: blur(var(--ambient-blur)) var(--ambient-lift);
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity var(--dur-ambient) var(--ease-soft);
  }

  img.on {
    opacity: 1;
  }

  .shade {
    position: absolute;
    inset: 0;
    background: var(--ambient-shade);
  }
</style>
