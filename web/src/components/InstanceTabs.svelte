<script lang="ts">
  import type { AppPage } from '../lib/apps.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor, type Area } from '../lib/router.ts';

  let { instance, page }: { instance: Instance; page: AppPage } = $props();

  const tabs: { label: string; area: Area; sub?: string; pages: AppPage[] }[] = [
    { label: 'Library', area: 'library', pages: ['library', 'detail'] },
    { label: 'Add', area: 'library', sub: 'add', pages: ['add'] },
    { label: 'Wanted', area: 'wanted', pages: ['wanted'] },
    { label: 'Import', area: 'activity', sub: 'import', pages: ['import'] },
    { label: 'Blocklist', area: 'activity', sub: 'blocklist', pages: ['blocklist'] },
    { label: 'Settings', area: 'settings', pages: ['settings'] },
    { label: 'System', area: 'system', pages: ['system'] },
  ];
</script>

<nav class="tabs" aria-label="{instance.name || instance.id} sections">
  {#each tabs as t (t.label)}
    <a class="tab" href={hrefFor({ page: 'app', id: instance.id, area: t.area, sub: t.sub })} aria-current={t.pages.includes(page) ? 'page' : undefined}>{t.label}</a>
  {/each}
</nav>
<style>
  .tabs {
    display: none;
    gap: var(--s2);
    margin-bottom: var(--s4);
    border-bottom: 1px solid var(--line2);
  }

  .tab {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 var(--s4);
    border-bottom: 3px solid transparent;
    color: var(--dim);
  }

  .tab[aria-current='page'] {
    border-bottom-color: var(--acc);
    color: var(--txt);
  }

  @media (max-width: 768px) {
    .tabs {
      display: flex;
    }
  }
</style>
