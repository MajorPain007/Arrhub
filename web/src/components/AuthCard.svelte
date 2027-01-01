<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, children }: { title: string; children: Snippet } = $props();
</script>

<svelte:head><title>{title} · arrhub</title></svelte:head>

<main class="wrap">
  <section class="card">
    <div class="brand">arr<span>hub</span></div>
    <h1>{title}</h1>
    {@render children()}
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
    padding: var(--s5);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel);
  }

  .brand {
    font-size: 24px;
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  h1 {
    margin-bottom: var(--s4);
    color: var(--dim);
    font-size: 16px;
  }
</style>
