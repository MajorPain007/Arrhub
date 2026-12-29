<script lang="ts">
  import Toolbar from './Toolbar.svelte';
  import { advanced, setAdvanced } from '../lib/advanced.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { parts } from '../lib/pagetools.svelte.ts';
  import type { Tool } from '../lib/toolbar.ts';

  let { label, settings }: { label: string; settings: boolean } = $props();
  let all = $derived([...parts].map((part) => part()));
  let forms = $derived(all.filter((p) => p.save));
  let changed = $derived(forms.filter((p) => p.dirty));
  let actions = $derived<Tool[]>([
    ...(settings ? [{ label: t(advanced.on ? 'arr.hideAdvanced' : 'arr.showAdvanced'), icon: 'settings' as const, pressed: advanced.on, onclick: () => setAdvanced(!advanced.on) }] : []),
    ...(forms.length ? [{ label: t(changed.length ? 'arr.saveChanges' : 'arr.noChanges'), icon: 'save' as const, disabled: !changed.length || changed.some((p) => p.busy), onclick: () => changed.forEach((p) => p.save?.()) }] : []),
    ...all.flatMap((p) => p.tools ?? []).map((tool) => ({ group: 1, ...tool })),
  ]);
</script>

<Toolbar {label} {actions} phone={actions.length > 0} />
