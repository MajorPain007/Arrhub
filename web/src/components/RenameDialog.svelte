<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { t } from '../lib/i18n.ts';
  import { onDestroy } from 'svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { awaitCommand, commandStatusUrl } from '../lib/detail.ts';
  import { diffName, renameCall, renameRows, renameUrl, type RenameRecord, type RenameRow } from '../lib/files.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance, id, season, title, onrenamed }: { open?: boolean; type: ArrType; instance: string; id: number; season?: number; title: string; onrenamed: () => void } = $props();
  let rows = $state<RenameRow[] | null>(null);
  const pick = picker<number>();
  let chosen = $state<number[]>([]);
  let error = $state('');
  let busy = $state(false);
  const leave = new AbortController();

  onDestroy(() => leave.abort());

  $effect(() => {
    if (!open) return;
    rows = null;
    error = '';
    const stop = new AbortController();
    request<RenameRecord[]>('GET', renameUrl(type, instance, id, season), undefined, stop.signal).then(
      (r) => {
        rows = renameRows(type, r);
        chosen = rows.map((x) => x.fileId);
      },
      (e) => !stop.signal.aborted && (error = t('rename.previewFailed', { error: messageOf(e) })),
    );
    return () => stop.abort();
  });


  async function rename() {
    error = '';
    busy = true;
    try {
      const call = renameCall(type, instance, id, chosen);
      const started = await request<{ id: number }>(call.method, call.path, call.body);
      const end = await awaitCommand(() => request('GET', commandStatusUrl(instance, started.id)), 1000, 60, leave.signal);
      if (end.state === 'stopped') return;
      if (end.state === 'failed') throw new Error(t('rename.failed', { error: end.message }));
      toast(end.state === 'completed' ? t('rename.done') : t('rename.running'));
      open = false;
      onrenamed();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title={t('rename.previewOf', { title })} wide {busy}>
  {#if !rows && !error}
    <Skeleton rows={3} />
  {:else if rows && rows.length === 0}
    <p class="dim">{t('rename.allRightHint')}</p>
  {:else if rows}
    <ul class="renames">
      {#each rows as r (r.fileId)}
        {@const d = diffName(r.before, r.after)}
        <li>
          <label class="check">
            <input type="checkbox" checked={chosen.includes(r.fileId)} onclick={(e) => (chosen = pick(chosen, rows!.map((x) => x.fileId), r.fileId, e.shiftKey))} />
            <span class="pair">
              <span class="line old"><span class="tag">{t('rename.old')}</span><span class="name">{#each d.before as p}{#if p.changed}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span></span>
              <span class="line new"><span class="tag">{t('rename.new')}</span><span class="name">{#each d.after as p}{#if p.changed}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span></span>
            </span>
          </label>
        </li>
      {/each}
    </ul>
  {/if}
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    <button class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
    <button class="btn primary" disabled={busy || chosen.length === 0 || !rows?.length} onclick={rename}>{chosen.length ? t('rename.count', { count: chosen.length }) : t('rename.files')}</button>
  </div>
</Dialog>

<style>
  .renames {
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    overflow-wrap: anywhere;
  }

  .pair {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--fs-s);
  }

  .line {
    display: flex;
    gap: var(--s2);
  }

  .tag {
    flex: none;
    width: 3ch;
    color: var(--dim);
  }

  .old {
    color: var(--dim);
  }

  .new {
    color: var(--txt);
  }

  mark {
    border-radius: 3px;
    background: transparent;
    color: inherit;
  }

  .old mark {
    background: color-mix(in srgb, var(--err) 28%, transparent);
    text-decoration: line-through;
  }

  .new mark {
    background: color-mix(in srgb, var(--ok) 30%, transparent);
    font-weight: 600;
  }
</style>
