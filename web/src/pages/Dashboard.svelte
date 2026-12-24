<script lang="ts">
  import { tick } from 'svelte';
  import Count from '../components/Count.svelte';
  import Guard from '../components/Guard.svelte';
  import Icon from '../components/Icon.svelte';
  import Empty from '../components/Empty.svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import MediaSearch from '../components/MediaSearch.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { rate, shelfPosterUrl } from '../lib/activity.ts';
  import { sizeText, weekdayText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { calendarRoute, kindLabel, startOf, type Calendar } from '../lib/calendar.ts';
  import { coverSet, heroUrl } from '../lib/detail.ts';
  import { fanartUrl } from '../lib/library.ts';
  import { health } from '../lib/health.svelte.ts';
  import { breathes } from '../lib/health.ts';
  import { onDashboard, typeLabels, type Instance } from '../lib/instances.ts';
  import { latestHead } from '../lib/library.ts';
  import { attention, freeText, latestStatus, overviewInterval, tilesOf, upcoming, upcomingUrl, type Overview } from '../lib/overview.ts';
  import { defaultLayout, moveBy, moveByKey, moveTo, resolveLayout, same, toggle, visible, type Layout } from '../lib/layout.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { poll } from '../lib/poll.ts';
  import { live, reloadQueue } from '../lib/queue.svelte.ts';
  import { detailHref, hrefFor } from '../lib/router.ts';

  let { instances, notice = '' }: { instances: Instance[] | null; notice?: string } = $props();
  const slots = [0, 1, 2, 3, 4];
  let data = $state<Overview | null>(null);
  let error = $state('');
  let soon = $state<Calendar | null>(null);
  let soonError = $state('');
  let added = $derived(data?.latest ?? []);
  let onBoard = $derived(instances ? onDashboard(instances) : null);

  let head = $derived(latestHead(latestStatus(data), added[0]?.title));
  const statsOf = (o: Overview | null): [string, number, (n: number) => string][] =>
    o
      ? [
          [t('overview.series'), o.totals.series, String],
          [t('overview.episodes'), o.totals.episodes, String],
          [t('overview.movies'), o.totals.movies, String],
          [t('overview.size'), o.totals.size, sizeText],
          [t('overview.inQueue'), o.totals.queue, String],
          [t('overview.speed'), o.totals.speed, rate],
        ]
      : [];
  const rootsOf = (o: Overview | null) => (o?.instances ?? []).flatMap((i) => i.disks.map((d) => ({ key: `${i.id}/${d.name}`, name: d.name, free: d.free, instance: i.name || i.id })));
  const name = (id: string) => instances?.find((i) => i.id === id)?.name || id;

  async function load() {
    const [overview, calendar] = await Promise.allSettled([request<Overview>('GET', '/api/overview'), request<Calendar>('GET', upcomingUrl(new Date())), reloadQueue()]);
    if (overview.status === 'fulfilled') {
      data = { ...overview.value, instances: onDashboard(overview.value.instances) };
      error = '';
    } else {
      error = messageOf(overview.reason);
    }
    if (calendar.status === 'fulfilled') {
      soon = calendar.value;
      soonError = '';
    } else {
      soonError = messageOf(calendar.reason);
    }
  }

  const sections = ['recent', 'coming', 'needs', 'stats', 'apps'];
  const titleOf = (id: string) => (sections.includes(id) ? t(`overview.section.${id}` as 'overview.section.recent') : id);
  let hasArr = $derived(!!onBoard?.some((i) => i.type === 'sonarr' || i.type === 'radarr'));
  let layout = $state<Layout | null>(null);
  let draft = $state<Layout | null>(null);
  let editing = $state(false);
  let saving = $state(false);
  let dragId = $state('');
  let overId = $state('');
  let shown = $derived(layout ? visible(layout) : []);

  let layoutFailed = $state(false);

  let layoutLoading = $state(false);

  async function loadLayout() {
    layoutLoading = true;
    const loaded = await resolveLayout(() => request('GET', '/api/overview/layout'));
    layout = loaded.layout;
    layoutFailed = loaded.failed;
    layoutLoading = false;
  }

  async function done() {
    if (!draft || !layout) return;
    if (!same(draft, layout)) {
      saving = true;
      try {
        await request('PUT', '/api/overview/layout', draft);
        layout = draft;
      } catch (e) {
        toast(t('overview.layoutFailed', { error: messageOf(e) }));
        saving = false;
        return;
      }
      saving = false;
    }
    editing = false;
  }

  function drop(id: string) {
    if (draft && dragId && dragId !== id) draft = moveTo(draft, dragId, draft.order.indexOf(id));
    dragId = '';
    overId = '';
  }

  async function refocus(id: string, act: string) {
    await tick();
    const pick = (a: string) => document.querySelector<HTMLElement>(`[data-id="${id}"][data-act="${a}"]:not(:disabled)`);
    (pick(act) ?? pick('grip'))?.focus();
  }

  function step(id: string, delta: -1 | 1, act: string) {
    if (!draft) return;
    draft = moveBy(draft, id, delta);
    refocus(id, act);
  }

  function key(e: KeyboardEvent, id: string) {
    const next = draft ? moveByKey(draft, id, e.key) : null;
    if (!next) return;
    e.preventDefault();
    draft = next;
    refocus(id, 'grip');
  }

  $effect(() => poll(load, overviewInterval));
  $effect(() => {
    loadLayout();
  });
</script>

<div class="page">
  {#if notice}
    <Notice kind="info">{notice}</Notice>
  {/if}
  <Backdrop src={added[0] ? heroUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''} narrow={added[0] ? fanartUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''}>
    <p class="eyebrow">{head.eyebrow}</p>
    <h2>{head.title}</h2>
  </Backdrop>

  {#if hasArr && onBoard}<Guard><MediaSearch instances={onBoard} /></Guard>{/if}

  {#if error}
    <Notice>{t('overview.failed.load', { error })}</Notice>
  {/if}
  {#if instances?.length === 0}
    <Notice kind="info">{t('overview.noInstances')} <a href={hrefFor({ page: 'settings' })}>{t('title.settings')}</a>.</Notice>
  {/if}

  {#if layout}
    <div class="customize">
      {#if editing}
        <span class="dim">{t('overview.dragHint')}</span>
        <button class="btn small ghost" onclick={() => (draft = defaultLayout())}>{t('overview.reset')}</button>
        <button class="btn small primary" disabled={saving} onclick={done}>{t('common.done')}</button>
      {:else if !layoutFailed}
        <button class="btn small ghost" onclick={() => { draft = layout; editing = true; }}><Icon name="settings" size={16} /> {t('overview.customize')}</button>
      {:else}
        <span class="dim">{t('overview.layoutLocked')}</span>
        <button class="btn small ghost" disabled={layoutLoading} onclick={loadLayout}>{t('overview.retry')}</button>
      {/if}
    </div>

    {#if editing && draft}
      <ul class="edit" aria-label={t('overview.sections')}>
        {#each draft.order as id, n (id)}
          <li class:off={draft.hidden.includes(id)} class:over={overId === id} ondragover={(e) => { e.preventDefault(); overId = id; }} ondrop={() => drop(id)} ondragleave={() => (overId = '')}>
            <button class="grip" data-id={id} data-act="grip" draggable="true" ondragstart={() => (dragId = id)} ondragend={() => { dragId = ''; overId = ''; }} onkeydown={(e) => key(e, id)} aria-label={t('overview.move', { name: titleOf(id) })}>⋮⋮</button>
            <span class="what">{titleOf(id)}</span>
            <button class="btn small ghost" data-id={id} data-act="up" aria-label={t('overview.moveUp', { name: titleOf(id) })} disabled={n === 0} onclick={() => step(id, -1, 'up')}>↑</button>
            <button class="btn small ghost" data-id={id} data-act="down" aria-label={t('overview.moveDown', { name: titleOf(id) })} disabled={n === draft.order.length - 1} onclick={() => step(id, 1, 'down')}>↓</button>
            <label class="show"><input type="checkbox" aria-label={t('overview.show', { name: titleOf(id) })} checked={!draft.hidden.includes(id)} onchange={() => (draft = toggle(draft!, id))} /> {t('common.show')}</label>
          </li>
        {/each}
      </ul>
    {/if}

    {#each shown as id (id)}
      <Guard>{@render section(id)}</Guard>
    {/each}
  {/if}
</div>

{#snippet section(id: string)}
  {@const tiles = tilesOf(data, onBoard, health)}
  {#if id === 'stats' && tiles.length}
    {@const stats = statsOf(data)}
    {@const roots = rootsOf(data)}
    <section>
      <h2 class="title">{t('overview.section.stats')}</h2>
      {#if !data && !error}
        <Skeleton rows={2} label={t('overview.loadingTotals')} />
      {/if}
      <div class="stats">
        {#each stats as [label, value, format], n (label)}
          <div class="stat rise" style:--i={n}><b><Count {value} {format} from={0} /></b><span class="dim">{label}</span></div>
        {/each}
      </div>
      {#if roots.length}
        <ul class="roots">
          {#each roots as r (r.key)}<li><span class="badge">{r.instance}</span> <span class="path">{r.name}</span> <span class="dim">{t('overview.free', { size: sizeText(r.free) })}</span></li>{/each}
        </ul>
      {/if}
    </section>
  {:else if id === 'apps' && tiles.length}
    <section>
      <h2 class="title">{t('overview.section.apps')}</h2>
      <div class="tiles">
        {#each tiles as { i, state, ready }, n (i.id)}
          <Guard>
          <a class="tile rise lift" style:--i={n} style="--app: var(--app-{i.type})" href={hrefFor({ page: 'app', id: i.id })}>
            <span class="head"><b class="dot {state}" class:breathe={breathes(state)}></b><span class="name">{i.name || i.id}</span><span class="dim">{typeLabels[i.type] ?? i.type}</span></span>
            {#if !ready}
              <span class="facts dim">{error ? t('overview.notLoaded') : t('common.loading')}</span>
            {:else if i.reachable}
              <span class="facts dim">
                <span>{t('overview.version', { version: i.version })}</span>
                {#if i.type === 'sabnzbd'}<span>{i.paused ? t('overview.paused') : rate(i.speed)}</span>{/if}
                {#if i.type !== 'prowlarr'}<span>{t('overview.queued', { count: i.queue })}</span>{/if}
                {#if freeText(i.disks)}<span>{t('overview.free', { size: freeText(i.disks) })}</span>{/if}
              </span>
              {#each i.health.slice(0, 2) as h, k (k)}<span class="problem {h.type.toLowerCase() === 'error' ? 'err' : 'warn'}">{h.message}</span>{/each}
              {#if i.health.length > 2}<span class="dim">{t('overview.andMore', { count: i.health.length - 2 })}</span>{/if}
            {:else}
              <span class="problem err">{i.errors[0] ?? t('health.err')}</span>
            {/if}
          </a>
          </Guard>
        {/each}
      </div>
    </section>
  {:else if id === 'needs' && tiles.length}
    {@const needs = data ? attention(data, live.queue?.items ?? []) : []}
    <section>
      <h2 class="title">{t('overview.section.needs')}</h2>
      {#if !data}
        {#if !error}<Skeleton rows={1} label={t('overview.checking')} />{/if}
      {:else if needs.length === 0}
        <Empty icon="check" text={t('overview.noNeeds')} />
      {:else}
        <ul class="needs">
          {#each needs as a, n (a.key)}
            <li class="rise" style:--i={n}><a class="need {a.level}" href={a.href}>{a.text}</a></li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else if id === 'recent' && hasArr}
    <section>
      <h2 class="title">{t('overview.section.recent')}</h2>
      <div class="posters">
        {#each slots as i (i)}
          {@const a = added[i]}
          <div class="rise" style:--i={i}>
            {#if a}
              <a class="cover" href={detailHref(a.instance, a.id)}>
                <Poster lift src={shelfPosterUrl({ instance: a.instance, seriesId: a.id, posterVersion: a.posterVersion })} srcset={coverSet(a.instance, a.id, 'poster', a.posterVersion)} sizes="(max-width: 768px) 30vw, min(15vw, 220px)" title={a.title} />
                <span class="caption">{a.title}</span>
              </a>
            {:else}
              <Poster lift />
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {:else if id === 'coming' && hasArr}
    {@const coming = soon ? upcoming(soon.items, new Date(), 6) : []}
    <section>
      <h2 class="title">{t('overview.section.coming')}</h2>
      {#if soonError}
        <Notice>{t('calendar.failed', { error: soonError })}</Notice>
      {:else if soon === null}
        <Skeleton rows={2} label={t('calendar.loading')} />
      {:else if coming.length === 0}
        <Empty icon="calendar" text={t('overview.noComing')} />
      {:else}
        <ul class="coming">
          {#each coming as c, n (c.key)}
            <li class="rise" style:--i={n}>
              <a href={hrefFor(calendarRoute(c))}>
                <span class="when dim">{weekdayText(startOf(c))}</span>
                <span class="what">{c.title} {#if c.episode}<span class="dim">{c.episode}</span>{/if}</span>
                <span class="badge">{name(c.instance)}</span>
                <span class="dim kind">{kindLabel(c.kind)}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
{/snippet}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
  }

  .customize {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--s2);
    margin-bottom: calc(var(--s2) * -1);
  }

  .edit {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .edit li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .edit li.off .what {
    color: var(--dim);
  }

  .edit li.over {
    border-color: var(--acc);
  }

  .grip {
    min-width: var(--tap);
    min-height: var(--tap);
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--dim);
    cursor: grab;
  }

  .grip:hover {
    color: var(--txt);
  }

  .edit .what {
    flex: 1;
    min-width: 0;
  }

  .show {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    cursor: pointer;
  }

  .eyebrow {
    margin: 0;
    color: var(--acc-hover);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    margin-bottom: var(--s3);
    font-size: var(--fs-l);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr));
    gap: var(--s3);
  }

  .stat {
    display: flex;
    flex-direction: column;
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .stat b {
    font-size: var(--fs-xl);
  }

  .roots,
  .needs,
  .coming {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin: var(--s3) 0 0;
    padding: 0;
    list-style: none;
  }

  .needs,
  .coming {
    margin-top: 0;
  }

  .roots li {
    overflow-wrap: anywhere;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
    gap: var(--s3);
  }

  .tile {
    --app: var(--acc);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-left: 4px solid var(--app);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    color: var(--txt);
    text-decoration: none;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .head .dim {
    margin-left: auto;
    font-size: var(--fs-s);
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    font-size: var(--fs-m);
  }

  .problem {
    font-size: var(--fs-m);
    overflow-wrap: anywhere;
  }

  .problem.err {
    color: var(--err);
  }

  .problem.warn {
    color: var(--warn);
  }

  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--dim);
  }

  .need,
  .coming a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    color: var(--txt);
    overflow-wrap: anywhere;
    text-decoration: none;
  }

  .need {
    border-left: 4px solid var(--warn);
  }

  .need.err {
    border-left-color: var(--err);
  }

  .need:hover,
  .coming a:hover {
    background: var(--panel2);
  }

  .coming a {
    flex-wrap: wrap;
  }

  .when {
    min-width: 6em;
  }

  .what {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .kind {
    font-size: var(--fs-s);
  }

  .cover {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    color: var(--txt);
    text-decoration: none;
  }

  .caption {
    overflow: hidden;
    font-size: var(--fs-s);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .posters {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 220px));
    gap: var(--s3);
  }

  @media (max-width: 768px) {
    .posters {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .posters > :nth-child(n + 4) {
      display: none;
    }
  }
</style>
