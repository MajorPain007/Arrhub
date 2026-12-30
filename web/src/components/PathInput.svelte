<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';

  type Folder = { name: string; path: string };

  let { base, value = $bindable(), id, label, placeholder, files = false, button, onchange, onroot }: { base: string; value: string; id?: string; label?: string; placeholder?: string; files?: boolean; button?: string; onchange?: () => void; onroot?: () => void } = $props();
  let open = $state(false);
  let path = $state('');
  let parent = $state('');
  let entries = $state<Folder[]>([]);
  let error = $state('');

  async function read(to: string) {
    path = to;
    try {
      const got = await request<{ parent?: string; directories?: Folder[]; files?: Folder[] }>('GET', `${base}/filesystem?path=${encodeURIComponent(to)}&allowFoldersWithoutTrailingSlashes=false&includeFiles=${files}`);
      if (path !== to) return;
      parent = got.parent ?? '';
      entries = [...(got.directories ?? []), ...(files ? (got.files ?? []) : [])];
      error = '';
    } catch (e) {
      if (path === to) error = messageOf(e);
    }
  }

  function browse() {
    open = true;
    void read(value);
  }

  function take() {
    value = path;
    open = false;
    onchange?.();
  }
</script>

{#if button}
  <button type="button" class="btn primary big" onclick={browse}><Icon name="disk" size={14} />{button}</button>
{:else}
<span class="path">
  <input {id} class="input" aria-label={label} {placeholder} bind:value oninput={onchange} autocapitalize="none" spellcheck="false" />
  <button type="button" class="btn primary" title={t('path.browse')} aria-label={t('path.browse')} onclick={browse}><Icon name="folderOpen" size={14} /></button>
  {#if onroot}<button type="button" class="btn" title={t('detail.updateRoot')} aria-label={t('detail.updateRoot')} onclick={onroot}><Icon name="folderTree" size={14} /></button>{/if}
</span>
{/if}

<Dialog bind:open title={t('path.browse')} onrequestclose={() => (open = false)}>
  <input class="input" aria-label={t('rec.path')} placeholder={t('path.placeholder')} value={path} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), read(e.currentTarget.value))} onchange={(e) => read(e.currentTarget.value)} />
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="scroll">
    <table class="list">
      <thead><tr><th class="type">{t('lib.col.type')}</th><th>{t('common.name')}</th></tr></thead>
      <tbody>
        {#if parent || path !== ''}<tr><td class="type"><Icon name="back" size={14} /></td><td><button type="button" onclick={() => read(parent)}>..</button></td></tr>{/if}
        {#each entries as entry (entry.path)}<tr><td class="type"><Icon name="folder" size={14} /></td><td><button type="button" onclick={() => read(entry.path)}>{entry.name}</button></td></tr>{/each}
      </tbody>
    </table>
  </div>
  <div class="actions">
    <button type="button" class="btn" onclick={() => (open = false)}>{t('common.cancel')}</button>
    <button type="button" class="btn" disabled={!path} onclick={take}>{t('path.ok')}</button>
  </div>
</Dialog>

<style>
  .path {
    display: flex;
  }

  .path .input {
    flex: 1;
    min-width: 0;
    border-radius: 4px 0 0 4px;
  }

  .path .btn {
    flex: none;
    width: 35px;
    padding: 0;
    border-radius: 0;
  }

  .path .btn:last-child {
    border-radius: 0 4px 4px 0;
  }

  .big {
    height: 41px;
    padding: 10px 20px;
    font-size: 16px;
  }

  .scroll {
    height: min(400px, 45vh);
    margin-top: 20px;
    overflow-y: auto;
  }

  .type {
    width: 60px;
  }

  td button {
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  td button:hover {
    color: var(--acc);
  }
</style>
