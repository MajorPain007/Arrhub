<script lang="ts">
  import Icon from './Icon.svelte';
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
    <Icon name="menu" size={22} />
  </button>
  <h1>{title}</h1>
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
    gap: var(--s2);
    height: calc(var(--header) + var(--safe-top));
    padding: var(--safe-top) calc(var(--s4) + var(--safe-right)) 0 calc(var(--s4) + var(--safe-left));
    border-bottom: 1px solid var(--line2);
    background: var(--panel);
  }

  h1 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--fs-xl);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .menu {
    display: none;
    min-width: var(--tap);
    padding: 0 var(--s2);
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
    padding: var(--s2) var(--s4);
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
      padding-right: calc(var(--s2) + var(--safe-right));
      padding-left: calc(var(--s2) + var(--safe-left));
    }

    .menu {
      display: inline-flex;
    }
  }
</style>
