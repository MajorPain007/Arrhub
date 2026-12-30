<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Icon from './Icon.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Pager from './Pager.svelte';
  import PathInput from './PathInput.svelte';
  import SortHead from './SortHead.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { draftOfRecord, recordDef, toRecord, usageOf } from '../lib/records.ts';
  import { failuresFor, otherFailures, type Failure } from '../lib/schema.ts';
  import { apiBase } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { linkParts } from '../lib/url.ts';

  const cardSections = ['tag', 'releaseprofile', 'appprofile'];
  const pageSize = 20;

  type Rec = Record<string, unknown>;
  import TagInput from './TagInput.svelte';

  let { instance, section, label }: { instance: Instance; section: string; label: string } = $props();
  let def = $derived(recordDef(section, instance.type));
  let base = $derived(apiBase(instance.id, instance.type));

  let tagged = $derived(!!def?.fields.some((f) => f.kind === 'tags'));

  let info = $derived(linkParts(t('rec.pathsInfo', { appName: instance.name })));

  let items = $state<Rec[] | null>(null);
  let tags = $state<{ id: number; label: string }[]>([]);
  let used = $state<Record<number, number>>({});
  let error = $state('');

  let open = $state(false);
  let current = $state<Rec>({});
  let draft = $state<Rec>({});
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let removing = $state<Rec | null>(null);
  let removeOpen = $state(false);
  let start = '';
  let discardOpen = $state(false);
  let dragged = $state<number | null>(null);

  const inOrder = (list: Rec[]) => list.sort((a, b) => Number(a.id === 1) - Number(b.id === 1) || Number(a.order) - Number(b.order));

  async function reorder(from: number, to: number) {
    const rest = items!.filter((_, i) => i !== from);
    if (from === to || to < 0 || to >= rest.length) return;
    const after = to > 0 ? `?after=${rest[to - 1].id}` : '';
    try {
      items = inOrder(await request<Rec[]>('PUT', `${base}/delayprofile/reorder/${items![from].id}${after}`));
    } catch (e) {
      toast(messageOf(e));
    }
  }

  function steer(e: KeyboardEvent, i: number) {
    const way = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!way) return;
    e.preventDefault();
    void reorder(i, i + way);
  }

  function clone(r: Rec) {
    const { id, ...copy } = $state.snapshot(r);
    edit({ ...copy, name: `${r.name} - Copy` });
  }

  async function load() {
    if (!def) return;
    try {
      const list = await request<Rec[]>('GET', `${base}/${def.path}`);
      if (def.fields.some((f) => f.kind === 'tags') || def.usage) tags = await request<{ id: number; label: string }[]>('GET', `${base}/tag`);
      if (def.usage) {
        const detail = await request<Rec[]>('GET', `${base}/${def.usage}`);
        used = Object.fromEntries(detail.map((d) => [d.id as number, usageOf(d)]));
      }
      items = section === 'delayprofile' ? inOrder(list) : list;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(r: Rec) {
    if (!def) return;
    current = r;
    draft = draftOfRecord(def, r);
    failures = [];
    message = '';
    start = JSON.stringify(draft);
    open = true;
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify($state.snapshot(draft)) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  async function save() {
    if (!def) return;
    busy = true;
    try {
      const body = toRecord(def, current, $state.snapshot(draft));
      if (current.id) await request('PUT', `${base}/${def.path}/${current.id}`, body);
      else await request('POST', `${base}/${def.path}`, body);
      open = false;
      toast(t('arr.saved', { name: label }));
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!def || !removing) return;
    await request('DELETE', `${base}/${def.path}/${removing.id}`);
    open = false;
    toast(t('arr.deleted', { name: def.title(removing) || t('rec.entry') }));
    await load();
  }

  let bulk = $derived(section === 'exclusions');
  const pick = picker<number>();
  let picked = $state<number[]>([]);
  let sort = $state('');
  let ascending = $state(true);
  let page = $state(1);
  let bulkOpen = $state(false);
  let sorted = $derived(sort && items ? [...items].sort((a, b) => String(a[sort]).localeCompare(String(b[sort]), undefined, { numeric: true }) * (ascending ? 1 : -1)) : (items ?? []));
  let pages = $derived(Math.max(1, Math.ceil(sorted.length / pageSize)));
  let shown = $derived(bulk ? sorted.slice((Math.min(page, pages) - 1) * pageSize, Math.min(page, pages) * pageSize) : sorted);
  let allPicked = $derived(shown.length > 0 && shown.every((r) => picked.includes(r.id as number)));

  async function removeMany() {
    await request('DELETE', `${base}/${def!.path}/bulk`, { ids: $state.snapshot(picked) });
    picked = [];
    await load();
  }

  let general = $derived(def ? otherFailures(failures, def.fields.map((f) => f.key)) : []);
</script>

{#snippet tagList(r: Rec)}
  {#each (r.tags as number[] | undefined) ?? [] as t, n (n)}<span class="badge info">{tags.find((x) => x.id === t)?.label ?? t}</span>{/each}
{/snippet}

{#if section === 'tag' && items?.length === 0}
  <Notice kind="info">{t('rec.noTags')}</Notice>
{:else if def}
  <section class={cardSections.includes(section) ? 'cards' : `rows ${section}`} class:large={section === 'tag'}>
  <div class="bar">
    <h2>{label}</h2>
    {#if !bulk && section !== 'tag'}<button class="btn primary" class:worded={section === 'rootfolder'} aria-label={t('arr.addTo', { name: label })} onclick={() => edit(def.fresh())}>{#if section === 'rootfolder'}<Icon name="disk" /> {t('rec.addRoot')}{:else}<Icon name="plus" />{/if}</button>{/if}
  </div>
  {#if section === 'remotepathmapping'}<Notice kind="info">{info[0]}<a href="https://wiki.servarr.com/{instance.type}/settings#remote-path-mappings" target="_blank" rel="noopener noreferrer">{info[1]}</a>{info[2]}</Notice>{/if}

  {#if error}
    <Notice>{t('arr.loadFailed', { name: label, error })}</Notice>
  {:else if !items}
    <Skeleton rows={3} label={t('arr.loading', { name: label })} />
  {:else if items.length === 0 && !def.columns}
    <p class="dim">{t('arr.empty')}</p>
  {:else}
    <table class="list">
      <thead><tr>{#if bulk}<th class="check-col"><input type="checkbox" aria-label={t('arr.select')} checked={allPicked} onchange={(e) => (picked = e.currentTarget.checked ? shown.map((r) => r.id as number) : [])} /></th>{/if}{#if def.columns}{#each def.columns as c}<SortHead label={c.label} by={c.key} {sort} {ascending} onsort={(k) => ((ascending = sort !== k || !ascending), (sort = k))} />{/each}{#if tagged}<th>{t('arr.tags')}</th>{/if}{/if}<th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
      <tbody>
        {#each shown as r, i (r.id)}
          <tr class:lifted={dragged === i} ondragover={(e) => dragged !== null && r.id !== 1 && e.preventDefault()} ondrop={() => dragged !== null && void reorder(dragged, i)}>
            {#if bulk}<td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: def.title(r) })} checked={picked.includes(r.id as number)} onclick={(e) => (picked = pick(picked, shown.map((x) => x.id as number), r.id as number, e.shiftKey))} /></td>{/if}
            {#if def.columns}
              {#each def.columns as c}<td data-label={c.label}>{#if c.href}<a href={c.href(instance.id)}>{c.text(r)}</a>{:else}{c.text(r)}{/if}</td>{/each}
              {#if tagged}<td data-label={t('arr.tags')}>{@render tagList(r)}</td>{/if}
            {:else}
              <td data-label={t('common.name')}>{def.title(r)}</td>
              <td data-label={t('rec.details')}>
                {#if def.usage}{used[r.id as number] ? t('rec.used', { count: used[r.id as number] }) : t('rec.unused')}{/if}
                {#each def.badges?.(r) ?? [] as b, n (n)}<span class="badge {b.tone}">{b.text}</span>{/each}
                {@render tagList(r)}
              </td>
            {/if}
            <td class="end">
              {#if def.editable}<button class="btn small" title={t('common.edit')} aria-label={t('arr.editName', { title: def.title(r) })} onclick={() => edit(r)}><Icon name="edit" /></button>{/if}
              {#if section === 'appprofile'}<button class="btn small" title={t('rec.cloneProfile')} aria-label="{t('rec.cloneProfile')}: {def.title(r)}" onclick={() => clone(r)}><Icon name="clone" size={12} /></button>{/if}
              {#if section === 'delayprofile' && r.id !== 1}<button class="btn small grip" draggable="true" title={t('rec.reorder')} aria-label="{t('rec.reorder')}: {def.title(r)}" ondragstart={() => (dragged = i)} ondragend={() => (dragged = null)} onkeydown={(e) => steer(e, i)}><Icon name="menu" /></button>{/if}
              {#if !def.editable && !def.protect?.(r)}<button class="btn small danger" title={t('common.delete')} aria-label={t('arr.deleteTitle', { title: def.title(r) })} onclick={() => ((removing = r), (removeOpen = true))}><Icon name="close" size={12} /></button>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if bulk}
      <div class="foot">
        <button class="btn danger" disabled={!picked.length} onclick={() => (bulkOpen = true)}>{t('common.delete')}</button>
        <button class="btn ghost" aria-label={t('arr.addTo', { name: label })} onclick={() => edit(def.fresh())}><Icon name="plus" size={12} /></button>
      </div>
      <Pager page={Math.min(page, pages)} {pages} total={sorted.length} onpage={(to) => (page = to)} />
    {/if}
  {/if}

  </section>

  <Dialog bind:open title={current.id ? t('arr.editName', { title: def.title(current) }) : t('arr.addTo', { name: label })} {busy} onrequestclose={cancel}>
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      {#each def.fields as f (f.key)}
        {@const errs = failuresFor(failures, f.key)}
        <div class="field" class:invalid={errs.length > 0}>
          {#if f.kind === 'checkbox'}
            <label class="check"><input type="checkbox" checked={draft[f.key] === true} onchange={(e) => (draft[f.key] = e.currentTarget.checked)} /> {f.label}</label>
          {:else if f.kind === 'tags'}
            <span>{f.label}</span>
            <TagInput {base} bind:tags bind:value={() => draft.tags as number[], (v) => (draft.tags = v)} label={f.label} />
          {:else}
            <label for="rec-{f.key}">{f.label}</label>
            {#if f.kind === 'list'}
              <textarea id="rec-{f.key}" class="input" rows="4" bind:value={draft[f.key] as string}></textarea>
            {:else if f.kind === 'select'}
              <select id="rec-{f.key}" class="input" bind:value={draft[f.key]}>
                {#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
              </select>
            {:else if f.kind === 'path'}
              <PathInput {base} id="rec-{f.key}" bind:value={() => String(draft[f.key] ?? ''), (v) => (draft[f.key] = v)} />
            {:else}
              <input id="rec-{f.key}" class="input" type={f.kind === 'number' ? 'number' : 'text'} bind:value={draft[f.key] as string} autocapitalize="none" spellcheck="false" />
            {/if}
          {/if}
          {#if f.help}<small class="dim">{f.help}</small>{/if}
          {#each errs as x, i (i)}<small class="error">{x.errorMessage}</small>{/each}
        </div>
      {/each}
      {#each general as f, i (i)}<Notice>{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        {#if current.id && !def.protect?.(current)}<button type="button" class="btn danger left" disabled={busy} onclick={() => ((removing = current), (removeOpen = true))}>{t('common.delete')}</button>{/if}
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  </Dialog>

  <ConfirmDialog bind:open={bulkOpen} title={t('common.delete')} label={t('common.delete')} danger onconfirm={removeMany}>
    <p>{t('rec.deleteMany')}</p>
  </ConfirmDialog>

  <ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
    <p>{t('arr.discardText')}</p>
  </ConfirmDialog>

  <ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: removing ? def.title(removing) : '' })} label={t('common.delete')} danger onconfirm={remove}>
    <p>{section === 'rootfolder' ? t('rec.rootRemove') : t('rec.remove', { instance: instance.name || instance.id })}</p>
  </ConfirmDialog>
{:else}
  <Notice>{t('rec.missing', { name: label })}</Notice>
{/if}

<style>
  .grip {
    cursor: grab;
    touch-action: none;
  }

  .lifted {
    opacity: 0.5;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px;
    border-top: 1px solid var(--line);
  }

  .invalid .input {
    border-color: var(--err);
  }

  .error {
    color: var(--err);
  }

  .badge {
    margin-left: var(--s1);
  }

</style>
