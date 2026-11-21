<script lang="ts">
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { accessHints, groups, types, type Field, type Spec } from '../lib/openapi.ts';

  let spec = $state<Spec | null>(null);
  let error = $state('');
  let list = $derived(spec ? groups(spec, location.origin) : []);
  let schemas = $derived(spec ? types(spec) : []);

  async function load() {
    try {
      spec = await request<Spec>('GET', '/api/openapi.json');
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();
</script>

{#snippet fieldTable(rows: Field[])}
  <table class="list">
    <thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead>
    <tbody>
      {#each rows as f (f.name)}
        <tr>
          <td data-label="Field"><code>{f.name}</code>{#if f.required}<span class="req" title="required">*</span>{/if}</td>
          <td data-label="Type" class="dim">{f.type}</td>
          <td data-label="Description">{f.description || '–'}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

{#if error}
  <Notice>The API description could not be loaded: {error}</Notice>
{:else if !spec}
  <Skeleton rows={4} label="Loading the API description…" />
{:else}
  <section>
    <div class="bar"><h2>{spec.info.title} {spec.info.version}</h2><a class="btn small" href="/api/openapi.json" download="arrhub-openapi.json">openapi.json</a></div>
    <p>{spec.info.description}</p>
    <ul class="access">
      {#each Object.entries(accessHints) as [level, hint] (level)}
        <li><span class="badge">{level}</span> {hint}</li>
      {/each}
    </ul>
    <p class="dim">Create tokens under Settings → API tokens. In the examples, <code>$ARRHUB_TOKEN</code> is the token.</p>
  </section>

  {#each list as g (g.name)}
    <section>
      <div class="bar"><h2>{g.name}</h2></div>
      <p class="dim">{g.description}</p>
      {#each g.operations as op (op.method + op.path)}
        <details class="op lift">
          <summary>
            <span class="method {op.method}">{op.method.toUpperCase()}</span>
            <code class="path">{op.path}</code>
            <span class="sum">{op.summary}</span>
          </summary>
          <div class="detail">
            {#if op.description}<p>{op.description}</p>{/if}
            <p><span class="badge">{op.access}</span> {accessHints[op.access]}</p>
            {#if op.params.length}
              <h3>Parameters</h3>
              <table class="list">
                <thead><tr><th>Name</th><th>In</th><th>Type</th><th>Description</th></tr></thead>
                <tbody>
                  {#each op.params as p (p.name)}
                    <tr>
                      <td data-label="Name"><code>{p.name}</code></td>
                      <td data-label="In" class="dim">{p.in}</td>
                      <td data-label="Type" class="dim">{p.type}</td>
                      <td data-label="Description">{p.description || '–'}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
            {#if op.body?.length}
              <h3>Request body</h3>
              {@render fieldTable(op.body)}
            {:else if op.body}
              <h3>Request body</h3>
              <p class="dim">Passed on to the instance unchanged.</p>
            {/if}
            <h3>Answers</h3>
            <table class="list">
              <thead><tr><th>Status</th><th>Meaning</th><th>Body</th></tr></thead>
              <tbody>
                {#each op.answers as a (a.status)}
                  <tr>
                    <td data-label="Status"><code>{a.status}</code></td>
                    <td data-label="Meaning">{a.description}</td>
                    <td data-label="Body" class="dim">{a.type || '–'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
            {#if op.result.length}
              <h3>Answer fields</h3>
              {@render fieldTable(op.result)}
            {/if}
            <h3>Example</h3>
            <pre>{op.curl}</pre>
          </div>
        </details>
      {/each}
    </section>
  {/each}

  <section>
    <div class="bar"><h2>Types</h2></div>
    {#each schemas as s (s.name)}
      <details class="op lift">
        <summary><code class="path">{s.name}</code></summary>
        <div class="detail">{@render fieldTable(s.fields)}</div>
      </details>
    {/each}
  </section>
{/if}

<style>
  section {
    max-width: 1100px;
    margin-bottom: 24px;
  }

  p {
    margin: 0 0 10px;
  }

  code,
  pre {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
  }

  .access {
    margin: 0 0 10px;
    padding: 0;
    list-style: none;
  }

  .access li {
    margin-bottom: 4px;
  }

  .op {
    margin-bottom: 6px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel);
  }

  summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: var(--tap);
    padding: 6px 10px;
    cursor: pointer;
  }

  summary:hover {
    background: var(--panel2);
  }

  summary:focus-visible {
    outline: 2px solid var(--acc);
    outline-offset: -2px;
  }

  .method {
    min-width: 62px;
    padding: 1px 6px;
    border: 1px solid currentColor;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 600;
    text-align: center;
  }

  .get {
    color: var(--ok);
  }

  .post {
    color: var(--acc);
  }

  .put {
    color: var(--warn);
  }

  .delete {
    color: var(--err);
  }

  .path {
    overflow-wrap: anywhere;
  }

  .sum {
    flex: 1;
    min-width: 140px;
    color: var(--dim);
  }

  .detail {
    padding: 4px 12px 12px;
    border-top: 1px solid var(--line2);
  }

  h3 {
    margin: 14px 0 6px;
    color: var(--dim);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .req {
    margin-left: 2px;
    color: var(--warn);
  }

  pre {
    margin: 0;
    padding: 10px 12px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--bg);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
