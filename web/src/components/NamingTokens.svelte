<script lang="ts">
  import Dialog from './Dialog.svelte';
  import { insertToken, tokensFor } from '../lib/tokens.ts';
  import { t } from '../lib/i18n.ts';

  let { open = $bindable(false), type, input }: { open?: boolean; type: string; input: HTMLInputElement | null } = $props();

  function pick(token: string) {
    if (!input) return;
    const r = insertToken(input.value, token, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
    input.value = r.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    open = false;
    input.focus();
    input.setSelectionRange(r.caret, r.caret);
  }
</script>

<Dialog bind:open title={t('naming.tokens')} wide>
  <p class="dim">{t('naming.tokensHint')}</p>
  {#each tokensFor(type) as g (g.title)}
    <fieldset>
      <legend>{t(g.title)}</legend>
      <div class="tokens">
        {#each g.tokens as token (token)}<button type="button" class="btn small" onclick={() => pick(token)}>{token}</button>{/each}
      </div>
    </fieldset>
  {/each}
  <div class="actions"><button type="button" class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  fieldset {
    margin: var(--s3) 0 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s1);
    font-weight: 600;
  }

  .tokens {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
  }
</style>
