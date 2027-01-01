<script lang="ts">
  import { lang, langNames, t, type Lang } from '../lib/i18n.ts';

  let { disabled = false, onpick }: { disabled?: boolean; onpick: (next: Lang) => void } = $props();
</script>

<fieldset class="optionrow">
  <legend>{t('lang.legend')}</legend>
  {#each Object.entries(langNames) as [value, name] (value)}
    <button type="button" class="btn" class:primary={lang() === value} aria-pressed={lang() === value} lang={value} {disabled} onclick={() => onpick(value as Lang)}>{name}</button>
  {/each}
</fieldset>
