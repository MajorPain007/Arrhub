<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Segment from './Segment.svelte';
  import type { Instance } from '../lib/instances.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import type { AppRoute } from '../lib/router.ts';

  let { instance, route }: { instance: Instance; route: AppRoute } = $props();
  let segments = $derived(segmentsOf(instance.type, route, instance.id));
</script>

<div class="phone"><Segment {segments} label={t('nav.sectionsPlain')} /></div>

<style>
  .phone {
    display: none;
  }

  @media (max-width: 768px) {
    .phone {
      display: flex;
      justify-content: center;
      padding: var(--s1) var(--s3) var(--s2);
      overflow-x: auto;
      background: var(--glass);
      backdrop-filter: var(--lg-filter);
    }
  }
</style>
