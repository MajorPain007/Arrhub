<script lang="ts">
  import { appLanguages } from '../lib/applang.ts';
  import { lang, t, type Lang } from '../lib/i18n.ts';
  import { endonym } from '../lib/langname.ts';

  let { disabled = false, onpick }: { disabled?: boolean; onpick: (next: Lang) => void } = $props();
</script>

<label class="field">
  <span>{t('lang.legend')}</span>
  <select class="input" value={lang()} {disabled} onchange={(e) => onpick(e.currentTarget.value as Lang)}>
    {#each appLanguages as l (l)}<option value={l} lang={l}>{endonym(l)}</option>{/each}
  </select>
  <small class="dim">{t('lang.help')}</small>
</label>
