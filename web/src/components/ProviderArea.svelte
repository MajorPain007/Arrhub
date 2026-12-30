<script lang="ts">
  import AppLink from './AppLink.svelte';
  import { picker } from '../lib/picker.ts';
  import { closeDecision } from '../lib/dialog.ts';
  import Explain from './Explain.svelte';
  import Icon from './Icon.svelte';
  import IndexerIndex from './IndexerIndex.svelte';
  import ConfigArea from './ConfigArea.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import PickCards from './PickCards.svelte';
  import SortHead from './SortHead.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { draftExtras, extraFields, missingExtras, refreshText, withExtras } from '../lib/importlist.ts';
  import type { Instance } from '../lib/instances.ts';
  import { areaBase, bulkDeleteCall, bulkEditCall, capabilitiesOf, cloneable, copyOf, deleteCall, hasTags, helpOf, warnOf, isDisabled, manageChange, manageFlagsOf, newProvider, optionAreas, priorityOf, saveCall, switches, syncAppsCall, syncLevels, testAllCall, testAllResults, tagModes, testCall, toolAreas, triggersOf, type Area, type Provider, type TagMode, type TestResult } from '../lib/providers.ts';
  import { draftOf, fieldsFrom, optionsOf, otherFailures, type Draft, type Failure } from '../lib/schema.ts';
  import { apiBase, commandState } from '../lib/system.ts';
  import { categoriesOf, languageText, languagesOf, newIndexer, pickDefinitions, sortDefinitions, privacies, privacyText, protocols, protocolText, toneOf, type DefinitionFilter, type IndexerLists, type IndexerStatus } from '../lib/prowlarr.ts';
  import { advanced } from '../lib/advanced.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';
  import TagInput from './TagInput.svelte';

  let { instance, area, label, bare = false, items = $bindable(null) }: { instance: Instance; area: Area; label: string; bare?: boolean; items?: Provider[] | null } = $props();
  let tools = $derived(toolAreas.includes(area));
  let hub = $derived(instance.type === 'prowlarr' && area === 'indexer');
  let lists = $state<IndexerLists>({ statuses: [], profiles: [], tags: [] });
  let clients = $state<{ id: number; name: string; protocol: string }[]>([]);
  const finished = ['removeCompletedDownloads', 'removeFailedDownloads'];
  let fieldsFirst = $derived(area === 'indexer' || area === 'downloadclient');
  let filter = $state<DefinitionFilter>({ term: '', protocol: '', language: '', privacy: '', category: '' });
  let base = $derived(areaBase(instance.id, instance.type, area));
  let api = $derived(apiBase(instance.id, instance.type));

  let error = $state('');
  let schemas = $state<Provider[] | null>(null);
  let pickOpen = $state(false);
  let pickError = $state('');
  let order = $state({ key: 'name', up: true });
  let shown = $derived(hub && schemas ? sortDefinitions(pickDefinitions(schemas, filter), order.key, order.up) : []);
  let tagsOnly = $state(false);
  let definitionCategories = $derived(hub && schemas ? [...new Set(schemas.flatMap(categoriesOf))].sort() : []);
  let languages = $derived(hub && schemas ? languagesOf(schemas) : []);

  let editOpen = $state(false);
  let editing = $state<Provider | null>(null);
  let start = '';
  let draft = $state<Draft>({});
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let passed = $state(false);
  let busy = $state(false);
  let discardOpen = $state(false);
  let forceOpen = $state(false);
  let extras = $state<Record<string, unknown>>({});
  let tags = $state<{ id: number; label: string }[]>([]);
  let roots = $state<{ id: number; path: string }[]>([]);
  let profiles = $state<{ id: number; name: string }[]>([]);
  let removing = $state<Provider | null>(null);
  let removeOpen = $state(false);

  let results = $state<Record<number, TestResult>>({});
  let testing = $state(false);
  let testNote = $state('');
  let testFailed = $state(false);
  let manageOpen = $state(false);
  const pick = picker<number>();
  let picked = $state<number[]>([]);
  let flags = $state<Record<string, string>>({});
  let priority = $state<string | number | null>('');
  let manageProfile = $state<string | number>('');
  let tagMode = $state<'' | TagMode>('');
  let tagIds = $state<number[]>([]);
  let manageTags = $state<{ id: number; label: string }[]>([]);
  let manageError = $state('');
  let manageBusy = $state(false);
  let deleteManyOpen = $state(false);
  let manageFields = $derived(manageFlagsOf(area, instance.type));
  let hasPriority = $derived(area === 'indexer' || area === 'downloadclient');
  let syncing = $state(false);
  let priorityGiven = $derived(priority !== null && priority !== '');
  let canApply = $derived(picked.length > 0 && (!priorityGiven || priorityOf(priority) !== null) && (Object.values(flags).some((v) => v) || priorityGiven || manageProfile !== '' || tagMode !== ''));

  async function testAll() {
    testing = true;
    testNote = '';
    testFailed = false;
    try {
      const c = testAllCall(base);
      const list = testAllResults(await request(c.method, c.path));
      results = Object.fromEntries(list.map((r) => [r.id, r]));
      const bad = list.filter((r) => !r.ok).length;
      testNote = list.length === 0 ? t('prov.nothingToTest') : bad === 0 ? t('prov.allPassed', { count: list.length }) : t('prov.someFailed', { bad, count: list.length });
      testFailed = bad > 0;
      if (hub) await load();
    } catch (e) {
      testNote = t('prov.testFailedRun', { error: messageOf(e) });
      testFailed = true;
    } finally {
      testing = false;
    }
  }

  async function syncApps() {
    syncing = true;
    try {
      const c = syncAppsCall(api);
      toast(t('prov.synced', { state: commandState(await request<{ status: string; result?: string }>(c.method, c.path, c.body)).label }));
    } catch (e) {
      toast(t('prov.syncFailed', { error: messageOf(e) }));
    } finally {
      syncing = false;
    }
  }

  function bulk(what: 'edit' | 'tags' | 'delete', ids: number[]) {
    tagsOnly = what === 'tags';
    if (what !== 'delete') openManage(ids);
    else {
      picked = ids;
      deleteManyOpen = true;
    }
  }

  async function openManage(ids: number[] = []) {
    picked = ids;
    flags = {};
    priority = '';
    manageProfile = '';
    tagMode = '';
    tagIds = [];
    manageError = '';
    manageOpen = true;
    try {
      manageTags = await request<{ id: number; label: string }[]>('GET', `${api}/tag`);
    } catch (e) {
      manageError = t('arr.tagsFailed', { error: messageOf(e) });
    }
  }

  async function applyMany() {
    manageBusy = true;
    manageError = '';
    try {
      const c = bulkEditCall(base, $state.snapshot(picked), manageChange($state.snapshot(flags), priority, manageProfile), tagMode ? { ids: $state.snapshot(tagIds), mode: tagMode } : undefined);
      await request(c.method, c.path, c.body);
      toast(t('prov.changedMany', { count: picked.length, name: label }));
      manageOpen = false;
      await load();
    } catch (e) {
      manageError = messageOf(e);
    } finally {
      manageBusy = false;
    }
  }

  async function deleteMany() {
    const c = bulkDeleteCall(base, $state.snapshot(picked));
    await request(c.method, c.path, c.body);
    toast(t('prov.deletedMany', { count: picked.length, name: label }));
    manageOpen = false;
    await load();
  }

  async function load() {
    try {
      items = await request<Provider[]>('GET', base);
      if (hub) {
        const [statuses, profiles, tags] = await Promise.all([request<IndexerStatus[]>('GET', `${api}/indexerstatus`), request<IndexerLists['profiles']>('GET', `${api}/appprofile`), request<IndexerLists['tags']>('GET', `${api}/tag`)]);
        lists = { statuses, profiles, tags };
      }
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function openPicker() {
    pickOpen = true;
    if (schemas) return;
    try {
      schemas = (await request<Provider[]>('GET', `${base}/schema`)).sort((a, b) => (hub ? a.name.localeCompare(b.name) : a.implementationName.localeCompare(b.implementationName)));
      pickError = '';
    } catch (e) {
      pickError = messageOf(e);
    }
  }

  let listed = $derived(area === 'importlist' ? extraFields(instance.type) : []);

  let groups = $derived(
    area === 'indexer' || area === 'downloadclient'
      ? [
          { name: t('prov.usenet'), items: (schemas ?? []).filter((s) => s.protocol === 'usenet') },
          { name: t('prov.torrents'), items: (schemas ?? []).filter((s) => s.protocol === 'torrent') },
        ]
      : [{ name: '', items: schemas ?? [] }],
  );
  let hint = $derived(instance.type === 'prowlarr' ? '' : area === 'importlist' ? t(`prov.hint.importlist.${instance.type as 'sonarr' | 'radarr'}`, { appName: instance.name }) : area === 'indexer' || area === 'downloadclient' ? t(`prov.hint.${area}`, { appName: instance.name }) : '');

  async function loadChoices(fresh: boolean) {
    try {
      if (hasTags(editing!)) tags = await request<{ id: number; label: string }[]>('GET', `${api}/tag`);
      if (area === 'indexer') clients = await request<{ id: number; name: string; protocol: string }[]>('GET', `${api}/downloadclient`);
      if (listed.length) {
        roots = await request<{ id: number; path: string }[]>('GET', `${api}/rootfolder`);
        profiles = await request<{ id: number; name: string }[]>('GET', `${api}/qualityprofile`);
        if (fresh) {
          const untouched = JSON.stringify(current()) === start;
          extras.rootFolderPath ||= roots[0]?.path ?? '';
          extras.qualityProfileId ||= profiles[0]?.id ?? 0;
          if (untouched) start = JSON.stringify(current());
        }
      }
    } catch (e) {
      message = t('prov.choicesFailed', { error: messageOf(e) });
    }
  }

  export const create = (schema: Provider) => edit(hub ? newIndexer(schema, lists.profiles) : newProvider(area, schema));

  const clone = (p: Provider) => edit(copyOf(p));

  export function edit(p: Provider) {
    const copy = $state.snapshot(p) as Provider;
    editing = copy;
    extras = draftExtras(copy, instance.type);
    if (!listed.length) extras = {};
    draft = draftOf(copy.fields);
    failures = [];
    message = '';
    passed = false;
    start = JSON.stringify(current());
    pickOpen = false;
    editOpen = true;
    void loadChoices(!copy.id);
  }


  function current(): Provider {
    const p = $state.snapshot(editing) as Provider;
    const out = { ...p, fields: fieldsFrom(p.fields, $state.snapshot(draft)) };
    return listed.length ? (withExtras(out, instance.type, $state.snapshot(extras)) as Provider) : out;
  }

  function show(e: unknown) {
    failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
    message = failures.length ? '' : messageOf(e);
  }

  async function runTest() {
    busy = true;
    passed = false;
    try {
      const c = testCall(base);
      await request(c.method, c.path, current());
      failures = [];
      message = '';
      passed = true;
    } catch (e) {
      show(e);
    } finally {
      busy = false;
    }
  }

  async function save(force: boolean) {
    if (listed.length && missingExtras(instance.type, extras).length) {
      message = t('prov.needRootProfile');
      return;
    }
    busy = true;
    passed = false;
    try {
      const p = current();
      const c = saveCall(base, p, force);
      await request(c.method, c.path, p);
      editOpen = false;
      toast(t('arr.saved', { name: p.name }));
      await load();
    } catch (e) {
      show(e);
      if (failures.length && failures.every((f) => f.isWarning)) forceOpen = true;
    } finally {
      busy = false;
    }
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify(current()) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') editOpen = false;
  }

  async function remove() {
    if (!removing?.id) return;
    const c = deleteCall(base, removing.id);
    await request(c.method, c.path);
    editOpen = false;
    toast(t('arr.deleted', { name: removing.name }));
    await load();
  }

  async function options(action: string) {
    return optionsOf(await request('POST', `${base}/action/${action}`, current()));
  }

  const toolText = {
    indexer: ['prov.testAllIndexers', 'prov.manageIndexers'],
    downloadclient: ['prov.testAllClients', 'prov.manageClients'],
    importlist: ['prov.testAllLists', 'prov.manageLists'],
    applications: ['prov.testAllApps', 'prov.manageApps'],
  } as const;

  offer(() => ({
    tools: [
      ...(area === 'applications' ? [{ label: t('prov.syncApps'), icon: 'refresh' as const, disabled: syncing || !items?.length, onclick: syncApps }] : []),
      ...(tools
        ? [
            { label: t(toolText[area as keyof typeof toolText][0]), icon: 'test' as const, disabled: testing, onclick: testAll },
            { label: t(toolText[area as keyof typeof toolText][1]), icon: 'manage' as const, onclick: () => openManage() },
          ]
        : []),
    ],
  }));

  let general = $derived(editing ? otherFailures(failures, editing.fields.map((f) => f.name)) : []);
</script>

{#if !bare}
{#if area === 'metadata' && instance.type === 'radarr'}
  <ConfigArea {instance} path="metadata" label={t('fi.group.options')} embedded />
{/if}

<section class:cards={!hub}>
{#if hub}
  <IndexerIndex {instance} {label} {items} {lists} {syncing} {testing} onadd={openPicker} onsync={syncApps} ontest={testAll} onedit={edit} onclone={clone} onremove={(p) => ((removing = p), (removeOpen = true))} onbulk={bulk} />
{:else}
  {#if area === 'downloadclient' && instance.type === 'prowlarr'}<Notice kind="info">{t('prov.clients.use', { appName: instance.name })}<br />{t('prov.clients.only', { appName: instance.name })}</Notice>{/if}
  <div class="bar">
    <h2>{label}</h2>
    {#if area !== 'metadata'}<button class="btn primary" onclick={openPicker}>{t('arr.add')}</button>{/if}
  </div>
{/if}

{#if testNote}<Notice kind={testFailed ? 'error' : 'info'}>{testNote}</Notice>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: label, error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: label })} />
{:else if hub}{''}
{:else if items.length === 0}
  <p class="dim">{t('arr.empty')}</p>
{:else}
  <div>
    <table class="list">
      <thead><tr><th>{t('common.name')}</th><th>{t('arr.type')}</th>{#if area === 'indexer'}<th>{t('prov.capabilities')}</th>{/if}{#if hasPriority && tools}<th>{t('prov.priority')}</th>{/if}<th>{t('arr.status')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
      <tbody>
        {#each items as p (p.id)}
          <tr>
            <td data-label={t('common.name')}>{p.name}</td>
            <td class="kind" data-label={t('arr.type')}>{p.implementationName}</td>
            {#if area === 'indexer'}<td data-label={t('prov.capabilities')}>{#each capabilitiesOf(p) as c (c)}<span class="badge">{c}</span> {:else}–{/each}</td>{/if}
            {#if hasPriority && tools}<td data-label={t('prov.priority')}>{#if Number(p.priority) > 1}<span class="badge">{t('prov.priority')}: {p.priority}</span>{/if}</td>{/if}
            <td data-label={t('arr.status')}>
              {#if area === 'notification'}
                {#each triggersOf(p) as on, n (n)}<span class="badge ok">{on}</span> {:else}<span class="badge">{t('arr.disabled')}</span>{/each}
              {:else if isDisabled(p)}<span class="badge">{t('arr.disabled')}</span>{:else}<span class="badge ok">{t('arr.enabled')}</span>{/if}
              {#if p.id && results[p.id]}{@const r = results[p.id]}{#if r.ok}<span class="badge ok">{t('prov.testPassed')}</span>{:else}<span class="badge err" title={r.messages.join(' ')}>{t('prov.testFailed')}</span><small class="error">{r.messages.join(' ')}</small>{/if}{/if}
            </td>
            <td class="end">
              <button class="btn small" onclick={() => edit(p)}>{t('common.edit')}</button>
              {#if cloneable(area, instance.type)}{@const text = t(area === 'indexer' ? 'prov.cloneIndexer' : 'prov.cloneList')}<button class="btn small" title={text} aria-label="{text}: {p.name}" onclick={() => clone(p)}><Icon name="clone" size={12} /></button>{/if}
              <button class="btn small danger" onclick={() => ((removing = p), (removeOpen = true))}>{t('common.delete')}</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

</section>

{#if optionAreas.includes(area) && !hub}
  <ConfigArea {instance} path={area} label={t('fi.group.options')} embedded />
{/if}
{/if}

<Dialog bind:open={manageOpen} title={t('prov.manageTitle', { name: label })} wide busy={manageBusy}>
  {#if !hub}
  <table class="list">
    <thead><tr><th class="check-col"><span class="sr">{t('arr.select')}</span></th><th>{t('common.name')}</th><th>{t('arr.type')}</th></tr></thead>
    <tbody>
      {#each items ?? [] as p (p.id)}
        <tr>
          <td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: p.name })} checked={picked.includes(p.id!)} onclick={(e) => (picked = pick(picked, items!.map((x) => x.id!), p.id!, e.shiftKey))} /></td>
          <td data-label={t('common.name')}>{p.name}</td>
          <td data-label={t('arr.type')}>{p.implementationName}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="dim">{t('prov.selected', { count: picked.length })}</p>
  {/if}
  {#if !tagsOnly}
  {#each manageFields as m (m.key)}
    <label class="field">
      <span>{m.label}</span>
      <select class="input" bind:value={flags[m.key]}>
        <option value="">{t('prov.noChange')}</option>
        <option value="yes">{t('arr.yes')}</option>
        <option value="no">{t('arr.no')}</option>
      </select>
    </label>
  {/each}
  {#if hasPriority}
    <label class="field"><span>{t('prov.priority')}</span><input class="input" type="number" min="1" max="50" placeholder={t('prov.noChange')} bind:value={priority} /><small class="dim">{t('prov.priorityRange')}</small></label>
  {/if}
  {#if hub}
    <label class="field">
      <span>{t('prowlarr.appProfile')}</span>
      <select class="input" bind:value={manageProfile}><option value="">{t('prov.noChange')}</option>{#each lists.profiles as q (q.id)}<option value={q.id}>{q.name}</option>{/each}</select>
    </label>
  {/if}
  {/if}
  <label class="field">
    <span>{t('arr.tags')}</span>
    <select class="input" bind:value={tagMode}>
      <option value="">{t('prov.noChange')}</option>
      {#each tagModes() as m (m.value)}<option value={m.value}>{m.name}</option>{/each}
    </select>
  </label>
  {#if tagMode}
    <TagInput base={apiBase(instance.id, instance.type)} bind:tags={manageTags} bind:value={tagIds} label={t('prov.tagsToApply')} />
  {/if}
  {#if manageError}<Notice>{manageError}</Notice>{/if}
  <div class="actions">
    <button type="button" class="btn" disabled={manageBusy} onclick={() => (manageOpen = false)}>{t('common.close')}</button>
    {#if !hub}<button type="button" class="btn danger" disabled={manageBusy || picked.length === 0} onclick={() => (deleteManyOpen = true)}>{t('common.delete')}</button>{/if}
    <button type="button" class="btn primary" disabled={manageBusy || !canApply} onclick={applyMany}>{manageBusy ? t('common.loading') : t('prov.apply')}</button>
  </div>
</Dialog>

<ConfirmDialog bind:open={deleteManyOpen} title={t('prov.deleteManyTitle', { count: picked.length, name: label })} label={t('common.delete')} danger onconfirm={deleteMany}>
  <p>{t(hub ? 'prowlarr.deleteManyText' : 'prov.deleteManyText', { count: picked.length, instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<Dialog bind:open={pickOpen} title={t(`prov.add.${area}`)} wide={hub}>
  {#if pickError}
    <Notice>{t('prov.pickFailed', { error: pickError })}</Notice>
  {:else if !schemas}
    <Skeleton rows={4} label={t('prov.pickLoading')} />
  {:else if hub}
    <input class="input" type="search" placeholder={t('prowlarr.searchDefinitions')} aria-label={t('prowlarr.searchDefinitions')} bind:value={filter.term} />
    <div class="filters query">
      <label class="field">
        <span>{t('prowlarr.protocol')}</span>
        <select class="input" bind:value={filter.protocol}><option value="">{t('prowlarr.any')}</option>{#each protocols as p (p)}<option value={p}>{protocolText(p)}</option>{/each}</select>
      </label>
      <label class="field">
        <span>{t('prowlarr.language')}</span>
        <select class="input" bind:value={filter.language}><option value="">{t('prowlarr.any')}</option>{#each languages as l (l)}<option value={l}>{languageText(l)}</option>{/each}</select>
      </label>
      <label class="field">
        <span>{t('prowlarr.privacy')}</span>
        <select class="input" bind:value={filter.privacy}><option value="">{t('prowlarr.any')}</option>{#each privacies as p (p)}<option value={p}>{privacyText(p)}</option>{/each}</select>
      </label>
      <label class="field">
        <span>{t('psearch.categories')}</span>
        <select class="input" bind:value={filter.category}><option value="">{t('prowlarr.any')}</option>{#each definitionCategories as c (c)}<option value={c}>{c}</option>{/each}</select>
      </label>
    </div>
    <Notice kind="info">{t('prowlarr.supports', { appName: instance.name })}</Notice>
    <div class="definitions">
      <table class="list">
        <thead><tr>{#each [['protocol', t('prowlarr.protocol')], ['name', t('common.name')], ['language', t('prowlarr.language')], ['', t('prowlarr.description')], ['privacy', t('prowlarr.privacy')], ['', t('psearch.categories')]] as [by, label], i (i)}<SortHead {by} {label} sort={order.key} ascending={order.up} onsort={(key) => (order = { key, up: order.key !== key || !order.up })} />{/each}</tr></thead>
        <tbody>
          {#each shown as s (s)}
            <tr>
              <td data-label={t('prowlarr.protocol')}><span class="badge {s.protocol}">{s.protocol === 'usenet' ? 'nzb' : s.protocol}</span></td>
              <td data-label={t('common.name')}><button type="button" class="btn linkish plain" onclick={() => create(s)}>{s.name}</button></td>
              <td data-label={t('prowlarr.language')}>{s.language}</td>
              <td data-label={t('prowlarr.description')}>{s.description}</td>
              <td data-label={t('prowlarr.privacy')}><span class="badge {toneOf(s.privacy)}">{privacyText(String(s.privacy))}</span></td>
              <td data-label={t('psearch.categories')}>{#each categoriesOf(s) as c (c)}<span class="badge category">{c}</span>{/each}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="actions"><span class="left">{t('prowlarr.available', { count: shown.length })}</span><button type="button" class="btn" onclick={() => (pickOpen = false)}>{t('common.close')}</button></div>
  {:else}
    {#if hint}<Notice kind="info">{hint}<br />{t(`prov.hint2.${area as 'indexer' | 'downloadclient' | 'importlist'}`)}</Notice>{/if}
    {#each groups as g}
      {#if g.name}<h3>{g.name}</h3>{/if}
      <PickCards items={g.items} onpick={create} />
    {/each}
  {/if}
  {#if !hub || !schemas}<div class="actions"><button class="btn" onclick={() => (pickOpen = false)}>{t('common.close')}</button></div>{/if}
</Dialog>

{#snippet help(key: string)}
  {@const text = helpOf(area, key, instance.name)}
  {@const warning = warnOf(area, editing!, key)}
  {#if text && (key === 'tags' || !warning)}<small class="dim">{text}</small>{/if}
  {#if warning}<small class="warn">{warning}</small>{/if}
{/snippet}

{#snippet flag(key: string, label: string)}
  <div class="field"><label class="check"><input type="checkbox" checked={editing![key] === true} disabled={key !== 'enable' && !!warnOf(area, editing!, key)} onchange={(e) => editing && (editing[key] = e.currentTarget.checked)} /> {label}</label>{@render help(key)}</div>
{/snippet}

{#snippet tagging()}
  {#if hasTags(editing!)}
    <div class="field">
      <span>{t('arr.tags')}</span>
      <TagInput base={apiBase(instance.id, instance.type)} bind:tags bind:value={() => (editing!.tags as number[]) ?? [], (v) => (editing!.tags = v)} />
      {@render help('tags')}
    </div>
  {/if}
{/snippet}

<Dialog bind:open={editOpen} title={t(`prov.${editing?.id ? 'editAs' : 'addAs'}.${area}`, { implementationName: editing?.implementationName ?? '' })} {busy} onrequestclose={cancel}>
  {#if editing}
    <form oninput={() => (passed = false)} onsubmit={(e) => (e.preventDefault(), save(false))} novalidate>
      {#if area === 'importlist'}<Notice kind="info">{refreshText(editing.minRefreshInterval)}</Notice>{/if}
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={editing.name} /></label>
      {#each switches(editing).filter((s) => !listed.some((x) => x.key === s.key) && !finished.includes(s.key)) as s (s.key)}{@render flag(s.key, s.label)}{/each}
      {#if typeof editing.syncLevel === 'string'}
        <label class="field">
          <span>{t('prov.syncLevel')}</span>
          <select class="input" bind:value={editing.syncLevel}>
            {#each syncLevels() as l (l.value)}<option value={l.value}>{l.name}</option>{/each}
          </select>
          <small class="dim">{t('prov.help.sync.addOnly', { appName: instance.name })}</small>
          <small class="dim">{t('prov.help.sync.fullSync', { appName: instance.name })}</small>
        </label>
      {/if}
      {#if hub}
        <label class="field">
          <span>{t('prowlarr.appProfile')}</span>
          <select class="input" bind:value={editing.appProfileId}>{#each lists.profiles as q (q.id)}<option value={q.id}>{q.name}</option>{/each}</select>
          {@render help('appProfileId')}
        </label>
      {/if}
      {#each listed as x (x.key)}
        {#if x.kind === 'checkbox'}
          <div class="field"><label class="check"><input type="checkbox" checked={extras[x.key] === true} onchange={(e) => (extras[x.key] = e.currentTarget.checked)} /> {x.label}</label>{@render help(x.key)}</div>
        {:else}
          <div class="field">
            <span><label for="extra-{x.key}">{x.label}</label>{#if x.topic} <Explain topic={x.topic} />{/if}</span>
            <select id="extra-{x.key}" class="input" bind:value={extras[x.key]}>
              {#if x.kind === 'root'}
                {#each roots as r (r.id)}<option value={r.path}>{r.path}</option>{/each}
                {#if extras[x.key] && !roots.some((r) => r.path === extras[x.key])}<option value={extras[x.key]}>{extras[x.key]}</option>{/if}
              {:else if x.kind === 'profile'}
                {#each profiles as q (q.id)}<option value={q.id}>{q.name}</option>{/each}
              {:else}
                {#each x.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
              {/if}
            </select>
            {@render help(x.key)}
            {#if x.topic === 'availability'}<small><AppLink href="https://wiki.servarr.com/radarr/faq#what-is-minimum-availability" text={t('schema.moreInfo')} /></small>{/if}
          </div>
        {/if}
      {/each}
      {#if !fieldsFirst}{@render tagging()}{/if}
      {#key editing.implementation}
        <SchemaForm fields={editing.fields} {draft} {failures} original={instance.url} base={apiBase(instance.id, instance.type)} loadOptions={options} more={fieldsFirst} />
      {/key}
      {#if fieldsFirst}
        {#if advanced.on}
          {#if typeof editing.priority === 'number'}
            <label class="field"><span>{t(area === 'indexer' ? 'prov.indexerPriority' : 'prov.clientPriority')}</span><input class="input" type="number" min="1" max="50" bind:value={editing.priority} />{@render help('priority')}</label>
          {/if}
          {#if typeof editing.seasonSearchMaximumSingleEpisodeAge === 'number'}
            <label class="field"><span>{t('prov.singleAge')}</span><input class="input" type="number" min="0" bind:value={editing.seasonSearchMaximumSingleEpisodeAge} />{@render help('seasonSearchMaximumSingleEpisodeAge')}</label>
          {/if}
          {#if typeof editing.downloadClientId === 'number'}
            <label class="field">
              <span>{t('prowlarr.downloadClient')}</span>
              <select class="input" bind:value={editing.downloadClientId}><option value={0}>{t('prowlarr.any')}</option>{#each clients.filter((c) => c.protocol === editing!.protocol) as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
              {@render help('downloadClientId')}
            </label>
          {/if}
        {/if}
        {@render tagging()}
        {#if finished.some((key) => key in editing!)}
          <h3>{t('fi.group.completed')}</h3>
          {#each switches(editing).filter((s) => finished.includes(s.key)) as s (s.key)}{@render flag(s.key, s.label)}{/each}
        {/if}
      {/if}
      {#each general as f, i (i)}<Notice kind={f.isWarning ? 'info' : 'error'}>{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      {#if passed}<Notice kind="ok">{t('prov.testPassedLong')}</Notice>{/if}
      {#if editing.infoLink}<p class="dim"><AppLink href={editing.infoLink} text={t('prov.about', { name: editing.implementationName })} /></p>{/if}
      <div class="actions">
        {#if editing.id}<button type="button" class="btn danger left" disabled={busy} onclick={() => ((removing = editing), (removeOpen = true))}>{t('common.delete')}</button>{/if}
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button type="button" class="btn" disabled={busy} onclick={runTest}>{busy ? t('common.loading') : t('prov.test')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  {/if}
</Dialog>

<ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (editOpen = false)}>
  <p>{t('arr.discardNamed', { name: editing?.name ?? '' })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={forceOpen} title={t('prov.forceTitle')} label={t('prov.forceLabel')} onconfirm={() => save(true)}>
  <p>{t('prov.forceText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{hub ? t('prowlarr.removeText', { name: removing?.name ?? '', instance: instance.name || instance.id }) : t('prov.removeText', { name: removing?.name ?? '', type: removing?.implementationName ?? '', instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  .filters {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 0 var(--s3);
    margin-top: var(--s2);
  }

  .definitions {
    max-height: 45vh;
    overflow-y: auto;
  }

  .check-col {
    width: 2rem;
  }

  .error {
    display: block;
    color: var(--err);
  }

</style>
