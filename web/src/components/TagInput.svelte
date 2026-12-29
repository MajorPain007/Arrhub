<script lang="ts">
  import { messageOf, request } from '../lib/api.ts';
  import { tagLabel } from '../lib/add.ts';
  import { t } from '../lib/i18n.ts';

  type Tag = { id: number; label: string };

  let { base, tags = $bindable(), value = $bindable(), label = t('arr.tags') }: { base: string; tags: Tag[]; value: number[]; label?: string } = $props();
  let text = $state('');
  let error = $state('');
  let focused = $state(false);
  let marked = $state(0);
  let input: HTMLInputElement | undefined = $state();

  let hits = $derived(tags.filter((x) => !value.includes(x.id) && x.label.includes(text.trim().toLowerCase())));

  function add(tag: Tag) {
    if (!value.includes(tag.id)) value = [...value, tag.id];
    text = '';
    error = '';
    marked = 0;
  }

  async function take() {
    if (!text.trim()) return;
    if (hits[marked]) return add(hits[marked]);
    const name = tagLabel(text);
    if (!name) {
      error = t('add.tagRule');
      return;
    }
    const known = tags.find((x) => x.label === name);
    if (known) return add(known);
    try {
      const created = await request<Tag>('POST', `${base}/tag`, { label: name });
      tags = [...tags, created];
      add(created);
    } catch (e) {
      error = messageOf(e);
    }
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Backspace' && !text) value = value.slice(0, -1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      marked = Math.max(0, Math.min(hits.length - 1, marked + (e.key === 'ArrowDown' ? 1 : -1)));
    } else if ((e.key === 'Enter' || e.key === ',' || e.key === 'Tab') && text.trim()) {
      e.preventDefault();
      void take();
    }
  }
</script>

<div class="taginput">
  <div class="input box" role="group" aria-label={label}>
    {#each value as id (id)}
      {@const name = tags.find((x) => x.id === id)?.label ?? String(id)}
      <button type="button" class="badge info" aria-label={t('tags.remove', { name })} onclick={() => ((value = value.filter((x) => x !== id)), input?.focus())}>{name}</button>
    {/each}
    <input
      bind:this={input}
      bind:value={text}
      aria-label={label}
      autocapitalize="none"
      autocomplete="off"
      spellcheck="false"
      onkeydown={key}
      oninput={() => ((marked = 0), (error = ''))}
      onfocus={() => (focused = true)}
      onblur={() => (focused = false)}
    />
  </div>
  {#if focused && hits.length}
    <ul>
      {#each hits as hit, i (hit.id)}
        <li><button type="button" tabindex="-1" class:on={i === marked} onpointerdown={(e) => (e.preventDefault(), add(hit))}>{hit.label}</button></li>
      {/each}
    </ul>
  {/if}
  {#if error}<small class="error" role="alert">{error}</small>{/if}
</div>

<style>
  .taginput {
    position: relative;
    text-align: left;
  }

  .box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    height: auto;
    min-height: 35px;
    padding: 5px 16px;
  }

  .box:focus-within {
    border-color: var(--acc);
    outline: 2px solid var(--acc);
  }

  .box .badge {
    cursor: pointer;
  }

  .box input {
    flex: 1;
    min-width: 60px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: inherit;
    font: inherit;
  }

  ul {
    position: absolute;
    top: calc(100% + 1px);
    right: 0;
    left: 0;
    z-index: 3;
    max-height: 200px;
    margin: 0;
    padding: 5px 0;
    overflow-y: auto;
    border: 1px solid var(--line2);
    border-radius: 4px;
    background: var(--panel2);
    list-style: none;
  }

  li button {
    width: 100%;
    padding: 5px 16px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  li button.on,
  li button:hover {
    background: var(--hover);
  }

  .error {
    color: var(--err);
  }
</style>
