<script lang="ts">
  import { untrack } from 'svelte';
  import { drop, mark, settle, want, type Layer } from '../lib/layers.ts';

  let { src = '', tint = '' }: { src?: string; tint?: string } = $props();
  const mixed = ['sonarr', 'radarr', 'sabnzbd', 'prowlarr'];
  let spots = $derived(tint ? [tint, tint, tint, tint] : mixed);
  let hidden = $state(false);
  let layers = $state<Layer[]>([]);

  $effect(() => {
    const wanted = src;
    layers = settle(want(untrack(() => layers), wanted), wanted);
  });

  $effect(() => {
    const sync = () => (hidden = document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  });

  function shown(s: string) {
    layers = settle(mark(layers, s), src);
  }

  function failed(s: string) {
    layers = settle(drop(layers, s), src);
  }
</script>

<div class="ambient" class:tinted={!!tint} aria-hidden="true">
  <div class="wash aurora" style:animation-play-state={hidden ? 'paused' : 'running'} style:--w1="var(--app-{spots[0]})" style:--w2="var(--app-{spots[1]})" style:--w3="var(--app-{spots[2]})" style:--w4="var(--app-{spots[3]})"></div>
  <div class="fan">
    {#each layers as l (l.src)}
      <img src={l.src} alt="" class:on={l.on} onload={() => shown(l.src)} onerror={() => failed(l.src)} />
    {/each}
  </div>
  <div class="shade"></div>
</div>

<style>
  .ambient {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    background: var(--bg);
    pointer-events: none;
  }

  .wash {
    position: absolute;
    inset: -12%;
    background:
      radial-gradient(60% 50% at 12% 8%, color-mix(in srgb, var(--w1) 70%, transparent), transparent),
      radial-gradient(55% 45% at 92% 14%, color-mix(in srgb, var(--w2) 62%, transparent), transparent),
      radial-gradient(60% 50% at 80% 96%, color-mix(in srgb, var(--w3) 58%, transparent), transparent),
      radial-gradient(50% 45% at 8% 90%, color-mix(in srgb, var(--w4) 56%, transparent), transparent);
    will-change: transform;
  }

  .tinted .wash {
    opacity: 0.9;
  }

  .aurora {
    animation: aurora var(--dur-aurora) var(--ease-soft) infinite alternate;
  }

  @keyframes aurora {
    from {
      transform: translate3d(-3%, -2%, 0) scale(1);
    }

    to {
      transform: translate3d(3%, 2%, 0) scale(1.08);
    }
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
