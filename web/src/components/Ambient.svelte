<script lang="ts">
  let { src = '', tint = '' }: { src?: string; tint?: string } = $props();
  const mixed = ['sonarr', 'radarr', 'sabnzbd', 'prowlarr'];
  let spots = $derived(tint ? [tint, tint, tint, tint] : mixed);
  let hidden = $state(false);
  let layers = $state<{ src: string; on: boolean }[]>([]);

  $effect(() => {
    if (!src) {
      if (layers.some((l) => l.on)) layers = layers.map((l) => ({ ...l, on: false }));
      return;
    }
    if (layers.some((l) => l.src === src)) return;
    layers = [...layers.filter((l) => l.on).slice(-1), { src, on: false }];
  });

  $effect(() => {
    const sync = () => (hidden = document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  });

  function shown(s: string) {
    layers = layers.map((l) => ({ ...l, on: l.src === s })).slice(-2);
  }

  function failed(s: string) {
    layers = layers.filter((l) => l.src !== s);
  }
</script>

<div class="ambient" aria-hidden="true" data-tint={tint || null}>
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
    inset: -40px;
    filter: blur(40px);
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
