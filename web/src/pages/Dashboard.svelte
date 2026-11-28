<script lang="ts">
  import Count from '../components/Count.svelte';
  import Empty from '../components/Empty.svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { posterUrl, rate, size } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { kindLabels, type Calendar } from '../lib/calendar.ts';
  import { coverUrl } from '../lib/detail.ts';
  import { countHealth, breathes, stateOf } from '../lib/health.ts';
  import { typeLabels, type Instance } from '../lib/instances.ts';
  import { addedStatus, latestHead, loadLists, newest, type Added, type AddedStatus } from '../lib/library.ts';
  import { attention, freeText, overviewInterval, upcoming, upcomingUrl, type Overview } from '../lib/overview.ts';
  import { poll } from '../lib/poll.ts';
  import { live, reloadQueue } from '../lib/queue.svelte.ts';
  import { hrefFor } from '../lib/router.ts';

  let { instances, notice = '' }: { instances: Instance[] | null; notice?: string } = $props();
  const slots = [0, 1, 2, 3, 4];
  let data = $state<Overview | null>(null);
  let error = $state('');
  let soon = $state<Calendar | null>(null);
  let soonError = $state('');
  let added = $state<Added[]>([]);
  let addedLoad = $state<AddedStatus>('loading');

  let head = $derived(latestHead(addedLoad, added[0]?.title));
  let needs = $derived(data ? attention(data, live.queue?.items ?? []) : []);
  let coming = $derived(soon ? upcoming(soon.items, new Date(), 6) : []);
  let roots = $derived((data?.instances ?? []).flatMap((i) => i.disks.map((d) => ({ key: `${i.id}/${d.name}`, name: d.name, free: d.free, instance: i.name || i.id }))));
  let stats = $derived<[string, number, (n: number) => string][]>(
    data
      ? [
          ['Series', data.totals.series, String],
          ['Episodes', data.totals.episodes, String],
          ['Movies', data.totals.movies, String],
          ['Size on disk', data.totals.size, size],
          ['In queue', data.totals.queue, String],
          ['Download speed', data.totals.speed, rate],
        ]
      : [],
  );
  const name = (id: string) => instances?.find((i) => i.id === id)?.name || id;

  async function load() {
    const [overview, calendar] = await Promise.allSettled([request<Overview>('GET', '/api/overview'), request<Calendar>('GET', upcomingUrl(new Date())), reloadQueue()]);
    if (overview.status === 'fulfilled') {
      data = overview.value;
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

  $effect(() => poll(load, overviewInterval));

  $effect(() => {
    const arr = instances?.filter((i) => i.type === 'sonarr' || i.type === 'radarr');
    if (arr) loadAdded(arr);
  });

  async function loadAdded(arr: Instance[]) {
    const { lists, failed } = await loadLists(arr, (url) => request<never[]>('GET', url));
    added = newest(lists, slots.length);
    addedLoad = addedStatus(arr.length, failed);
  }
</script>

<div class="page">
  {#if notice}
    <Notice kind="info">{notice}</Notice>
  {/if}
  <Backdrop src={added[0] ? coverUrl(added[0].instance, added[0].id, 'fanart-1280.jpg') : ''}>
    <p class="eyebrow">{head.eyebrow}</p>
    <h2>{head.title}</h2>
  </Backdrop>

  {#if error}
    <Notice>The overview could not be loaded: {error}</Notice>
  {/if}
  {#if instances?.length === 0}
    <Notice kind="info">No instances yet. Add them under <a href={hrefFor({ page: 'settings' })}>Settings</a>.</Notice>
  {:else if !data && !error}
    <Skeleton rows={3} label="Loading the overview…" />
  {/if}

  {#if data && data.instances.length}
    <section>
      <h2 class="title">Totals</h2>
      <div class="stats">
        {#each stats as [label, value, format], n (label)}
          <div class="stat rise" style:--i={n}><b><Count {value} {format} from={0} /></b><span class="dim">{label}</span></div>
        {/each}
      </div>
      {#if roots.length}
        <ul class="roots">
          {#each roots as r (r.key)}<li><span class="badge">{r.instance}</span> <span class="path">{r.name}</span> <span class="dim">{size(r.free)} free</span></li>{/each}
        </ul>
      {/if}
    </section>

    <section>
      <h2 class="title">Apps</h2>
      <div class="tiles">
        {#each data.instances as i, n (i.id)}
          {@const state = stateOf(i.reachable ? countHealth(i.health) : null)}
          <a class="tile rise lift" style:--i={n} style="--app: var(--app-{i.type})" href={hrefFor({ page: 'app', id: i.id })}>
            <span class="head"><b class="dot {state}" class:breathe={breathes(state)}></b><span class="name">{i.name || i.id}</span><span class="dim">{typeLabels[i.type] ?? i.type}</span></span>
            {#if i.reachable}
              <span class="facts dim">
                <span>Version {i.version}</span>
                {#if i.type === 'sabnzbd'}<span>{i.paused ? 'Paused' : rate(i.speed)}</span>{/if}
                {#if i.type !== 'prowlarr'}<span>{i.queue} in queue</span>{/if}
                {#if freeText(i.disks)}<span>{freeText(i.disks)} free</span>{/if}
              </span>
              {#each i.health.slice(0, 2) as h, k (k)}<span class="problem {h.type.toLowerCase() === 'error' ? 'err' : 'warn'}">{h.message}</span>{/each}
              {#if i.health.length > 2}<span class="dim">and {i.health.length - 2} more</span>{/if}
            {:else}
              <span class="problem err">{i.errors[0] ?? 'Not reachable'}</span>
            {/if}
          </a>
        {/each}
      </div>
    </section>

    <section>
      <h2 class="title">Needs attention</h2>
      {#if needs.length === 0}
        <Empty icon="check" text="Nothing needs attention." />
      {:else}
        <ul class="needs">
          {#each needs as a, n (a.key)}
            <li class="rise" style:--i={n}><a class="need {a.level}" href={a.href}>{a.text}</a></li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if instances?.some((i) => i.type === 'sonarr' || i.type === 'radarr')}
    <section>
      <h2 class="title">Recently added</h2>
      <div class="posters">
        {#each slots as i (i)}
          {@const a = added[i]}
          <div class="rise" style:--i={i}>
            {#if a}
              <a class="cover" href={hrefFor({ page: 'app', id: a.instance, area: 'library', item: a.id })}>
                <Poster lift src={posterUrl({ instance: a.instance, seriesId: a.id })} title={a.title} />
                <span class="caption">{a.title}</span>
              </a>
            {:else}
              <Poster lift />
            {/if}
          </div>
        {/each}
      </div>
    </section>

    <section>
      <h2 class="title">Coming up</h2>
      {#if soonError}
        <Notice>The calendar could not be loaded: {soonError}</Notice>
      {:else if soon === null}
        <Skeleton rows={2} label="Loading the calendar…" />
      {:else if coming.length === 0}
        <Empty icon="calendar" text="Nothing in the next seven days." />
      {:else}
        <ul class="coming">
          {#each coming as c, n (c.key)}
            <li class="rise" style:--i={n}>
              <a href={hrefFor({ page: 'app', id: c.instance, area: 'calendar' })}>
                <span class="when dim">{new Date(c.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span class="what">{c.title}{#if c.episode} <span class="dim">{c.episode}</span>{/if}</span>
                <span class="badge">{name(c.instance)}</span>
                <span class="dim kind">{kindLabels[c.kind]}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
    max-width: 1100px;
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
    background: var(--panel);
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
    background: var(--panel);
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

  .dot.ok {
    background: var(--ok);
  }

  .dot.warn {
    background: var(--warn);
  }

  .dot.err {
    background: var(--err);
  }

  .need,
  .coming a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-radius: var(--radius);
    background: var(--panel);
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
    grid-template-columns: repeat(5, minmax(0, 1fr));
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
