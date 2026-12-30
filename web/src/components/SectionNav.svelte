<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { t } from '../lib/i18n.ts';
  import { holdNavigation, leaveTarget } from '../lib/leave.ts';
  import { hrefFor } from '../lib/router.ts';
  import type { SettingsPage } from '../lib/settings.ts';

  let { id, group, list, current, dirty = $bindable(false) }: { id: string; group: 'settings' | 'system'; list: SettingsPage[]; current: string; dirty?: boolean } = $props();
  const here = { hash: location.hash, state: history.state };
  let leaving = $state('');
  let leaveOpen = $state(false);

  const href = (key: string) => hrefFor({ page: 'app', id, area: group, sub: key });

  function ask(target: string) {
    leaving = target;
    leaveOpen = true;
  }

  function leave(e: MouseEvent) {
    const target = leaveTarget(e, dirty, location.hash);
    if (!target) return;
    e.preventDefault();
    ask(target);
  }

  function stay(): boolean {
    if (!dirty || location.hash === here.hash) return false;
    history.pushState(here.state, '', here.hash);
    ask('');
    return true;
  }

  function choose(select: HTMLSelectElement) {
    const target = href(select.value);
    if (!dirty) {
      location.hash = target;
      return;
    }
    select.value = current;
    ask(target);
  }

  async function discard() {
    dirty = false;
    if (leaving) location.hash = leaving;
    else history.back();
  }

  $effect(() => holdNavigation(stay));
</script>

<svelte:window onclickcapture={leave} />

<select class="input sections" aria-label={t(group === 'system' ? 'menu.system' : 'menu.settings')} value={current} onchange={(e) => choose(e.currentTarget)}>
  {#if !current}<option value="">{t('menu.settings')}</option>{/if}
  {#each list as a (a.key)}<option value={a.key}>{a.label}</option>{/each}
</select>

<ConfirmDialog bind:open={leaveOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={discard}>
  <p>{t('arr.leaveText')}</p>
</ConfirmDialog>

<style>
  .sections {
    width: 100%;
    margin-bottom: var(--s4);
  }

  @media (min-width: 769px) {
    .sections {
      display: none;
    }
  }
</style>
