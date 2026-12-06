<script lang="ts">
  import { advanced, setAdvanced } from '../lib/advanced.svelte.ts';
</script>

<button type="button" class="btn small" aria-pressed={advanced.on} onclick={() => setAdvanced(!advanced.on)}>{advanced.on ? 'Hide Advanced' : 'Show Advanced'}</button>
