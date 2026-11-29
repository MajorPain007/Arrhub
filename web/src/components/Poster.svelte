<script lang="ts">
  import Icon from './Icon.svelte';

  let { src = '', title = '', width = '100%', ratio = '', lift = false }: { src?: string; title?: string; width?: string; ratio?: string; lift?: boolean } = $props();
  let failedSrc = $state('');
  let loadedSrc = $state('');
</script>

<div class="poster" class:lift style:width style:aspect-ratio={ratio || undefined} role="img" aria-label={title || 'No poster'}>
  <span class="placeholder"><Icon name="film" size={24} /></span>
  {#if src && failedSrc !== src}
    <img {src} alt="" loading="lazy" class:loaded={loadedSrc === src} onload={() => (loadedSrc = src)} onerror={() => (failedSrc = src)} />
  {/if}
</div>

<style>
  .poster {
    position: relative;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: linear-gradient(160deg, var(--poster-a), var(--poster-b));
  }

  .placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--dim);
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transform: scale(1.04);
    transition:
      opacity var(--dur) var(--ease),
      transform var(--dur) var(--ease);
  }

  img.loaded {
    opacity: 1;
    transform: scale(1);
  }

  .poster::after {
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 35%, rgba(255, 255, 255, 0.18) 50%, transparent 65%);
    content: '';
    opacity: 0;
    pointer-events: none;
    transform: translateX(-60%);
    transition:
      opacity var(--dur) var(--ease),
      transform var(--dur) var(--ease);
  }

  .poster.lift:hover::after {
    opacity: 1;
    transform: translateX(60%);
  }

  .poster.lift:hover img.loaded {
    transform: scale(1.07);
  }
</style>
