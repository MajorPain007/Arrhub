<script lang="ts">
  import type { Snippet } from 'svelte';

  let { src = '', narrow = '', height = '96px', children }: { src?: string; narrow?: string; height?: string; children?: Snippet } = $props();
  let failedSrc = $state('');
  let loadedSrc = $state('');
</script>

<div class="backdrop" style:height>
  {#if src && failedSrc !== src}
    <picture>
      {#if narrow}<source media="(max-width: 768px)" srcset={narrow} />{/if}
      <img {src} alt="" class:loaded={loadedSrc === src} onload={() => (loadedSrc = src)} onerror={() => (failedSrc = src)} />
    </picture>
  {/if}
  <div class="content">{@render children?.()}</div>
</div>

<style>
  .backdrop {
    position: relative;
    display: flex;
    align-items: flex-end;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: linear-gradient(120deg, var(--hero-a), var(--hero-b));
  }

  .backdrop::after {
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, transparent, var(--shade-strong) 25%);
    content: '';
    pointer-events: none;
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity var(--dur) var(--ease);
  }

  img.loaded {
    opacity: 1;
    animation: drift var(--dur-kenburns) linear forwards;
  }

  @keyframes drift {
    to {
      transform: scale(1.08);
    }
  }

  .content {
    position: relative;
    z-index: 1;
    width: 100%;
    padding: var(--s3) var(--s4);
    color: var(--hero-txt);
  }
</style>
