<script lang="ts">
  import { onDestroy } from 'svelte';
  import AddDialog from './AddDialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import ResultList from './ResultList.svelte';
  import Skeleton from './Skeleton.svelte';
  import { searchable, searchDelay } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { inLibrary, searchMedia, suggested, type Choice, type Found, type Search } from '../lib/mediasearch.ts';
  import { detailHref } from '../lib/router.ts';

  let { instances }: { instances: Instance[] } = $props();
  let term = $state('');
  let answer = $state.raw<Search | null>(null);
  let searching = $state(false);
  let picked = $state.raw<{ choice: Choice; choices: Choice[] } | null>(null);
  let open = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: AbortController | undefined;

  onDestroy(cancel);

  function cancel() {
    clearTimeout(timer);
    stop?.abort();
  }

  async function lookup() {
    cancel();
    if (!searchable(term)) {
      searching = false;
      answer = null;
      return;
    }
    const mine = (stop = new AbortController());
    searching = true;
    const next = await searchMedia(instances, term, (url) => request('GET', url, undefined, mine.signal));
    if (mine.signal.aborted) return;
    answer = next;
    searching = false;
  }

  function typing() {
    clearTimeout(timer);
    timer = setTimeout(() => void lookup(), searchDelay);
  }

  function choose(f: Found) {
    picked = { choice: suggested(f), choices: f.choices };
    open = true;
  }

  function status(f: Found) {
    const known = inLibrary(f);
    return known ? { label: t('media.inLibrary', { name: known.instance.name }), href: detailHref(known.instance.id, known.result.id) } : null;
  }
</script>

<section aria-label={t('media.title')}>
  <form role="search" onsubmit={(e) => (e.preventDefault(), void lookup())}>
    <input class="input" type="search" autocomplete="off" placeholder={t('media.find')} aria-label={t('media.find')} bind:value={term} oninput={typing} />
    <button class="btn primary" type="submit" disabled={!searchable(term)}><Icon name="search" size={16} />{t('add.search')}</button>
  </form>
  {#if searching}
    <Skeleton rows={3} label={t('add.searching')} />
  {:else if answer}
    {#each answer.failed as f (f)}<Notice>{t('media.failed', { name: f.name, error: messageOf(f.reason) })}</Notice>{/each}
    {#if answer.found.length}
      <ResultList results={answer.found} type={(f) => f.type} label={t('media.download')} {status} onadd={choose} />
    {:else if !answer.failed.length}
      <p class="dim">{t('add.noResults')}</p>
    {/if}
  {/if}
</section>

{#if picked}
  <AddDialog bind:open instance={picked.choice.instance} result={picked.choice.result} choices={picked.choices} onchoice={(choice) => (picked = { ...picked!, choice })} />
{/if}

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  form {
    display: flex;
    gap: var(--s2);
  }
</style>
