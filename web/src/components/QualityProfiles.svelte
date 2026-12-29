<script lang="ts">
  import { tick } from 'svelte';
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { createGroup, cutoffChoices, groupError, itemId, itemKey, itemName, moveTo, putInto, renameGroup, setAllowed, setScore, takeOut, ungroup, withValidCutoff, type Language, type Profile, type QItem } from '../lib/qualityprofile.ts';
  import type { Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3/qualityprofile`);

  let items = $state<Profile[] | null>(null);
  let error = $state('');
  let open = $state(false);
  let editing = $state<Profile | null>(null);
  let start = '';
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let discardOpen = $state(false);
  let removing = $state<Profile | null>(null);
  let removeOpen = $state(false);
  let grouping = $state(false);
  let picked = $state<number[]>([]);
  let groupName = $state('');
  let groupMsg = $state('');
  let languages = $state<Language[]>([]);
  let filter = $state('');
  let dragFrom = $state<number | null>(null);
  let dragTo = $state<number | null>(null);
  let into = $state(false);
  let pointerY = 0;
  let moved = $state('');
  let list = $state<HTMLElement>();

  async function load() {
    try {
      items = await request<Profile[]>('GET', base);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function loadLanguages() {
    if (languages.length) return;
    try {
      languages = await request<Language[]>('GET', `/api/i/${instance.id}/api/v3/language`);
    } catch (e) {
      message = t('qp.languagesFailed', { error: messageOf(e) });
    }
  }

  function edit(p: Profile) {
    editing = $state.snapshot(p) as Profile;
    start = JSON.stringify(editing);
    failures = [];
    message = '';
    filter = '';
    stopGrouping();
    if (editing.language) loadLanguages();
    open = true;
  }

  async function add() {
    try {
      const schema = await request<Profile>('GET', `${base}/schema`);
      edit({ ...schema, name: '' });
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function save() {
    if (!editing) return;
    busy = true;
    try {
      const p = withValidCutoff($state.snapshot(editing) as Profile);
      if (p.id) await request('PUT', `${base}/${p.id}`, p);
      else await request('POST', base, p);
      open = false;
      toast(t('arr.saved', { name: p.name }));
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  function stopGrouping() {
    grouping = false;
    picked = [];
    groupName = '';
    groupMsg = '';
  }

  function change(next: (p: Profile) => Profile) {
    if (editing) editing = next($state.snapshot(editing) as Profile);
  }

  function makeGroup() {
    groupMsg = groupError(picked.length, groupName);
    if (groupMsg) return;
    change((p) => createGroup(p, picked, groupName));
    picked = [];
    groupName = '';
  }

  function pick(id: number, on: boolean) {
    picked = on ? [...picked.filter((p) => p !== id), id] : picked.filter((p) => p !== id);
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify($state.snapshot(editing)) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  function clone(p: Profile) {
    const { id: _id, ...rest } = $state.snapshot(p) as Profile;
    edit({ ...rest, name: t('qp.copyOf', { name: p.name }) } as Profile);
  }

  function askRemove(p: Profile) {
    removing = p;
    removeOpen = true;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    if (editing?.id === removing.id) open = false;
    toast(t('arr.deleted', { name: removing.name }));
    await load();
  }

  function cutoffName(p: Profile): string {
    return cutoffChoices(p.items.map((i) => ({ ...i, allowed: true }))).find((c) => c.id === p.cutoff)?.name ?? '–';
  }

  async function focusGrip(item: QItem) {
    await tick();
    list?.querySelector<HTMLElement>(`[data-key="${itemKey(item)}"] .grip`)?.focus();
  }

  function move(from: number, to: number) {
    if (!editing || to < 0 || to >= editing.items.length || from === to) return;
    const item = editing.items[from];
    editing.items = moveTo(editing.items, from, to);
    moved = t('qp.moved', { name: itemName(item), place: editing.items.length - to, count: editing.items.length });
    void focusGrip(item);
  }

  function join(from: number, to: number) {
    const [item, group] = [editing!.items[from], editing!.items[to]];
    change((p) => putInto(p, itemId(item), itemId(group)));
    picked = picked.filter((id) => id !== itemId(item));
    moved = t('qp.joined', { name: itemName(item), group: itemName(group) });
    void focusGrip(group);
  }

  function keyMove(e: KeyboardEvent, i: number) {
    const to = { ArrowUp: i + 1, ArrowDown: i - 1, Home: (editing?.items.length ?? 0) - 1, End: 0 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(i, to);
  }

  function aim() {
    const rows = [...(list?.querySelectorAll<HTMLElement>('[data-index]') ?? [])];
    const hit = rows.find((r) => pointerY < r.getBoundingClientRect().bottom) ?? rows.at(-1);
    dragTo = hit ? Number(hit.dataset.index) : null;
    const box = hit?.getBoundingClientRect();
    const middle = !!box && Math.abs(pointerY - box.top - box.height / 2) < box.height / 4;
    into = grouping && middle && dragFrom !== null && dragTo !== null && !groupOf(editing!.items[dragFrom]) && groupOf(editing!.items[dragTo]);
  }

  function grab(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragFrom = i;
    dragTo = i;
    pointerY = e.clientY;
    requestAnimationFrame(scrollAtEdge);
  }

  function drag(e: PointerEvent) {
    if (dragFrom === null) return;
    pointerY = e.clientY;
    aim();
  }

  function scrollAtEdge() {
    if (dragFrom === null) return;
    const body = list?.closest<HTMLElement>('.body');
    const box = body?.getBoundingClientRect();
    if (body && box) body.scrollTop += pointerY < box.top + 48 ? -6 : pointerY > box.bottom - 48 ? 6 : 0;
    aim();
    requestAnimationFrame(scrollAtEdge);
  }

  function stopDrag() {
    dragFrom = null;
    dragTo = null;
    into = false;
  }

  function drop() {
    if (dragFrom !== null && dragTo !== null) (into ? join : move)(dragFrom, dragTo);
    stopDrag();
  }

  const groupOf = (item: QItem): boolean => item.items.length > 0;

  let order = $derived(editing ? editing.items.map((_, i) => i).reverse() : []);
  let formats = $derived((editing?.formatItems ?? []).filter((f) => f.name.toLowerCase().includes(filter.trim().toLowerCase())));
</script>

<section class="cards">
<div class="bar">
  <h2>{t('section.qualityprofile')}</h2>
  <button class="btn primary" onclick={add}>{t('arr.add')}</button>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.qualityprofile'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.qualityprofile') })} />
{:else}
  <table class="list">
    <thead><tr><th>{t('common.name')}</th><th>{t('qp.cutoff')}</th><th>{t('qp.upgrades')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as p (p.id)}
        <tr>
          <td data-label={t('common.name')}>{p.name}</td>
          {#if look.arr}
            <td class="qualities">{#each p.items.filter((i) => i.allowed).reverse() as q (itemKey(q))}<span class="badge" class:cutoff={p.upgradeAllowed && itemId(q) === p.cutoff}>{itemName(q)}</span> {/each}</td>
          {:else}
            <td data-label={t('qp.cutoff')}>{cutoffName(p)}</td>
            <td data-label={t('qp.upgrades')}>{t(p.upgradeAllowed ? 'arr.yes' : 'arr.no')}</td>
          {/if}
          <td class="end">
            <button class="btn small" onclick={() => edit(p)}>{t('common.edit')}</button>
            <button class="btn small" onclick={() => clone(p)}>{t('qp.clone')}</button>
            <button class="btn small danger" onclick={() => askRemove(p)}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

</section>

<Dialog bind:open wide title={editing?.id ? t('arr.editName', { name: editing.name }) : t('qp.add')} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <section class="general card">
        <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={editing.name} /></label>
        <label class="check"><input type="checkbox" bind:checked={editing.upgradeAllowed} /> {t('qp.upgradesAllowed')}</label>
        {#if editing.upgradeAllowed}
          <label class="field">
            <span>{t('qp.upgradeUntil')}</span>
            <select class="input" bind:value={editing.cutoff}>
              {#each editing.items.filter((i) => i.allowed) as c (itemKey(c))}<option value={itemId(c)}>{itemName(c)}</option>{/each}
            </select>
          </label>
        {/if}
        {#if editing.language}
          <label class="field">
            <span>{t('qp.language')}</span>
            <select class="input" value={editing.language.id} onchange={(e) => editing && (editing.language = languages.find((l) => l.id === Number(e.currentTarget.value)) ?? editing.language)}>
              {#each languages.length ? languages : [editing.language] as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
            </select>
          </label>
        {/if}
        <label class="field"><span>{t('rec.minimumCustomFormatScore')}</span><input class="input" type="number" bind:value={editing.minFormatScore} /></label>
        {#if editing.upgradeAllowed}
          <label class="field"><span>{t('qp.cutoffScore')}</span><input class="input" type="number" bind:value={editing.cutoffFormatScore} /></label>
          {#if editing.minUpgradeFormatScore !== undefined}
            <label class="field"><span>{t('qp.minIncrement')}</span><input class="input" type="number" min="1" bind:value={editing.minUpgradeFormatScore} /></label>
          {/if}
        {/if}
      </section>

      <div class="columns">
        <section aria-labelledby="qp-qualities">
          <div class="head">
            <h3 id="qp-qualities">{t('qp.qualities')}</h3>
            <button type="button" class="btn small" aria-pressed={grouping} onclick={() => (grouping ? stopGrouping() : (grouping = true))}>{grouping ? t('common.done') : t('qp.editGroups')}</button>
          </div>
          <p class="dim hint">{t('qp.hint')}{#if grouping} {t('qp.hintGroups')}{/if}</p>
          {#if grouping}
            <div class="newgroup">
              <input class="input" aria-label={t('qp.newGroupName')} placeholder={t('qp.groupNamePlaceholder')} bind:value={groupName} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), makeGroup())} />
              <button type="button" class="btn small primary" onclick={makeGroup}>{picked.length ? t('qp.groupSelected', { count: picked.length }) : t('qp.group')}</button>
            </div>
            {#if groupMsg}<Notice>{groupMsg}</Notice>{/if}
          {/if}
          <ul class="qualities card" bind:this={list} onpointermove={drag} onpointerup={drop} onpointercancel={stopDrag}>
            {#each order as i (itemKey(editing.items[i]))}
              {@const item = editing.items[i]}
              <li class="row" class:group={groupOf(item)} class:lifted={dragFrom === i} class:target={dragTo === i && dragFrom !== i && !into} class:into={into && dragTo === i} data-index={i} data-key={itemKey(item)}>
                <button type="button" class="grip" aria-label={t('qp.move', { name: itemName(item), place: editing.items.length - i, count: editing.items.length })} onpointerdown={(e) => grab(e, i)} onkeydown={(e) => keyMove(e, i)}><Icon name="grip" /></button>
                <label class="hit"><input type="checkbox" aria-label={t('qp.allow', { name: itemName(item) })} checked={item.allowed} onchange={(e) => change((p) => withValidCutoff({ ...p, items: setAllowed(p.items, i, e.currentTarget.checked) }))} /></label>
                {#if groupOf(item) && grouping}
                  <input class="input name" aria-label={t('qp.groupNameOf', { name: itemName(item) })} value={itemName(item)} oninput={(e) => change((p) => renameGroup(p, itemId(item), e.currentTarget.value))} />
                  <button type="button" class="btn small ghost" onclick={() => change((p) => ungroup(p, itemId(item)))}>{t('qp.ungroup')}</button>
                {:else}
                  <span class="label">{itemName(item)}</span>
                  {#if grouping}
                    <label class="hit pick"><input type="checkbox" aria-label={t('qp.pick', { name: itemName(item) })} checked={picked.includes(itemId(item))} onchange={(e) => pick(itemId(item), e.currentTarget.checked)} /></label>
                  {/if}
                {/if}
                {#if groupOf(item)}
                  <span class="members">
                    {#each item.items as m (itemKey(m))}
                      <span class="chip">
                        {itemName(m)}
                        {#if grouping}<button type="button" class="out" aria-label={t('qp.takeOut', { name: itemName(m), group: itemName(item) })} onclick={() => change((p) => takeOut(p, itemId(item), itemId(m)))}><Icon name="close" size={14} /></button>{/if}
                      </span>
                    {/each}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
          <p class="sr" aria-live="polite">{moved}</p>
        </section>

        <section aria-labelledby="qp-formats">
          <div class="head">
            <h3 id="qp-formats">{t('section.customformat')}</h3>
          </div>
          {#if editing.formatItems?.length}
            <input class="input" type="search" aria-label={t('qp.filterFormats')} placeholder={t('qp.filter')} bind:value={filter} />
            <div class="scores card">
              {#each formats as f (f.format)}
                <label class="score"><span>{f.name}</span><input class="input" type="number" value={f.score} oninput={(e) => editing && !Number.isNaN(e.currentTarget.valueAsNumber) && (editing = setScore(editing, f.format, e.currentTarget.valueAsNumber))} /></label>
              {:else}
                <p class="dim">{t('qp.noMatch')}</p>
              {/each}
            </div>
          {:else}
            <p class="dim">{t('qp.noFormats')}</p>
          {/if}
        </section>
      </div>

      {#each failures as f, i (i)}<Notice kind="error">{f.propertyName ? `${f.propertyName}: ` : ''}{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        {#if editing.id}<button type="button" class="btn danger left" disabled={busy} onclick={() => editing && askRemove(editing)}>{t('common.delete')}</button>{/if}
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  {/if}
</Dialog>

<ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
  <p>{editing?.name ? t('arr.discardNamed', { name: editing.name }) : t('arr.discardText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('qp.removeText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  section {
    min-width: 0;
  }

  .general {
    padding: var(--s2) var(--s4);
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0 var(--s4);
    align-items: end;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--s5);
    margin-top: var(--s4);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-bottom: var(--s1);
  }

  .hint {
    margin: 0 0 var(--s2);
    font-size: var(--fs-s);
  }

  .card {
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--txt) 5%, transparent);
  }

  .qualities {
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) 0;
    min-height: var(--tap);
    padding: 2px var(--s3) 2px 0;
    border-top: 1px solid var(--line2);
  }

  .row:first-child {
    border-top: 0;
  }

  .row input[type='checkbox'] {
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .row.lifted {
    opacity: 0.5;
  }

  .row.target {
    background: var(--hover);
    box-shadow: inset 0 2px 0 var(--acc);
  }

  .row.into {
    background: var(--hover);
    box-shadow: inset 0 0 0 2px var(--acc);
  }

  .label {
    flex: 1;
    margin-left: var(--s1);
    min-width: 0;
  }

  .group .label {
    font-weight: 600;
  }

  .hit {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    cursor: pointer;
  }

  .grip {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--dim);
    cursor: grab;
    touch-action: none;
  }

  .grip:hover,
  .grip:focus-visible {
    background: var(--hover);
    color: var(--txt);
  }

  .grip:focus-visible {
    outline: 2px solid var(--acc);
  }

  .name {
    flex: 1;
    min-width: 8em;
  }

  .pick {
    margin-left: auto;
  }

  .members {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: var(--s1);
    padding: 0 0 var(--s1) calc(2 * var(--tap) + var(--s2));
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px var(--s2);
    border-radius: 999px;
    background: var(--panel2);
    color: var(--dim);
    font-size: var(--fs-s);
  }

  .out {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin: -2px calc(-1 * var(--s2)) -2px 0;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--dim);
    cursor: pointer;
  }

  .out:hover,
  .out:focus-visible {
    background: var(--hover);
    color: var(--err);
  }

  .newgroup {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: 0 0 var(--s2);
  }

  .newgroup .input {
    flex: 1;
    min-width: 10em;
  }

  .scores {
    margin-top: var(--s2);
    padding: 0 var(--s3);
  }

  .score:last-child {
    border-bottom: 0;
  }

  .score {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: var(--tap);
    border-bottom: 1px solid var(--line2);
  }

  .score span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .score .input {
    flex: none;
    width: 96px;
  }

  .left {
    margin-right: auto;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 768px) {
    .columns {
      grid-template-columns: 1fr;
    }

    .chip {
      padding: var(--s1) var(--s3);
      font-size: var(--fs-m);
    }

    .out {
      width: var(--tap);
      height: var(--tap);
      margin: calc(-1 * var(--s3)) calc(-1 * var(--s3)) calc(-1 * var(--s3)) 0;
    }

    .members {
      padding-left: var(--s2);
    }
  }
</style>
