<script lang="ts">
  import { frame as t } from '../lib/i18n.ts';
  import ActivityBadge from './ActivityBadge.svelte';
  import Guard from './Guard.svelte';
  import Icon from './Icon.svelte';
  import Dialog from './Dialog.svelte';
  import PasswordDialog from './PasswordDialog.svelte';
  import PowerDialog from './PowerDialog.svelte';
  import TwoFactor from './TwoFactor.svelte';
  import Shortcuts from './Shortcuts.svelte';
  import SearchBox from './SearchBox.svelte';
  import type { AuthStatus } from '../lib/auth.ts';
  import type { Instance } from '../lib/instances.ts';
  import { bannerShown, dismissBanner } from '../lib/banner.ts';
  import { barMode } from '../lib/toolbar.ts';
  import { look } from '../lib/look.svelte.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { hrefFor } from '../lib/router.ts';
  import type { Power } from '../lib/system.ts';

  let { title, status, instances, onlogout, onstatus, current }: { title: string; status: AuthStatus; instances: Instance[] | null; onlogout: () => void; onstatus: () => Promise<void>; current: string } = $props();
  let userOpen = $state(false);
  let passwordOpen = $state(false);
  let mfaOpen = $state(false);
  let powerOpen = $state(false);
  let keysOpen = $state(false);
  let power = $state<Power>('restart');
  let signedIn = $derived(status.mode !== 'none' && !!status.username);
  let app = $derived(instances?.find((i) => i.id === current));
  let banner = $state(false);
  let bar: HTMLElement | undefined = $state();
  let barWidth = $state(0);
  let mode = $derived(barMode(barWidth));
  let compact = $derived(mode.search === 'icon');
  let mid = $derived(!narrow.on && mode.search !== 'full');
  let tiny = $derived(!narrow.on && mode.tiny);
  let squeeze = $derived(!narrow.on && mode.squeeze);

  $effect(() => {
    if (!bar) return;
    const el = bar;
    let frame = 0;
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => (barWidth = el.clientWidth));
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

<header class="float" class:squeeze bind:this={bar}>
  <a class="brand" href={hrefFor({ page: 'overview' })}><img src="/icon.svg" alt="" width="32" height="32" /><span>arrhub</span></a>
  <button class="btn ghost burger" aria-label={t('header.menu')} aria-expanded={look.menu} onclick={(e) => { e.stopPropagation(); look.menu = !look.menu; }}><Icon name="menu" size={22} /></button>

  <h1>{title}</h1>
  <Guard small><SearchBox {instances} {current} {compact} {mid} /></Guard>
  <Guard small><ActivityBadge tight={mid} {tiny} /></Guard>
    <div class="user">
      <button class="btn ghost" aria-label={status.username || t('header.menu')} title={status.username || t('header.menu')} aria-haspopup="menu" aria-expanded={userOpen} onclick={(e) => { e.stopPropagation(); userOpen = !userOpen; }}><Icon name="user" /></button>
      {#if userOpen}
        <div class="dropdown" role="menu">
          <button role="menuitem" onclick={() => (keysOpen = true)}><Icon name="keyboard" /> {t('keys.title')}</button>
          {#if app}<hr />{/if}
          {#if app}
            <button role="menuitem" onclick={() => ((power = 'restart'), (powerOpen = true))}><Icon name="history" /> {t('power.restart')}</button>
            <button role="menuitem" onclick={() => ((power = 'shutdown'), (powerOpen = true))}><Icon name="power" /> {t('power.shutdown')}</button>
          {/if}
          {#if signedIn}<hr />{/if}
          {#if signedIn}
            <button role="menuitem" onclick={() => (passwordOpen = true)}><Icon name="edit" /> {t('header.changePassword')}</button>
            {#if !status.twoFactor}<button role="menuitem" onclick={() => (mfaOpen = true)}><Icon name="user" /> {t('mfa.enable')}</button>{/if}
            <button role="menuitem" onclick={onlogout}><Icon name="logout" /> {t('header.logout')}</button>
          {/if}
        </div>
      {/if}
    </div>
</header>
{#if status.mode === 'none' && banner}
  <div class="nologin" role="alert">
    <span>{t('header.loginOff')} <a href={hrefFor({ page: 'settings' })}>{t('menu.settings')}</a></span>
    <button class="btn ghost" aria-label={t('common.close')} onclick={dismiss}><Icon name="close" size={20} /></button>
  </div>
{/if}

{#if app}<PowerDialog bind:open={powerOpen} instance={app} {power} />{/if}
<Shortcuts bind:open={keysOpen} movie={app?.type === 'radarr'} />
<PasswordDialog bind:open={passwordOpen} />
<Dialog bind:open={mfaOpen} guard title={t('mfa.title')}><TwoFactor enabled={!!status.twoFactor} onchange={onstatus} /></Dialog>

<style>
  header {
    position: relative;
    z-index: 20;
    container: bar / inline-size;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--s2);
    flex: none;
    height: var(--header);
    margin: calc(var(--float-gap) + var(--safe-top)) calc(var(--float-gap) + var(--safe-right)) 0 var(--float-gap);
    padding: 0 var(--s4);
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

  @container bar (max-width: 540px) {
    h1 {
      min-width: 3ch;
    }
  }

  .user {
    position: relative;
  }

  @media (min-width: 769px) {
    .squeeze h1 {
      min-width: 0;
      max-width: 40px;
    }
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

  .dropdown hr {
    width: 100%;
    margin: 4px 0;
    border: 0;
    border-top: 1px solid var(--line2);
  }

  .dropdown button {
    display: flex;
    align-items: center;
    gap: var(--s2);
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
      margin: var(--float-gap) calc(var(--float-gap) + var(--safe-right)) 0 calc(var(--float-gap) + var(--safe-left));
      padding: 0 var(--s2) 0 var(--s4);
      border-radius: var(--float-radius-phone);
    }

    h1 {
      min-width: 0;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
  }
</style>
