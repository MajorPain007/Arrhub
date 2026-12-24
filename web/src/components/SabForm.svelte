<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import PowerButton from './PowerButton.svelte';
  import ResetKey from './ResetKey.svelte';
  import RiskyDialog from './RiskyDialog.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { backupCall, changesOf, configCall, defaultsCall, draftOf, fieldsOf, isRisky, notifyTestCall, restartNeeded, retypeHint, sabAreas, sabProtected, sabRun, savedSecret, saveSpecial, scriptsCall, setConfigCall, testResult, unwrapConfig, type Change, type Draft, type SabConfig, type SabGroup } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { app, area, dirty = $bindable(false) }: { app: Instance; area: string; dirty?: boolean } = $props();
  let instance = $derived(app.id);
  let def = $derived(sabAreas().find((a) => a.key === area)!);
  let fields = $derived(fieldsOf(def.groups));
  let config = $state<SabConfig | null>(null);
  let draft = $state<Draft>({});
  let start = '';
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let restart = $state(false);
  let moved = $state(false);
  let risky = $state<string[]>([]);
  let askOpen = $state(false);
  let scripts = $state<string[]>([]);
  let results = $state<Record<string, { ok: boolean; message: string }>>({});
  let hints = $state<Record<string, string>>({});
  let resetting = $state<SabGroup | null>(null);
  let resetOpen = $state(false);
  let categories = $derived(((config?.categories ?? []) as unknown as { name?: unknown }[]).map((c) => String(c.name ?? '')).filter(Boolean));

  async function load(keepDraft = false) {
    try {
      config = unwrapConfig(await sabRun(configCall(instance)));
      if (!keepDraft) {
        draft = draftOf(fields, config);
        start = JSON.stringify(draft);
      }
      error = '';
    } catch (e) {
      if (!keepDraft) error = messageOf(e);
    }
  }

  load();

  $effect(() => {
    if (fields.some((x) => x.kind === 'script')) request<{ scripts?: string[] }>('GET', scriptsCall(instance).path).then((a) => (scripts = a.scripts ?? []), () => {});
  });

  async function run(g: SabGroup, work: () => Promise<{ ok: boolean; message: string }>) {
    busy = true;
    const secret = g.fields.find((x) => x.kind === 'secret');
    if (secret) hints[`${secret.section}.${secret.key}`] = '';
    try {
      results[g.label] = await work();
    } catch (e) {
      const hint = retypeHint(e);
      if (hint && secret) hints[`${secret.section}.${secret.key}`] = hint;
      results[g.label] = { ok: false, message: hint && secret ? t('sab.form.testNotSent', { field: secret.label }) : messageOf(e) };
    } finally {
      busy = false;
    }
  }

  const testGroup = (g: SabGroup) => run(g, async () => {
    const a = await request<{ status?: unknown; error?: unknown }>('GET', notifyTestCall(instance, g, config!, $state.snapshot(draft)).path);
    return a?.status === false ? { ok: false, message: typeof a.error === 'string' && a.error ? a.error : t('sab.form.testFailed') } : { ok: true, message: t('sab.form.testSent') };
  });

  const createBackup = (g: SabGroup) => run(g, async () => {
    const a = await sabRun<{ value?: unknown }>(backupCall(instance));
    const r = testResult(a.value);
    return r.ok ? { ok: true, message: t('sab.form.backupDone', { file: r.message }) } : { ok: false, message: t('sab.form.backupFailed') };
  });

  async function resetGroup() {
    const g = resetting!;
    await sabRun(defaultsCall(instance, g));
    toast(t('sab.form.reset', { name: g.label }));
    await load();
  }

  function toggleCat(id: string, name: string, on: boolean) {
    const list = String(draft[id] ?? '').split(',').filter((c) => c && c !== name);
    draft[id] = (on ? [...list, name] : list).join(',');
  }

  $effect(() => {
    dirty = config !== null && JSON.stringify(draft) !== start;
  });

  const moves = (keys: string[]) => keys.some((k) => ['host', 'port', 'enable_https', 'https_port', 'url_base'].includes(k));

  async function submit() {
    if (!config) return;
    risky = changesOf(fields, config, $state.snapshot(draft)).filter((c) => isRisky(c.section, c.key)).map((c) => c.key);
    if (risky.length) askOpen = true;
    else await save();
  }

  async function save() {
    if (!config) return;
    busy = true;
    message = '';
    hints = {};
    let failed = false;
    const done: Change[] = [];
    try {
      const changes = changesOf(fields, config, $state.snapshot(draft));
      const onPage = changes.filter((c) => c.section === 'misc' && sabProtected.includes(c.key));
      for (const c of changes.filter((c) => !onPage.includes(c))) {
        await sabRun(setConfigCall(instance, c));
        done.push(c);
      }
      if (onPage.length) {
        await saveSpecial(instance, onPage);
        done.push(...onPage);
      }
      toast(t('arr.saved', { name: def.label }));
    } catch (e) {
      if (retypeHint(e) && fields.some((x) => x.key === 'email_pwd')) hints['misc.email_pwd'] = retypeHint(e);
      failed = true;
      message = done.length ? t('sab.form.partly', { error: messageOf(e) }) : messageOf(e);
    }
    if (restartNeeded(fields, done)) restart = true;
    if (moves(done.filter((c) => isRisky(c.section, c.key)).map((c) => c.key))) moved = true;
    busy = false;
    await load(failed);
  }
</script>

