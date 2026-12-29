<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';
  import Notice from './Notice.svelte';
  import Popover from './Popover.svelte';
  import ScoreCell from './ScoreCell.svelte';
  import Skeleton from './Skeleton.svelte';
  import SortHead from './SortHead.svelte';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { icons } from '../lib/icons.ts';
  import { filterActive, filterReleases, grabCall, noFilter, releaseChoices, rowStep, sortReleases, type ReleaseFilter, type ReleaseRow, type ReleaseSort } from '../lib/releases.ts';
  import { protocolText } from '../lib/prowlarr.ts';
  import { closeSearch, minimizeSearch, searches } from '../lib/searches.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';

  const heads: { key: ReleaseSort; icon?: keyof typeof icons }[] = [{ key: 'protocol' }, { key: 'age' }, { key: 'title' }, { key: 'indexer' }, { key: 'size' }, { key: 'peers' }, { key: 'language' }, { key: 'quality' }, { key: 'score', icon: 'score' }, { key: 'flags', icon: 'flag' }, { key: 'rejected', icon: 'error' }];
  const label = (key: ReleaseSort) => t(key === 'order' ? 'release.download' : `release.col.${key}`);

  let entry = $derived(searches.list.find((s) => s.id === searches.shown));
  let sort = $state<ReleaseSort>('order');
  let ascending = $state(true);
  let filter = $state<ReleaseFilter>({ ...noFilter });
  let grabbing = $state<ReleaseRow | null>(null);
  let confirming = $state(false);
  let busy = $state('');
  let sent = $state<string[]>([]);
  let failure = $state('');
  let limit = $state(rowStep);
  let shownRows = $derived(entry ? sortReleases(filterReleases(entry.rows, filter), sort, ascending ? 'asc' : 'desc') : []);
  let choices = $derived(releaseChoices(entry?.rows ?? []));
  let selects = $derived([
    { key: 'quality', label: t('release.col.quality'), values: choices.quality.map((v) => [v, v]) },
    { key: 'indexer', label: t('release.col.indexer'), values: choices.indexer.map((v) => [v, v]) },
    { key: 'protocol', label: t('prowlarr.protocol'), values: choices.protocol.map((v) => [v, protocolText(v)]) },
    { key: 'language', label: t('release.col.language'), values: choices.language.map((v) => [v, v]) },
  ] as const);

  $effect(() => {
    void searches.shown;
    filter = { ...noFilter };
    failure = '';
    limit = rowStep;
  });

  $effect(() => {
    void [JSON.stringify(filter), sort, ascending];
    limit = rowStep;
  });

  function sortBy(key: string) {
    ascending = sort === key ? !ascending : true;
    sort = key as ReleaseSort;
  }

  async function grab(row: ReleaseRow) {
    const call = grabCall(entry!.instance, row, entry!.target);
    await request(call.method, call.path, call.body);
    sent.push(row.key);
    toast(t('release.sent', { title: row.title }), true);
  }

  async function grabNow(row: ReleaseRow) {
    failure = '';
    busy = row.key;
    try {
      await grab(row);
    } catch (e) {
      failure = t('release.grabFailed', { error: messageOf(e) });
    } finally {
      busy = '';
    }
  }

  function askGrab(row: ReleaseRow) {
    if (row.allowed) return void grabNow(row);
    grabbing = row;
    confirming = true;
  }
</script>

