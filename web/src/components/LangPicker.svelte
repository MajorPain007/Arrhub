<script lang="ts">
  import { LANGS, lang, t } from '../lib/i18n.ts';
  import { setLang } from '../lib/locale.ts';
</script>

<fieldset class="optionrow">
  <legend class="dim">{t('lang.legend')}</legend>
  {#each LANGS as l (l)}
    <button class="btn" class:primary={lang() === l} aria-pressed={lang() === l} lang={l} onclick={() => setLang(l)}>{t(`lang.${l}`)}</button>
  {/each}
</fieldset>
