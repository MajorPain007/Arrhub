<script lang="ts">
  import Icon from './Icon.svelte';

  let { icon, text }: { icon: 'check' | 'inbox' | 'calendar' | 'download'; text: string } = $props();
</script>

<p class="empty dim"><span class="art"><Icon name={icon} size={28} /></span>{text}</p>

<style>
  .empty {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin: var(--s2) 0;
    animation: rise var(--dur) var(--ease) backwards;
  }

  .art {
    display: inline-flex;
    padding: var(--s3);
    border: 1px dashed var(--line3);
    border-radius: 50%;
    color: var(--acc);
    animation: pop var(--dur) var(--ease-pop) backwards;
    animation-delay: var(--stagger);
    transition: transform var(--dur) var(--ease-pop);
  }

  @media (hover: hover) {
    .empty:hover .art {
      transform: rotate(-8deg) scale(1.08);
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.5);
    }
  }
</style>
