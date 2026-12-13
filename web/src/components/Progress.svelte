<script lang="ts">
  import { t } from '../lib/i18n.ts';
  let { value, label, shine = false }: { value: number; label?: string; shine?: boolean } = $props();
  let percent = $derived(Math.min(100, Math.max(0, value)));
</script>

<div class="track" role="progressbar" aria-label={label ?? t('common.progress')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
  <div class="fill" style:transform="scaleX({percent / 100})">
    {#if shine}<span class="shine"></span>{/if}
  </div>
</div>

<style>
  .track {
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--track);
  }

  .fill {
    position: relative;
    height: 100%;
    overflow: hidden;
    background: var(--stripe);
    transform-origin: left;
    transition: transform var(--dur) var(--ease);
    animation: grow var(--dur) var(--ease) backwards;
  }

  .shine {
    position: absolute;
    inset: 0;
    width: 60%;
    background: linear-gradient(90deg, transparent, var(--sheen-strong), transparent);
    animation: sweep var(--dur-shine) var(--ease-soft) infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .shine {
      display: none;
    }
  }

  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }

  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(170%);
    }
  }
</style>
