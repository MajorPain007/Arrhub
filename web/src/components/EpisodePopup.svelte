<script lang="ts">
  import EpisodeDialog from './EpisodeDialog.svelte';
  import { send, type Call } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { detailUrls, episodeState, monitorEpisodes, searchCommand, type DetailItem, type Episode } from '../lib/detail.ts';
  import { popup } from '../lib/episode.svelte.ts';
  import { downloadsOf } from '../lib/facts.ts';
  import { t } from '../lib/i18n.ts';
  import { libraryUrls } from '../lib/library.ts';
  import { live } from '../lib/queue.svelte.ts';
  import { scoresOf } from '../lib/releases.ts';
  import { hrefFor } from '../lib/router.ts';
  import { startSearch } from '../lib/searches.svelte.ts';
  import { apiBase } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { episodeCode } from '../lib/wanted.ts';

  type Profile = { id: number; name: string; formatItems?: { format: number; score: number }[] };

  let loaded = $state<{ instance: string; series: DetailItem; episode: Episode; profile?: Profile } | null>(null);
  let busy = $state(false);
  let code = $derived(loaded ? episodeCode(loaded.episode.seasonNumber, loaded.episode.episodeNumber) : '');

  async function load() {
    const route = popup.route;
    if (!route) return;
    const { id: instance, item = 0, episode = 0 } = route;
    try {
      const [series, fresh, profiles] = await Promise.all([
        request<DetailItem>('GET', detailUrls('sonarr', instance, item).item),
        request<Episode>('GET', `${apiBase(instance, 'sonarr')}/episode/${episode}`),
        request<Profile[]>('GET', libraryUrls('sonarr', instance).profiles),
      ]);
      if (popup.route === route) loaded = { instance, series, episode: fresh, profile: profiles.find((p) => p.id === series.qualityProfileId) };
    } catch (e) {
      close();
      toast(t('detail.loadFailed', { error: messageOf(e) }));
    }
  }

  $effect(() => {
    void load();
  });

  function close() {
    popup.route = null;
    loaded = null;
  }

  async function act(call: Call, done?: string) {
    busy = true;
    try {
      await send(call);
      if (done) toast(done);
      await load();
    } catch (e) {
      toast(t('detail.changeFailed', { error: messageOf(e) }));
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window onhashchange={close} />

{#if loaded}
  {@const { instance, series, episode, profile } = loaded}
  <EpisodeDialog
    bind:open={() => true, (on) => on || close()}
    {instance}
    series={series.title}
    {episode}
    status={episodeState(episode, new Date(), downloadsOf(live.queue?.items ?? [], instance, series.id).get(code))}
    network={series.network ?? ''}
    profile={profile?.name ?? ''}
    scores={scoresOf(profile)}
    {busy}
    href={hrefFor({ page: 'app', id: instance, area: 'library', item: series.id })}
    onmonitor={() => act(monitorEpisodes(instance, [episode.id], !episode.monitored))}
    onsearch={() => act(searchCommand('sonarr', instance, series.id, { kind: 'episode', id: episode.id }), t('wanted.searchStartedFor', { title: `${series.title} ${code}` }))}
    oninteractive={() => startSearch(instance, 'sonarr', { kind: 'episode', id: episode.id }, `${series.title} - ${code} - ${episode.title}`)}
  />
{/if}
