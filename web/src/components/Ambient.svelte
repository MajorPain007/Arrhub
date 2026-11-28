<script lang="ts">
  let { src = '' }: { src?: string } = $props();
  let layers = $state<{ src: string; on: boolean }[]>([]);

  $effect(() => {
    if (!src || layers.some((l) => l.src === src)) return;
    layers = [...layers.filter((l) => l.on).slice(-1), { src, on: false }];
  });

  function shown(s: string) {
    layers = layers.map((l) => ({ ...l, on: l.src === s })).slice(-2);
  }

  function failed(s: string) {
    layers = layers.filter((l) => l.src !== s);
  }
</script>

<div class="ambient" aria-hidden="true">
  <div class="wash"></div>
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
    inset: 0;
    background:
      radial-gradient(60% 50% at 12% 8%, color-mix(in srgb, var(--app-sonarr) 45%, transparent), transparent),
      radial-gradient(55% 45% at 92% 14%, color-mix(in srgb, var(--app-radarr) 40%, transparent), transparent),
      radial-gradient(60% 50% at 80% 96%, color-mix(in srgb, var(--app-sabnzbd) 38%, transparent), transparent),
      radial-gradient(50% 45% at 8% 90%, color-mix(in srgb, var(--app-prowlarr) 36%, transparent), transparent);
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
