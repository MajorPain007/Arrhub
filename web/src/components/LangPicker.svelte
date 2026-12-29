<script lang="ts">
  import { appLanguages } from '../lib/applang.ts';
  import { lang, t, type Lang } from '../lib/i18n.ts';
  import { endonym } from '../lib/langname.ts';

  let { disabled = false, onpick }: { disabled?: boolean; onpick: (next: Lang) => void | Promise<void> } = $props();

  async function pick(select: HTMLSelectElement) {
    await onpick(select.value as Lang);
    select.value = lang();
  }
</script>

<label class="field">
  <span>{t('lang.legend')}</span>
  <select class="input" value={lang()} {disabled} onchange={(e) => pick(e.currentTarget)}>
    {#each appLanguages as l (l)}<option value={l} lang={l}>{endonym(l)}</option>{/each}
  </select>
  <small class="dim">{t('lang.help')}</small>
</label>
