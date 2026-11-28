<script lang="ts">
  import { untrack } from 'svelte';
  import { durationOf, tweenAt } from '../lib/motion.ts';

  let { value, format = String, from }: { value: number; format?: (n: number) => string; from?: number } = $props();
  let shown = $state(untrack(() => from ?? value));

  $effect(() => {
    const target = value;
    const start = untrack(() => shown);
    const dur = durationOf('--dur-count');
    if (dur <= 0 || start === target) {
      shown = target;
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      shown = tweenAt(start, target, now - t0, dur);
      if (now - t0 < dur) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
</script>

<span class="count">{format(Math.round(shown))}</span>

<style>
  .count {
    font-variant-numeric: tabular-nums;
  }
</style>
