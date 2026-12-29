<script lang="ts" generics="T extends { implementation: string; implementationName?: string; infoLink?: string; presets?: T[] }">
  import AppLink from './AppLink.svelte';
  import { t } from '../lib/i18n.ts';

  let { items, onpick }: { items: T[]; onpick: (item: T) => void } = $props();
  let custom = $state('');
</script>

<div class="picks">
  {#each items as s (s.implementation)}
    <div class="one">
      <button type="button" class="over" aria-label={s.implementationName ?? s.implementation} onclick={() => onpick(s)}></button>
      <span class="name">{s.implementationName ?? s.implementation}</span>
      <span class="more">
        {#if s.presets?.length}
          <button type="button" class="btn small" onclick={() => onpick(s)}>{t('prov.custom')}</button>
          <select class="btn small" aria-label={t('prov.presets')} bind:value={custom} onchange={() => { const preset = s.presets?.[Number(custom)]; custom = ''; if (preset) onpick(preset); }}>
            <option value="">{t('prov.presets')}</option>
            {#each s.presets as p, i (i)}<option value={i}>{(p as { name?: string }).name}</option>{/each}
          </select>
        {/if}
        {#if s.infoLink}<AppLink href={s.infoLink} text={t('schema.moreInfo')} />{/if}
      </span>
    </div>
  {/each}
</div>

<style>
  .picks {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    justify-content: center;
    padding: 10px;
  }

  .one {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 300px;
    max-width: 100%;
    height: 100px;
    padding: 10px;
    border-radius: 3px;
    background: var(--card);
    box-shadow: 0 0 10px 1px var(--card-shadow);
  }

  .over {
    position: absolute;
    inset: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  .name {
    overflow: hidden;
    font-size: 24px;
    font-weight: 300;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .more {
    display: flex;
    gap: 5px;
    align-items: center;
    justify-content: flex-end;
    pointer-events: none;
  }

  .more :global(a) {
    flex: none;
    white-space: nowrap;
    padding: 1px 5px;
    border: 1px solid var(--btn-line);
    border-radius: 4px;
    background: var(--btn);
    color: var(--txt);
    font-size: 12px;
    line-height: 14px;
  }

  .more > :global(*) {
    position: relative;
    pointer-events: auto;
  }
</style>
