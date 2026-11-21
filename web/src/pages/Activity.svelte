<script lang="ts">
  import Backdrop from '../components/Backdrop.svelte';
  import Poster from '../components/Poster.svelte';
  import Progress from '../components/Progress.svelte';

  const slots = [0, 1, 2, 3, 4];
</script>

<div class="page">
  <Backdrop>
    <p class="eyebrow">Just downloaded</p>
    <h2>Nothing yet</h2>
  </Backdrop>

  <section>
    <h2 class="title">New in the library</h2>
    <div class="posters">
      {#each slots as i (i)}
        <div class="rise" style:--i={i}><Poster lift /></div>
      {/each}
    </div>
  </section>

  <section>
    <h2 class="title">Queue</h2>
    <div class="row rise" style:--i="2">
      <Poster width="28px" />
      <div class="meta">
        <span class="dim">Nothing is downloading</span>
        <Progress value={0} label="Download progress" />
      </div>
    </div>
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
    max-width: 1100px;
  }

  .eyebrow {
    margin: 0;
    color: var(--acc-hover);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .title {
    margin-bottom: var(--s3);
    font-size: var(--fs-l);
  }

  .posters {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: var(--s3);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel);
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
  }

  @media (max-width: 768px) {
    .posters {
      grid-template-columns: repeat(3, 1fr);
    }

    .posters > :nth-child(n + 4) {
      display: none;
    }
  }
</style>
