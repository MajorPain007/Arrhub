<script lang="ts">
  import { applyTheme, saveTheme, themeOf, THEMES, type Theme } from '../lib/theme.ts';

  let theme = $state<Theme>(themeOf(localStorage));
  const names: Record<Theme, string> = { dark: 'Dark', light: 'Light', system: 'System' };

  function pick(next: Theme) {
    theme = next;
    saveTheme(localStorage, next);
    applyTheme(document.documentElement, next, window.matchMedia('(prefers-color-scheme: light)').matches);
  }
</script>

<fieldset class="optionrow">
  <legend class="dim">Theme</legend>
  {#each THEMES as t (t)}
    <button class="btn" class:primary={theme === t} aria-pressed={theme === t} onclick={() => pick(t)}>{names[t]}</button>
  {/each}
</fieldset>
