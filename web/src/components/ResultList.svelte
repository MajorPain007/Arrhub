<script lang="ts" generics="R extends Result">
  import Icon from './Icon.svelte';
  import Popover from './Popover.svelte';
  import Poster from './Poster.svelte';
  import type { Result } from '../lib/add.ts';
  import { linksOf, movieRatings, runtimeText, seriesRating } from '../lib/facts.ts';
  import { t } from '../lib/i18n.ts';
  import type { IconName } from '../lib/icons.ts';
  import type { ArrType } from '../lib/wanted.ts';

  type Raw = { ratings?: Record<string, unknown>; originalLanguage?: { name?: string }; genres?: string[]; status?: string; certification?: string; runtime?: number; hasFile?: boolean };

  let {
    results,
    type,
    status,
    onadd,
  }: { results: R[]; type: ArrType | ((r: R) => ArrType); status: (r: R) => { label: string; href?: string } | null; onadd: (r: R) => void } = $props();

  function chipsOf(kind: ArrType, r: R): { icon?: IconName; text: string }[] {
    const raw = r.raw as Raw;
    const genres = (raw.genres ?? []).slice(0, kind === 'sonarr' ? 3 : 2).join(', ');
    const all: { icon?: IconName; text: string }[] = [
      ...(kind === 'sonarr' ? [{ icon: 'heart' as const, text: seriesRating(raw.ratings as { value?: number }) || '0%' }] : movieRatings(raw.ratings as Parameters<typeof movieRatings>[0]).slice(0, 2).map((x) => ({ text: `${x.name} ${x.text}` }))),
      { icon: 'language', text: raw.originalLanguage?.name ?? '' },
      { icon: kind === 'sonarr' ? 'network' : 'studio', text: r.network },
      { icon: 'genres', text: genres },
      { text: kind === 'sonarr' && r.seasons ? t('lib.seasons', { count: r.seasons }) : '' },
    ];
    return all.filter((c) => c.text);
  }
</script>

<ul>
  {#each results as r (r.key)}
    {@const kind = typeof type === 'function' ? type(r) : type}
    {@const known = status(r)}
    {@const raw = r.raw as Raw}
    {@const links = linksOf(kind, r.raw)}
    <li class="card">
      <div class="art">
        <Poster src={r.poster} title={r.title} caption />
        {#if kind === 'radarr' && r.id}<span class="state" class:have={raw.hasFile}>{t(raw.hasFile ? 'calendar.status.downloaded' : 'calendar.status.missing')}</span>{/if}
      </div>
      <div class="text">
        <h3>
          {#if known?.href}<a class="hit" href={known.href}>{r.title}</a>{:else}<button type="button" class="hit" onclick={() => onadd(r)}>{r.title}</button>{/if}
          {#if r.year && !r.title.includes(String(r.year))}<span class="dim">({r.year})</span>{/if}
          {#if known}<span class="have" title={known.label}><Icon name="done" size={36} /></span>{/if}
          {#if kind === 'sonarr' && links.length}<span class="out">{@render more(false, links)}</span>{/if}
        </h3>
        {#if kind === 'radarr' && (raw.certification || raw.runtime)}<p class="meta">{#if raw.certification}<span class="cert">{raw.certification}</span>{/if}{runtimeText(raw.runtime)}</p>{/if}
        <p class="chips">
          {#each chipsOf(kind, r) as c (c.text)}<span class="chip" class:love={c.icon === 'heart'}>{#if c.icon}<Icon name={c.icon} size={13} />{/if}{c.text}</span>{/each}
          {#if kind === 'sonarr' && raw.status === 'ended'}<span class="chip gone">{t('lib.state.ended')}</span>{/if}
          {#if kind === 'radarr' && links.length}<span class="chip up">{@render more(true, links)}</span>{/if}
        </p>
        {#if r.overview}<p class="overview">{r.overview}</p>{/if}
        {#if kind === 'sonarr'}<p class="source dim">{t('detail.metadataBy', { provider: 'TheTVDB' })}</p>{/if}
      </div>
    </li>
  {/each}
</ul>

{#snippet more(named: boolean, links: { name: string; url: string }[])}
  <Popover label={t('detail.links')} title={t('detail.links')}>
    {#snippet trigger()}<Icon name="link" size={named ? 13 : 28} />{#if named}{t('detail.links')}{/if}{/snippet}
    {#each links as l (l.url)}<a class="badge" href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>{/each}
  </Popover>
{/snippet}

<style>
  ul {
    display: flex;
    flex-direction: column;
    gap: 20px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    position: relative;
    display: flex;
    gap: 20px;
    padding: 20px;
    background: var(--result, var(--panel));
  }

  .card:hover {
    background: var(--hover);
  }

  .art {
    flex: 0 0 170px;
  }

  .state {
    display: block;
    background: var(--err);
    color: var(--on-acc);
    font-size: 12px;
    line-height: 15px;
    text-align: center;
  }

  .state.have {
    background: var(--ok);
    color: var(--on-acc);
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  h3 {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 0;
    font-size: 36px;
    font-weight: 300;
    line-height: 51px;
  }

  .hit {
    padding: 0;
    overflow: hidden;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .hit::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .have {
    display: inline-flex;
    flex: none;
    color: var(--good);
  }

  .out,
  .up {
    position: relative;
    z-index: 2;
  }

  .out {
    display: inline-flex;
    margin-left: auto;
  }

  .meta {
    display: flex;
    gap: 9px;
    align-items: center;
    margin: 4px 2px;
    font-size: 16px;
    line-height: 21px;
  }

  .cert {
    padding: 0 5px;
    border: 1px solid currentColor;
    border-radius: 5px;
    line-height: 19px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 4px 2px 20px;
  }

  .chip {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 2px;
    background: var(--label, var(--hover));
    color: var(--hero-txt);
    font-weight: 700;
  }

  .chip.love > :global(svg) {
    color: var(--heart);
  }

  .chip.gone {
    background: var(--err);
    color: var(--on-acc);
  }

  .overview {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    -webkit-box-orient: vertical;
  }

  .source {
    margin: auto 0 0;
    padding-top: 10px;
    text-align: right;
  }

  @media (max-width: 768px) {
    .card {
      gap: 10px;
      padding: 10px;
    }

    .art {
      flex-basis: 80px;
    }

    h3 {
      flex-wrap: wrap;
      gap: 6px;
      font-size: 22px;
      line-height: 1.3;
    }

    .hit {
      white-space: normal;
    }

    .overview {
      -webkit-line-clamp: 4;
      line-clamp: 4;
    }
  }
</style>
