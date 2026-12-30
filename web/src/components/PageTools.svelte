<script lang="ts">
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';
  import Toolbar from './Toolbar.svelte';
  import { advanced, setAdvanced } from '../lib/advanced.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { parts } from '../lib/pagetools.svelte.ts';
  import type { Tool } from '../lib/toolbar.ts';

  let { label, settings }: { label: string; settings: boolean } = $props();
  let all = $derived([...parts].map((part) => part()));
  let forms = $derived(all.filter((p) => p.save));
  let changed = $derived(forms.filter((p) => p.dirty));
  let filter = $derived(all.find((p) => p.filter)?.filter);
  let pages = $derived(all.find((p) => p.pages)?.pages);
  const save = () => changed.some((p) => p.busy) || changed.forEach((p) => p.save?.());
  let actions = $derived<Tool[]>([
    ...(settings ? [{ label: t(advanced.on ? 'arr.hideAdvanced' : 'arr.showAdvanced'), icon: 'gear' as const, mark: advanced.on, onclick: () => setAdvanced(!advanced.on) }] : []),
    ...(forms.length ? [{ label: t(changed.length ? 'arr.saveChanges' : 'arr.noChanges'), icon: 'save' as const, disabled: !changed.length || changed.some((p) => p.busy), onclick: save }] : []),
    ...all.flatMap((p) => p.tools ?? []).map((tool) => ({ group: 1, ...tool })),
  ]);

  function key(e: KeyboardEvent) {
    if (e.key !== 's' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || !forms.length) return;
    e.preventDefault();
    save();
  }
</script>

<svelte:window onkeydown={key} />

{#snippet filterMenu()}
  <Menu label={t('wanted.filter')} icon="filter" iconly active={!filter?.[0].on}>
    {#each filter ?? [] as c}<MenuItem label={c.label} on={c.on} onclick={c.onclick} />{/each}
  </Menu>
{/snippet}

{#snippet pageMenu()}
  <Menu label={pages?.label ?? ''} align="left">
    {#each pages?.list ?? [] as c}<MenuItem label={c.label} on={c.on} onclick={c.onclick} />{/each}
  </Menu>
{/snippet}

<Toolbar {label} {actions} phone={actions.length > 0} lead={pages && pageMenu} children={filter && filterMenu} />