<div class="bar"><h2>{def.label}</h2></div>
{#if def.note}<Notice kind="info">{def.note} <a class="link" href="https://sabnzbd.org/wiki/configuration/5.1/{def.key}" target="_blank" rel="noreferrer noopener">{t('sab.wiki')}</a></Notice>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: def.label, error })}</Notice>
{:else if !config}
  <Skeleton rows={4} label={t('arr.loading', { name: def.label })} />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), submit())} novalidate>
    {#each def.groups as g (g.label)}
      <div class="group">
        <h3>{g.label}</h3>
        {#if g.test || g.defaults || g.backup}
          <div class="tools">
            {#if g.test}<button type="button" class="btn small" disabled={busy} onclick={() => testGroup(g)}>{t('sab.form.test', { name: g.label })}</button>{/if}
            {#if g.defaults}<button type="button" class="btn small" disabled={busy} onclick={() => ((resetting = g), (resetOpen = true))}>{t('sab.form.defaults')}</button>{/if}
            {#if g.backup}<button type="button" class="btn small" disabled={busy} onclick={() => createBackup(g)}>{t('sab.action.create_backup')}</button>{/if}
          </div>
        {/if}
      </div>
      {#if g.backup}<p class="dim">{t('sab.form.restoreLocked')}</p>{/if}
      {#if g.fields.some((f) => isRisky(f.section, f.key))}<p class="warn">{t('risky.group')}</p>{/if}
      {#if results[g.label]}<Notice kind={results[g.label].ok ? 'ok' : 'error'}>{results[g.label].message}</Notice>{/if}
      {#each g.fields as f (`${f.section}.${f.key}`)}
        {@const id = `${f.section}.${f.key}`}
        <div class="field">
          {#if f.kind === 'switch'}
            <label class="check"><input type="checkbox" checked={draft[id] === true} onchange={(e) => (draft[id] = e.currentTarget.checked)} /> {f.label}</label>
          {:else if f.kind === 'cats'}
            <fieldset class="cats">
              <legend>{f.label}</legend>
              {#each categories as c (c)}
                <label class="check"><input type="checkbox" checked={String(draft[id]).split(',').includes(c)} onchange={(e) => toggleCat(id, c, e.currentTarget.checked)} /> {c === '*' ? t('sab.default') : c}</label>
              {/each}
            </fieldset>
          {:else}
            <label for="sab-{id}">{f.label}</label>
            {#if f.kind === 'select' || f.kind === 'script'}
              {@const choices = [...(f.options ?? []), ...(f.kind === 'script' ? scripts.filter((x) => !f.options?.some((o) => o.value === x)).map((x) => ({ value: x, name: x })) : [])]}
              <select id="sab-{id}" class="input" bind:value={draft[id]}>
                {#if !choices.some((o) => o.value === draft[id])}<option value={draft[id]}>{draft[id]}</option>{/if}
                {#each choices as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
              </select>
            {:else if f.kind === 'secret'}
              <input id="sab-{id}" class="input" type="password" autocomplete="new-password" placeholder={savedSecret(config, f) ? t('sab.savedReplace') : ''} aria-invalid={hints[id] ? 'true' : undefined} aria-describedby={hints[id] ? `sab-${id}-hint` : undefined} bind:value={draft[id] as string} />
              {#if hints[id]}<small id="sab-{id}-hint" class="error">{hints[id]}</small>{/if}
            {:else}
              <input id="sab-{id}" class="input" type={f.kind === 'number' ? 'number' : 'text'} autocomplete="off" autocapitalize="none" spellcheck="false" bind:value={draft[id] as string} />
            {/if}
          {/if}
          {#if f.help}<small class="dim">{f.help}</small>{/if}
          {#if f.restart}<small class="dim">{t('sab.form.needsRestart')}</small>{/if}
        </div>
      {/each}
    {/each}

    {#if def.locked}
      <h3>{t('sab.form.locked')}</h3>
      <p class="dim">{t('sab.form.lockedText')}</p>
      <dl class="locked">
        {#each def.locked as k (k)}
          <dt>{k}</dt>
          <dd>{String(config.misc?.[k] ?? '') || '–'}</dd>
        {/each}
      </dl>
      {#if def.locked.includes('api_key')}<ResetKey instance={app} />{/if}
    {/if}

    {#if message}<Notice>{message}</Notice>{/if}
    {#if restart}
      <Notice kind="info">{t('sab.form.restart')} <PowerButton instance={app} primary /></Notice>
    {/if}
    {#if moved}<Notice kind="info">{t('risky.moved', { app: app.name })}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? t('arr.saving') : t('arr.save')}</button></div>
  </form>
{/if}

<RiskyDialog bind:open={askOpen} app={app.name} names={fields.filter((f) => f.section === 'misc' && risky.includes(f.key)).map((f) => f.label)} moves={moves(risky)} onconfirm={save} />

<ConfirmDialog bind:open={resetOpen} title={t('sab.form.resetTitle', { name: resetting?.label ?? '' })} label={t('sab.form.defaults')} danger onconfirm={resetGroup}>
  <p>{t('sab.form.resetText', { name: resetting?.label ?? '' })}</p>
</ConfirmDialog>

<style>
  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin: var(--s4) 0 var(--s2);
  }

  .group h3 {
    margin: 0;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .cats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .cats legend {
    margin-bottom: var(--s1);
  }

  form {
    max-width: 560px;
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .warn {
    color: var(--warn);
  }

  .error {
    color: var(--err);
  }

  .locked {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s3);
  }

  dt {
    color: var(--dim);
  }

  dd {
    overflow-wrap: anywhere;
  }
</style>
