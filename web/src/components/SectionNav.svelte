<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { t } from '../lib/i18n.ts';
  import { leaveTarget } from '../lib/leave.ts';
  import { hrefFor } from '../lib/router.ts';
  import { sectionLabel, type SettingsSection } from '../lib/settings.ts';

  let { id, group, list, current, dirty = $bindable(false) }: { id: string; group: 'settings' | 'system'; list: SettingsSection[]; current: string; dirty?: boolean } = $props();
  let leaving = $state('');
  let leaveOpen = $state(false);

  function leave(e: MouseEvent) {
    const href = leaveTarget(e, dirty, location.hash);
    if (!href) return;
    e.preventDefault();
    leaving = href;
    leaveOpen = true;
  }
</script>

<svelte:window onclickcapture={leave} />

<nav class="sections" aria-label={t('nav.sections', { name: t(group === 'system' ? 'menu.system' : 'menu.settings') })}>
  {#each list as a (a.key)}
    <a class="chip" href={hrefFor({ page: 'app', id, area: group, sub: a.key })} aria-current={a.key === current ? 'page' : undefined}>{sectionLabel(a)}</a>
  {/each}
</nav>

<ConfirmDialog bind:open={leaveOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => {
    dirty = false;
    location.hash = leaving;
  }}>
  <p>{t('arr.leaveText')}</p>
</ConfirmDialog>

<style>
  .sections {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s4);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--dim);
  }

  .chip[aria-current='page'] {
    border-color: var(--acc);
    color: var(--txt);
  }

  @media (min-width: 769px) {
    .sections {
      display: none;
    }
  }
</style>
