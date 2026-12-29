<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import { offer } from '../lib/pagetools.svelte.ts';

  type Def = { id: number; title: string; minSize: number | string | null; preferredSize: number | string | null; maxSize: number | string | null };

  let { instance }: { instance: Instance } = $props();
  let dirty = $state(false);
  let base = $derived(`/api/i/${instance.id}/api/v3/qualitydefinition`);

  let items = $state<Def[] | null>(null);
  let start = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  async function load() {
    try {
      items = await request<Def[]>('GET', base);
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

  const number = (v: unknown) => (v === '' || v === null ? null : Number(v));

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

  offer(() => ({ dirty, busy, save }));
</script>

<div class="bar"><h2>{t('section.qualitydefinition')}</h2></div>
<p class="dim">{t('qd.intro')}</p>

{#if error}
  <Notice>{t('qd.failed', { error })}</Notice>
{:else if !items}
  <Skeleton rows={5} label={t('qd.loading')} />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <table class="list">
      <thead><tr><th>{t('qd.quality')}</th><th>{t('qd.min')}</th><th>{t('qd.preferred')}</th><th>{t('qd.max')}</th></tr></thead>
      <tbody>
        {#each items as d (d.id)}
          <tr>
            <td data-label={t('qd.quality')}>{d.title}</td>
            <td data-label={t('qd.min')}><input class="input" type="number" step="any" aria-label={t('qd.minOf', { name: d.title })} bind:value={d.minSize} /></td>
            <td data-label={t('qd.preferred')}><input class="input" type="number" step="any" aria-label={t('qd.preferredOf', { name: d.title })} bind:value={d.preferredSize} /></td>
            <td data-label={t('qd.max')}><input class="input" type="number" step="any" aria-label={t('qd.maxOf', { name: d.title })} placeholder={t('qd.noLimit')} bind:value={d.maxSize} /></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if message}<Notice>{message}</Notice>{/if}
    {#if !look.arr}<div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? t('arr.saving') : t('arr.save')}</button></div>{/if}
  </form>
{/if}
