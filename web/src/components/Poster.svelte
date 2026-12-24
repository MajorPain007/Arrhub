<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.ts';

  let { src = '', srcset, sizes, title = '', width = '100%', ratio = '', lift = false, caption = false }: { src?: string; srcset?: string; sizes?: string; title?: string; width?: string; ratio?: string; lift?: boolean; caption?: boolean } = $props();
  let failedSrc = $state('');
  let loadedSrc = $state('');
</script>

<div class="poster" class:lift style:width style:aspect-ratio={ratio || undefined} role="img" aria-label={title || t('common.noPoster')}>
  <span class="placeholder"><Icon name="film" size={24} />{#if caption && title}<span class="caption">{title}</span>{/if}</span>
  {#if src && failedSrc !== src}
    <img {src} {srcset} {sizes} alt="" loading="lazy" class:loaded={loadedSrc === src} onload={() => (loadedSrc = src)} onerror={() => (failedSrc = src)} />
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
    flex-direction: column;
    gap: var(--s1);
    justify-content: center;
    padding: var(--s1);
    color: var(--dim);
    text-align: center;
  }

  .caption {
    display: -webkit-box;
    overflow: hidden;
    font-size: var(--fs-s);
    line-height: 1.2;
    overflow-wrap: anywhere;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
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
    background: linear-gradient(115deg, transparent 35%, var(--sheen) 50%, transparent 65%);
    content: '';
    opacity: 0;
    pointer-events: none;
    transform: translateX(-60%);
    transition:
      opacity var(--dur) var(--ease),
      transform var(--dur) var(--ease);
  }

  @media (hover: hover) {
    .poster.lift:hover::after {
      opacity: 1;
      transform: translateX(60%);
    }

    .poster.lift:hover img.loaded {
      transform: scale(1.07);
    }
  }
</style>