<Dialog open={!!entry} title={entry ? t('release.title', { title: entry.title }) : ''} wide onrequestclose={minimizeSearch} onclosebutton={() => entry && closeSearch(entry.id)}>
  {#if entry}
    {#if entry.state !== 'running'}
      <div class="tools">
        <Menu label={t('release.filterMenu')} icon="filter" active={filterActive(filter)}>
          <MenuItem label={t('release.all')} on={!filterActive(filter)} onclick={() => (filter = { ...noFilter })} />
          {#if entry.type === 'sonarr'}
            <MenuItem label={t('release.pack')} on={filter.pack === true} onclick={() => (filter.pack = true)} />
            <MenuItem label={t('release.noPack')} on={filter.pack === false} onclick={() => (filter.pack = false)} />
          {/if}
          <div class="filters">
            <input class="input" type="search" placeholder={t('release.filter')} aria-label={t('release.filter')} bind:value={filter.text} />
            {#each selects as s (s.key)}
              <label>
                <span>{s.label}</span>
                <select class="input" bind:value={filter[s.key]}>
                  <option value="">{t('release.all')}</option>
                  {#each s.values as [value, name] (value)}<option {value}>{name}</option>{/each}
                </select>
              </label>
            {/each}
            <label><span>{t('release.minSize')}</span><input class="input" type="number" min="0" step="0.1" inputmode="decimal" bind:value={filter.minGB} /></label>
            <label><span>{t('release.maxSize')}</span><input class="input" type="number" min="0" step="0.1" inputmode="decimal" bind:value={filter.maxGB} /></label>
            <label class="check"><input type="checkbox" bind:checked={filter.hideRejected} />{t('release.hideRejected')}</label>
          </div>
        </Menu>
      </div>
    {/if}
    {#if failure}<Notice>{failure}</Notice>{/if}
    {#if entry.state === 'running'}
      <Skeleton rows={3} label={t('release.asking')} />
      <p class="dim">{t('release.longHint')}</p>
    {:else if entry.state === 'error'}
      <Notice>{t('release.failed', { error: entry.error })}</Notice>
    {:else if !shownRows.length}
      <Notice kind="info">{t(entry.rows.length ? 'release.allHidden' : 'release.none')}</Notice>
    {:else}
      <table class="list releases">
        <thead>
          <tr>
            {#each heads as h (h.key)}<SortHead label={label(h.key)} icon={h.icon} by={h.key} {sort} {ascending} onsort={sortBy} />{/each}
            <SortHead label={label('order')} icon="download" by="order" {sort} {ascending} onsort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {#each shownRows.slice(0, limit) as r (r.key)}
            <tr>
              <td data-label={label('protocol')}><span class="badge {r.protocol}">{r.protocol === 'usenet' ? 'nzb' : r.protocol}</span></td>
              <td data-label={label('age')}>{r.age}</td>
              <td data-label={label('title')}>{#if r.link}<a class="link" href={r.link} target="_blank" rel="noreferrer">{r.title}</a>{:else}{r.title}{/if}</td>
              <td data-label={label('indexer')}>{r.indexer}</td>
              <td data-label={label('size')}>{sizeText(r.size)}</td>
              <td data-label={label('peers')}>{#if r.seeders !== null}<span class="badge" class:ok={r.seeders > 0} class:err={r.seeders === 0}>{r.seeders} / {r.leechers ?? 0}</span>{/if}</td>
              <td class="language" data-label={label('language')}><span class="badge plain" title={r.language}>{r.language.includes(', ') ? t('release.multi') : r.language}</span></td>
              <td class="quality" data-label={label('quality')}><span class="badge">{r.quality}</span></td>
              <td data-label={label('score')}>{#if r.score || r.formats.length}<ScoreCell score={r.score} formats={r.formats} />{/if}</td>
              <td data-label={label('flags')}>{#if r.flags}<span title={r.flags}><Icon name="flag" size={14} /><span class="sr">{r.flags}</span></span>{/if}</td>
              <td data-label={label('rejected')}>{#if r.rejections.length}<span class="no"><Popover label={label('rejected')} title={t('release.rejectedWhy')}>{#snippet trigger()}<Icon name="error" size={14} />{/snippet}{#each r.rejections as why, n (n)}<span>{why}</span>{/each}</Popover></span>{/if}</td>
              <td class="end"><button class="btn small ghost" class:sent={sent.includes(r.key)} disabled={busy === r.key} title={t(sent.includes(r.key) ? 'release.downloaded' : 'release.download')} aria-label={t('release.downloadOf', { title: r.title })} onclick={() => askGrab(r)}><Icon name={sent.includes(r.key) ? 'check' : 'download'} size={12} /></button></td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if shownRows.length > limit}<button class="btn more" onclick={() => (limit += rowStep)}>{t('release.more', { count: Math.min(rowStep, shownRows.length - limit) })}</button>{/if}
    {/if}
    <div class="actions">
      <button class="btn left" onclick={minimizeSearch}>{entry.state === 'running' ? t('release.background') : t('release.minimize')}</button>
      <button class="btn" onclick={() => closeSearch(entry.id)}>{t('common.close')}</button>
    </div>
  {/if}
</Dialog>

<ConfirmDialog bind:open={confirming} title={t('release.grab')} label={t('release.grab')} onconfirm={() => grab(grabbing!)}>
  <p class="long">{#if entry?.type === 'radarr'}{t('release.unknown.radarr', { appName: 'Radarr', 0: grabbing?.title ?? '' })}{:else}{t('release.unknown.sonarr', { appName: 'Sonarr', title: grabbing?.title ?? '' })}{/if}</p>
</ConfirmDialog>

<style>
  .more {
    margin-top: var(--s3);
  }

  .tools {
    display: flex;
    justify-content: flex-end;
  }

  .filters {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding: var(--s3);
    border-top: 1px solid var(--line);
  }

  .filters label:not(.check) {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }

  .filters .input {
    width: 100%;
  }

  .long {
    overflow-wrap: anywhere;
  }

  .no {
    --pop-color: var(--txt);
    color: var(--err);
  }

  .sent {
    color: var(--ok);
  }

  @media (min-width: 1000px) {
    .releases :global(.protocol) {
      width: 80px;
    }

    .releases :global(th.score) {
      width: 55px;
    }

    .releases :global(:is(th.flags, th.rejected)) {
      width: 50px;
    }

    .releases :global(th.order) {
      width: 80px;
    }

    .language,
    .quality {
      text-align: center;
    }
  }
</style>
