<script lang="ts">
  import { advanced, setAdvanced } from '../lib/advanced.svelte.ts';
  import { t } from '../lib/i18n.ts';
</script>

<button type="button" class="btn small" aria-pressed={advanced.on} onclick={() => setAdvanced(!advanced.on)}>{advanced.on ? t('arr.hideAdvanced') : t('arr.showAdvanced')}</button>
