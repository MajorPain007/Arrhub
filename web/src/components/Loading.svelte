<script lang="ts">
  import { t } from '../lib/i18n.ts';
  let { label, ripple = false }: { label?: string; ripple?: boolean } = $props();
  let text = $derived(label ?? t('common.loading'));
</script>

{#if ripple}
  <div class="ripple" role="status" aria-label={text}><span class="ring spinner"></span><span class="ring spinner"></span><span class="ring spinner"></span></div>
{:else}
  <div class="loading" role="status"><span class="turn spinner"></span>{text}</div>
{/if}

<style>
  .loading {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 0;
    color: var(--dim);
  }

  .turn {
    width: 16px;
    height: 16px;
    border: 2px solid var(--line);
    border-top-color: var(--acc);
    border-radius: 50%;
  }

  .turn.spinner {
    animation: spin var(--dur-spin) linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .ripple {
    display: grid;
    place-items: center;
    padding: 50px 0;
  }

  .ring {
    grid-area: 1 / 1;
    width: 50px;
    height: 50px;
    border: 2px solid var(--txt);
    border-radius: 50%;
  }

  .ring.spinner {
    animation: spread calc(var(--dur-spin) * 2) var(--ease-soft) infinite backwards;
  }

  .ring:nth-child(2) {
    animation-delay: calc(var(--dur-spin) * 0.4);
  }

  .ring:nth-child(3) {
    animation-delay: calc(var(--dur-spin) * 0.8);
  }

  @keyframes spread {
    from {
      opacity: 1;
      transform: scale(0.1);
    }

    to {
      opacity: 0;
      transform: scale(1);
    }
  }
</style>
