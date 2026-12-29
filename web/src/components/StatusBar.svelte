<script lang="ts">
  import type { StatusKind } from '../lib/status.ts';

  let { kind, pct, label }: { kind: StatusKind; pct: number; label: string } = $props();
</script>

<div class="track {kind}" role="img" aria-label={label} title={label}>
  <span class="fill {kind}" style:width="{kind === 'unmonitored' && pct === 0 ? 100 : pct}%"></span>
</div>

<style>
  .track {
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--track);
  }

  .track.missing {
    background: color-mix(in srgb, var(--fill-err) 35%, var(--track));
  }

  .track.running {
    background: color-mix(in srgb, var(--fill-acc) 35%, var(--track));
  }

  .fill {
    display: block;
    height: 100%;
    border-radius: 2px;
  }

  .track.downloading {
    background: color-mix(in srgb, var(--fill-dl) 35%, var(--track));
  }

  .downloading {
    background: var(--fill-dl);
  }

  .complete {
    background: var(--fill-ok);
  }

  .running {
    background: var(--fill-acc);
  }

  .missing {
    background: var(--fill-err);
  }

  .unmonitored {
    background: var(--fill-warn);
  }
</style>
