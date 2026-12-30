<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { t } from '../lib/i18n.ts';
  import { untrack, type Snippet } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import ImportField from '../components/ImportField.svelte';
  import Loading from '../components/Loading.svelte';
  import Notice from '../components/Notice.svelte';
  import PathInput from '../components/PathInput.svelte';
  import Popover from '../components/Popover.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import SortHead from '../components/SortHead.svelte';
  import { sinceText, sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { awaitCommand, base, commandStatusUrl } from '../lib/detail.ts';
  import { qualityText, type Named } from '../lib/files.ts';
  import type { icons } from '../lib/icons.ts';
  import type { Instance } from '../lib/instances.ts';
  import { changed, judgeCall, manualRows, manualUrl, missing, moveCall, readRecent, savedMode, rejudged, removeCall, saveCalls, sortManual, type Change, type Field, type ImportMode, type ManualRecord, type ManualRow, type Recent, type Source } from '../lib/manualimport.ts';
  import { read, write } from '../lib/pick.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { instance, queued, item, season, modal, onclose, ondone, onscan, footer = $bindable() }: { instance: Instance; queued?: string; item?: number; season?: number; modal: string; onclose: () => void; ondone?: () => void; onscan?: (folder: string) => void; footer?: Snippet } = $props();
  let type = $derived(instance.type as ArrType);
  let manage = $derived(item !== undefined);
  let fixed = $derived<Source | null>(queued ? { downloadId: queued } : item === undefined ? null : type === 'sonarr' ? { seriesId: item, seasonNumber: season } : { movieId: item });
  let recentKey = $derived(`arrhub.import.recent.${instance.id}`);
  let recent = $state<Recent[]>([]);
  let folder = $state('');
  let rows = $state<ManualRow[] | null>(null);
  let source = $state<Source | null>(null);
  let scanning = $state(false);
  let judging = $state<number[]>([]);
  let error = $state('');
  let refused = $state('');
  let mode = $state(savedMode(read('arrhub.import.mode')));
  let busy = $state(false);
  let deleting = $state(false);
  let order = $state({ key: 'name', up: untrack(() => item === undefined || instance.type !== 'sonarr') });
  let field = $state<Field>('quality');
  let targets = $state<ManualRow[]>([]);
  let bulk = $state(false);
  let picking = $state(false);
  let flagNames = $state<Named[]>([]);
  let latest = 0;
  let judgement = 0;

  const pick = picker<number>();

  let shown = $derived(rows ? sortManual(rows, order.key, order.up) : []);
  let chosen = $derived(shown.filter((r) => r.selected));
  let flagged = $derived(!!rows?.some((r) => r.indexerFlags));
  let sameSeason = $derived(chosen.every((r) => r.season !== null && r.season === chosen[0].season));
  let fields = $derived<{ field: Field; off?: boolean }[]>([
    ...(manage ? [] : [{ field: 'item' as const }]),
    ...(type === 'sonarr' ? [{ field: 'season' as const, off: chosen.some((r) => !r.item) }, { field: 'episodes' as const, off: !sameSeason }] : []),
    { field: 'quality' },
    { field: 'releaseGroup' },
    { field: 'languages' },
    { field: 'indexerFlags' },
    ...(type === 'sonarr' ? [{ field: 'releaseType' as const }] : []),
  ]);
  let heads = $derived<{ label: string; by?: string; icon?: keyof typeof icons }[]>([
    { label: t('manual.col.name'), by: 'name' },
    ...(manage ? [] : [{ label: t(type === 'sonarr' ? 'act.col.series' : 'act.col.movie'), by: 'item' }]),
    ...(type === 'sonarr' ? [{ label: t('lib.season') }, { label: t('manual.col.episodes') }] : []),
    { label: t('act.col.group') },
    { label: t('act.col.quality'), by: 'quality' },
    { label: t('act.col.languages'), by: 'languages' },
    { label: t('act.col.size'), by: 'size' },
    ...(type === 'sonarr' ? [{ label: t('manual.col.releaseType'), by: 'releaseType' }] : []),
    { label: t('episode.score'), by: 'score', icon: 'score' },
    ...(flagged ? [{ label: t('release.col.flags'), by: 'flags', icon: 'flag' as const }] : []),
    { label: t('manual.col.rejections'), by: 'rejections', icon: 'error' },
  ]);

  $effect(() => {
    footer = source || fixed ? bar : leave;
    return () => (footer = undefined);
  });

  $effect(() => {
    recent = readRecent(read(recentKey));
  });

  $effect(() => {
    if (fixed) void scan(fixed);
  });

  $effect(() => {
    if (flagged) request<Named[]>('GET', `${base(instance.id)}/indexerflag`).then((list) => (flagNames = list), () => {});
  });

  const flagsOf = (sum: number) => flagNames.filter((f) => (sum & f.id!) === f.id).map((f) => f.name);

  async function scan(next: Source) {
    const mine = ++latest;
    error = '';
    scanning = true;
    source = next;
    try {
      const raw = await request<ManualRecord[]>('GET', manualUrl(instance.id, next));
      if (mine === latest) rows = manualRows(type, raw, !manage);
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    } finally {
      if (mine === latest) scanning = false;
    }
  }

  function keep(list: Recent[]) {
    recent = list.slice(0, 10);
    write(recentKey, recent);
  }

  function use() {
    folder = folder.trim();
    keep([{ folder, used: new Date().toISOString() }, ...recent.filter((r) => r.folder !== folder)]);
  }

  function scanFolder() {
    use();
    onscan?.(folder);
    void scan({ folder });
  }

  async function moveAll() {
    use();
    busy = true;
    error = '';
    try {
      const call = moveCall(type, instance.id, folder);
      await request(call.method, call.path, call.body);
      onclose();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  function choose(id: number, shift: boolean) {
    const next = pick(chosen.map((r) => r.id), shown.map((r) => r.id), id, shift);
    for (const r of rows!) r.selected = next.includes(r.id);
  }

  function change(which: Field, list: ManualRow[], many = false) {
    field = which;
    targets = list;
    bulk = many;
    picking = true;
  }

  async function apply(changes: Change[]) {
    const ids = targets.map((r) => r.id);
    rows = rows!.map((r) => (ids.includes(r.id) ? changed(r, changes[ids.indexOf(r.id)]) : r));
    const mine = ++judgement;
    refused = '';
    judging = ids;
    try {
      const call = judgeCall(type, instance.id, rows.filter((r) => ids.includes(r.id)));
      const got = new Map((await request<ManualRecord[]>(call.method, call.path, call.body)).map((r) => [r.id, r]));
      if (mine === judgement) rows = rows.map((r) => (got.has(r.id) ? rejudged(r, got.get(r.id)!) : r));
    } catch {
    } finally {
      if (mine === judgement) judging = [];
    }
  }

  function setMode(value: string) {
    mode = value;
    write('arrhub.import.mode', mode);
  }

  async function run() {
    refused = !fixed && !mode ? t('manual.need.mode') : (chosen.map((r) => missing(type, r)).find(Boolean) ?? '');
    if (refused) return;
    busy = true;
    const [done, id, count] = [ondone, instance.id, chosen.length];
    try {
      const { edit, load } = saveCalls(type, id, chosen, fixed ? 'auto' : (mode as ImportMode));
      if (edit) await request(edit.method, edit.path, edit.body);
      const started = load && (await request<{ id: number }>(load.method, load.path, load.body));
      onclose();
      if (started) await finish(id, started.id, count);
      done?.();
    } catch (e) {
      refused = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function finish(id: string, commandId: number, count: number) {
    const end = await awaitCommand(() => request('GET', commandStatusUrl(id, commandId)), 1000, 120, new AbortController().signal);
    if (end.state === 'failed') toast(t('import.failed', { error: end.message }));
    else toast(end.state === 'completed' ? t('import.done', { count }) : t('import.running'), end.state === 'completed');
  }

  async function remove() {
    const call = removeCall(type, instance.id, chosen);
    await request(call.method, call.path, call.body);
    onclose();
    ondone?.();
  }
</script>

<div class="page">
  {#if !fixed && !source}
    <PathInput base={base(instance.id)} label={t('import.folder')} bind:value={folder} />
    {#if recent.length}
      <table class="list">
        <thead><tr><th>{t('import.folder')}</th><th>{t('import.lastUsed')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
        <tbody>
          {#each recent as r (r.folder)}
            <tr>
              <td data-label={t('import.folder')}><button class="plain" onclick={() => (folder = r.folder)}>{r.folder}</button></td>
              <td data-label={t('import.lastUsed')}>{sinceText(r.used)}</td>
              <td class="end"><button class="btn small danger" title={t('import.forget', { path: r.folder })} aria-label={t('import.forget', { path: r.folder })} onclick={() => keep(recent.filter((x) => x !== r))}><Icon name="close" size={12} /></button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <div class="big">
      <button class="btn primary" disabled={!folder.trim() || busy} onclick={moveAll}><Icon name="rocket" size={16} />{t('import.moveAuto')}</button>
      <button class="btn primary" disabled={!folder.trim() || scanning} onclick={scanFolder}><Icon name="user" size={16} />{t('import.interactive')}</button>
    </div>
  {/if}

  {#if error}<Notice>{error}</Notice>{/if}
  {#if error && fixed && !rows && !scanning}<button class="btn" onclick={() => scan(fixed)}>{t('import.retry')}</button>{/if}
  {#if scanning}<Loading />{/if}

  {#if rows && !scanning}
    {#if rows.length === 0}
      <p>{t('import.none')}</p>
    {:else}
      <label class="check all">{@render every()}{t('act.selectAll')}</label>
      <table class="list">
        <thead><tr><th class="pick">{@render every()}</th>{#each heads as h, i (i)}<SortHead by={h.by} icon={h.icon} label={h.label} sort={order.key} ascending={order.up} onsort={(key) => (order = { key, up: order.key !== key || !order.up })} />{/each}</tr></thead>
        <tbody>
          {#each shown as r (r.id)}
            <tr>
              <td class="pick"><input type="checkbox" aria-label={t('act.importItem', { name: r.name })} checked={r.selected} onclick={(e) => choose(r.id, e.shiftKey)} /></td>
              <td data-label={t('manual.col.name')} class="path" title={r.name}>{r.name}</td>
              {#if !manage}{@render cell('item', r, t(type === 'sonarr' ? 'act.col.series' : 'act.col.movie'), r.item?.title ?? '')}{/if}
              {#if type === 'sonarr'}
                {@render cell('season', r, t('lib.season'), r.season === null ? '' : String(r.season), !r.item)}
                {@render cell('episodes', r, t('manual.col.episodes'), r.episodes.map((e) => `${e.episodeNumber}${r.item?.seriesType === 'anime' && e.absoluteEpisodeNumber ? ` (${e.absoluteEpisodeNumber})` : ''} - ${e.title ?? ''}`).join('\n'), !r.item || r.season === null)}
              {/if}
              {@render cell('releaseGroup', r, t('act.col.group'), r.releaseGroup)}
              {@render cell('quality', r, t('act.col.quality'), r.quality ? qualityText(r.quality) : '')}
              {@render cell('languages', r, t('act.col.languages'), r.languages.map((l) => l.name).join(', '))}
              <td data-label={t('act.col.size')} class="size">{sizeText(r.size)}</td>
              {#if type === 'sonarr'}{@render cell('releaseType', r, t('manual.col.releaseType'), t(`manual.type.${r.releaseType as 'unknown'}`))}{/if}
              <td data-label={t('episode.score')}>{#if r.formats.length}<ScoreCell score={r.score} formats={r.formats} />{/if}</td>
              {#if flagged}{@render cell('indexerFlags', r, t('release.col.flags'), flagsOf(r.indexerFlags).join(', '))}{/if}
              <td data-label={t('manual.col.rejections')}>{#if r.rejections.length}<span class="no"><Popover label={t('release.rejectedWhy')} title={t('release.rejectedWhy')}>{#snippet trigger()}<Icon name="error" size={14} />{/snippet}<ul>{#each r.rejections as why, n (n)}<li>{why}</li>{/each}</ul></Popover></span>{/if}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

<ImportField bind:open={picking} {field} {modal} {type} instance={instance.id} rows={targets} {bulk} onpick={apply} />

<ConfirmDialog bind:open={deleting} title={t(`manual.delete.${type}`)} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t(`manual.deleteAsk.${type}`)}</p>
</ConfirmDialog>

{#snippet every()}<input type="checkbox" aria-label={t('act.selectAll')} checked={chosen.length === shown.length} indeterminate={chosen.length > 0 && chosen.length < shown.length} onchange={(e) => (rows = rows!.map((r) => ({ ...r, selected: e.currentTarget.checked })))} />{/snippet}

{#snippet cell(which: Field, r: ManualRow, label: string, text: string, off = false)}
  <td data-label={label} class={which}>
    <button type="button" class="plain" disabled={off} title={off ? undefined : t(which === 'item' ? `manual.change.item.${type}` : `manual.change.${which}`)} onclick={() => change(which, [r])}>
      {#if text}{#if which === 'quality' || which === 'languages'}<span class="badge">{text}</span>{:else}{text}{/if}{:else if judging.includes(r.id) && which === 'season'}…{:else if r.selected && !off}<span class="hole" class:optional={which === 'releaseGroup' || which === 'indexerFlags'}></span>{/if}<span class="sr">{label}</span>
    </button>
  </td>
{/snippet}

{#snippet leave()}<div class="bottom"><button class="btn" onclick={onclose}>{t('common.cancel')}</button></div>{/snippet}

{#snippet bar()}
  <div class="bottom">
    <div class="left">
      {#if manage}<button class="btn danger" disabled={busy || !chosen.length || chosen.some((r) => !r.fileId)} onclick={() => (deleting = true)}>{t('common.delete')}</button>{/if}
      {#if !fixed}
        <select class="input" aria-label={t('manual.mode')} value={mode} onchange={(e) => setMode(e.currentTarget.value)}>
          <option value="" disabled>{t('manual.mode')}</option>
          <option value="move">{t('import.move')}</option>
          <option value="copy">{t('import.copy')}</option>
        </select>
      {/if}
      <select class="input" aria-label={t('manual.select')} disabled={!chosen.length} value="" onchange={(e) => (change(e.currentTarget.value as Field, chosen, true), (e.currentTarget.value = ''))}>
        <option value="" disabled>{t('manual.select')}</option>
        {#each fields as f (f.field)}<option value={f.field} disabled={f.off}>{t(f.field === 'item' ? `manual.pick.item.${type}` : `manual.select.${f.field}`)}</option>{/each}
      </select>
    </div>
    <button class="btn" onclick={onclose}>{t('common.cancel')}</button>
    {#if refused}<span class="refused" role="alert">{refused}</span>{/if}
    <button class="btn primary" disabled={busy || judging.length > 0 || !chosen.length || chosen.some((r) => missing(type, r))} onclick={run}>{t('import.import')}</button>
  </div>
{/snippet}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1440px;
  }

  .big {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-top: 20px;
  }

  .big .btn {
    width: 300px;
    max-width: 100%;
  }

  .plain {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .bottom {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
  }

  .left {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-right: auto;
  }

  .left .input {
    width: auto;
  }

  .refused {
    color: var(--err);
  }

  .path {
    overflow-wrap: anywhere;
  }

  .size {
    white-space: nowrap;
  }

  .pick {
    width: 40px;
  }

  td .plain {
    width: 100%;
    min-height: 25px;
    white-space: pre-line;
  }

  td .plain:disabled {
    cursor: default;
  }

  .hole {
    display: inline-block;
    width: 100%;
    min-width: 40px;
    height: 25px;
    border: 2px dashed var(--err);
  }

  .optional {
    border-color: var(--dim);
  }

  .no {
    color: var(--err);
  }

  .no ul {
    margin: 0;
    padding-left: 20px;
  }

  @media (min-width: 769px) {
    .all {
      display: none;
    }
  }
</style>
