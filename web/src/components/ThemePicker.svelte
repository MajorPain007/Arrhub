<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { look, pickLook } from '../lib/look.svelte.ts';
  import { LOOKS } from '../lib/look.ts';
  import { saveTheme, showTheme, themeOf, THEMES, type Theme } from '../lib/theme.ts';

  let theme = $state<Theme>(themeOf(localStorage));

  function pick(next: Theme) {
    theme = next;
    saveTheme(localStorage, next);
    showTheme(next);
  }
</script>

<fieldset class="optionrow">
  <legend class="dim">{t('look.legend')}</legend>
  {#each LOOKS as l (l)}
    <button class="btn" class:primary={look.name === l} aria-pressed={look.name === l} onclick={() => pickLook(l)}>{t(`look.${l}`)}</button>
  {/each}
</fieldset>
<fieldset class="optionrow">
  <legend class="dim">{t('theme.legend')}</legend>
  {#each THEMES as th (th)}
    <button class="btn" class:primary={theme === th} aria-pressed={theme === th} onclick={() => pick(th)}>{t(`theme.${th}`)}</button>
  {/each}
</fieldset>
