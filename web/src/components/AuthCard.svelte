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
    padding: 16px;
  }

  .card {
    width: min(380px, 100%);
    padding: 24px;
    border: 1px solid var(--line);
    border-top: 3px solid var(--acc);
    border-radius: var(--radius);
    background: var(--panel);
  }

  .brand {
    margin-bottom: 8px;
    font-size: 22px;
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  h1 {
    margin-bottom: 16px;
    color: var(--dim);
    font-size: 15px;
    font-weight: 500;
  }
</style>
