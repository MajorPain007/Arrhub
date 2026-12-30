<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Popover from './Popover.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { sizeText } from '../lib/format.ts';
  import { advanced } from '../lib/advanced.svelte.ts';
  import { apiBase } from '../lib/system.ts';
  import { t, type Key } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';

  type Size = number | string | null | undefined;
  type Def = { id: number; title: string; quality: { name: string }; minSize: Size; preferredSize: Size; maxSize: Size };
  type SizeKey = 'minSize' | 'preferredSize' | 'maxSize';

  const kinds: SizeKey[] = ['minSize', 'preferredSize', 'maxSize'];
  const names = { minSize: 'qd.minOf', preferredSize: 'qd.preferredOf', maxSize: 'qd.maxOf' } as const;
  const shorts = { minSize: 'qd.min', preferredSize: 'qd.preferred', maxSize: 'qd.max' } as const;
  const tones = { minSize: 'info', preferredSize: 'ok', maxSize: 'warn' };
  const min = 0;

  let { instance }: { instance: Instance } = $props();
  let dirty = $state(false);
  let base = $derived(`/api/i/${instance.id}/api/v3/qualitydefinition`);

  let max = $state(1000);
  let resetOpen = $state(false);
  let resetTitles = $state(false);

  let items = $state<Def[] | null>(null);
  let start = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  async function load() {
    try {
      const [list, limits] = await Promise.all([request<Def[]>('GET', base), request<{ max: number }>('GET', `${base}/limits`).catch(() => ({ max: instance.type === 'sonarr' ? 1000 : 2000 }))]);
      max = limits.max;
      items = list;
      start = JSON.stringify(items);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  $effect(() => {
    dirty = items !== null && JSON.stringify(items) !== start;
  });

  const spans = { sonarr: { thirty: 30, fortyFive: 45, sixty: 60 }, radarr: { sixty: 60, ninety: 90, hundredTwenty: 120 } };
  let runtimes = $derived(Object.entries(instance.type === 'sonarr' ? spans.sonarr : spans.radarr));

  const number = (v: unknown) => (v === '' || v === null ? null : Number(v));

  const curve = 1.1;
  const place = (v: Size) => (100 * Math.min(1, Math.max(0, Number(v) / max)) ** (1 / curve));
  const rate = (v: Size) => (v === null || v === undefined || v === '' ? t('qd.unlimited') : Number(v) === 0 ? '0 B' : `${sizeText(Number(v) * 60 * 1024 ** 2)}/h`);

  function slide(d: Def, k: SizeKey, input: HTMLInputElement) {
    const size = Math.round(max * (input.valueAsNumber / 1000) ** curve * 10) / 10;
    const low = Number(d.minSize ?? min);
    const high = Number(d.maxSize ?? max);
    const best = Number(d.preferredSize ?? high);
    const next = k === 'minSize' ? Math.min(size, best) : k === 'maxSize' ? Math.max(size, best) : Math.min(high, Math.max(low, size));
    d[k] = next >= max && k !== 'minSize' ? null : next;
    input.value = String(place(d[k] ?? max) * 10);
  }

  async function reset() {
    await request('POST', `${apiBase(instance.id, instance.type)}/command`, { name: 'ResetQualityDefinitions', resetTitles });
    await new Promise((r) => setTimeout(r, 1000));
    await load();
  }

  async function save() {
    if (!items) return;
    const was = JSON.parse(start) as Def[];
    const changed = $state
      .snapshot(items)
      .filter((d, i) => JSON.stringify(d) !== JSON.stringify(was[i]))
      .map((d) => ({ ...d, minSize: number(d.minSize), preferredSize: number(d.preferredSize), maxSize: number(d.maxSize) }));
    busy = true;
    try {
      await request('PUT', `${base}/update`, changed);
      toast(t('qd.saved'));
      message = '';
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  offer(() => ({ dirty, busy, save, tools: [{ label: t('qd.reset'), icon: 'refresh', disabled: busy, onclick: () => ((resetTitles = false), (resetOpen = true)) }] }));
</script>

<div class="bar"><h2>{t('section.qualitydefinition')}</h2></div>

{#if error}
  <Notice>{t('qd.failed', { error })}</Notice>
{:else if !items}
  <Skeleton rows={5} label={t('qd.loading')} />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="defs">
      <div class="row head"><span>{t('qd.quality')}</span><span>{t('rec.title')}</span><span>{t('qd.limit')}</span>{#if advanced.on}<span>{t('qd.megabytes')}</span>{/if}</div>
      {#each items as d (d.id)}
        <div class="row">
          <span>{d.quality.name}</span>
          <input class="input" aria-label={t('qd.titleOf', { name: d.quality.name })} bind:value={d.title} />
          <div class="limit">
            <div class="slide" style:--from="{place(d.minSize ?? min)}%" style:--to="{place(d.maxSize ?? max)}%">
              {#each kinds as k (k)}
                <input type="range" min="0" max="1000" step="1" value={place(d[k] ?? max) * 10} aria-label={t(names[k], { name: d.quality.name })} aria-valuetext={rate(d[k])} oninput={(e) => slide(d, k, e.currentTarget)} />
              {/each}
            </div>
            <div class="rates">
              {#each kinds as k (k)}
                <Popover title={t(`qd.tip.${k}`)}>
                  {#snippet trigger()}<span class="badge {tones[k]}">{rate(d[k])}</span>{/snippet}
                  <span>{#each Number(d[k]) ? runtimes : [] as [name, minutes] (name)}{t(`qd.minutes.${name}` as Key, { [name]: sizeText(Number(d[k]) * minutes * 1024 ** 2) })}<br />{:else}{t(k === 'minSize' ? 'qd.none.min' : 'qd.none.max')}{/each}</span>
                </Popover>
              {/each}
            </div>
          </div>
          {#if advanced.on}
            <div class="numbers">
              {#each kinds as k (k)}<label><small>{t(shorts[k])}</small><input class="input" type="number" step="any" min={min} max={max} aria-label={t(names[k], { name: d.quality.name })} placeholder={k === 'minSize' ? '' : t('qd.noLimit')} bind:value={d[k]} /></label>{/each}
            </div>
          {/if}
        </div>
      {/each}
    </div>
    <p class="dim hint">{t('qd.intro')}</p>
    {#if message}<Notice>{message}</Notice>{/if}
  </form>
{/if}

<ConfirmDialog bind:open={resetOpen} title={t('qd.resetTitle')} label={t('qd.resetLabel')} danger onconfirm={reset}>
  <p>{t('qd.resetText')}</p>
  <label class="check"><input type="checkbox" bind:checked={resetTitles} /> {t('qd.resetTitles')}</label>
</ConfirmDialog>

<style>
  .row {
    display: grid;
    grid-template-columns: 230px 230px minmax(260px, 470px) auto;
    gap: 20px;
    align-items: center;
    margin-bottom: 5px;
    padding: 6px 0 0;
    border-top: 1px solid var(--line);
  }

  .head {
    margin: 0;
    padding: 0 0 8px;
    border: 0;
    font-weight: 700;
  }

  .rates .badge {
    margin: 0;
  }

  .limit {
    padding: 0 6px;
  }

  .slide {
    position: relative;
    height: 20px;
    background: linear-gradient(var(--rail), var(--rail)) center / 100% 3px no-repeat;
  }

  .slide::before {
    position: absolute;
    top: 8.5px;
    right: calc(100% - var(--to));
    left: var(--from);
    height: 3px;
    background: var(--acc);
    content: "";
  }

  .slide input {
    position: absolute;
    top: 0;
    left: -9px;
    width: calc(100% + 18px);
    height: 20px;
    margin: 0;
    appearance: none;
    background: none;
    pointer-events: none;
  }

  .slide input::-webkit-slider-thumb {
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    border: 3px solid var(--acc);
    border-radius: 50%;
    appearance: none;
    background: var(--box);
    cursor: pointer;
    pointer-events: auto;
  }

  .slide input::-moz-range-thumb {
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    border: 3px solid var(--acc);
    border-radius: 50%;
    background: var(--box);
    cursor: pointer;
    pointer-events: auto;
  }

  .rates {
    display: flex;
    justify-content: space-between;
    margin-top: 3px;
  }

  .numbers {
    display: flex;
    gap: 10px;
  }

  .numbers .input {
    width: 100px;
  }

  .hint {
    text-align: right;
  }

  @media (max-width: 1100px) {
    .row {
      grid-template-columns: 1fr 1fr;
    }

    .limit,
    .numbers {
      grid-column: 1 / -1;
    }

    .head span:nth-child(n + 3) {
      display: none;
    }
  }
</style>
