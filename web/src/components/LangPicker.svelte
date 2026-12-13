<script lang="ts">
  import { LANGS } from '../lib/i18n.ts';
  import { lang, setLang, t } from '../lib/lang.svelte.ts';
</script>

<fieldset class="optionrow">
  <legend class="dim">{t('lang.legend')}</legend>
  {#each LANGS as l (l)}
    <button class="btn" class:primary={lang() === l} aria-pressed={lang() === l} lang={l} onclick={() => setLang(l)}>{t(`lang.${l}`)}</button>
  {/each}
</fieldset>
