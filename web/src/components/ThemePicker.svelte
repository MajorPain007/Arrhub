<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { saveTheme, showTheme, themeOf, THEMES, type Theme } from '../lib/theme.ts';

  let theme = $state<Theme>(themeOf(localStorage));

  function pick(next: Theme) {
    theme = next;
    saveTheme(localStorage, next);
    showTheme(next);
  }
</script>

<fieldset class="optionrow">
  <legend>{t('theme.legend')}</legend>
  {#each THEMES as th (th)}
    <button type="button" class="btn" class:primary={theme === th} aria-pressed={theme === th} onclick={() => pick(th)}>{t(`theme.${th}`)}</button>
  {/each}
</fieldset>
