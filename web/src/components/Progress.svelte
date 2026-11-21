<script lang="ts">
  let { value, label = 'Progress' }: { value: number; label?: string } = $props();
  let percent = $derived(Math.min(100, Math.max(0, value)));
</script>

<div class="track" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
  <div class="fill" style:width="{percent}%"></div>
</div>

<style>
  .track {
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--track);
  }

  .fill {
    height: 100%;
    background: var(--stripe);
    transform-origin: left;
    transition: width var(--dur) var(--ease);
    animation: grow var(--dur) var(--ease) backwards;
  }

  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }
</style>
