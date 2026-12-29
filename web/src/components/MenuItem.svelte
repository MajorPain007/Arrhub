<script lang="ts">
  import Icon from './Icon.svelte';

  let { label, on = false, order, onclick }: { label: string; on?: boolean; order?: 'asc' | 'desc'; onclick: () => void } = $props();
</script>

<button type="button" class="btn item" aria-pressed={on} {onclick}><span>{label}</span>{#if on}<Icon name={order ? (order === 'asc' ? 'sortUp' : 'sortDown') : 'check'} size={14} />{/if}</button>
