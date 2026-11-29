<script lang="ts">
  import ActivityBadge from './ActivityBadge.svelte';
  import Icon from './Icon.svelte';
  import PasswordDialog from './PasswordDialog.svelte';
  import SearchBox from './SearchBox.svelte';
  import type { AuthStatus } from '../lib/auth.ts';
  import type { Instance } from '../lib/instances.ts';
  import { bannerShown, dismissBanner } from '../lib/banner.ts';
  import { dock } from '../lib/dock.svelte.ts';
  import { hrefFor } from '../lib/router.ts';

  let { title, status, instances, onlogout, current }: { title: string; status: AuthStatus; instances: Instance[] | null; onlogout: () => void; current: string } = $props();
  let userOpen = $state(false);
  let passwordOpen = $state(false);
  let banner = $state(false);
  let width = $state(0);
  let bar: HTMLElement | undefined = $state();
  let compact = $derived(width <= (dock.tools > 0 ? 1100 : 592));
  let mid = $derived(dock.tools > 0 && width <= 1272);

  $effect(() => {
    if (!bar) return;
    const el = bar;
    let frame = 0;
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => (width = el.clientWidth));
    });
    watch.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  });

  $effect(() => {
    const mode = status.mode;
    try {
      banner = bannerShown(localStorage, mode);
    } catch {
      banner = mode === 'none';
    }
  });

  function dismiss() {
    banner = false;
    try {
      dismissBanner(localStorage);
    } catch {
      return;
    }
  }
</script>

<svelte:window onclick={() => (userOpen = false)} onkeydown={(e) => e.key === 'Escape' && (userOpen = false)} />

<header bind:this={bar}>
  <h1>{title}</h1>
  <div class="slot" bind:this={dock.slot}></div>
  <SearchBox {instances} {current} {compact} {mid} />
  <ActivityBadge tight={mid} />
  {#if status.mode === 'local' && status.username}
    <div class="user">
      <button class="btn ghost" aria-haspopup="menu" aria-expanded={userOpen} onclick={(e) => { e.stopPropagation(); userOpen = !userOpen; }}>{status.username}<Icon name="chevron" size={16} /></button>
      {#if userOpen}
        <div class="dropdown" role="menu">
          <button role="menuitem" onclick={() => (passwordOpen = true)}>Change password</button>
          <button role="menuitem" onclick={onlogout}>Log out</button>
        </div>
      {/if}
    </div>
  {/if}
</header>
{#if status.mode === 'none' && banner}
  <div class="nologin" role="alert">
    <span>Login is disabled. Everyone who can reach arrhub has full access to all instances. <a href={hrefFor({ page: 'settings' })}>Settings</a></span>
    <button class="btn ghost" aria-label="Dismiss" onclick={dismiss}><Icon name="close" size={20} /></button>
  </div>
{/if}

<PasswordDialog bind:open={passwordOpen} />

<style>
  header {
    position: relative;
    z-index: 20;
    container: bar / inline-size;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--s2);
    height: calc(var(--header) + var(--safe-top));
    padding: var(--safe-top) calc(var(--s4) + var(--safe-right)) 0 calc(var(--s4) + var(--safe-left));
    border-bottom: 1px solid var(--line2);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
  }

  .slot {
    display: flex;
    flex: 1;
    min-width: 0;
  }

  h1 {
    flex: 0 1 auto;
    min-width: 10ch;
    max-width: 24ch;
    overflow: hidden;
    font-size: var(--fs-xl);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container bar (max-width: 700px) {
    h1 {
      min-width: 6ch;
    }
  }

  .user {
    position: relative;
  }

  .dropdown {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    min-width: 180px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 8px 24px var(--shade);
  }

  .dropdown button {
    min-height: var(--tap);
    padding: var(--s2) var(--s3);
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--txt);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .dropdown button:hover,
  .dropdown button:focus-visible {
    background: var(--hover);
    color: var(--acc);
    outline: none;
  }

  .nologin {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s2) var(--s4);
    border-bottom: 1px solid var(--line2);
    border-left: 4px solid var(--warn);
    background: var(--panel2);
    color: var(--warn);
  }

  .nologin .btn {
    flex: none;
    min-width: 44px;
    min-height: 44px;
    margin: calc(var(--s2) * -1) 0;
    color: inherit;
  }

  .nologin a {
    color: inherit;
    text-decoration: underline;
  }

  @media (max-width: 768px) {
    .user .btn {
      max-width: 72px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    header {
      height: calc(var(--header) + var(--s2));
      padding: 0 calc(var(--s2) + var(--safe-right)) 0 calc(var(--s4) + var(--safe-left));
      border-bottom: 0;
    }

    h1 {
      min-width: 0;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
  }
</style>
