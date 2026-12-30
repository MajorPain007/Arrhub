<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Loading from './Loading.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { parseSections, parseUrl, type Parsed, type Section } from '../lib/parse.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance }: { open?: boolean; type: ArrType; instance: string } = $props();
  let title = $state('');
  let sections = $state<Section[] | null>(null);
  let error = $state('');
  let timer: ReturnType<typeof setTimeout>;

  const first = (input: HTMLInputElement) => void (input.autofocus = true);

  $effect(() => {
    if (open) set('');
    return () => clearTimeout(timer);
  });

  function set(value: string) {
    title = value;
    sections = null;
    error = '';
    clearTimeout(timer);
    if (value.trim()) timer = setTimeout(() => parse(value), 300);
  }

  async function parse(value: string) {
    try {
      const got = parseSections(type, await request<Parsed>('GET', parseUrl(instance, value.trim())));
      if (value === title) sections = got;
    } catch (e) {
      if (value === title) error = messageOf(e);
    }
  }
</script>

<Dialog bind:open title={t('parse.title')}>
  <div class="ask">
    <span class="lead"><Icon name="calculator" size={20} /></span>
    <input class="input" use:first aria-label={t('parse.releaseTitle')} placeholder={t(`parse.example.${type}`)} value={title} oninput={(e) => set(e.currentTarget.value)} autocapitalize="none" spellcheck="false" />
    <button type="button" class="btn" title={t('parse.clear')} aria-label={t('parse.clear')} onclick={() => set('')}><Icon name="close" size={20} /></button>
  </div>
  <div aria-live="polite">
    {#if !title.trim()}
      <div class="message"><strong>{t('parse.help')}</strong>{t('parse.helpMore', { appName: type === 'sonarr' ? 'Sonarr' : 'Radarr' })}</div>
    {:else if error}
      <div class="message"><strong>{t('parse.failed')}</strong>{error}</div>
    {:else if !sections}
      <Loading />
    {:else if !sections.length}
      <div class="message">{t('parse.nothing')}</div>
    {:else}
      {#each sections as s, i (i)}
        <h3>{s.legend}</h3>
        <dl class:two={s.rows.length > 4}>
          {#each s.rows as r, n (n)}<div><dt>{r.label}</dt><dd>{r.value}</dd></div>{/each}
        </dl>
      {/each}
    {/if}
  </div>
  <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .ask {
    display: flex;
    margin-bottom: 20px;
  }

  .ask .input {
    flex: 1;
    min-width: 0;
    height: 46px;
    border-radius: 0;
    font-size: 18px;
  }

  .lead {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 46px;
    border: 1px solid var(--line2);
    border-right: 0;
    border-radius: 4px 0 0 4px;
  }

  .ask .btn {
    flex: none;
    width: 46px;
    height: 46px;
    padding: 0;
    border-left: 0;
    border-radius: 0 4px 4px 0;
  }

  .message {
    margin: 30px 0;
    text-align: center;
  }

  .message strong {
    display: block;
    margin-bottom: 10px;
    font-size: 24px;
    font-weight: 300;
  }

  dl {
    margin: 0 0 var(--s4);
  }

  dl div {
    display: flex;
    break-inside: avoid;
  }

  dt {
    flex: none;
    width: 40%;
    max-width: 250px;
    margin-right: 20px;
    font-weight: bold;
    text-align: right;
  }

  dd {
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  @media (min-width: 769px) {
    .two {
      columns: 2;
    }
  }
</style>
