<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { draftOfRecord, recordDef, toRecord, usageOf } from '../lib/records.ts';
  import { failuresFor, otherFailures, type Failure } from '../lib/schema.ts';
  import { apiBase } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';

  const cardSections = ['tag', 'releaseprofile', 'appprofile'];

  type Rec = Record<string, unknown>;

  let { instance, section, label }: { instance: Instance; section: string; label: string } = $props();
  let def = $derived(recordDef(section, instance.type));
  let base = $derived(apiBase(instance.id, instance.type));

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

  async function load() {
    if (!def) return;
    try {
      const list = await request<Rec[]>('GET', `${base}/${def.path}`);
      if (def.fields.some((f) => f.kind === 'tags') || def.usage) tags = await request<{ id: number; label: string }[]>('GET', `${base}/tag`);
      if (def.usage) {
        const detail = await request<Rec[]>('GET', `${base}/${def.usage}`);
        used = Object.fromEntries(detail.map((d) => [d.id as number, usageOf(d)]));
      }
      items = list;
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

  function toggleTag(id: number, on: boolean) {
    const list = draft.tags as number[];
    draft.tags = on ? [...list, id] : list.filter((t) => t !== id);
  }

  let general = $derived(def ? otherFailures(failures, def.fields.map((f) => f.key)) : []);
</script>

{#if def}
  <section class={cardSections.includes(section) ? 'cards' : 'rows'}>
  <div class="bar">
    <h2>{label}</h2>
    <button class="btn primary" aria-label={t('arr.addTo', { name: label })} onclick={() => edit(def.fresh())}>{t('arr.add')}</button>
  </div>

  {#if error}
    <Notice>{t('arr.loadFailed', { name: label, error })}</Notice>
  {:else if !items}
    <Skeleton rows={3} label={t('arr.loading', { name: label })} />
  {:else if items.length === 0}
    <p class="dim">{t('arr.empty')}</p>
  {:else}
    <table class="list">
      <thead><tr><th>{t('common.name')}</th><th>{t('rec.details')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
      <tbody>
        {#each items as r (r.id)}
          <tr>
            <td data-label={t('common.name')}>{def.title(r)}</td>
            <td data-label={t('rec.details')}>
              {def.summary(r)}
              {#if def.usage}{used[r.id as number] ? t('rec.used', { count: used[r.id as number] }) : t('rec.unused')}{/if}
              {#each (r.tags as number[] | undefined) ?? [] as t, n (n)}<span class="badge">{tags.find((x) => x.id === t)?.label ?? t}</span>{/each}
            </td>
            <td class="end">
              {#if def.editable}<button class="btn small" onclick={() => edit(r)}>{t('common.edit')}</button>{/if}
              {#if !def.protect?.(r)}<button class="btn small danger" class:twin={def.editable} onclick={() => ((removing = r), (removeOpen = true))}>{t('common.delete')}</button>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  </section>

  <Dialog bind:open title={current.id ? t('arr.editName', { name: def.title(current) }) : t('arr.addTo', { name: label })} {busy} onrequestclose={cancel}>
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      {#each def.fields as f (f.key)}
        {@const errs = failuresFor(failures, f.key)}
        <div class="field" class:invalid={errs.length > 0}>
          {#if f.kind === 'checkbox'}
            <label class="check"><input type="checkbox" checked={draft[f.key] === true} onchange={(e) => (draft[f.key] = e.currentTarget.checked)} /> {f.label}</label>
          {:else if f.kind === 'tags'}
            <span>{f.label}</span>
            <div class="choices" role="group" aria-label={f.label}>
              {#each tags as t (t.id)}
                <label class="check"><input type="checkbox" checked={(draft.tags as number[]).includes(t.id)} onchange={(e) => toggleTag(t.id, e.currentTarget.checked)} /> {t.label}</label>
              {:else}
                <small class="dim">{t('arr.noTags')}</small>
              {/each}
            </div>
          {:else}
            <label for="rec-{f.key}">{f.label}</label>
            {#if f.kind === 'list'}
              <textarea id="rec-{f.key}" class="input" rows="4" bind:value={draft[f.key] as string}></textarea>
            {:else if f.kind === 'select'}
              <select id="rec-{f.key}" class="input" bind:value={draft[f.key]}>
                {#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
              </select>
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
        {#if look.arr && current.id && !def.protect?.(current)}<button type="button" class="btn danger left" disabled={busy} onclick={() => ((removing = current), (removeOpen = true))}>{t('common.delete')}</button>{/if}
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  </Dialog>

  <ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
    <p>{t('arr.discardText')}</p>
  </ConfirmDialog>

  <ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: removing ? def.title(removing) : '' })} label={t('common.delete')} danger onconfirm={remove}>
    <p>{section === 'rootfolder' ? t('rec.rootRemove') : t('rec.remove', { instance: instance.name || instance.id })}</p>
  </ConfirmDialog>
{:else}
  <Notice>{t('rec.missing', { name: label })}</Notice>
{/if}

<style>
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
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

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
