<script lang="ts">
  import PasswordDialog from './PasswordDialog.svelte';
  import type { AuthStatus } from '../lib/auth.ts';
  import { hrefFor } from '../lib/router.ts';

  let { title, status, menuOpen, onmenu, onlogout }: { title: string; status: AuthStatus; menuOpen: boolean; onmenu: () => void; onlogout: () => void } = $props();
  let userOpen = $state(false);
  let passwordOpen = $state(false);
</script>

<svelte:window onclick={() => (userOpen = false)} onkeydown={(e) => e.key === 'Escape' && (userOpen = false)} />

<header>
  <button class="btn ghost menu" onclick={onmenu} aria-label="Menu" aria-controls="sidebar" aria-expanded={menuOpen}>
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
  </button>
  <h1>{title}</h1>
  {#if status.mode === 'local' && status.username}
    <div class="user">
      <button class="btn ghost" aria-haspopup="menu" aria-expanded={userOpen} onclick={(e) => { e.stopPropagation(); userOpen = !userOpen; }}>{status.username} ▾</button>
      {#if userOpen}
        <div class="dropdown" role="menu">
          <button role="menuitem" onclick={() => (passwordOpen = true)}>Change password</button>
          <button role="menuitem" onclick={onlogout}>Log out</button>
        </div>
      {/if}
    </div>
  {/if}
</header>
{#if status.mode === 'none'}
  <div class="nologin" role="alert">
    Login is disabled. Everyone who can reach arrhub has full access to all instances. <a href={hrefFor({ page: 'settings' })}>Settings</a>
  </div>
{/if}

<PasswordDialog bind:open={passwordOpen} />

<style>
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: var(--header);
    padding: 0 16px;
    border-bottom: 1px solid var(--line2);
    background: var(--panel);
  }

  h1 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 17px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .menu {
    display: none;
    padding: 0 8px;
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
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  }

  .dropdown button {
    padding: 8px 10px;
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
    padding: 8px 16px;
    border-bottom: 1px solid var(--line2);
    border-left: 4px solid var(--warn);
    background: var(--panel2);
    color: var(--warn);
  }

  .nologin a {
    color: inherit;
    text-decoration: underline;
  }

  @media (max-width: 768px) {
    header {
      padding: 0 8px;
    }

    .menu {
      display: inline-flex;
    }
  }
</style>
