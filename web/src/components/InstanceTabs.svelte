<script lang="ts">
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';

  let { instance, view }: { instance: Instance; view?: 'wanted' | 'add' | 'import' | 'settings' } = $props();
</script>

<nav class="tabs" aria-label="{instance.name || instance.id} sections">
  <a class="tab" href={hrefFor({ page: 'instance', id: instance.id })} aria-current={view ? undefined : 'page'}>Library</a>
  <a class="tab" href={hrefFor({ page: 'instance', id: instance.id, view: 'wanted' })} aria-current={view === 'wanted' ? 'page' : undefined}>Wanted</a>
  <a class="tab" href={hrefFor({ page: 'instance', id: instance.id, view: 'add' })} aria-current={view === 'add' ? 'page' : undefined}>Add</a>
  <a class="tab" href={hrefFor({ page: 'instance', id: instance.id, view: 'import' })} aria-current={view === 'import' ? 'page' : undefined}>Import</a>
  <a class="tab" href={hrefFor({ page: 'instance', id: instance.id, view: 'settings' })} aria-current={view === 'settings' ? 'page' : undefined}>Settings</a>
</nav>

<style>
  .tabs {
    display: flex;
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
</style>
