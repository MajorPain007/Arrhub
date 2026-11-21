<script lang="ts">
  import type { Snippet } from 'svelte';
  import Backdrop from './Backdrop.svelte';

  let { title, children }: { title: string; children: Snippet } = $props();
</script>

<svelte:head><title>{title} · arrhub</title></svelte:head>

<main class="wrap">
  <section class="card rise">
    <Backdrop><div class="brand">arr<span>hub</span></div></Backdrop>
    <div class="body">
      <h1>{title}</h1>
      {@render children()}
    </div>
  </section>
</main>

<style>
  .wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100%;
    padding: var(--s4);
  }

  .card {
    width: min(380px, 100%);
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
  }

  .card :global(.backdrop) {
    border-radius: 0;
  }

  .body {
    padding: var(--s5);
  }

  .brand {
    font-size: var(--fs-xxl);
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  h1 {
    margin-bottom: var(--s4);
    color: var(--dim);
    font-size: var(--fs-l);
    font-weight: 500;
  }
</style>
